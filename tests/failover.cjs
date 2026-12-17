const { test } = require("node:test");
const assert = require("node:assert/strict");
const { duplexPair } = require("node:stream");
const fs = require("node:fs");
const { join } = require("node:path");
const bt = require("../build/bluetooth");
const { Clinic } = require("../build/clinic");
const { LiveClinic } = require("../build/live");

test("LAN to serial to encrypted emergency notes and back, including a lost payment response", async (t) => {
  const dir = fs.mkdtempSync(
    join(require("node:os").tmpdir(), "failover-test-"),
  );
  let accept;
  const original = bt.openRadio;
  bt.openRadio = async (path, listen) => {
    if (listen) {
      accept = listen;
      return { close() {} };
    }
    const [a, b] = duplexPair();
    new bt.Radio(a, accept);
    return new bt.Radio(b);
  };
  const make = (id) => {
    const file = join(dir, id + ".db");
    return new LiveClinic(new Clinic(file), file);
  };
  const host = make("host"),
    client = make("counter");
  t.after(() => {
    client.close();
    host.close();
    bt.openRadio = original;
  });
  const owner = { username: "owner", password: "fictional staff password" };
  await host.run({
    action: "setup",
    clinic: "Example",
    firstName: "Sample",
    familyName: "Owner",
    ...owner,
  });
  const ip = (await host.run({ action: "login", ...owner })).state.live
    .addresses[0];
  const pid = (
    await host.run({
      action: "patient",
      firstName: "Fictional",
      familyName: "Demo",
      dob: "2000-01-01",
    })
  ).state.selected;
  await host.run({
    action: "ledger",
    pid,
    amount: 500,
    kind: "Charge",
    description: "Sample",
  });
  const cashier = { username: "counter", password: "temporary example only" };
  await host.run({
    action: "staff",
    ...cashier,
    firstName: "Second",
    familyName: "Person",
    roles: ["Cashier"],
  });
  const started = await host.run({
    action: "hostStart",
    ip,
    backup: "test-port",
  });
  assert.equal(started.state.live.backup, true, started.error);
  await client.run({
    action: "join",
    ip,
    backup: "BT:paired",
    code: started.state.live.invite,
  });
  await client.run({ action: "login", ...cashier });
  cashier.password += "2";
  const login = await client.run({
    action: "change",
    password: cashier.password,
  });
  assert.equal(login.state.live.route, "lan", login.error);
  assert.deepEqual(login.state.live.notes, []);
  assert.ok(!login.localKey);
  const net = client.remote.exchange;
  let lan = true,
    radio = true,
    drop = true;
  client.remote.exchange = async (link, c) => {
    const bluetooth = link.ip.startsWith("BT:");
    if (!(bluetooth ? radio : lan)) throw Error("offline");
    const r = await net(link, c);
    if (drop && c.action === "ledger") {
      lan = false;
      drop = false;
      throw Error("reply lost");
    }
    return r;
  };
  const pay = {
    action: "ledger",
    pid,
    kind: "Payment",
    amount: 50,
    description: "Counter payment",
  };
  const reply = await client.run(pay);
  assert.equal(reply.state.live.route, "bluetooth", reply.error);
  assert.match(reply.error, /already received/);
  assert.equal((await host.run({ action: "state" })).state.charges.length, 2);
  lan = true;
  client.remote.nextCheck = 0;
  const restored = await client.run({
    action: "sync",
    revision: reply.state.live.revision,
  });
  assert.equal(restored.state.live.route, "lan");
  lan = false;
  assert.equal(
    (await client.run({ action: "sync" })).state.live.route,
    "bluetooth",
  );
  radio = false;
  const local = await client.run({
    ...pay,
    description: "unconfirmed example",
  });
  assert.equal(local.state.live.route, "local");
  assert.equal(local.state.live.notes.length, 1);
  const note = await client.run({
    action: "localNote",
    text: "Verify receipt with desk",
  });
  assert.equal(note.state.live.notes.length, 2);
  const bytes = fs.readFileSync(
    join(
      dir,
      fs.readdirSync(dir).find((n) => n.endsWith(".notes")),
    ),
    "utf8",
  );
  assert.doesNotMatch(
    Buffer.from(bytes, "base64").toString(),
    /receipt|unconfirmed example/,
  );
  assert.equal(
    (await client.run({ action: "reconnect" })).state.live.notes.length,
    2,
  );
  lan = true;
  const reconnect = await client.run({ action: "reconnect" });
  assert.ok(!reconnect.state.user && !reconnect.state.live.notes);
  const other = await client.run({ action: "login", ...owner });
  assert.deepEqual(other.state.live.notes, []);
  await client.run({ action: "logout" });
  const review = await client.run({ action: "login", ...cashier });
  assert.equal(review.state.live.notes.length, 2);
  assert.equal(review.state.charges.length, 2);
  const cleared = await client.run({
    action: "dismissNote",
    at: review.state.live.notes[0].at,
  });
  assert.equal(cleared.state.live.notes.length, 1);
  lan = false;
  await client.run({ action: "sync" });
  client.remote.until = Date.now() - 10;
  assert.ok(
    !(await client.run({ action: "localNote", text: "late" })).state.live.notes,
  );
});
