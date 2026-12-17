const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Clinic } = require("../build/clinic");
const { LiveClinic, exchange } = require("../build/live");
const { privateIP } = require("../build/network");
const { mkdtempSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const pw = "demo password only";
function device(t) {
  const file = join(
    mkdtempSync(join(tmpdir(), "docisin-sharing-")),
    "clinic.db",
  );
  const host = new LiveClinic(new Clinic(file), file);
  t.after(() => host.close());
  return (c) => host.run(c);
}
test("mutual TLS, two-way updates, login isolation, conflict rejection, account reset and device revocation", async (t) => {
  const local = device(t),
    remote = device(t),
    other = device(t);
  assert.ok(
    !privateIP("8.8.8.8") &&
      !privateIP("127.0.0.1") &&
      !privateIP("192.168.1.999"),
  );
  const account = { username: "owner", password: pw };
  await local({
    action: "setup",
    firstName: "Demo",
    familyName: "Host",
    clinic: "Sample",
    doctor: true,
    ...account,
  });
  assert.ok((await local({ action: "hostStart", ip: "8.8.8.8" })).error);
  const ip = (await local({ action: "login", ...account })).state.live
    .addresses[0];
  assert.ok(ip, "Connect to a private LAN to run this integration test");
  const staff = {
    action: "staff",
    firstName: "Test",
    familyName: "Staff",
    username: "staff",
    password: pw,
    roles: ["Secretary"],
  };
  const staffId = (await local(staff)).state.staff.find(
    (u) => u.username === "staff",
  ).id;
  const start = await local({ action: "hostStart", ip });
  assert.equal(start.state.live.mode, "hosting", start.error);
  const code = start.state.live.invite;
  const attempt = { action: "join", ip, code, device: "Reception" };
  await assert.rejects(
    exchange({ ip, pin: "0".repeat(32) }, { action: "state" }),
  );
  assert.equal(
    (await exchange({ ip, pin: code.slice(0, 32) }, { action: "state" }))
      .denied,
    true,
  );
  const paired = await remote(attempt);
  assert.equal(paired.state.clinic, "Sample", paired.error);
  assert.ok(!paired.state.user && !paired.state.patients);
  assert.ok((await other(attempt)).error);
  assert.equal(
    (await remote({ action: "login", username: "staff", password: pw })).state
      .change,
    true,
  );
  let result = await remote({ action: "change", password: pw + "2" });
  assert.equal(result.state.live.mode, "joined");
  assert.ok(!result.state.staff && !result.state.items);
  const rev = result.state.live.revision;
  assert.ok((await remote({ action: "sync", revision: rev })).unchanged);
  const create = {
    action: "patient",
    firstName: "Sample",
    familyName: "Patient",
    dob: "1980-01-01",
  };
  const pid = (await local(create)).state.selected;
  const sync = await remote({ action: "sync", revision: rev });
  const previous = JSON.stringify(sync.state.patients[0]);
  assert.equal(sync.state.patients[0].id, pid);
  await remote({ ...create, pid, previous, Mobile: "000" });
  const host = await local({ action: "state" });
  assert.equal(host.state.patients[0].phone, "000");
  assert.equal(host.state.user.username, "owner");
  assert.ok((await local({ ...create, pid, previous, Mobile: "111" })).error);
  assert.ok(!(await remote({ action: "reconnect" })).state.user);
  assert.ok(
    (await remote({ action: "login", username: "staff", password: pw + "2" }))
      .state.user,
  );
  await local({ action: "reset", id: staffId, password: pw + "3" });
  assert.ok(!(await remote({ action: "sync", revision: rev })).state.user);
  const deviceId = host.state.live.devices[0].id;
  await local({ action: "revoke", device: deviceId });
  assert.equal(
    (await remote({ action: "state" })).state.live.mode,
    "disconnected",
  );
  assert.equal((await remote({ action: "leave" })).state.clinic, "");
  assert.equal((await local({ action: "hostStop" })).state.live.mode, "local");
});

test("automatic discovery accepts a local clinic announcement without joining", async (t) => {
  const { nearby } = require("../build/discovery");
  const ip = Object.values(require("node:os").networkInterfaces())
    .flat()
    .find((v) => v && !v.internal && privateIP(v.address))?.address;
  assert.ok(ip);
  const socket = require("node:dgram").createSocket("udp4");
  t.after(() => socket.close());
  const found = nearby();
  await new Promise((r) => setTimeout(r, 100));
  socket.send("DOCISIN1 Sample test clinic", 47832, ip);
  assert.ok(
    (await found).some(
      (item) => item.ip === ip && item.name === "Sample test clinic",
    ),
  );
});
