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
    if (username === "doc") await click("Not now");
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
    await w.check("[name=doctor]");
    await click("Create clinic");
    await sign("doc", pw);
    await click("Device code");
    await w.getByText("Need a device code?").waitFor();
    await click("Branding");
    await fill({ qualification: "MD", prc: "00123", ptr: "456" });
    await click("Save branding");
    await w.getByText("Branding saved.").waitFor();
    await click("Staff");
    await click("Add staff");
    await fill({
      firstName: "Test",
      familyName: "Cashier",
      username: "counter",
      password: pw,
      confirm: pw,
    });
    await w.check("input[value=Cashier]");
    await click("Create account");
    await click("Inventory");
    await w.getByLabel("Allow medicine sales").check();
    await click("Enable inventory");
    await click("Receive stock");
    await w.locator("[name=pack]").selectOption("Other");
    await fill({ pack: "Carton" });
    await w.locator("[name=unit]").selectOption("tablet");
    await fill({
      product: "Example medicine",
      batch: "Sample",
      expiry: "2099-12-01",
      packSize: "4",
      blisterSize: "2",
      lowStock: "2",
      cost: "8",
      price: "10",
      qty: "1",
    });
    await w.getByText("1 × 4 = 4 tablet", { exact: true }).waitFor();
    await click("Record movement");
    await w.getByText(/1 carton × 4/).waitFor();
    await click("Patients");
    await click("New patient");
    await fill({ firstName: "Test", familyName: "Patient", dob: "1990-01-01" });
    await click("Save");
    await click("Prescription");
    await w.locator("[name=rxLot]").selectOption({ index: 1 });
    await fill({
      rxQty: "10",
      Strength: "Demo strength",
      Dose: "Example",
    });
    assert.ok(await w.locator("[name=rxUnit]").evaluate((e) => e.readOnly));
    for (const [key, value] of Object.entries({
      Route: "Oral (by mouth)",
      Frequency: "Twice daily",
      Duration: "7 days",
      Instructions: "With meals",
    })) {
      const control = w.locator("select[name=" + key + "]");
      assert.equal(await control.inputValue(), "");
      await control.selectOption(value);
    }
    await w.locator("[name=rxPlan]").selectOption("Sale");
    await click("Add medicine");
    await click("Add medicine");
    await click("Remove medicine 2");
    const second = w.locator(".rx-fields").nth(1);
    for (const name of [
      "rxUnit",
      "Route",
      "Frequency",
      "Duration",
      "Instructions",
    ]) {
      await second.locator("select[name=" + name + "]").selectOption("Other");
      assert.ok(
        await second
          .locator("[name=" + name + "]")
          .evaluate((e) => !e.checkValidity()),
      );
    }
    await second.getByLabel("Custom unit").fill("temporary");
    await second
      .getByRole("combobox", { name: "Unit", exact: true })
      .selectOption("bottle");
    assert.equal(await second.getByLabel("Custom unit").count(), 0);
    for (const [field, value] of Object.entries({
      Medication: "Outside sample",
      rxQty: "3",
      Strength: "Test strength",
      Dose: "Test dose",
      Route: "Example route",
      Frequency: "Example frequency",
      Duration: "Example duration",
      Instructions: "Outside instructions",
    })) {
      await second.locator("[name=" + field + "]").fill(value);
    }
    await click("Save");
    await w.getByText("Review medicine").waitFor();
    await click("Sign out");
    await sign("counter", pw);
    await w.getByText("Set a new password").waitFor();
    await fill({ password: pw + "2", confirm: pw + "2" });
    await click("Save password");
    await fill({ digits: "0987", repeatDigits: "0987" });
    await click("Save PIN");
    await click("View medicines");
    await click("Review medicine");
    await w.getByText(/Collect ₱40/).waitFor();
    await w.getByLabel("Supply unit").selectOption({ label: "Blister × 2" });
    await w.getByText(/Collect ₱20/).waitFor();
    await w.getByLabel("Supply unit").selectOption({ label: "Carton × 4" });
    await w.getByText(/Collect ₱40/).waitFor();
    await w.locator("[name=paymentMethod]").selectOption("Other");
    await w.getByLabel("Custom payment method").fill("Sample payment");
    await w.getByLabel("Reference (optional)").fill("ABC123");
    await w.getByLabel(/Payment collected/).check();
    await w.screenshot({ path: "build/medicine-release.png", fullPage: true });
    await click("Record payment and release");
    await w.getByText("Buy externally · 6 tablet", { exact: true }).waitFor();
    await click("Receipt");
    await w.locator(".print-page").waitFor();
    assert.match(
      await w.locator(".print-page").innerText(),
      /Sample payment · ABC123/,
    );
    const signer = await w.locator(".print-page .signer").innerText();
    assert.match(signer, /Example Doctor, MD/);
    assert.match(signer, /PRC 00123 · PTR 456/);
    assert.match(
      await w.locator(".print-page .paper-body").innerText(),
      /Test Cashier/,
    );
    assert.match(
      await w.locator(".print-page").innerText(),
      /Example medicine/,
    );
    await click("Back to chart");
    await click("Sign out");
    await w.getByLabel("Sign-in method").selectOption("password");
    await sign("doc", pw);
    await click("Patients");
    await click("Open chart");
    await click("Medications");
    await click("Print");
    const text = await w.locator(".print-page").innerText();
    assert.equal(await w.locator(".print-page .rx-item").count(), 2);
    const first = await w.locator(".print-page .rx-item").first().textContent();
    const next = await w.locator(".print-page .rx-item").nth(1).textContent();
    for (const v of ["Oral (by mouth)", "Twice daily", "7 days", "With meals"])
      assert.ok(first.includes(v), first);
    for (const v of [
      "Example route",
      "Example frequency",
      "Example duration",
      "Outside instructions",
    ])
      assert.ok(next.includes(v), next);
    assert.doesNotMatch(text, /Other|temporary/);
    assert.match(text, /Outside sample/);
    assert.match(text, /Outside instructions/);
    assert.match(text, /Buy externally 3 bottle/);
    assert.match(text, /Clinic supplied 4 tablet · Buy externally 6 tablet/);
    await w.screenshot({ path: "build/medicine-print.png", fullPage: true });
    console.log(
      "Desktop doctor to cashier, medicine payment, partial release and printing passed.",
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
