import type { DatabaseSync } from "node:sqlite";
import {
  defaultBranding,
  documentTypes,
  emptyCredentials,
  type Branding,
  type User,
  type Command,
  type PrintView,
  type PrintData,
  type DocumentType,
} from "./shared";
import { check } from "./validation";
export const printTables = ["letterheads", "printed_documents"];
export function installPrinting(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS letterheads(id INTEGER PRIMARY KEY,config TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS printed_documents(source TEXT,pid INTEGER REFERENCES patients,id INTEGER,version INTEGER REFERENCES letterheads,content TEXT NOT NULL,PRIMARY KEY(source,pid,id));`);
}
export function getBrand(
  db: DatabaseSync,
  clinic: string,
  version?: number,
): Branding {
  const b = version
    ? db.prepare("SELECT config FROM letterheads WHERE id=?").get(version)
    : db
        .prepare("SELECT config FROM letterheads ORDER BY id DESC LIMIT 1")
        .get();
  check(b || !version, "Missing document settings.");
  return b ? JSON.parse(String(b.config)) : defaultBranding(clinic);
}
function text(v: unknown, max = 120) {
  check(
    typeof v === "string" && v.length <= max,
    "Check the length of your document settings.",
  );
  return v.trim();
}
export function saveBrand(db: DatabaseSync, c: Command, user: User) {
  check(user.roles.includes("Super Admin"), "Access denied.");
  const input = c.branding as Branding;
  check(input?.templates && input.doctors, "Missing document settings.");
  const brand = defaultBranding(text(input.name));
  check(brand.name, "Enter the clinic name.");
  for (const k of [
    "registered",
    "address",
    "contact",
    "website",
    "email",
    "header",
    "footer",
  ] as const)
    brand[k] = text(input[k], 240);
  for (const k of ["logo", "stamp"] as const) {
    const data = text(input[k], 700000);
    check(
      !data ||
        /^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/.test(data),
      "Choose a valid clinic image.",
    );
    brand[k] = data;
  }
  check(
    ["Left", "Center", "Right"].includes(input.position) &&
      ["Small", "Medium", "Large"].includes(input.size),
    "Invalid logo layout.",
  );
  brand.position = input.position;
  brand.size = input.size;
  for (const type of documentTypes) {
    const t = input.templates[type];
    check(
      t && ["A4", "A5", "80 mm", "58 mm"].includes(t.paper),
      "Choose a paper size.",
    );
    brand.templates[type] = {
      logo: t.logo === true,
      stamp: t.stamp === true,
      stampSide: t.stampSide === "Right" ? "Right" : "Left",
      watermark: t.watermark === true,
      paper: t.paper,
    };
  }
  for (const [id, d] of Object.entries(input.doctors)) {
    const staff = db
      .prepare("SELECT roles FROM users WHERE id=?")
      .get(Number(id));
    check(
      staff &&
        String(Number(id)) === id &&
        JSON.parse(String(staff.roles)).includes("Doctor") &&
        d,
      "Choose a doctor.",
    );
    brand.doctors[id] = {
      qualification: text(d.qualification),
      specialty: text(d.specialty),
      prc: text(d.prc, 50),
      ptr: text(d.ptr, 50),
    };
  }
  db.prepare("INSERT INTO letterheads(config) VALUES(?)").run(
    JSON.stringify(brand),
  );
}
export function printView(
  db: DatabaseSync,
  c: Command,
  user: User,
  clinic: string,
): PrintView {
  const pid = Number(c.pid),
    source = String(c.source);
  check(
    Number.isSafeInteger(pid) &&
      ["receipt", "statement", "entry"].includes(source),
    "Select a document.",
  );
  const clinical = source === "entry";
  const allowed = clinical
    ? ["Doctor", "Nurse"]
    : ["Doctor", "Secretary", "Cashier", "Admin", "Super Admin"];
  check(
    user.roles.some((r) => allowed.includes(r)),
    "Access denied.",
  );
  const p = db.prepare("SELECT name,dob FROM patients WHERE id=?").get(pid);
  check(p, "Select a patient.");
  const id =
    source === "statement"
      ? Number(
          db.prepare("SELECT max(id) AS n FROM ledger WHERE pid=?").get(pid)
            ?.n || 0,
        )
      : Number(c.id);
  check(
    Number.isSafeInteger(id) && id > 0,
    "There are no transactions to print.",
  );
  const saved = db
    .prepare(
      "SELECT version,content FROM printed_documents WHERE source=? AND pid=? AND id=?",
    )
    .get(source, pid, id);
  let version = Number(
    saved?.version ||
      db.prepare("SELECT max(id) AS n FROM letterheads").get()?.n ||
      0,
  );
  const brand = getBrand(db, clinic, version);
  let doc: PrintData;
  if (saved) doc = JSON.parse(String(saved.content));
  else if (clinical) {
    const entry = db
      .prepare(
        "SELECT e.*,u.name,u.roles FROM entries e JOIN users u ON u.id=e.actor WHERE e.id=? AND e.pid=?",
      )
      .get(id, pid);
    check(entry, "Select a saved chart entry.");
    const kind = String(entry.kind);
    const type: DocumentType =
      kind === "Prescription" || kind === "Certificate" || kind === "Referral"
        ? kind
        : "Clinical note";
    const data = JSON.parse(String(entry.data));
    delete data.file;
    const credentials = JSON.parse(String(entry.roles)).includes("Doctor")
      ? brand.doctors[String(entry.actor)] || emptyCredentials
      : undefined;
    doc = {
      id,
      pid,
      patient: String(p.name),
      dob: String(p.dob),
      type,
      at: String(entry.at),
      author: String(entry.name),
      credentials,
      visit: Number(entry.visit),
      data: type === "Clinical note" ? { Entry: kind, ...data } : data,
    };
  } else {
    const payment = source === "receipt";
    const rows = db
      .prepare(
        "SELECT l.id,l.description,l.at,l.amount,u.name FROM ledger l JOIN users u ON u.id=l.actor WHERE l.pid=? AND l.id<=? ORDER BY l.id",
      )
      .all(pid, id);
    const last = rows.at(-1);
    check(
      last && (!payment || (Number(last.amount) < 0 && Number(last.id) === id)),
      "Choose a payment.",
    );
    doc = {
      id,
      pid,
      patient: String(p.name),
      type: payment ? "Payment receipt" : "Statement",
      at: payment ? String(last.at) : new Date().toISOString(),
      author: payment ? String(last.name) : user.name,
      balance: rows.reduce((n, x) => n + Number(x.amount), 0),
      lines: (payment ? [last] : rows).map((x) => ({
        description: String(x.description),
        amount: Number(x.amount),
        at: String(x.at),
      })),
    };
  }
  if (!saved && c.action === "printDocument") {
    if (!version)
      version = Number(
        db
          .prepare("INSERT INTO letterheads(config) VALUES(?)")
          .run(JSON.stringify(brand)).lastInsertRowid,
      );
    db.prepare(
      "INSERT INTO printed_documents(source,pid,id,version,content) VALUES(?,?,?,?,?)",
    ).run(source, pid, id, version, JSON.stringify(doc));
  }
  return {
    doc,
    brand: { ...brand, doctors: {} },
    reprint: !!saved,
    request: { action: "printDocument", pid, id, source },
  };
}
