const { _electron } = require("playwright-core");
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
async function main() {
  const profile = fs.mkdtempSync(
    path.join(require("node:os").tmpdir(), "clinic-release-"),
  );
  const app = await _electron.launch({
    executablePath: process.argv[2] || require("electron"),
    args: [...(process.argv[2] ? [] : ["."]), "--user-data-dir=" + profile],
  });
  const w = await app.firstWindow();
  w.setDefaultTimeout(8000);
  w.on("pageerror", console.error);
  const click = (name) => w.getByRole("button", { name, exact: true }).click();
  const fill = async (data) => {
    for (const [key, value] of Object.entries(data))
      await w.locator('[name="' + key + '"]').fill(value);
  };
  const pw = "Test pass phrase";
  const sign = async (username, password) => {
    await fill({ username, password });
    await click("Sign in");
    await click("Not now");
  };
  try {
    await fill({
      clinic: "Demo Clinic",
      firstName: "Example",
      familyName: "Doctor",
      username: "doc",
      password: pw,
      confirm: pw,
    });
    await w.uncheck("[name=doctor]");
    await click("Create clinic");
    await sign("doc", pw);
    await click("Branding");
    await w.getByText("Doctor credentials", { exact: true }).waitFor();
    await fill({ address: "Fictional Street" });
    await click("Add doctor");
    assert.ok(await w.locator("input[value=Doctor]").isChecked());
    await fill({
      firstName: "Lara",
      familyName: "Cruz",
      username: "lara",
      password: pw,
      confirm: pw,
    });
    await click("Create account");
    await w.locator("[name=specialty]").selectOption("Other");
    await fill({
      qualification: "MD",
      specialty: "Sample specialty",
      prc: "00123",
      ptr: "00456",
    });
    await click("Save branding");
    await w.getByText("Branding saved.").waitFor();
    await click("Staff");
    await click("Branding");
    assert.equal(
      await w.locator("[name=address]").inputValue(),
      "Fictional Street",
    );
    for (const type of [
      "Prescription",
      "Certificate",
      "Referral",
      "Payment receipt",
      "Statement",
    ]) {
      await w.getByLabel("Document type").selectOption(type);
      const signer = await w.locator(".signer").innerText();
      if (type === "Statement") assert.doesNotMatch(signer, /Cruz|PRC|PTR/);
      else
        for (const field of [
          "Cruz",
          "MD",
          "Sample specialty",
          "PRC 00123",
          "PTR 00456",
        ])
          assert.ok(signer.includes(field), signer);
    }
    console.log(
      "Doctor setup, branding persistence and document credentials passed.",
    );
  } catch (e) {
    console.log((await w.locator("body").innerText()).slice(-750));
    throw e;
  } finally {
    await app.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
