const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Clinic } = require("../build/clinic");
const { LiveClinic, exchange } = require("../build/live");
const { mkdtempSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { execFileSync } = require("node:child_process");
test("QR pairing requires host approval and a matching client certificate", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "clinic-qr-")),
    file = join(dir, "demo.db");
  const host = new LiveClinic(new Clinic(file), file);
  t.after(() => host.close());
  const credentials = { username: "owner", password: "temporary pass only" };
  await host.run({
    action: "setup",
    clinic: "Demo",
    firstName: "Test",
    familyName: "Host",
    doctor: true,
    ...credentials,
  });
  const ip = (await host.run({ action: "login", ...credentials })).state.live
    .addresses[0];
  await host.run({ action: "hostStart", ip });
  const invite = async () =>
    (await host.run({ action: "androidInvite" })).state.live.androidQR.split(
      "|",
    );
  const [tag, addr, pin, token] = await invite();
  assert.equal(tag, "DOC1");
  assert.equal(ip, addr);
  const key = join(dir, "key"),
    cert = join(dir, "cert");
  execFileSync(
    "openssl",
    [
      "req",
      "-new",
      "-x509",
      "-nodes",
      "-newkey",
      "rsa:2048",
      "-days",
      "1",
      "-keyout",
      key,
      "-out",
      cert,
      "-subj",
      "/CN=Demo",
    ],
    { stdio: "ignore" },
  );
  const read = (f) => require("node:fs").readFileSync(f, "utf8");
  const link = { ip, pin, key: read(key), cert: read(cert) };
  const send = (action, args = {}) => exchange(link, { action, ...args });
  const pending = await send("androidPair", { token, device: "Tablet" });
  assert.match(pending.code, /^\d{6}$/);
  assert.ok((await send("androidPair", { token })).denied);
  assert.ok((await send("state")).denied);
  assert.ok((await send("login", credentials)).denied);
  const info = async () => (await host.run({ action: "state" })).state.live;
  let p = (await info()).pending;
  assert.equal(p.code, pending.code);
  await host.run({ action: "rejectAndroid", device: p.id });
  assert.ok((await send("androidStatus")).denied);
  const next = await invite();
  await send("androidPair", { token: next[3], device: "Tablet" });
  p = (await info()).pending;
  await host.run({ action: "approveAndroid", device: p.id });
  assert.ok((await send("androidStatus")).approved);
  assert.equal((await send("logout")).state.clinic, "Demo");
  assert.equal((await send("login", credentials)).state.user.username, "owner");
  assert.ok((await send("androidInvite")).denied);
  assert.ok((await exchange({ ip, pin }, { action: "state" })).denied);
  await host.run({ action: "revoke", device: p.id });
  assert.ok((await send("state")).denied);
});
