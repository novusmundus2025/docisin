const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Clinic } = require("../build/clinic");
const { mkdtempSync, renameSync } = require("node:fs");
const { join } = require("node:path");
const pw = "example password";
const setup = {
  action: "setup",
  firstName: "Test",
  familyName: "Doctor",
  username: "chief",
  password: pw,
  doctor: true,
  clinic: "Demo",
};
const login = { action: "login", username: "chief", password: pw };
const staff = {
  action: "staff",
  roles: ["Nurse", "Secretary"],
  username: "assistant",
  firstName: "Test",
  familyName: "Staff",
  password: pw,
};
function fixture(t) {
  const file = join(
    mkdtempSync(join(require("node:os").tmpdir(), "docisin-")),
    "clinic.db",
  );
  const clinic = new Clinic(file);
  t.after(() => clinic.close());
  const run = (c) => clinic.run(c);
  assert.equal(run(setup).error, undefined);
  return { file, run };
}
test("setup runs once and staff cannot escalate roles or skip password change", (t) => {
  const { run } = fixture(t);
  assert.ok(run(setup).error);
  assert.ok(run(staff).error);
  assert.equal(run(login).state.staff.length, 1);
  assert.ok(run({ ...staff, roles: ["Super Admin"] }).error);
  assert.equal(run(staff).state.staff.length, 2);
  assert.ok(run(staff).error);
  run({ action: "logout" });
  const user = { ...login, username: "assistant" };
  assert.ok(run(user).state.change);
  assert.ok(run({ action: "visit" }).error);
  assert.ok(run({ action: "change", password: pw }).error);
  assert.equal(
    run({ action: "change", password: pw + "2" }).state.change,
    false,
  );
  assert.ok(run(staff).error);
  assert.ok(run(user).error);
  assert.equal(run({ ...user, password: pw + "2" }).state.staff, undefined);
});
test("booking conflicts, check-in, walk-ins and assigned doctor access", (t) => {
  const { run } = fixture(t);
  const doctor = run(login).state.user.id;
  const visit = {
    action: "visit",
    doctor,
    day: "2027-01-12",
    time: "09:00",
    firstName: "Sample",
    familyName: "Patient",
  };
  const [row] = run(visit).state.visits;
  assert.equal(row.status, "Booked");
  assert.ok(run(visit).error);
  assert.equal(
    run({ ...visit, time: "", pid: row.pid }).state.visits.length,
    2,
  );
  run(staff);
  run({ ...login, username: "assistant" });
  run({ action: "change", password: pw + "2" });
  const advance = { action: "advance", id: row.id, status: "Booked" };
  assert.equal(run(advance).error, undefined);
  assert.ok(run(advance).error);
  assert.ok(run({ ...advance, status: "Waiting" }).error);
  run(login);
  assert.equal(run({ ...advance, status: "Waiting" }).error, undefined);
  assert.equal(run({ ...advance, status: "In consultation" }).error, undefined);
});
test("missing database requires recovery", (t) => {
  const { file } = fixture(t);
  renameSync(file, file + ".moved");
  assert.throws(() => new Clinic(file), /Missing database/);
});
test("five consecutive mistakes lock only that user for 90 minutes across restarts", (t) => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const { file, run } = fixture(t);
  run(login);
  run(staff);
  const bad = { ...login, username: "CHIEF", password: "wrong" };
  for (let i = 0; i < 4; i++) assert.match(run(bad).error, /Incorrect/);
  assert.ok(run(login).state.user);
  for (let i = 0; i < 4; i++) assert.match(run(bad).error, /Incorrect/);
  assert.match(run(bad).error, /locked/);
  const reopened = new Clinic(file);
  t.after(() => reopened.close());
  assert.ok(reopened.run({ ...login, username: "assistant" }).state.user);
  now += 5400000 - 1;
  assert.match(reopened.run(login).error, /locked/);
  now++;
  assert.match(reopened.run(bad).error, /Incorrect/);
  assert.ok(reopened.run(login).state.user);
  const db = new (require("node:sqlite").DatabaseSync)(file);
  t.after(() => db.close());
  assert.equal(
    db
      .prepare("SELECT count(*) AS n FROM audit WHERE action='account_locked'")
      .get().n,
    1,
  );
});
test("legacy scrypt passwords migrate after verification", (t) => {
  const { file, run } = fixture(t);
  const db = new (require("node:sqlite").DatabaseSync)(file);
  t.after(() => db.close());
  const salt = "0123456789abcdef0123456789abcdef";
  const digest = require("node:crypto").scryptSync(pw, salt, 64, {
    N: 131072,
    r: 8,
    p: 1,
    maxmem: 192 * 1024 * 1024,
  });
  db.prepare("UPDATE users SET salt=?,digest=?").run(salt, digest);
  const read = () => db.prepare("SELECT salt FROM users").get().salt;
  assert.ok(run({ ...login, password: "wrong" }).error);
  assert.equal(read(), salt);
  assert.ok(run(login).state.user);
  assert.match(read(), /^argon2id-v1:/);
  assert.ok(run(login).state.user);
});
test("patient chart, draft recovery, follow-ups, billing and role boundaries", (t) => {
  const { file, run } = fixture(t);
  const doctor = run(login).state.user.id;
  const register = {
    action: "patient",
    firstName: "Sample",
    familyName: "Patient",
    dob: "1980-01-01",
    Mobile: "123",
  };
  const pid = run(register).state.selected;
  assert.ok(pid);
  assert.ok(run(register).error);
  const appt = { action: "visit", pid, doctor, day: "2027-01-01", time: "" };
  const visit = run(appt).state.visits[0].id;
  const entry = {
    action: "entry",
    pid,
    visit,
    kind: "Consultation",
    Assessment: "Sample",
    Plan: "Example",
    due: "2027-01-10",
    details: "Return",
  };
  assert.ok(run(entry).error);
  assert.ok(!run({ action: "advance", id: visit, status: "Waiting" }).error);
  assert.equal(run({ ...entry, draft: true }).state.items[0].kind, "Draft");
  const other = new Clinic(file);
  other.run(login);
  assert.equal(
    other.run({ action: "chart", pid }).state.items[0].data.Assessment,
    "Sample",
  );
  other.close();
  const signed = run(entry).state;
  assert.equal(signed.items.length, 1);
  assert.equal(signed.visits[0].status, "Completed");
  assert.ok(run(entry).error);
  assert.equal(signed.tasks.length, 1);
  const task = signed.tasks[0].id;
  const booking = { ...appt, time: "11:00", task };
  const booked = run(booking).state;
  assert.equal(booked.tasks[0].status, "Booked");
  assert.equal(booked.patients.length, 1);
  assert.equal(
    run({
      action: "cancel",
      visit: booked.tasks[0].booking,
      pid,
      kind: "Missed",
    }).state.tasks[0].status,
    "Open",
  );
  assert.equal(run(booking).state.tasks[0].status, "Booked");
  const bill = { action: "ledger", pid, amount: "200.50", description: "Test" };
  assert.equal(run(bill).state.charges[0].amount, 20050);
  assert.ok(run({ ...bill, kind: "Payment", amount: "201" }).error);
  assert.equal(
    run({ ...bill, kind: "Payment" }).state.charges[0].amount,
    -20050,
  );
  run({ ...staff, roles: ["Secretary"] });
  run({ ...login, username: "assistant" });
  run({ action: "change", password: pw + "2" });
  const view = run({ action: "chart", pid }).state;
  assert.equal(view.items, undefined);
  assert.equal(view.tasks[0].details, "");
  assert.ok(run({ ...entry, kind: "History", Conditions: "Example" }).error);
  assert.ok(
    run({ action: "resolve", task, pid, visit, outcome: "closed" }).error,
  );
  run(login);
  assert.equal(
    run({ action: "resolve", task, pid, visit, outcome: "closed" }).state
      .tasks[0].status,
    "Closed",
  );
});
test("encrypted backups restore into a fresh clinic only and reject tampering", (t) => {
  const dir = mkdtempSync(join(require("node:os").tmpdir(), "backup-test-"));
  const path = join(dir, "backup.docisin");
  const source = new Clinic(join(dir, "first.db"), () => path);
  const target = new Clinic(join(dir, "new.db"), () => path);
  t.after(() => {
    source.close();
    target.close();
  });
  source.run(setup);
  source.run(login);
  source.run({
    action: "patient",
    firstName: "Fictional",
    familyName: "Test",
    dob: "2000-01-01",
  });
  source.run({ action: "pricing", inventory: true, Consultation: "450" });
  source.run({
    action: "stock",
    kind: "Receive",
    product: "Demo",
    qty: 3,
    pack: "Box",
    packSize: 100,
    blisterSize: 10,
    lowStock: 25,
    unit: "tablet",
    cost: "10",
  });
  const branding = source.run({ action: "state" }).state.branding;
  branding.name = "Backup example";
  assert.ok(!source.run({ action: "branding", branding }).error);
  const visitDoc = {
    action: "entry",
    kind: "Certificate",
    pid: 1,
    visit: "standalone",
    Purpose: "Test",
    Statement: "Demo",
  };
  const docId = source.run(visitDoc).state.items[0].id;
  const printRequest = {
    action: "printDocument",
    source: "entry",
    pid: 1,
    id: docId,
  };
  assert.ok(!source.run(printRequest).error);
  const backup = { action: "backup", password: pw };
  assert.ok(!source.run(backup).error);
  const fs = require("fs");
  const original = fs.readFileSync(path);
  assert.ok(!original.includes("Fictional Test"));
  const restore = { action: "restore", password: pw };
  assert.ok(target.run({ ...restore, password: pw + "2" }).error);
  const changed = Buffer.from(original);
  changed[50] ^= 1;
  fs.writeFileSync(path, changed);
  assert.ok(target.run(restore).error);
  fs.writeFileSync(path, original);
  assert.ok(!target.run(restore).error);
  assert.ok(target.run(restore).error);
  const restored = target.run(login).state;
  assert.equal(restored.patients[0].name, "Fictional Test");
  assert.equal(restored.branding.name, "Backup example");
  assert.equal(target.run(printRequest).state.printView.reprint, true);
  assert.equal(restored.business.fees.Consultation, 45000);
  assert.equal(restored.business.lots[0].remaining, 300);
  assert.equal(restored.business.lots[0].blisterSize, 10);
  assert.equal(restored.business.lots[0].packCost, 1000);
  assert.equal(restored.business.lots[0].lowStock, 25);
});
test("old visits with identical names stay separate when upgraded", (t) => {
  const file = join(
    mkdtempSync(join(require("node:os").tmpdir(), "old-")),
    "old.db",
  );
  const old = new (require("node:sqlite").DatabaseSync)(file);
  old.exec(
    "CREATE TABLE visits(id INTEGER PRIMARY KEY,patient TEXT,doctor INTEGER,day TEXT,time TEXT,status TEXT);INSERT INTO visits VALUES(1,'Same name',1,'2026-12-01','','Completed'),(2,'Same name',1,'2026-12-02','','Completed')",
  );
  old.close();
  const clinic = new Clinic(file);
  t.after(() => clinic.close());
  clinic.run(setup);
  const s = clinic.run(login).state;
  assert.equal(s.patients.length, 2);
  assert.notEqual(s.visits[0].pid, s.visits[1].pid);
  assert.ok(
    clinic.run({
      action: "visit",
      firstName: "Same",
      familyName: "name",
      doctor: 1,
      time: "",
      day: "2026-12-03",
    }).error,
  );
});
test("administrators lack clinical access, and deactivation blocks sign-in", (t) => {
  const { run } = fixture(t);
  run(login);
  const pid = run({
    action: "patient",
    firstName: "Sample",
    familyName: "Patient",
    dob: "2001-10-10",
  }).state.selected;
  const account = run({ ...staff, roles: ["Admin"] }).state.staff.find(
    (u) => u.username === "assistant",
  );
  assert.ok(!run({ action: "suspend", id: account.id }).error);
  assert.ok(run({ ...login, username: account.username }).error);
  run(login);
  assert.ok(!run({ action: "enable", id: account.id }).error);
  run({ ...login, username: account.username });
  run({ action: "change", password: pw + "2" });
  assert.equal(run({ action: "chart", pid }).state.items, undefined);
  assert.ok(
    run({ action: "entry", pid, kind: "History", Conditions: "Test" }).error,
  );
  assert.ok(run({ action: "backup", password: pw }).error);
});
test("separate names survive editing, repeat visits, staff changes and reload", (t) => {
  const { run, file } = fixture(t);
  const doctor = run(login).state.user.id;
  const parts = { firstName: "  Ana  María ", familyName: "De la Cruz" };
  assert.ok(
    run({ action: "patient", firstName: "Ana", dob: "1990-09-11" }).error,
  );
  assert.ok(
    run({
      action: "visit",
      familyName: "Cruz",
      doctor,
      day: "2027-02-02",
      time: "",
    }).error,
  );
  const state = run({
    action: "visit",
    ...parts,
    doctor,
    day: "2027-02-02",
    time: "",
  }).state;
  const patient = state.patients[0];
  assert.equal(patient.firstName, "Ana María");
  assert.equal(patient.familyName, "De la Cruz");
  const updated = run({
    action: "patient",
    pid: patient.id,
    ...parts,
    familyName: "Del Rosario",
    dob: "1990-09-11",
  });
  assert.equal(updated.state.visits[0].patient, "Ana María Del Rosario");
  assert.equal(updated.state.visits[0].pid, patient.id);
  const changed = run({ action: "renameStaff", id: doctor, ...parts });
  assert.equal(changed.state.user.username, "chief");
  assert.equal(changed.state.user.familyName, "De la Cruz");
  const reopened = new Clinic(file);
  t.after(() => reopened.close());
  const stored = reopened.run(login).state;
  assert.equal(stored.user.name, "Ana María De la Cruz");
  assert.equal(stored.patients[0].familyName, "Del Rosario");
  assert.equal(stored.visits[0].doctor, "Ana María De la Cruz");
});
test("legacy names are preserved without splitting, including restored backups", (t) => {
  const { file, run } = fixture(t);
  run(login);
  run({
    action: "patient",
    firstName: "Ana María",
    familyName: "De la Cruz",
    dob: "2001-01-01",
  });
  const db = new (require("node:sqlite").DatabaseSync)(file);
  for (const table of ["patients", "users"])
    db.exec(
      "ALTER TABLE " +
        table +
        " DROP COLUMN first_name; ALTER TABLE " +
        table +
        " DROP COLUMN family_name",
    );
  const backup = file + ".docisin";
  require("../build/backup").saveBackup(db, backup, pw);
  db.close();
  const fresh = new Clinic(file + ".fresh", () => backup);
  t.after(() => fresh.close());
  assert.ok(!fresh.run({ action: "restore", password: pw }).error);
  const upgraded = new Clinic(file);
  t.after(() => upgraded.close());
  for (const clinic of [upgraded, fresh]) {
    const state = clinic.run(login).state;
    assert.equal(state.user.name, "Test Doctor");
    assert.equal(state.user.firstName, "");
    assert.equal(state.patients[0].name, "Ana María De la Cruz");
    assert.equal(state.patients[0].familyName, "");
  }
});
test("sex choices are validated and preserve existing free-text values", (t) => {
  const { run, file } = fixture(t);
  run(login);
  const patient = {
    action: "patient",
    firstName: "Sample",
    familyName: "Patient",
    dob: "1990-01-01",
  };
  const pid = run(patient).state.selected;
  const getSex = (result) => result.state.patients[0].info.Sex;
  const db = new (require("node:sqlite").DatabaseSync)(file);
  db.prepare("UPDATE patients SET info=? WHERE id=?").run(
    JSON.stringify({ Sex: "F" }),
    pid,
  );
  db.close();
  assert.equal(getSex(run({ ...patient, pid, Sex: "F" })), "F");
  assert.equal(getSex(run({ ...patient, pid })), "F");
  assert.match(run({ ...patient, pid, Sex: "invalid" }).error, /Select Male/);
  for (const Sex of ["Male", "Female", "Non-binary"])
    assert.equal(getSex(run({ ...patient, pid, Sex })), Sex);
  assert.ok(run({ ...patient, pid, Sex: "F" }).error);
});
test("audit pages cover two calendar months, with stable ordering and older history", (t) => {
  const { file, run } = fixture(t);
  run(login);
  const db = new (require("node:sqlite").DatabaseSync)(file);
  t.after(() => db.close());
  const { auditPage } = require("../build/audit");
  const now = new Date(2025, 0, 15);
  const stamp = (m, d, s = 0) =>
    new Date(2025, m, d, 0, 0, s).toISOString().slice(0, 19).replace("T", " ");
  db.exec("DELETE FROM audit");
  const insert = db.prepare("INSERT INTO audit(at,actor,action) VALUES(?,1,?)");
  insert.run(stamp(-1, 1, -1), "older");
  insert.run(stamp(-1, 1), "first previous");
  insert.run(stamp(0, 1, -1), "last previous");
  for (let i = 0; i < 255; i++) insert.run(stamp(0, 1), "event " + i);
  insert.run(stamp(1, 1, -1), "last current");
  insert.run(stamp(1, 1), "future");
  const get = (period = "both", page = 1, size = 25) =>
    auditPage(db, { action: "auditPage", period, page, size }, now);
  assert.equal(get("previous").total, 2);
  assert.equal(get("current").total, 256);
  assert.equal(get("all").total, 260);
  assert.equal(get().pages, 11);
  const all = Array.from(
    { length: 11 },
    (_, i) => get("both", i + 1).events,
  ).flat();
  assert.equal(new Set(all.map((a) => a.id)).size, 258);
  assert.equal(all[0].action, "last current");
  assert.equal(all[1].action, "event 254");
  assert.equal(all.at(-1).action, "first previous");
  assert.equal(get("both", 999, 100).page, 3);
  assert.equal(get("both", 3, 100).events.length, 58);
  assert.equal(get("both", 1, 50).events.length, 50);
  const page = run({ action: "auditPage", period: "all" }).state;
  assert.equal(page.audit.total, 260);
  assert.equal(page.patients, undefined);
  assert.equal(
    run({ action: "auditPage", period: "all" }).state.audit.total,
    260,
  );
  assert.ok(run({ action: "auditPage", size: -1 }).error);
  assert.ok(run({ action: "auditPage", period: "invalid" }).error);
  const empty = auditPage(db, { action: "auditPage" }, new Date(2025, 6, 1));
  assert.equal(empty.total, 0);
  assert.deepEqual(empty.events, []);
});
test("only signed-in Super Admins can fetch audit pages", (t) => {
  const { run } = fixture(t);
  const read = { action: "auditPage" };
  assert.ok(run(read).error);
  run(login);
  run({ ...staff, roles: ["Admin"] });
  assert.ok(run(read).state.audit);
  run({ ...login, username: "assistant" });
  assert.ok(run(read).error);
  run({ action: "change", password: pw + "2" });
  assert.equal(run(read).state.audit, undefined);
  assert.ok(run(read).error);
});

