import { allocate, eligibleLots, pickKey } from "./expiry";
import type { DatabaseSync } from "node:sqlite";
import {
  serviceTypes,
  certificateTypes,
  clinicalService,
  type Business,
  type Command,
  type User,
  type RangeReport,
  type Lot,
} from "./shared";
import { check, date, val } from "./validation";

export const businessTables = [
  "preferences",
  "bill_details",
  "lots",
  "movements",
  "outgoings",
];
export function migrateBusiness(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS preferences(id INTEGER PRIMARY KEY CHECK(id=1),settings TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS bill_details(charge INTEGER PRIMARY KEY REFERENCES ledger,category TEXT NOT NULL,entryId INTEGER UNIQUE REFERENCES entries);
CREATE TABLE IF NOT EXISTS lots(id INTEGER PRIMARY KEY,name TEXT,unit TEXT,remaining INTEGER CHECK(remaining>=0),cost INTEGER,price INTEGER,expiry TEXT,batch TEXT);
CREATE TABLE IF NOT EXISTS movements(id INTEGER PRIMARY KEY,lot INTEGER REFERENCES lots,kind TEXT,qty INTEGER,actor INTEGER REFERENCES users,pid INTEGER REFERENCES patients,charge INTEGER REFERENCES ledger,at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS outgoings(id INTEGER PRIMARY KEY,day TEXT,kind TEXT,amount INTEGER,description TEXT,staff INTEGER REFERENCES users,actor INTEGER REFERENCES users);
CREATE INDEX IF NOT EXISTS entry_dates ON entries(at);
CREATE INDEX IF NOT EXISTS ledger_dates ON ledger(at);
CREATE INDEX IF NOT EXISTS movement_dates ON movements(at);
CREATE INDEX IF NOT EXISTS outgoing_dates ON outgoings(day);`);
}
function cents(value: unknown, free = false) {
  check(
    /^\d{1,8}(\.\d{1,2})?$/.test(String(value)) && (free || Number(value) > 0),
    "Enter a valid peso amount.",
  );
  return Math.round(Number(value) * 100);
}
function dayOf(d: Date) {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}
function settings(db: DatabaseSync): Business {
  const saved = db.prepare("SELECT settings FROM preferences WHERE id=1").get();
  return saved
    ? JSON.parse(String(saved.settings))
    : { fees: {}, inventory: false, sales: false };
}
export function businessState(db: DatabaseSync, user: User) {
  const config = settings(db);
  if (
    config.inventory &&
    user.roles.some((r) => ["Super Admin", "Doctor"].includes(r))
  )
    config.lots = db
      .prepare("SELECT * FROM lots ORDER BY name,expiry,id")
      .all() as unknown as Lot[];
  return config;
}
export function serviceCharge(
  db: DatabaseSync,
  user: User,
  pid: number,
  entryId: number,
  category: string,
  value: unknown,
) {
  const row = db
    .prepare("SELECT kind,data FROM entries WHERE id=? AND pid=? AND actor=?")
    .get(entryId, pid, user.id);
  check(
    row && user.roles.includes("Doctor"),
    "Choose your own clinical entry.",
  );
  const kind = String(row.kind);
  const expected =
    kind === "Certificate"
      ? JSON.parse(String(row.data)).Type || "Medical certificate"
      : clinicalService[kind];
  check(
    expected &&
      (expected === category ||
        (kind === "Consultation" && category === "Follow-up consultation")),
    "Service does not match the selected entry.",
  );
  check(
    !db.prepare("SELECT charge FROM bill_details WHERE entryId=?").get(entryId),
    "This entry has already been charged.",
  );
  const amount = cents(value);
  const charge = db
    .prepare("INSERT INTO ledger(pid,amount,description,actor) VALUES(?,?,?,?)")
    .run(pid, amount, category, user.id).lastInsertRowid;
  db.prepare("INSERT INTO bill_details VALUES(?,?,?)").run(
    charge,
    category,
    entryId,
  );
}
export function manage(db: DatabaseSync, c: Command, user: User) {
  const owner = user.roles.includes("Super Admin");
  if (c.action === "pricing") {
    check(owner, "Access denied.");
    const fees: Business["fees"] = {};
    for (const name of serviceTypes)
      fees[name] = c[name] ? cents(c[name], true) : 0;
    const inventory = !!c.inventory,
      sales = inventory && !!c.sales;
    db.prepare("INSERT OR REPLACE INTO preferences VALUES(1,?)").run(
      JSON.stringify({ fees, inventory, sales }),
    );
    return;
  }
  if (c.action === "outgoing") {
    check(owner, "Access denied.");
    const day = date(c.day);
    check(day <= dayOf(new Date()), "Choose the date paid, not a future date.");
    const salary = c.kind === "Salary";
    const staff = salary ? Number(c.employee) : null;
    if (salary)
      check(
        db.prepare("SELECT id FROM users WHERE id=?").get(staff),
        "Choose a staff member.",
      );
    db.prepare(
      "INSERT INTO outgoings(day,kind,amount,description,staff,actor) VALUES(?,?,?,?,?,?)",
    ).run(
      day,
      salary ? "Salary" : "Expense",
      cents(c.amount),
      val(c.description, 150),
      staff,
      user.id,
    );
    return;
  }
  const { inventory, sales } = settings(db);
  check(
    inventory && (owner || user.roles.includes("Doctor")),
    "Inventory is unavailable.",
  );
  const qty = Number(c.qty);
  check(
    Number.isInteger(qty) && qty > 0 && qty <= 1000000,
    "Enter a whole quantity between 1 and 1,000,000.",
  );
  let lotId = Number(c.lot);
  if (c.kind === "Receive") {
    check(owner, "Only the Super Admin can receive stock.");
    const cost = cents(c.cost, true),
      price = cents(c.price || "0", true);
    check(
      Number.isSafeInteger(qty * Math.max(cost, price)),
      "This stock value is too large.",
    );
    lotId = Number(
      db
        .prepare(
          "INSERT INTO lots(name,unit,remaining,cost,price,expiry,batch) VALUES(?,?,?,?,?,?,?)",
        )
        .run(
          val(c.product, 90),
          val(c.unit, 30),
          qty,
          cost,
          price,
          c.expiry ? date(c.expiry) : "",
          c.batch ? val(c.batch, 50) : "",
        ).lastInsertRowid,
    );
    db.prepare(
      "INSERT INTO movements(lot,kind,qty,actor) VALUES(?,'Receive',?,?)",
    ).run(lotId, qty, user.id);
    return;
  }
  const kind = String(c.kind);
  check(
    ["Sale", "Free issue", "Clinic use", "Discard"].includes(kind),
    "Choose a valid movement.",
  );
  const lot = db
    .prepare("SELECT * FROM lots WHERE id=?")
    .get(lotId) as unknown as Lot | undefined;
  check(
    lot && lot.remaining > 0,
    "Stock changed. Reopen the item and check the available lots.",
  );
  const today = dayOf(new Date());
  check(
    kind === "Discard" || !lot.expiry || lot.expiry >= today,
    "This lot has expired.",
  );
  const matching = db
    .prepare("SELECT * FROM lots WHERE name=? AND unit=? AND remaining>0")
    .all(lot.name, lot.unit) as unknown as Lot[];
  const picks = allocate(eligibleLots(matching, lot, kind, today), qty);
  check(picks.length, "Insufficient eligible stock. Check the available lots.");
  // Older clients can only confirm the single lot shown on their screen.
  check(
    c.picks === undefined
      ? picks.length === 1 && picks[0].lot.id === lotId
      : c.picks === pickKey(picks),
    "The batch selection changed. Reopen the item and review the earliest available lots.",
  );
  const pid = kind === "Free issue" || kind === "Sale" ? Number(c.pid) : null;
  if (pid !== null)
    check(
      db.prepare("SELECT id FROM patients WHERE id=?").get(pid),
      "Choose a registered patient.",
    );
  let charge = null;
  if (kind === "Sale") {
    check(
      sales && Number(lot.price) > 0,
      "Enable medicine sales and use a lot with a selling price.",
    );
    const total = picks.reduce((sum, p) => sum + p.qty * p.lot.price, 0);
    check(Number.isSafeInteger(total), "This sale value is too large.");
    charge = db
      .prepare(
        "INSERT INTO ledger(pid,amount,description,actor) VALUES(?,?,?,?)",
      )
      .run(pid, total, String(lot.name) + " × " + qty, user.id).lastInsertRowid;
    db.prepare(
      "INSERT INTO bill_details(charge,category) VALUES(?,'Medicine sale')",
    ).run(charge);
  }
  const deduct = db.prepare("UPDATE lots SET remaining=remaining-? WHERE id=?");
  const movement = db.prepare(
    "INSERT INTO movements(lot,kind,qty,actor,pid,charge) VALUES(?,?,?,?,?,?)",
  );
  for (const pick of picks) {
    deduct.run(pick.qty, pick.lot.id);
    movement.run(pick.lot.id, kind, pick.qty, user.id, pid, charge);
  }
}

export function rangeReport(
  db: DatabaseSync,
  c: Command,
  user: User,
): RangeReport {
  const owner = user.roles.includes("Super Admin");
  check(owner || user.roles.includes("Doctor"), "Access denied.");
  const from = date(c.from),
    to = date(c.to);
  check(from <= to, "Start date must be on or before end date.");
  const start = new Date(from + "T00:00:00"),
    end = new Date(to + "T00:00:00");
  end.setDate(end.getDate() + 1);
  const bounds = [start, end].map((d) =>
    d.toISOString().slice(0, 19).replace("T", " "),
  );
  const report: RangeReport = {
    from,
    to,
    generated: new Date().toISOString(),
    rows: [],
    billed: 0,
    received: 0,
  };
  const add = (
    group: string,
    label: string,
    count: number,
    amount: number | null = null,
  ) => report.rows.push({ group, label, count, amount });
  for (const row of db
    .prepare(
      "SELECT status,count(*) n FROM visits WHERE day BETWEEN ? AND ? GROUP BY status ORDER BY status",
    )
    .all(from, to))
    add("Visits", String(row.status), Number(row.n));
  const activity = db
    .prepare(
      `SELECT CASE WHEN kind='Certificate' THEN coalesce(json_extract(data,'$.Type'),'Medical certificate') ELSE kind END label,count(*) n FROM entries WHERE at>=? AND at<? AND kind IN ('Consultation','Prescription','Certificate','Referral','Lab result') GROUP BY label`,
    )
    .all(...bounds);
  for (const kind of [
    "Consultation",
    "Prescription",
    ...certificateTypes,
    "Referral",
    "Lab result",
  ])
    add(
      "Clinical activity",
      kind,
      Number(activity.find((a) => a.label === kind)?.n ?? 0),
    );
  for (const row of db
    .prepare(
      `SELECT CASE WHEN l.amount<0 THEN 'Payment' ELSE coalesce(d.category,'Uncategorized') END label,count(*) n,sum(l.amount) amount FROM ledger l LEFT JOIN bill_details d ON l.id=d.charge WHERE l.at>=? AND l.at<? GROUP BY label ORDER BY label`,
    )
    .all(...bounds)) {
    const amount = Number(row.amount);
    if (amount < 0) report.received -= amount;
    else report.billed += amount;
    add(
      amount < 0 ? "Collections" : "Charges",
      String(row.label),
      Number(row.n),
      Math.abs(amount),
    );
  }
  if (owner) {
    report.stockCost = 0;
    report.salaries = 0;
    report.expenses = 0;
    for (const row of db
      .prepare(
        `SELECT l.name,l.unit,m.kind,sum(m.qty) qty,sum(m.qty*l.cost) cost FROM movements m JOIN lots l ON l.id=m.lot WHERE m.at>=? AND m.at<? GROUP BY m.kind,l.name,l.unit ORDER BY m.kind,l.name`,
      )
      .all(...bounds)) {
      if (row.kind !== "Receive") report.stockCost += Number(row.cost);
      add(
        "Stock at cost",
        row.kind + " · " + row.name + " (" + row.unit + ")",
        Number(row.qty),
        Number(row.cost),
      );
    }
    for (const row of db
      .prepare(
        `SELECT o.kind,o.description,o.day,u.username,o.amount FROM outgoings o LEFT JOIN users u ON u.id=o.staff WHERE o.day BETWEEN ? AND ? ORDER BY o.day DESC,o.id DESC`,
      )
      .all(from, to)) {
      if (row.kind === "Salary") report.salaries += Number(row.amount);
      else report.expenses += Number(row.amount);
      add(
        String(row.kind),
        row.day +
          " · " +
          (row.username ? "@" + row.username + " · " : "") +
          row.description,
        1,
        Number(row.amount),
      );
    }
  }
  return report;
}
