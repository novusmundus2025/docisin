import { migrateDispensing, orders, prescribe, dispense } from "./dispensing";
import { DatabaseSync } from "node:sqlite";
import {
  State,
  Command,
  User,
  Patient,
  Item,
  Task,
  Charge,
  forms,
  rxField,
  demographics,
  sexOptions,
} from "./shared";
import { check, date, val } from "./validation";
export { check, InputError } from "./validation";
import {
  businessState,
  migrateBusiness,
  manage,
  serviceCharge,
} from "./business";
import { certificateTypes, serviceTypes, clinicalService } from "./shared";
function patientView(r: Record<string, unknown>, includeInfo: boolean) {
  const info = includeInfo ? JSON.parse(String(r.info)) : {};
  return {
    id: Number(r.id),
    name: String(r.name),
    firstName: String(r.first_name ?? ""),
    familyName: String(r.family_name ?? ""),
    dob: String(r.dob),
    info,
    phone: info.Mobile || "",
  };
}
function fields(names: string[], c: Command) {
  return Object.fromEntries(names.map((n) => [n, c[n] ? val(c[n]) : ""]));
}
export function readName(c: Command) {
  const clean = (value: unknown, label: string) => {
    check(
      typeof value === "string" && value.trim() && value.trim().length <= 90,
      "Enter a valid " + label + ".",
    );
    return value.trim().replace(/\s+/g, " ");
  };
  const first = clean(c.firstName, "first name"),
    family = clean(c.familyName, "family name");
  return [first + " " + family, first, family] as const;
}
export function migrate(db: DatabaseSync) {
  db.exec(`BEGIN IMMEDIATE;
CREATE TABLE IF NOT EXISTS patients(id INTEGER PRIMARY KEY,name TEXT NOT NULL,dob TEXT NOT NULL,info TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS entries(id INTEGER PRIMARY KEY,pid INTEGER REFERENCES patients,kind TEXT,actor INTEGER REFERENCES users,at TEXT DEFAULT CURRENT_TIMESTAMP,data TEXT,visit INTEGER REFERENCES visits);
CREATE TABLE IF NOT EXISTS tasks(id INTEGER PRIMARY KEY,pid INTEGER REFERENCES patients,kind TEXT,due TEXT,status TEXT,owner INTEGER REFERENCES users,details TEXT,booking INTEGER REFERENCES visits,visit INTEGER REFERENCES visits);
CREATE TABLE IF NOT EXISTS ledger(id INTEGER PRIMARY KEY,pid INTEGER REFERENCES patients,amount INTEGER,description TEXT,actor INTEGER REFERENCES users,at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS drafts(visit INTEGER PRIMARY KEY REFERENCES visits,actor INTEGER REFERENCES users,data TEXT);
CREATE TABLE IF NOT EXISTS cancellations(visit INTEGER PRIMARY KEY REFERENCES visits,original TEXT);
CREATE INDEX IF NOT EXISTS entries_patient ON entries(pid);`);
  if (
    !db
      .prepare("PRAGMA table_info(visits)")
      .all()
      .some((x) => x.name === "pid")
  ) {
    db.exec("ALTER TABLE visits ADD COLUMN pid INTEGER REFERENCES patients");
    // Name-only visits are ambiguous. Never merge two people by name.
    for (const v of db.prepare("SELECT id,patient FROM visits").all()) {
      const p = db
        .prepare("INSERT INTO patients(name,dob,info) VALUES(?,'','{}')")
        .run(v.patient);
      db.prepare("UPDATE visits SET pid=? WHERE id=?").run(
        p.lastInsertRowid,
        v.id,
      );
    }
  }
  // Keep historical display names intact until a person confirms their parts.
  for (const table of ["patients", "users"]) {
    const columns = db.prepare("PRAGMA table_info(" + table + ")").all();
    for (const column of ["first_name", "family_name"]) {
      if (!columns.some((c) => c.name === column))
        db.exec("ALTER TABLE " + table + " ADD COLUMN " + column + " TEXT");
    }
  }
  migrateBusiness(db);
  migrateDispensing(db);
  db.exec("COMMIT");
}
export function quick(db: DatabaseSync, c: Command) {
  const [name, first, family] = readName(c);
  check(
    !db
      .prepare("SELECT id FROM patients WHERE name=? COLLATE NOCASE")
      .get(name),
    "Select an existing patient or register a new profile with a birth date.",
  );
  return Number(
    db
      .prepare(
        "INSERT INTO patients(name,first_name,family_name,dob,info) VALUES(?,?,?,'','{}')",
      )
      .run(name, first, family).lastInsertRowid,
  );
}
export class Records {
  selected?: number;
  constructor(private db: DatabaseSync) {
    migrate(db);
  }
  state(state: State) {
    const db = this.db,
      user = state.user!,
      has = (...roles: string[]) => roles.some((r) => user.roles.includes(r));
    const clinical = has("Doctor", "Nurse");
    const billing = has(
      "Doctor",
      "Secretary",
      "Cashier",
      "Admin",
      "Super Admin",
    );
    state.selected = this.selected;
    state.patients = db
      .prepare(
        "SELECT * FROM patients ORDER BY COALESCE(family_name,name) COLLATE NOCASE,first_name COLLATE NOCASE",
      )
      .all()
      .map((r) => patientView(r, !!state.visits));
    if (state.visits)
      state.tasks = db
        .prepare(
          "SELECT t.*,u.name assigned FROM tasks t JOIN users u ON t.owner=u.id ORDER BY due",
        )
        .all()
        .map((t) => ({
          ...t,
          details: clinical ? t.details : "",
        })) as unknown as Task[];
    if (clinical) {
      state.items = [];
      if (this.selected) {
        state.items = db
          .prepare(
            "SELECT e.*,u.name author FROM entries e JOIN users u ON e.actor=u.id WHERE pid=? ORDER BY e.id DESC",
          )
          .all(this.selected)
          .map((r) => ({
            ...r,
            data: JSON.parse(String(r.data)),
          })) as unknown as Item[];
        for (const d of db
          .prepare(
            "SELECT d.*,v.pid FROM drafts d JOIN visits v ON v.id=d.visit WHERE v.pid=? AND d.actor=?",
          )
          .all(this.selected, user.id)) {
          state.items.unshift({
            id: 0,
            pid: this.selected,
            visit: Number(d.visit),
            kind: "Draft",
            author: user.name,
            at: "",
            data: JSON.parse(String(d.data)),
          });
        }
      }
    }
    if (billing) state.business = businessState(db, user);
    orders(db, state, user);
    if (billing)
      state.charges = db
        .prepare(
          "SELECT l.*,u.name author,d.category,d.entryId FROM ledger l JOIN users u ON u.id=l.actor LEFT JOIN bill_details d ON d.charge=l.id ORDER BY l.id DESC",
        )
        .all() as unknown as Charge[];
  }
  apply(c: Command, user: User) {
    const db = this.db,
      has = (...roles: string[]) => roles.some((r) => user.roles.includes(r));
    const doctor = has("Doctor"),
      clinical = doctor || has("Nurse"),
      schedule = clinical || has("Super Admin", "Admin", "Secretary");
    if (["enableInventory", "pricing", "stock", "outgoing"].includes(c.action))
      return manage(db, c, user);
    const pid = Number(c.pid || 0),
      visit = c.visit === "standalone" ? 0 : Number(c.visit || 0);
    const patient = db.prepare("SELECT * FROM patients WHERE id=?").get(pid);
    if (c.action === "patient") {
      check(schedule && (!pid || patient), "Access denied.");
      const [name, first, family] = readName(c),
        dob = date(c.dob);
      check(
        Date.parse(dob) <= Date.now(),
        "Birth date cannot be in the future.",
      );
      check(
        !db
          .prepare(
            "SELECT id FROM patients WHERE name=? COLLATE NOCASE AND dob=? AND id<>?",
          )
          .get(name, dob, pid),
        "Matching name and date of birth. Check the existing record.",
      );
      const details = fields(demographics, c);
      const previousSex = patient
        ? (JSON.parse(String(patient.info)).Sex ?? "")
        : "";
      if (c.Sex === undefined) details.Sex = previousSex;
      check(
        details.Sex === "" ||
          sexOptions.includes(details.Sex) ||
          details.Sex === previousSex,
        "Select Male, Female or Non-binary.",
      );
      const info = JSON.stringify(details);
      if (pid) {
        if (c.previous !== undefined)
          check(
            c.previous === JSON.stringify(patientView(patient!, true)),
            "This patient was edited on another device. Close and reopen the form to review the changes.",
          );
        db.prepare(
          "UPDATE patients SET name=?,first_name=?,family_name=?,dob=?,info=? WHERE id=?",
        ).run(name, first, family, dob, info, pid);
        db.prepare("UPDATE visits SET patient=? WHERE pid=?").run(name, pid);
        this.selected = pid;
      } else
        this.selected = Number(
          db
            .prepare(
              "INSERT INTO patients(name,first_name,family_name,dob,info) VALUES(?,?,?,?,?)",
            )
            .run(name, first, family, dob, info).lastInsertRowid,
        );
      return;
    }
    check(patient, "Select a registered patient.");
    if (c.action === "dispense") return dispense(db, c, user);
    if (c.action === "chart") {
      this.selected = pid;
      return;
    }
    if (c.action === "serviceCharge")
      return serviceCharge(
        db,
        user,
        pid,
        Number(c.entryId),
        String(c.category),
        c.amount,
      );
    if (c.action === "ledger") {
      check(
        has("Cashier", "Secretary", "Doctor", "Super Admin", "Admin"),
        "Access denied.",
      );
      const amount = Math.round(Number(c.amount) * 100);
      check(
        /^\d{1,8}(\.\d{1,2})?$/.test(String(c.amount)) && amount > 0,
        "Enter a positive peso amount.",
      );
      const pay = c.kind === "Payment";
      if (pay)
        check(
          amount <=
            Number(
              db
                .prepare("SELECT SUM(amount) total FROM ledger WHERE pid=?")
                .get(pid)?.total,
            ),
          "Payment exceeds the outstanding balance.",
        );
      const category = String(c.category || "Other");
      check(
        pay || category === "Other" || serviceTypes.some((k) => k === category),
        "Invalid service category.",
      );
      const row = db
        .prepare(
          "INSERT INTO ledger(pid,amount,description,actor) VALUES(?,?,?,?)",
        )
        .run(
          pid,
          pay ? -amount : amount,
          val(
            c.description || (!pay && category !== "Other" ? category : ""),
            150,
          ),
          user.id,
        );
      if (!pay)
        db.prepare("INSERT INTO bill_details(charge,category) VALUES(?,?)").run(
          row.lastInsertRowid,
          category,
        );
      return;
    }
    const v = db
      .prepare("SELECT * FROM visits WHERE id=? AND pid=?")
      .get(visit, pid);
    if (c.action === "cancel") {
      check(
        schedule && v?.status === "Booked",
        "Only bookings can be cancelled or marked missed.",
      );
      db.prepare("INSERT INTO cancellations VALUES(?,?)").run(visit, v.time);
      db.prepare("UPDATE visits SET status=?,time='' WHERE id=?").run(
        c.kind === "Missed" ? "Missed" : "Cancelled",
        visit,
      );
      db.prepare(
        "UPDATE tasks SET status='Open',booking=NULL WHERE booking=? AND status='Booked'",
      ).run(visit);
      return;
    }
    let linkedVisit = visit || null;
    const add = (kind: string, data: Record<string, string>) =>
      db
        .prepare(
          "INSERT INTO entries(pid,kind,actor,data,visit) VALUES(?,?,?,?,?)",
        )
        .run(pid, kind, user.id, JSON.stringify(data), linkedVisit);
    if (c.action === "resolve") {
      const task = db
        .prepare(
          "SELECT * FROM tasks WHERE id=? AND pid=? AND status<>'Closed'",
        )
        .get(Number(c.task), pid);
      check(
        task && task.owner === user.id && doctor && task.visit === visit,
        "Only the requesting doctor can review this task.",
      );
      add(task.kind + " review", {
        Task: String(task.id),
        Outcome: val(c.outcome),
      });
      db.prepare("UPDATE tasks SET status='Closed' WHERE id=?").run(task.id);
      return;
    }
    check(clinical && (!visit || v), "Access denied.");
    if (c.action === "task") {
      check(
        doctor &&
          v?.doctor === user.id &&
          ["Follow-up", "Lab", "Referral"].includes(String(c.kind)),
        "Select your own visit.",
      );
      db.prepare(
        "INSERT INTO tasks(pid,kind,due,status,owner,details,visit) VALUES(?,?,?,'Open',?,?,?)",
      ).run(pid, String(c.kind), date(c.due), user.id, val(c.details), visit);
      return;
    }
    check(c.action === "entry", "Unknown operation.");
    const kind = val(c.kind, 30);
    check(
      Object.hasOwn(forms, kind) &&
        (doctor ||
          ["Vitals", "History", "Document", "Lab result"].includes(kind)),
      "Access denied.",
    );
    const data = fields(forms[kind], c);
    const extra: Command[] = [];
    if (kind === "Prescription" && c.additionalMedicines !== undefined) {
      check(Array.isArray(c.additionalMedicines), "Check prescription items.");
      for (const item of c.additionalMedicines) {
        check(
          item && typeof item === "object" && !Array.isArray(item),
          "Check prescription items.",
        );
        const next = fields(forms.Prescription, item);
        for (const [key, value] of Object.entries(next))
          data[rxField(key, extra.length + 2)] = value;
        extra.push(item);
      }
    }
    if (kind === "Consultation") {
      check(
        v?.doctor === user.id && v?.status === "In consultation",
        "Start your assigned visit first.",
      );
      if (c.draft) {
        data.due = String(c.due || "");
        data.details = String(c.details || "");
        db.prepare("INSERT OR REPLACE INTO drafts VALUES(?,?,?)").run(
          visit,
          user.id,
          JSON.stringify(data),
        );
        return;
      }
      check(
        data.Assessment && data.Plan,
        "Assessment and plan are required to sign.",
      );
      if (c.due) this.apply({ ...c, action: "task", kind: "Follow-up" }, user);
      db.prepare("DELETE FROM drafts WHERE visit=?").run(visit);
      db.prepare("UPDATE visits SET status='Completed' WHERE id=?").run(visit);
    }
    if (
      kind === "Prescription" ||
      kind === "Certificate" ||
      kind === "Referral"
    ) {
      if (kind === "Certificate") {
        const type = String(c.certificateType || "Medical certificate");
        check(
          certificateTypes.some((t) => t === type),
          "Choose a certificate type.",
        );
        data.Type = type;
      }
      if (
        ["Certificate", "Prescription"].includes(kind) &&
        c.visit === "standalone"
      ) {
        const now = new Date();
        const day = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
          .toISOString()
          .slice(0, 10);
        linkedVisit = Number(
          db
            .prepare(
              "INSERT INTO visits(patient,doctor,day,time,status,pid) VALUES(?,?,?,'','Completed',?)",
            )
            .run(patient.name, user.id, day, pid).lastInsertRowid,
        );
      } else
        check(
          v?.doctor === user.id &&
            ["Completed", "In consultation"].includes(String(v?.status)),
          "Select your active or completed visit.",
        );
      check(Object.values(data).every(Boolean), "Complete all fields.");
    }
    if (kind === "Correction") {
      check(
        db
          .prepare("SELECT id FROM entries WHERE id=? AND actor=? AND pid=?")
          .get(Number(c.original), user.id, pid) &&
          data.Reason &&
          data.Correction,
        "Select your original entry and provide a reason.",
      );
      data.Original = String(c.original);
    }
    if (kind === "Document" && c.file) {
      check(
        typeof c.file === "string" &&
          /^data:(image\/(png|jpeg)|application\/pdf);base64,[a-zA-Z0-9+/=]+$/.test(
            c.file,
          ) &&
          c.file.length < 7100000,
        "Use a PDF, JPEG or PNG up to 5 MB.",
      );
      data.file = c.file;
    }
    check(Object.values(data).some(Boolean), "Enter at least one value.");
    const saved = add(kind, data);
    if (kind === "Prescription") {
      [c, ...extra].forEach((item, i) =>
        prescribe(
          db,
          Number(saved.lastInsertRowid),
          pid,
          item,
          user,
          fields(forms.Prescription, item),
          i + 1,
        ),
      );
    }
    if (c.bill) {
      const category =
        kind === "Certificate"
          ? data.Type
          : kind === "Consultation" && c.service === "Follow-up consultation"
            ? c.service
            : clinicalService[kind];
      check(category, "This entry cannot be billed.");
      serviceCharge(
        db,
        user,
        pid,
        Number(saved.lastInsertRowid),
        category,
        c.amount,
      );
    }
    return Number(saved.lastInsertRowid);
  }
}
