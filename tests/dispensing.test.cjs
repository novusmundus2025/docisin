const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Clinic } = require("../build/clinic");
const { join } = require("node:path");
const { mkdtempSync } = require("node:fs");
test("Prescribe, fulfill partial sale once, charge and print, free issue, external pharmacy and restore", (t) => {
  const root = mkdtempSync(join(require("node:os").tmpdir(), "medicine-test-"));
  const path = join(root, "clinic.db"),
    backup = join(root, "copy.docisin");
  const app = new Clinic(path, () => backup),
    counter = new Clinic(path);
  t.after(() => {
    counter.close();
    app.close();
  });
  const pass = "sample clinic password";
  const run = (cmd, source = app) => {
    const result = source.run(cmd);
    assert.ok(!result.error, result.error);
    return result.state;
  };
  const login = { action: "login", username: "owner", password: pass };
  run({
    ...login,
    action: "setup",
    firstName: "Test",
    familyName: "Owner",
    doctor: true,
    clinic: "Clinic",
  });
  run(login);
  const cashier = { username: "counter", password: pass };
  run({
    ...cashier,
    action: "staff",
    firstName: "Test",
    familyName: "Cashier",
    roles: ["Cashier"],
  });
  run({ action: "login", ...cashier }, counter);
  run({ action: "change", password: pass + "2" }, counter);
  const pid = run({
    action: "patient",
    firstName: "Example",
    familyName: "Person",
    dob: "1980-01-01",
  }).selected;
  const rx = {
    action: "entry",
    kind: "Prescription",
    pid,
    visit: "standalone",
    Medication: "Example",
    Strength: "Demo",
    Dose: "Sample",
    Frequency: "Example",
    Route: "Sample",
    Duration: "Sample",
    Instructions: "Test only",
    rxQty: 10,
    rxUnit: "tablet",
    rxPlan: "External",
  };
  const outside = run({ ...rx, preview: true });
  assert.match(outside.printView.doc.data.Supply, /Buy externally 10/);
  assert.equal(outside.charges.length, 0);
  assert.ok(app.run({ ...rx, rxPlan: "Pending" }).error);
  run({ action: "pricing", Consultation: "123" });
  assert.equal(
    run({ action: "enableInventory", sales: true }).business.fees.Consultation,
    12300,
  );
  const receive = {
    action: "stock",
    kind: "Receive",
    product: "Example",
    unit: "tablet",
    qty: 2,
    price: "12",
    cost: "4",
    expiry: "2099-05-01",
  };
  const lot = run(receive).business.lots[0].id;
  run({ ...receive, price: "10", expiry: "2099-01-01" });
  run({ ...receive, qty: 50, expiry: "2000-01-01" });
  const linked = { ...rx, rxLot: lot, rxPlan: "Sale" };
  assert.ok(app.run({ ...linked, Medication: "Other" }).error);
  const pending = run({ ...linked, preview: true });
  const id = pending.printView.doc.id;
  assert.match(pending.printView.doc.data.Supply, /Pending/);
  run(pending.printView.request);
  const queue = run({ action: "chart", pid }, counter);
  assert.equal(queue.medicines.find((m) => m.id === id).supplied, null);
  assert.ok(!queue.items && !queue.business.lots);
  assert.ok(queue.dispensingLots.every((l) => !l.cost));
  assert.ok(counter.run(receive).error);
  const release = {
    action: "dispense",
    id,
    pid,
    kind: "Sale",
    confirm: true,
    paid: 4400,
    reference: "Cash",
    qty: 4,
    picks: JSON.stringify([
      [2, 2, 1000],
      [1, 2, 1200],
    ]),
  };
  for (const change of [
    { confirm: false },
    { pid: pid + 1 },
    { qty: 12 },
    { paid: 4100 },
    { picks: "stale" },
  ])
    assert.ok(counter.run({ ...release, ...change }).error);
  const sold = run(release, counter);
  assert.equal(sold.charges.length, 2);
  assert.equal(sold.charges[0].amount, -4400);
  assert.equal(sold.charges[1].amount, 4400);
  assert.ok(app.run(release).error);
  assert.ok(app.run(pending.printView.request).error);
  const fresh = run({ action: "previewDocument", pid, source: "entry", id });
  assert.match(
    fresh.printView.doc.data.Supply,
    /Clinic supplied 4 tablet · Buy externally 6 tablet/,
  );
  assert.equal(
    fresh.business.lots.reduce((n, l) => n + l.remaining, 0),
    50,
  );
  assert.ok(!run(fresh.printView.request).printView.reprint);
  assert.ok(run(fresh.printView.request).printView.reprint);
  const free = run({ ...linked, rxPlan: "Pending", preview: true }).printView
    .doc.id;
  assert.ok(counter.run({ ...release, id: free, kind: "Free issue" }).error);
  run(receive);
  const issued = run(
    {
      ...release,
      id: free,
      kind: "Free issue",
      qty: 2,
      picks: JSON.stringify([[4, 2, 1200]]),
    },
    counter,
  );
  assert.equal(issued.charges.length, 2);
  const another = run({ ...linked, preview: true }).printView.doc.id;
  run({ ...release, id: another, kind: "External", qty: 0 }, counter);
  run({ ...receive, product: "Second" });
  const secondLot = run({ action: "state" }).business.lots.find(
    (l) => l.name === "Second",
  ).id;
  const second = {
    ...rx,
    Medication: "Second",
    rxLot: secondLot,
    rxPlan: "Free issue",
    rxQty: 2,
  };
  const before = run({ action: "chart", pid });
  assert.ok(
    app.run({ ...linked, additionalMedicines: [{ ...second, rxQty: 0 }] })
      .error,
  );
  assert.equal(run({ action: "chart", pid }).items.length, before.items.length);
  const mixed = run({
    ...linked,
    preview: true,
    additionalMedicines: [second, { ...rx, Medication: "Outside", rxQty: 3 }],
  });
  const mixedId = mixed.printView.doc.id;
  assert.equal(mixed.items.length, before.items.length + 1);
  assert.equal(mixed.visits.length, before.visits.length + 1);
  assert.equal(mixed.charges.length, before.charges.length);
  assert.deepEqual(
    mixed.printView.doc.rxItems.map((i) => i.Medication),
    ["Example", "Second", "Outside"],
  );
  assert.equal(
    mixed.printView.doc.rxItems[2].Supply,
    "Buy externally 3 tablet",
  );
  run(mixed.printView.request);
  const issue = {
    ...release,
    id: mixedId,
    line: 2,
    kind: "Free issue",
    qty: 2,
    picks: JSON.stringify([[secondLot, 2, 1200]]),
  };
  assert.ok(counter.run({ ...issue, line: 3 }).error);
  assert.ok(counter.run({ ...issue, line: undefined }).error);
  run(issue, counter);
  assert.ok(counter.run(issue).error);
  assert.ok(app.run(mixed.printView.request).error);
  const changed = run({
    action: "previewDocument",
    source: "entry",
    pid,
    id: mixedId,
  });
  assert.match(changed.printView.doc.rxItems[0].Supply, /Pending/);
  assert.match(changed.printView.doc.rxItems[1].Supply, /free/);
  assert.equal(changed.charges.length, before.charges.length);
  run({ action: "backup", password: pass });
  const copy = new Clinic(join(root, "fresh.db"), () => backup);
  t.after(() => copy.close());
  run({ action: "restore", password: pass }, copy);
  run(login, copy);
  const restored = run({ action: "chart", pid }, copy);
  assert.equal(restored.medicines.find((r) => r.id === id).supplied, 4);
  assert.equal(
    restored.medicines.find((r) => r.id === free).outcome,
    "Free issue",
  );
  assert.equal(
    restored.medicines.find((r) => r.id === another).outcome,
    "External",
  );
  assert.deepEqual(
    restored.medicines.filter((r) => r.id === mixedId).map((r) => r.outcome),
    [null, "Free issue", "External"],
  );
  assert.ok(copy.run(release).error);
});