function businessFixture(t) {
  const { run } = fixture(t);
  const ok = (c) => {
    const result = run(c);
    assert.equal(result.error, undefined);
    return result.state;
  };
  const employee = ok(login).user.id;
  const pid = ok({
    action: "patient",
    firstName: "Demo",
    familyName: "Sample",
    dob: "1990-01-01",
  }).selected;
  const now = new Date();
  const day = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
  const report = { action: "report", from: day, to: day };
  const cert = {
    action: "entry",
    kind: "Certificate",
    pid,
    visit: "standalone",
    Purpose: "Sample",
    Statement: "Demo",
  };
  return { ok, run, employee, pid, day, report, cert };
}
test("certificate-only visit, optional fee and duplicate protection", (t) => {
  const { ok, run, report, pid, cert } = businessFixture(t);
  assert.ok(run({ ...cert, bill: true, amount: "-1" }).error);
  const state = ok(cert);
  assert.equal(state.visits.length, 1);
  assert.equal(state.charges.length, 0);
  const fee = {
    action: "serviceCharge",
    pid,
    entryId: state.items[0].id,
    category: "Medical certificate",
    amount: "150.25",
  };
  ok(fee);
  assert.ok(run(fee).error);
  ok({
    ...cert,
    certificateType: "Fit-to-work certificate",
    bill: true,
    amount: "100",
  });
  const r = ok(report).report;
  assert.equal(r.billed, 25025);
  assert.equal(r.received, 0);
  assert.deepEqual(
    r.rows
      .filter((x) => x.group === "Clinical activity" && x.count)
      .map((x) => x.label),
    ["Medical certificate", "Fit-to-work certificate"],
  );
});
test("prescribing never dispenses, and a sale posts one unpaid charge", (t) => {
  const { ok, run, report, pid, cert } = businessFixture(t);
  const stock = {
    action: "stock",
    kind: "Receive",
    product: "Sample",
    qty: 10,
    unit: "pack",
    cost: "5",
    price: "20",
  };
  assert.ok(run(stock).error);
  const pricing = { action: "pricing", inventory: true };
  ok(pricing);
  const lot = ok(stock).business.lots[0].id;
  const sale = { action: "stock", kind: "Sale", qty: 2, lot, pid };
  assert.ok(run(sale).error);
  ok({ ...pricing, sales: true });
  const visit = "standalone";
  const rx = ok({
    action: "entry",
    kind: "Prescription",
    pid,
    visit,
    Medication: "Sample",
    rxQty: 4,
    rxUnit: "pack",
    rxPlan: "Pending",
    rxLot: lot,
    Strength: "Demo",
    Dose: "Demo",
    Route: "Demo",
    Frequency: "Demo",
    Duration: "Demo",
    Instructions: "Sample",
  });
  assert.equal(rx.business.lots[0].remaining, 10);
  assert.equal(rx.charges.length, 0);
  ok({ ...sale, kind: "Free issue" });
  ok({ ...sale, kind: "Clinic use" });
  assert.ok(run({ ...sale, qty: 7 }).error);
  const sold = ok(sale);
  assert.equal(sold.business.lots[0].remaining, 4);
  assert.equal(sold.charges.length, 1);
  ok({ action: "pricing" });
  const r = ok(report).report;
  assert.equal(r.billed, 4000);
  assert.equal(r.received, 0);
  assert.equal(r.stockCost, 3000);
  assert.equal(r.rows.find((x) => x.label === "Prescription").count, 1);
});
test("inclusive paid dates and owner-only salary and expense data", (t) => {
  const { ok, run, report, day, employee } = businessFixture(t);
  const salary = {
    action: "outgoing",
    kind: "Salary",
    day,
    employee,
    description: "Sample",
    amount: "750",
  };
  ok(salary);
  ok({ ...salary, kind: "Expense", amount: "50" });
  ok({ ...salary, day: "2001-01-01" });
  const r = ok(report).report;
  assert.equal(r.salaries, 75000);
  assert.equal(r.expenses, 5000);
  assert.ok(run({ ...report, to: "2000-01-01" }).error);
  ok({ ...staff, roles: ["Doctor"] });
  ok({ action: "logout" });
  ok({ ...login, username: "assistant" });
  ok({ action: "change", password: pw + "2" });
  assert.ok(run(salary).error);
  assert.ok(run({ action: "pricing" }).error);
  const limited = ok(report).report;
  assert.equal(limited.salaries, undefined);
  assert.ok(
    !limited.rows.some((x) => x.group === "Salary" || x.group === "Expense"),
  );
});

