const { _electron } = require("playwright-core");
const dir = require("node:fs").mkdtempSync(
  require("node:path").join(require("node:os").tmpdir(), "quick-ui-"),
);
async function run(first) {
  const app = await _electron.launch({
    executablePath: process.argv[2] || require("electron"),
    args: [...(process.argv[2] ? [] : ["."]), "--user-data-dir=" + dir],
  });
  try {
    const w = await app.firstWindow();
    w.setDefaultTimeout(7000);
    w.on("pageerror", console.error);
    const fill = (name, value) => w.locator("[name=" + name + "]").fill(value);
    const click = (name) =>
      w.getByRole("button", { name, exact: true }).click();
    const pass = "sample pass phrase";
    if (first) {
      for (const [k, v] of Object.entries({
        clinic: "Sample",
        firstName: "Test",
        familyName: "Account",
        username: "alex",
        password: pass,
        confirm: pass,
      }))
        await fill(k, v);
      await click("Create clinic");

      await fill("username", "alex");
      await fill("password", pass);
      await click("Sign in");
      await fill("digits", "0123");
      await fill("repeatDigits", "0124");
      await click("Save PIN");
      await w.getByText("PINs do not match.").waitFor();
      await fill("repeatDigits", "0123");
      await click("Save PIN");
    } else {
      await fill("digits", "0123");
      await click("Sign in");
    }
    await w.getByRole("button", { name: "Sign out" }).waitFor();
    await click("Sign out");
    await w.locator("[name=digits]").waitFor();
    if (!first) {
      await w.getByLabel("Sign-in method").selectOption("password");
      await fill("username", "alex");
      await fill("password", pass);
      await click("Sign in");
      await click("Sign out");
      await w.evaluate(() => localStorage.clear());
      await w.reload();
      await fill("username", "alex");
      await fill("password", pass);
      await click("Sign in");
      await click("Not now");
      await click("Sign out");
    }
  } finally {
    await app.close();
  }
}
run(true)
  .then(() => run(false))
  .then(() => console.log("PIN setup and restart passed"));