test("Single medicine orders migrate once with their original release and payment", (t) => {
  const { DatabaseSync } = require("node:sqlite");
  const { migrateDispensing } = require("../build/dispensing");
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY);
    CREATE TABLE entries(id INTEGER PRIMARY KEY);
    CREATE TABLE patients(id INTEGER PRIMARY KEY);
    CREATE TABLE ledger(id INTEGER PRIMARY KEY);
    INSERT INTO users VALUES(1);
    INSERT INTO entries VALUES(2);
    INSERT INTO patients VALUES(3);
    INSERT INTO ledger VALUES(4),(5);
    CREATE TABLE medicine_orders(id INTEGER PRIMARY KEY REFERENCES entries,pid INTEGER, product TEXT, unit TEXT, qty INTEGER, plan TEXT, outcome TEXT, supplied INTEGER, actor INTEGER, closed TEXT, charge INTEGER, payment INTEGER, batches TEXT);
    CREATE INDEX medicine_patient ON medicine_orders(pid);
    INSERT INTO medicine_orders VALUES(2,3,'Demo','tablet',7,'Sale','Sale',4,1,'2026-01-01',4,5,'Batch A');
  `);
  migrateDispensing(db);
  migrateDispensing(db);
  const rows = db.prepare("SELECT * FROM medicine_orders").all();
  assert.equal(rows.length, 1);
  const r = rows[0];
  assert.deepEqual(
    [r.id, r.line, r.qty, r.supplied, r.charge, r.payment, r.batches],
    [2, 1, 7, 4, 4, 5, "Batch A"],
  );
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});