test("letterhead, signed-by-hand documents and payment history retain the first printed version", (t) => {
  const { ok, run, pid, cert, employee } = businessFixture(t);
  const branding = ok({ action: "state" }).branding;
  branding.name = "First clinic";
  branding.doctors[employee] = {
    qualification: "MD",
    specialty: "Sample",
    prc: "Demo",
    ptr: "Example",
    signature: "must never persist",
  };
  const b = ok({ action: "branding", branding }).branding;
  assert.equal(b.doctors[employee].signature, undefined);
  assert.ok(
    run({
      action: "branding",
      branding: { ...branding, stamp: "data:image/svg+xml,unsafe" },
    }).error,
  );
  const entry = ok(cert).items[0].id;
  const req = { action: "previewDocument", source: "entry", pid, id: entry };
  assert.equal(ok(req).printView.reprint, false);
  const first = ok({ ...req, action: "printDocument" }).printView;
  assert.equal(first.doc.credentials.prc, "Demo");
  assert.equal(first.reprint, false);
  assert.deepEqual(first.brand.doctors, {});
  const ledger = {
    action: "ledger",
    pid,
    amount: "500",
    description: "Visit",
    kind: "Charge",
  };
  const charge = ok(ledger).charges[0];
  const payment = {
    ...ledger,
    kind: "Payment",
    amount: "200",
    description: "Cash",
  };
  const paid = ok(payment).charges[0];
  const receipt = {
    action: "printDocument",
    pid,
    id: paid.id,
    source: "receipt",
  };
  assert.ok(run({ ...receipt, id: charge.id }).error);
  const printed = ok(receipt).printView.doc;
  assert.equal(printed.attendingDoctor, first.doc.author);
  assert.equal(printed.credentials.prc, "Demo");
  assert.equal(ok(receipt).printView.doc.balance, 30000);
  ok({ ...payment, amount: "100" });
  assert.equal(ok(receipt).printView.doc.balance, 30000);
  assert.equal(
    ok({ ...receipt, source: "statement" }).printView.doc.balance,
    20000,
  );
  ok({
    action: "branding",
    branding: { ...branding, name: "Updated clinic", doctors: {} },
  });
  const copy = ok(req).printView;
  assert.equal(copy.brand.name, "First clinic");
  assert.deepEqual(copy.doc, first.doc);
  assert.ok(copy.reprint);
  assert.equal(
    ok({ ...req, id: ok(cert).items[0].id }).printView.brand.name,
    "Updated clinic",
  );
  ok({ ...staff, roles: ["Cashier"] });
  ok({ action: "logout" });
  assert.ok(run(receipt).error);
  ok({ ...login, username: "assistant" });
  assert.ok(run(receipt).error);
  ok({ action: "change", password: pw + "2" });
  assert.ok(run(req).error);
  assert.ok(run({ action: "branding", branding }).error);
  assert.equal(ok(receipt).printView.doc.balance, 30000);
});

