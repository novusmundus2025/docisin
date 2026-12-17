const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { Clinic } = require("../build/clinic");
const { mkdtempSync } = require("node:fs");
const { join } = require("node:path");
test("Quick login shares lockout and expires after exactly 90 minutes", (t) => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const file = join(
    mkdtempSync(join(require("node:os").tmpdir(), "quick-test-")),
    "app.db",
  );
  let c = new Clinic(file);
  t.after(() => c.close());
  const login = {
    action: "login",
    username: "alex",
    password: "test account password",
  };
  const quick = {
    action: "login",
    username: "alex",
    quickId: "a".repeat(36),
    pinProof: "1".repeat(64),
  };
  const save = { ...login, quickId: quick.quickId, setProof: quick.pinProof };
  const bad = { ...quick, pinProof: "2".repeat(64) };
  c.run({
    ...login,
    action: "setup",
    clinic: "Test",
    firstName: "Test",
    familyName: "Account",
  });
  assert.ok(c.run(save).state.user);
  assert.ok(c.run({ ...quick, quickId: "b".repeat(36) }).error);
  assert.ok(c.run(quick).state.user);
  for (let i = 0; i < 4; i++) assert.match(c.run(bad).error, /Incorrect/);
  assert.match(c.run({ ...login, password: "incorrect" }).error, /locked/);
  c.close();
  c = new Clinic(file);
  now += 5399999;
  assert.match(c.run(quick).error, /locked/);
  assert.match(c.run(login).error, /locked/);
  now++;
  assert.ok(c.run(quick).state.user);
  assert.ok(c.run({ ...login, clearPins: true }).state.user);
  assert.ok(c.run(quick).error);
});
