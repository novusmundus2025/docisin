const { _electron } = require("playwright-core");
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const apps = [];
async function launch() {
  const profile = fs.mkdtempSync(
    path.join(require("node:os").tmpdir(), "docisin-live-"),
  );
  const app = await _electron.launch({
    executablePath: process.argv[2] || require("electron"),
    args: [...(process.argv[2] ? [] : ["."]), "--user-data-dir=" + profile],
  });
  apps.push(app);
  const w = await app.firstWindow();
  w.setDefaultTimeout(12000);
  w.on("pageerror", console.error);
  const click = (name) => w.getByRole("button", { name, exact: true }).click();
  const fill = async (obj) => {
    for (const [k, v] of Object.entries(obj))
      await w.locator('[name="' + k + '"]').fill(v);
  };
  return { w, click, fill };
}
async function main() {
  const host = await launch();
  const pw = "Fictional password";
  await host.fill({
    clinic: "Test Clinic",
    firstName: "Sample",
    familyName: "Owner",
    username: "owner",
    password: pw,
    confirm: pw,
  });
  await host.w.check("[name=doctor]");
  await host.click("Create clinic");
  await host.fill({ username: "owner", password: pw });
  await host.click("Sign in");
  await host.click("Staff");
  await host.click("Add staff");
  await host.fill({
    firstName: "Sample",
    familyName: "Reception",
    username: "reception",
    password: pw,
    confirm: pw,
  });
  await host.w.locator('input[value="Secretary"]').check();
  await host.click("Create account");
  await host.click("Live sharing");
  const ip = await host.w.locator("main select").inputValue();
  await host.click("Start sharing");
  const code = await host.w.locator(".invite code").innerText();
  const remote = await launch();
  await remote.click("Join a clinic");
  await remote.fill({ ip, code, device: "Reception desktop" });
  await remote.click("Connect to host");
  await remote.fill({ username: "reception", password: pw });
  await remote.click("Sign in");
  await remote.w.getByText("Set a new password").waitFor();
  await remote.fill({ password: pw + "2", confirm: pw + "2" });
  await remote.click("Save password");
  await host.w.getByText("Reception desktop", { exact: true }).waitFor();
  await host.w.screenshot({ path: "build/hosting.png" });
  await host.click("Patients");
  await remote.click("New patient");
  await remote.fill({
    firstName: "Demo",
    familyName: "Live",
    dob: "1990-01-01",
  });
  await remote.click("Save");
  await host.w.getByText("Demo Live", { exact: true }).waitFor();
  await remote.click("Schedule");
  await host.click("Open chart");
  await host.click("Walk-in");
  await host.click("Add to queue");
  await remote.w.getByText("Demo Live", { exact: true }).waitFor();
  await remote.w.screenshot({ path: "build/shared-queue.png" });
  await host.click("Live sharing");
  await host.click("Revoke");
  await remote.w.getByText("Connection lost").waitFor();
  await remote.click("Disconnect");
  await remote.w.getByRole("button", { name: "Create clinic" }).waitFor();
  await host.click("Stop sharing");
  await host.w.getByText("Start sharing").waitFor();
  console.log(
    "Desktop pairing, separate staff login, live changes, revocation and local clinic isolation passed",
  );
}
main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    for (const app of apps.reverse()) await app.close();
  });