test("Save and preview selects the exact newly billed certificate and leaves printing optional", (t) => {
  const { ok, run, cert } = businessFixture(t);
  ok(cert);
  const state = ok({
    ...cert,
    preview: true,
    certificateType: "Fit-to-work certificate",
    bill: true,
    amount: "100",
  });
  assert.equal(state.printView.doc.id, state.items[0].id);
  assert.equal(state.printView.doc.data.Type, "Fit-to-work certificate");
  assert.equal(state.printView.reprint, false);
  assert.equal(state.charges.length, 1);
  ok({ action: "testPrint" });
  assert.equal(
    ok({ ...state.printView.request, action: "previewDocument" }).printView
      .reprint,
    false,
  );
  ok({ action: "logout" });
  assert.ok(run({ action: "testPrint" }).error);
});

test("expiry ranges use calendar days including leap day", () => {
  const { expiryStatus } = require("../build/expiry.js");
  const today = "2028-02-28";
  for (const [n, level] of [
    [-1, "expired"],
    [0, "urgent"],
    [1, "urgent"],
    [30, "urgent"],
    [31, "soon"],
    [60, "soon"],
    [61, "watch"],
    [90, "watch"],
    [91, "fresh"],
  ]) {
    const expiry = new Date(Date.parse(today) + n * 86400000)
      .toISOString()
      .slice(0, 10);
    assert.equal(expiryStatus(expiry, today).level, level);
  }
  assert.equal(expiryStatus("", today).level, "unknown");
});

