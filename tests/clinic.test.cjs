const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Clinic } = require("../build/clinic");
const { mkdtempSync, renameSync } = require("node:fs");
const { join } = require("node:path");
const pw = "example password";
const setup = {
  action: "setup",
  name: "Test Doctor",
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
  name: "Test Staff",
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
    patient: "Sample",
  };
  const [row] = run(visit).state.visits;
  assert.equal(row.status, "Booked");
  assert.ok(run(visit).error);
  assert.equal(run({ ...visit, time: "" }).state.visits.length, 2);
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
