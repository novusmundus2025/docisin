import { installPrinting, getBrand, saveBrand, printView } from "./printing";
import { rangeReport } from "./business";
import { auditPage } from "./audit";
import { saveBackup, loadBackup } from "./backup";
import { DatabaseSync } from "node:sqlite";
import { credentials, hash, timingSafeEqual, prefix } from "./passwords";
import { existsSync, writeFileSync } from "node:fs";
import { roles, User, Visit, State, Result, Command } from "./shared";

const lockDuration = 90 * 60 * 1000;
import { Records, InputError, check, readName, quick } from "./records";
function field(value: unknown, max = 90) {
  check(
    typeof value === "string" && value.trim() && value.length <= max,
    "Check the required fields.",
  );
  return value.trim();
}
function password(value: unknown) {
  check(
    typeof value === "string" &&
      value.length <= 256 &&
      value.trim().length >= 12,
    "Use at least 12 characters for the password.",
  );
  return value;
}
function username(value: unknown) {
  const u = field(value, 40).toLowerCase();
  check(
    /^[a-z0-9._-]{3,40}$/.test(u),
    "Use 3–40 letters, digits, dots, underscores or hyphens for the username.",
  );
  return u;
}
const publicFields = "id,name,first_name,family_name,username,roles";
function profile(row: any): User {
  return {
    id: row.id,
    name: row.name,
    firstName: row.first_name ?? "",
    familyName: row.family_name ?? "",
    username: row.username,
    roles: JSON.parse(row.roles),
  };
}
export class Clinic {
  private db: DatabaseSync;
  private records: Records;
  private authSalt?: string;
  private current?: User;
  sessionUser() {
    if (Date.now() - this.last >= 300000) this.logout();
    if (this.current) {
      const row = this.db
        .prepare(
          "SELECT * FROM users WHERE id=? AND id NOT IN (SELECT id FROM suspended)",
        )
        .get(this.current.id);
      if (!row || row.salt !== this.authSalt) this.logout();
      else this.current = profile(row);
    }
    return this.changing ? undefined : this.current;
  }
  snapshot() {
    this.sessionUser();
    return this.state();
  }
  emergencyKey() {
    const user = this.sessionUser();
    if (!user) return;
    const scope = JSON.stringify([user.id, user.roles.slice().sort()]);
    this.db.exec(
      "CREATE TABLE IF NOT EXISTS emergency_keys(scope TEXT PRIMARY KEY,secret TEXT NOT NULL)",
    );
    const get = this.db.prepare(
      "SELECT secret FROM emergency_keys WHERE scope=?",
    );
    const row = get.get(scope);
    if (row) return String(row.secret);
    this.db
      .prepare(
        "INSERT OR IGNORE INTO emergency_keys VALUES(?,lower(hex(randomblob(32))))",
      )
      .run(scope);
    return String(get.get(scope)!.secret);
  }
  logSharing(event: string) {
    check(this.sessionUser()?.roles.includes("Super Admin"), "Access denied.");
    this.db
      .prepare("INSERT INTO audit(actor,action) VALUES(?,?)")
      .run(this.current!.id, event);
  }
  private changing = false;
  private last = 0;
  private clinic = "";
  private marker: string;
  constructor(
    file: string,
    private selectFile?: (restore: boolean) => string | undefined,
  ) {
    this.marker = file + ".configured";
    const configured = existsSync(this.marker);
    if (configured && !existsSync(file)) throw Error("Missing database");
    this.db = new DatabaseSync(file);
    this.db.exec(`PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS clinic(id INTEGER PRIMARY KEY CHECK(id=1),name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT,username TEXT UNIQUE,roles TEXT,salt TEXT,digest BLOB,temporary INTEGER);
CREATE TABLE IF NOT EXISTS visits(id INTEGER PRIMARY KEY,patient TEXT,doctor INTEGER REFERENCES users(id),day TEXT,time TEXT,status TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS bookings ON visits(doctor,day,time) WHERE time!='';
CREATE TABLE IF NOT EXISTS suspended(id INTEGER PRIMARY KEY REFERENCES users);
CREATE TABLE IF NOT EXISTS audit(at TEXT DEFAULT CURRENT_TIMESTAMP,actor INTEGER,action TEXT);
CREATE INDEX IF NOT EXISTS audit_time ON audit(at);
CREATE TABLE IF NOT EXISTS quick_logins(uid INTEGER REFERENCES users(id) ON DELETE CASCADE,device TEXT,salt TEXT,digest BLOB,PRIMARY KEY(uid,device));
CREATE TABLE IF NOT EXISTS login_limits(id INTEGER PRIMARY KEY REFERENCES users(id), failures INTEGER NOT NULL, until INTEGER NOT NULL);`);
    this.records = new Records(this.db);
    installPrinting(this.db);
    this.clinic = String(
      this.db.prepare("SELECT name FROM clinic").get()?.name ?? "",
    );
    if (configured && !this.clinic) throw Error("Incomplete clinic data");
  }
  close() {
    this.db.close();
  }
  private has(role: string) {
    return this.current?.roles.includes(role);
  }
  private canSchedule() {
    return ["Super Admin", "Admin", "Secretary", "Nurse", "Doctor"].some((r) =>
      this.has(r),
    );
  }
  private state(): State {
    const state: State = {
      clinic: this.clinic,
      user: this.current,
      change: this.changing,
    };
    if (!this.current || this.changing) return state;
    const users = this.db
      .prepare("SELECT " + publicFields + " FROM users ORDER BY name")
      .all()
      .map(profile);
    const suspended = new Set(
      this.db
        .prepare("SELECT id FROM suspended")
        .all()
        .map((r) => r.id),
    );
    if (this.has("Super Admin"))
      state.staff = users.map((u) => ({ ...u, disabled: suspended.has(u.id) }));
    if (this.canSchedule()) {
      state.doctors = users.filter(
        (u) => !suspended.has(u.id) && u.roles.includes("Doctor"),
      );
      state.visits = this.db
        .prepare(
          "SELECT v.id,v.pid,v.patient,u.name as doctor,v.doctor as doctorId,v.day,COALESCE(c.original,v.time) time,v.status FROM visits v LEFT JOIN cancellations c ON c.visit=v.id JOIN users u ON u.id=v.doctor ORDER BY v.day,v.time,v.id",
        )
        .all() as unknown as Visit[];
    }
    if (state.staff) state.branding = getBrand(this.db, this.clinic);
    this.records.state(state);
    return state;
  }
  private logout() {
    this.records.selected = undefined;
    this.current = undefined;
    this.authSalt = undefined;
    this.changing = false;
  }
  run(c: Command): Result {
    this.sessionUser();
    this.last = Date.now();
    try {
      if (c.action === "auditPage") {
        check(!this.changing && this.has("Super Admin"), "Access denied.");
        return {
          state: {
            clinic: this.clinic,
            user: this.current,
            audit: auditPage(this.db, c),
          },
        };
      }
      this.db.exec("BEGIN IMMEDIATE");
      const reporting = c.action === "report" || c.action === "exportReport";
      let report, document;
      if (["branding", "previewDocument", "printDocument"].includes(c.action)) {
        check(this.current && !this.changing, "Please sign in again.");
        if (c.action === "branding") saveBrand(this.db, c, this.current);
        else document = printView(this.db, c, this.current, this.clinic);
      } else if (reporting) {
        check(this.current && !this.changing, "Please sign in again.");
        report = rangeReport(this.db, c, this.current);
      } else if (c.action === "testPrint") {
        check(!this.changing && this.has("Super Admin"), "Access denied.");
      } else {
        const id = this.apply(c);
        if (
          c.action === "entry" &&
          c.preview === true &&
          typeof id === "number" &&
          this.current
        ) {
          document = printView(
            this.db,
            { action: "previewDocument", source: "entry", id, pid: c.pid },
            this.current,
            this.clinic,
          );
        }
      }
      if (!["state", "logout", "activity"].includes(c.action))
        this.db
          .prepare("INSERT INTO audit(actor,action) VALUES (?,?)")
          .run(
            this.current?.id ?? null,
            c.action +
              (document
                ? " " +
                  document.doc.type +
                  " #" +
                  document.doc.id +
                  (document.reprint ? " reprint" : "")
                : "") +
              (report ? " " + report.from + " to " + report.to : "") +
              (["entry", "stock", "outgoing", "ledger", "dispense"].includes(
                c.action,
              ) &&
              typeof c.kind === "string" &&
              /^[A-Za-z -]{1,30}$/.test(c.kind)
                ? " " + c.kind + (c.draft ? " draft" : "")
                : "") +
              (Number(c.id) ? " target " + Number(c.id) : "") +
              (Number(c.pid) ? " #" + Number(c.pid) : "") +
              (Number(c.visit) ? " visit " + Number(c.visit) : ""),
          );
      this.db.exec("COMMIT");
      return { state: { ...this.state(), report, printView: document } };
    } catch (e) {
      if (this.db.isTransaction) this.db.exec("ROLLBACK");
      if (!(e instanceof InputError)) {
        this.logout();
        this.clinic = String(
          this.db.prepare("SELECT name FROM clinic").get()?.name ?? "",
        );
      }
      return {
        state: this.state(),
        error:
          e instanceof InputError
            ? e.message
            : "Could not save the change. Check local storage.",
      };
    }
  }
  activity() {
    this.sessionUser();
    if (this.current) this.last = Date.now();
    return !!this.current;
  }
  private apply(c: Command) {
    if (c.action === "state" || c.action === "activity") return;
    if (c.action === "backup" || c.action === "restore") {
      const restore = c.action === "restore";
      check(
        restore ? !this.clinic : !this.changing && this.has("Super Admin"),
        "Access denied.",
      );
      const secret = password(c.password);
      const path = this.selectFile?.(restore);
      check(path, "No file selected.");
      try {
        if (restore) {
          loadBackup(this.db, path, secret);
          writeFileSync(this.marker, "1");
          this.clinic = String(
            this.db.prepare("SELECT name FROM clinic").get()!.name,
          );
        } else saveBackup(this.db, path, secret);
      } catch {
        throw new InputError(
          restore
            ? "Could not restore. Check the backup and passphrase."
            : "Backup failed. Choose a new file name on a writable drive.",
        );
      }
      return;
    }
    if (c.action === "logout") return this.logout();
    if (c.action === "setup" || c.action === "staff") {
      const setup = c.action === "setup";
      check(
        setup
          ? !this.clinic && !this.db.prepare("SELECT id FROM users").get()
          : this.has("Super Admin") && !this.changing,
        "Access denied.",
      );
      const id = username(c.username);
      const selected = setup
        ? ["Super Admin", ...(c.doctor ? ["Doctor"] : [])]
        : c.roles;
      check(
        Array.isArray(selected) &&
          selected.length &&
          (setup || selected.every((r) => roles.includes(r))),
        "Choose a staff role.",
      );
      check(
        !this.db.prepare("SELECT id FROM users WHERE username=?").get(id),
        "Username already in use.",
      );
      const clinic = setup ? field(c.clinic) : this.clinic;
      this.db
        .prepare(
          "INSERT INTO users(name,first_name,family_name,username,roles,salt,digest,temporary) VALUES(?,?,?,?,?,?,?,?)",
        )
        .run(
          ...readName(c),
          id,
          JSON.stringify(selected),
          ...credentials(password(c.password)),
          Number(!setup),
        );
      if (setup) {
        this.db.prepare("INSERT INTO clinic VALUES(1,?)").run(clinic);
        writeFileSync(this.marker, "1");
        this.clinic = clinic;
      }
      return;
    }
    if (c.action === "login") {
      this.logout();
      const row = this.db
        .prepare(
          "SELECT users.*, failures, until FROM users LEFT JOIN login_limits USING(id) WHERE username=?",
        )
        .get(username(c.username));
      check(
        !row ||
          !this.db.prepare("SELECT id FROM suspended WHERE id=?").get(row.id),
        "Account unavailable. Contact the clinic administrator.",
      );
      const now = Date.now();
      const until = Number(row?.until ?? 0);
      const locked = (end: number) =>
        "Account locked. Try again after " +
        new Date(end).toLocaleString() +
        ".";
      check(until <= now, locked(until));
      const pin = c.pinProof !== undefined;
      if (pin || c.setProof !== undefined) {
        check(
          typeof c.quickId === "string" &&
            /^[a-f0-9-]{36}$/.test(c.quickId) &&
            typeof (pin ? c.pinProof : c.setProof) === "string" &&
            /^[a-f0-9]{64}$/.test(String(pin ? c.pinProof : c.setProof)),
          "Invalid quick login.",
        );
      }
      const account = pin
        ? this.db
            .prepare(
              "SELECT salt,digest FROM quick_logins WHERE uid=? AND device=?",
            )
            .get(row?.id ?? null, String(c.quickId))
        : row;
      const key = hash(
        String(pin ? c.pinProof : c.password).slice(0, 257),
        String(account?.salt ?? prefix + "00000000000000000000000000000000"),
      );
      if (
        !row ||
        !account ||
        (pin && row.temporary) ||
        !timingSafeEqual(key, account.digest as Uint8Array)
      ) {
        const failed = until > 0 ? 1 : Number(row?.failures ?? 0) + 1;
        const end = failed >= 5 ? now + lockDuration : 0;
        if (row)
          this.db
            .prepare("INSERT OR REPLACE INTO login_limits VALUES(?,?,?)")
            .run(row.id, failed, end);
        this.db
          .prepare("INSERT INTO audit(actor,action) VALUES (?,?)")
          .run(row?.id ?? null, end ? "account_locked" : "login_failed");
        this.db.exec("COMMIT");
        throw new InputError(
          end
            ? locked(end)
            : pin
              ? "Incorrect PIN or unrecognized device. Use your password to reset."
              : "Incorrect username or password.",
        );
      }
      this.db.prepare("DELETE FROM login_limits WHERE id=?").run(row.id);
      if (!pin && !row.temporary) {
        if (c.clearPins === true)
          this.db.prepare("DELETE FROM quick_logins WHERE uid=?").run(row.id);
        else if (c.setProof !== undefined)
          this.db
            .prepare("INSERT OR REPLACE INTO quick_logins VALUES(?,?,?,?)")
            .run(row.id, String(c.quickId), ...credentials(String(c.setProof)));
      }
      if (!pin && !String(row.salt).startsWith(prefix)) {
        this.db
          .prepare("UPDATE users SET salt=?,digest=? WHERE id=?")
          .run(...credentials(String(c.password)), row.id);
      }
      this.current = profile(row);
      this.authSalt = String(
        this.db
          .prepare("SELECT salt FROM users WHERE id=?")
          .get(this.current.id)!.salt,
      );
      this.changing = !!row.temporary;
      return;
    }
    check(this.current, "Please sign in again.");
    if (this.changing && c.action === "change") {
      const p = password(c.password);
      const old = this.db
        .prepare("SELECT salt,digest FROM users WHERE id=?")
        .get(this.current.id)!;
      check(
        !timingSafeEqual(hash(p, String(old.salt)), old.digest as Uint8Array),
        "Choose a different password.",
      );
      this.db
        .prepare("UPDATE users SET salt=?,digest=?,temporary=0 WHERE id=?")
        .run(...credentials(p), this.current.id);
      this.authSalt = String(
        this.db
          .prepare("SELECT salt FROM users WHERE id=?")
          .get(this.current.id)!.salt,
      );
      this.changing = false;
      return;
    }
    check(!this.changing, "Change your temporary password first.");
    if (c.action === "suspend" || c.action === "enable") {
      const id = Number(c.id);
      check(
        this.has("Super Admin") &&
          id !== this.current.id &&
          this.db.prepare("SELECT id FROM users WHERE id=?").get(id),
        "Access denied.",
      );
      if (c.action === "suspend") {
        check(
          !this.db
            .prepare(
              "SELECT id FROM visits WHERE doctor=? AND status IN ('Booked','Waiting','In consultation')",
            )
            .get(id) &&
            !this.db
              .prepare(
                "SELECT id FROM tasks WHERE owner=? AND status!='Closed'",
              )
              .get(id),
          "Resolve the doctor's open visits and tasks first.",
        );
        this.db.prepare("INSERT OR IGNORE INTO suspended VALUES(?)").run(id);
      } else this.db.prepare("DELETE FROM suspended WHERE id=?").run(id);
      return;
    }
    if (c.action === "renameStaff") {
      check(this.has("Super Admin"), "Access denied.");
      const id = Number(c.id);
      const [name, firstName, familyName] = readName(c);
      check(
        this.db
          .prepare(
            "UPDATE users SET name=?,first_name=?,family_name=? WHERE id=?",
          )
          .run(name, firstName, familyName, id).changes,
        "Staff account not found.",
      );
      if (id === this.current.id)
        this.current = { ...this.current, name, firstName, familyName };
      return;
    }
    if (c.action === "reset") {
      check(
        this.has("Super Admin") && Number(c.id) !== this.current.id,
        "Access denied.",
      );
      this.db
        .prepare("UPDATE users SET salt=?,digest=?,temporary=1 WHERE id=?")
        .run(...credentials(password(c.password)), Number(c.id));
      this.db.prepare("DELETE FROM quick_logins WHERE uid=?").run(Number(c.id));
      return;
    }
    if (!["visit", "advance"].includes(c.action))
      return this.records.apply(c, this.current);
    check(!this.changing && this.canSchedule(), "Access denied.");
    if (c.action === "visit") {
      const day = field(c.day, 10),
        time = c.time === "" ? "" : field(c.time, 5);
      check(
        /^\d{4}-\d\d-\d\d$/.test(day) &&
          !isNaN(Date.parse(day)) &&
          new Date(day).toISOString().startsWith(day),
        "Choose a valid date.",
      );
      check(
        !time || /^([01]\d|2[0-3]):[0-5]\d$/.test(time),
        "Choose a valid time.",
      );
      const doctor = Number(c.doctor);
      check(
        this.state().doctors?.some((u) => u.id === doctor),
        "Select a doctor.",
      );
      check(
        !time ||
          !this.db
            .prepare(
              "SELECT id FROM visits WHERE doctor=? AND day=? AND time=? AND id<>?",
            )
            .get(doctor, day, time, Number(c.reschedule || 0)),
        "This doctor already has a booking at that time.",
      );
      const pid = c.pid ? Number(c.pid) : quick(this.db, c);
      const patient = this.db
        .prepare("SELECT name FROM patients WHERE id=?")
        .get(pid);
      check(patient, "Select an existing patient.");
      if (c.reschedule) {
        check(
          time &&
            this.db
              .prepare(
                "UPDATE visits SET day=?,time=?,doctor=? WHERE pid=? AND id=? AND status='Booked'",
              )
              .run(day, time, doctor, pid, Number(c.reschedule)).changes,
          "Only a booked visit can be rescheduled.",
        );
        return;
      }
      const result = this.db
        .prepare(
          "INSERT INTO visits(patient,doctor,day,time,status,pid) VALUES(?,?,?,?,?,?)",
        )
        .run(patient.name, doctor, day, time, time ? "Booked" : "Waiting", pid);
      if (c.task)
        check(
          time &&
            this.db
              .prepare(
                "UPDATE tasks SET booking=?,status='Booked' WHERE id=? AND pid=? AND kind='Follow-up' AND status='Open'",
              )
              .run(result.lastInsertRowid, Number(c.task), pid).changes,
          "Check the follow-up request.",
        );
      return;
    }
    if (c.action === "advance") {
      const r = this.db
        .prepare("SELECT * FROM visits WHERE id=?")
        .get(Number(c.id));
      check(
        r &&
          r.status === c.status &&
          ["Booked", "Waiting", "In consultation"].includes(String(r.status)),
        "Visit has changed.",
      );
      check(
        !this.db.prepare("SELECT visit FROM drafts WHERE visit=?").get(r.id),
        "Sign the saved consultation first.",
      );
      if (r.status !== "Booked")
        check(
          this.has("Doctor") && r.doctor === this.current.id,
          "Only the assigned doctor can progress this visit.",
        );
      this.db
        .prepare("UPDATE visits SET status=? WHERE id=?")
        .run(
          r.status === "Booked"
            ? "Waiting"
            : r.status === "Waiting"
              ? "In consultation"
              : "Completed",
          Number(c.id),
        );
      return;
    }
    throw new InputError("Unknown operation.");
  }
}