test("FEFO splits sales, rejects stale picks and preserves lot-specific disposal", (t) => {
  const { ok, run, pid, report, day } = businessFixture(t);
  ok({ action: "pricing", inventory: true, sales: true });
  const receive = (batch, expiry, price, unit = "box") =>
    ok({
      action: "stock",
      kind: "Receive",
      product: "Sample",
      qty: 2,
      unit,
      cost: "2",
      price,
      batch,
      expiry,
    }).business.lots.find((l) => l.batch === batch).id;
  const later = receive("Later", "2099-10-01", "20");
  const unknown = receive("Unknown", "", "30");
  const expired = receive("Old", "2000-01-01", "10");
  const other = receive("Different", day, "10", "piece");
  const first = receive("First", day, "15");
  const free = receive("Free", day, "0");
  const sale = {
    action: "stock",
    kind: "Sale",
    qty: 3,
    lot: later,
    pid,
    picks: JSON.stringify([
      [first, 2, 1500],
      [later, 1, 2000],
    ]),
  };
  assert.ok(run({ ...sale, lot: expired }).error);
  assert.ok(run({ ...sale, qty: 7 }).error);
  assert.ok(
    run({
      ...sale,
      picks: JSON.stringify([
        [later, 2, 2000],
        [first, 1, 1500],
      ]),
    }).error,
  );
  const sold = ok(sale);
  const remaining = (id) =>
    sold.business.lots.find((l) => l.id === id).remaining;
  assert.deepEqual(
    [first, later, unknown, expired, other, free].map(remaining),
    [0, 1, 2, 2, 2, 2],
  );
  assert.equal(sold.charges.length, 1);
  assert.ok(run(sale).error);
  assert.equal(ok(report).report.billed, 5000);
  assert.equal(ok(report).report.stockCost, 600);
  ok({
    ...sale,
    kind: "Free issue",
    qty: 2,
    picks: JSON.stringify([[free, 2, 0]]),
  });
  ok({
    ...sale,
    kind: "Clinic use",
    qty: 2,
    picks: JSON.stringify([
      [later, 1, 2000],
      [unknown, 1, 3000],
    ]),
  });
  ok({ action: "stock", kind: "Discard", lot: expired, qty: 2 });
  assert.equal(ok(report).report.billed, 5000);
});

