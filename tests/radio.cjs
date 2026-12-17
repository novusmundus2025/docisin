const { test } = require("node:test");
const assert = require("node:assert/strict");
const { duplexPair } = require("node:stream");
const { mkdtempSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const bt = require("../build/bluetooth");
const { LiveClinic } = require("../build/live");
const { Clinic } = require("../build/clinic");
test(
  "Bluetooth serial pairing, clinic switching, isolation and revocation",
  { timeout: 16000 },
  async (t) => {
    const ports = new Map();
    const open = bt.openRadio;
    bt.openRadio = async (path, accept) => {
      if (accept) {
        ports.set(path, accept);
        return {
          close() {
            ports.delete(path);
          },
        };
      }
      const pair = duplexPair();
      const listener = ports.get(path);
      if (!listener) throw Error();
      new bt.Radio(pair[0], listener);
      return new bt.Radio(pair[1]);
    };
    t.after(() => {
      bt.openRadio = open;
    });
    const dir = mkdtempSync(join(tmpdir(), "radio-test-"));
    function make(id) {
      const file = join(dir, id + ".db");
      const app = new LiveClinic(new Clinic(file), file);
      t.after(() => app.close());
      return (c) => app.run(c);
    }
    const client = make("client");
    const staff = { username: "owner", password: "sample clinic password" };
    async function pair(name) {
      const host = make(name);
      await host({
        action: "setup",
        clinic: name,
        firstName: "Demo",
        familyName: "Owner",
        ...staff,
      });
      await host({ action: "login", ...staff });
      const ip = "BT:" + name;
      const start = await host({ action: "hostStart", ip });
      const code = start.state.live.invite;
      assert.ok(code, start.error);
      const result = await client({
        action: "join",
        ip,
        code,
        device: "counter",
      });
      assert.equal(result.state.clinic, name, result.error);
      const logged = await client({ action: "login", ...staff });
      assert.ok(logged.state.user, logged.error);
      for (let i = 0; i < 16; i++)
        assert.equal((await client({ action: "state" })).state.clinic, name);
      const switched = await client({ action: "switchClinic" });
      assert.ok(!switched.state.user);
      return host;
    }
    const a = await pair("One");
    await pair("Two");
    const saved = (await client({ action: "connections" })).state.live.saved;
    assert.deepEqual(
      saved.map((s) => s.name),
      ["One", "Two"],
    );
    const resume = { action: "resumeClinic", id: saved[0].id };
    const back = await client(resume);
    assert.equal(back.state.clinic, "One", back.error);
    assert.ok(!back.state.user);
    await client({ action: "switchClinic" });
    const device = (await a({ action: "state" })).state.live.devices[0].id;
    await a({ action: "revoke", device });
    assert.ok((await client(resume)).error);
    assert.equal(
      (await client({ action: "forgetClinic", id: saved[0].id })).state.live
        .saved.length,
      1,
    );
  },
);

test("only requested pairings persist and a restored choice signs in from scratch", async () => {
  const { Remote } = require("../build/network");
  const exchange = async (link, c) => {
    if (c.action === "pair")
      return { cert: "test", key: "test", clinic: "Example" };
    assert.ok(["state", "logout"].includes(c.action));
    return {
      state: { clinic: "Example", live: { mode: "joined", revision: 0 } },
    };
  };
  const client = new Remote(exchange);
  const first = {
    ip: "192.168.10.3",
    code: "a".repeat(32) + "12345678",
    action: "join",
  };
  await client.join(first);
  assert.equal(client.serialize(), "[]");
  client.clear();
  await client.join({
    ...first,
    code: "b".repeat(32) + "87654321",
    remember: true,
  });
  const saved = client.serialize();
  const restored = new Remote(exchange);
  restored.restore(saved);
  assert.equal(restored.list().length, 1);
  const id = restored.list()[0].id;
  assert.equal(id, "b".repeat(32));
  assert.equal((await restored.resume(id)).state.user, undefined);
  restored.forget(id);
  assert.equal(restored.serialize(), "[]");
});
