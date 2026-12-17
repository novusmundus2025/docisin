const { _electron } = require("playwright-core");
const { mkdtempSync } = require("node:fs");
const dir = mkdtempSync(
  require("node:path").join(require("node:os").tmpdir(), "docisin-test-"),
);
async function run(first) {
  const app = await _electron.launch({
    executablePath: process.argv[2] || require("electron"),
    args: [...(process.argv[2] ? [] : ["."]), "--user-data-dir=" + dir],
    timeout: 16000,
  });
  try {
    const w = await app.firstWindow({ timeout: 10000 });
    w.setDefaultTimeout(4500);
    w.on("pageerror", console.error);
    const fill = (n, v) => w.locator("[name=" + n + "]").fill(v);
    const click = (name) =>
      w.getByRole("button", { name, exact: true }).click();
    const pass = "fictional test pass";
    try {
      if (first) {
        await w.waitForSelector("[name=clinic]");
        await w.screenshot({ path: "build/setup.png" });
        await fill("clinic", "Sample Clinic");
        await fill("firstName", "Sample");
        await fill("familyName", "Doctor");
        await fill("username", "demo");
        await fill("password", pass);
        await fill("confirm", pass);
        await w.check("[name=doctor]");
        await click("Create clinic");
      }
      await w.getByText("Welcome back").waitFor();
      await fill("username", "demo");
      await fill("password", pass);
      await click("Sign in");
      await click("Not now");
      if (first) {
        await click("Walk-in");
        await fill("firstName", "Test");
        await fill("familyName", "Patient");
        await click("Add to queue");
        await click("Start");
        await click("Finish");
      }
      await w.getByText("Test Patient").waitFor();
      await w.screenshot({ path: "build/queue.png" });
      if (first) await click("Sign out");
      else
        await app.evaluate(({ powerMonitor }) => {
          powerMonitor.emit("lock-screen");
        });
      await w.getByText("Welcome back").waitFor();
    } catch (e) {
      console.log(await w.locator("body").innerText());
      throw e;
    }
  } finally {
    await app.close();
  }
}
run(true)
  .then(() => run(false))
  .then(() =>
    console.log(
      "Desktop setup, login, walk-in, progress, restart and sign-out passed.",
    ),
  );