test("Payment receipts leave an ambiguous or missing attending doctor blank", (t) => {
  const { ok, pid, cert } = businessFixture(t);
  const receipt = () => {
    const line = { action: "ledger", pid, description: "Visit", amount: "10" };
    ok({ ...line, kind: "Charge" });
    const id = ok({ ...line, kind: "Payment" }).charges[0].id;
    return ok({ action: "previewDocument", source: "receipt", pid, id })
      .printView.doc;
  };
  assert.equal(receipt().attendingDoctor, undefined);
  ok(cert);
  ok({ ...staff, roles: ["Doctor"] });
  ok({ action: "logout" });
  ok({ ...login, username: "assistant" });
  ok({ action: "change", password: pw + "2" });
  ok(cert);
  const doc = receipt();
  assert.equal(doc.attendingDoctor, undefined);
  assert.equal(doc.credentials, undefined);
});

test("Box receipts, piece sales, low stock and medicine gross profit use dispensing units", (t) => {
  const { ok, run, report, pid } = businessFixture(t);
  const {
    lowStock,
    packBreakdown,
    packChoices,
  } = require("../build/packaging");
  ok({ action: "enableInventory", sales: true });
  const receive = {
    action: "stock",
    kind: "Receive",
    product: "Fictional",
    unit: "tablet",
    pack: "Box",
    packSize: 100,
    blisterSize: 10,
    lowStock: 985,
    qty: 10,
    cost: "500",
    price: "8",
    batch: "B",
    expiry: "2099-04-12",
  };
  for (const delta of [
    { packSize: 0 },
    { packSize: 1.5 },
    { blisterSize: 13 },
    { unit: "Box" },
    { lowStock: -1 },
    { qty: 1000000 },
  ])
    assert.ok(run({ ...receive, ...delta }).error);
  const lot = ok(receive).business.lots[0];
  assert.deepEqual([lot.remaining, lot.cost, lot.price], [1000, 500, 800]);
  assert.deepEqual(packChoices([lot]), [
    ["Box × 100", 100],
    ["Blister × 10", 10],
  ]);
  assert.equal(lowStock([lot], "2026-01-01").length, 0);
  const sale = ok({ action: "stock", kind: "Sale", lot: lot.id, pid, qty: 15 });
  const after = sale.business.lots[0];
  assert.equal(after.remaining, 985);
  assert.equal(packBreakdown(after), "9 boxes × 100 + 85 loose");
  assert.equal(sale.charges[0].amount, 12000);
  const r = ok(report).report;
  assert.equal(r.stockCost, 7500);
  assert.equal(r.medicineProfit, 4500);
  assert.equal(
    r.rows.find((x) => x.label.startsWith("Receive ·")).amount,
    500000,
  );
  const expired = ok({
    ...receive,
    expiry: "2001-01-01",
    batch: "Old",
    lowStock: "",
  }).business.lots;
  assert.equal(lowStock(expired, "2026-01-01")[0].qty, 985);
  const more = ok({ ...receive, packSize: 20, qty: 1, lowStock: "" }).business
    .lots;
  assert.equal(lowStock(more, "2026-01-01").length, 0);
});

test("Unpack converts the remaining boxes once, retaining historical costs and cents", (t) => {
  const { ok, run, report, pid } = businessFixture(t);
  ok({ action: "enableInventory", sales: true });
  const lot = ok({
    action: "stock",
    kind: "Receive",
    product: "Example",
    unit: "box",
    qty: 2,
    cost: "10",
    price: "18",
    batch: "Test",
    expiry: "2099-01-01",
  }).business.lots[0];
  const unpack = {
    action: "stock",
    kind: "Unpack",
    lot: lot.id,
    qty: 2,
    packSize: 3,
    unit: "capsule",
    price: "5",
  };
  const sale = { action: "stock", kind: "Sale", pid, lot: lot.id, qty: 1 };
  ok(sale);
  assert.ok(run(unpack).error);
  const state = ok({ ...unpack, qty: 1 });
  assert.equal(state.business.lots.length, 1);
  const newer = state.business.lots[0];
  assert.deepEqual(
    [newer.remaining, newer.batch, newer.expiry, newer.packCost],
    [3, "Test", "2099-01-01", 1000],
  );
  assert.ok(run({ ...unpack, qty: 1 }).error);
  assert.ok(run({ ...unpack, qty: 3, lot: newer.id }).error);
  assert.equal(ok(report).report.stockCost, 1000);
  for (let i = 0; i < 3; i++) ok({ ...sale, lot: newer.id });
  const final = ok(report).report;
  assert.equal(final.stockCost, 2000);
  assert.equal(final.medicineProfit, 1300);
  assert.equal(
    final.rows.filter((r) => r.label.startsWith("Receive ·")).length,
    1,
  );
  assert.ok(run({ ...sale, lot: newer.id }).error);
});
