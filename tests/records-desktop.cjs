const { _electron } = require("playwright-core");
const fs = require("fs"),
  path = require("path");
const profile = fs.mkdtempSync(
  path.join(require("os").tmpdir(), "docisin-charts-"),
);
async function run() {
  const app = await _electron.launch({
    executablePath: process.argv[2] || require("electron"),
    args: [...(process.argv[2] ? [] : ["."]), "--user-data-dir=" + profile],
  });
  try {
    const w = await app.firstWindow();
    w.setDefaultTimeout(5000);
    w.on("pageerror", console.error);
    const fill = (k, v) => w.locator('[name="' + k + '"]').fill(v);
    const click = (name) =>
      w.getByRole("button", { name, exact: true }).click();
    const shot = async (name) =>
      w.screenshot({ path: "build/" + name + ".png", fullPage: true });
    const wait = (name) => w.getByText(name, { exact: true }).first().waitFor();
    try {
      await fill("clinic", "Sampaguita Family Clinic");
      await fill("firstName", "Dr. Lara");
      await fill("familyName", "Cruz");
      await fill("username", "lara");
      await fill("password", "fictional test password");
      await fill("confirm", "fictional test password");
      await w.check("[name=doctor]");
      await click("Create clinic");
      await wait("Welcome back");
      await fill("username", "lara");
      await fill("password", "fictional test password");
      await click("Sign in");
      await click("Not now");
      const assert = require("node:assert/strict");
      await click("Branding");
      await fill("address", "123 Sample Street, Manila");
      await fill("contact", "(02) 0000 0000");
      await fill("qualification", "MD");
      await fill("prc", "SAMPLE");
      await w.locator("[name=specialty]").selectOption("Family Medicine");
      const art = await w.evaluate(() =>
        ["SFC", "SAMPLE"].map((text, i) => {
          const c = document.createElement("canvas");
          c.width = c.height = 240;
          const ctx = c.getContext("2d");
          ctx.fillStyle = ctx.strokeStyle = i ? "#305896" : "#086962";
          ctx.lineWidth = 7;
          ctx.beginPath();
          ctx.arc(120, 120, 110, 0, 2 * Math.PI);
          ctx.stroke();
          ctx.textAlign = "center";
          ctx.font = "bold 38px Arial";
          ctx.fillText(text, 120, 151);
          ctx.font = "bold 68px Arial";
          ctx.fillText("+", 120, 95);
          if (i) {
            ctx.font = "18px Arial";
            ctx.fillText("CLINIC SEAL", 120, 183);
          }
          return c.toDataURL().split(",")[1];
        }),
      );
      for (const [i, label] of ["logo", "stamp"].entries()) {
        await w
          .locator(".upload-row input")
          .nth(i)
          .setInputFiles({
            name: label + ".png",
            mimeType: "image/png",
            buffer: Buffer.from(art[i], "base64"),
          });
        await wait("Remove " + label);
      }
      for (const type of [
        "Payment receipt",
        "Prescription",
        "Certificate",
        "Statement",
      ]) {
        await w.getByLabel("Document type").selectOption(type);
        await w.getByLabel("Show stamp").check();
      }
      await click("Apply artwork to all documents");
      await click("Save branding");
      await wait("Branding saved.");
      await w.evaluate(() => {
        window.print = () => {
          window.sampleContent = document.body.innerText;
        };
      });
      await w.emulateMedia({ media: "print" });
      await w.evaluate(() =>
        document.querySelector(".preview-title button").click(),
      );
      await w.waitForFunction(() => !!window.sampleContent);
      const sample = await w.evaluate(() => window.sampleContent);
      assert.match(sample, /Sample Patient/);
      assert.match(sample, /Statement of account/);
      assert.ok(!sample.includes("Save branding"));
      await w.emulateMedia({ media: "screen" });
      await shot("branding");
      await click("Schedule");
      await w.evaluate(() => {
        window.print = () => (window.printed = true);
      });
      const preview = async (name) => {
        await w.locator(".print-page").waitFor();
        await w.evaluate(() => (window.printed = false));
        await click("Print");
        await w.waitForFunction(() => window.printed === true);
        assert.ok(
          await w
            .locator(".ink-space")
            .evaluate(
              (el) =>
                el.childNodes.length === 0 &&
                el.getBoundingClientRect().height >= 80,
            ),
        );
        assert.equal(await w.locator(".sign-block img").count(), 1);
        assert.equal(await w.locator(".letterhead img").count(), 1);
        const pdf = await app.evaluate(async ({ BrowserWindow }) =>
          (
            await BrowserWindow.getAllWindows()[0].webContents.printToPDF({
              preferCSSPageSize: true,
              pageSize: "A4",
            })
          ).toString("base64"),
        );
        fs.writeFileSync(
          "build/branded-" + name + ".pdf",
          Buffer.from(pdf, "base64"),
        );
        await click("Back to chart");
      };
      await click("New patient");
      await fill("firstName", "Sample");
      await fill("familyName", "Patient");
      await fill("dob", "1992-09-03");
      await w.locator('select[name="Sex"]').selectOption("Female");
      await fill("Mobile", "00000000000");
      await fill("City / Municipality", "Manila");
      await click("Save");
      await click("History");
      await fill("Allergies and reactions", "Unconfirmed");
      await click("Save");
      await click("Walk-in");
      await click("Add to queue");
      await click("Start");
      await click("Consult");
      await fill("Chief complaint", "Fictional visit");
      await fill("Assessment", "Example assessment");
      await fill("Plan", "Example plan");
      await fill("due", "2027-01-12");
      await w.locator("[name=details]").selectOption("Review results");
      await wait("Draft saved locally");
      await click("Save draft");
      await w.getByRole("button", { name: /Consult ·/ }).click();
      await click("Sign and finish visit");
      await w
        .locator("article .entry")
        .filter({ hasText: "Example assessment" })
        .waitFor();
      await shot("timeline");
      await click("Prescription");
      await fill("rxQty", "10");
      await w.locator("[name=rxUnit]").selectOption("tablet");
      for (const name of ["Route", "Frequency", "Duration", "Instructions"])
        await w.locator("select[name=" + name + "]").selectOption("Other");
      for (const n of [
        "Medication",
        "Strength",
        "Dose",
        "Route",
        "Frequency",
        "Duration",
        "Instructions",
      ])
        await fill(
          n,
          {
            Medication: "Demo medicine (fictional)",
            Strength: "XX mg",
            Dose: "X tablet(s)",
            Route: "Oral",
            Frequency: "X times daily",
            Duration: "X days",
            Instructions: "Preview only. Do not dispense or use.",
          }[n],
        );
      await click("Save");
      await wait("Prescription #3 · Visit #1");
      await w
        .locator("article")
        .filter({ hasText: "Prescription #3" })
        .getByRole("button", { name: "Print", exact: true })
        .click();
      await preview("prescription");
      await click("Follow-ups");
      await click("Book");
      await fill("time", "09:00");
      await click("Book appointment");
      await click("Reschedule");
      await fill("time", "10:00");
      await click("Save");
      await w.locator(".line").getByText(/10:00/).waitFor();
      await click("Missed");
      await click("Save");
      await click("Follow-ups");
      await wait("Book");
      await shot("followups");
      await click("Billing");
      await click("Account");
      await w
        .locator("nav [aria-current=page]")
        .filter({ hasText: "Billing" })
        .waitFor();
      await click("Charge");
      await w.getByRole("dialog", { name: "Charge" }).waitFor();
      await w.keyboard.press("Escape");
      await w.getByRole("dialog").waitFor({ state: "hidden" });
      await click("Charge");
      await fill("amount", "500");
      await fill("description", "Sample consultation");
      await click("Save");
      await click("Payment");
      await fill("amount", "200");
      await w.locator("[name=paymentMethod]").selectOption("Cash");
      await click("Save");
      await wait("₱300.00");
      await shot("billing");
      await click("Receipt");
      await preview("receipt");
      await click("Receipt");
      await wait("Reprint");
      await click("Back to chart");
      await click("Statement");
      await preview("statement");
      await click("Patients");
      await click("Open chart");
      await w
        .locator(".details")
        .getByText(/Manila/)
        .waitFor();
      await shot("chart");
      await click("Edit patient");
      const sex = w.locator('select[name="Sex"]');
      require("node:assert/strict").equal(await sex.inputValue(), "Female");
      await sex.selectOption("Male");
      await click("Save");
      await w.locator(".details").getByText(/Male/).waitFor();
      await click("Services");
      await fill("Medical certificate", "150");
      await w.check("[name=inventory]");
      await w.check("[name=sales]");
      await click("Save settings");
      await wait("Pricing and inventory settings saved.");
      await click("Patients");
      await click("Open chart");
      await click("Certificate");
      await w.locator("[name=Purpose]").selectOption("Other");
      await fill("Purpose", "Work attendance documentation");
      await fill(
        "Statement",
        "Sample statement for demonstration only. This preview does not certify attendance or fitness for work.",
      );
      await w.check("[name=bill]");
      await shot("save-certificate");
      await click("Save & preview");
      await w
        .locator(".paper")
        .getByText("Medical certificate", { exact: true })
        .waitFor();
      await shot("certificate-print");
      await preview("certificate");
      await wait("Billed");
      await click("Print Center");
      await w.getByRole("searchbox").fill("Patient, Sample");
      await click("View documents");
      await wait("Payment receipt · ₱200.00");
      await wait("Prescription");
      await shot("print-center");
      await click("Certificates");
      await click("Print");
      await wait("Reprint");
      await click("Back to Print Center");
      await w
        .getByRole("button", { name: "Certificates", pressed: true })
        .waitFor();
      await click("Change patient");
      await wait("View documents");
      await click("Reports");
      await click("Generate report");
      await wait("₱650.00");
      await wait("₱200.00");
      await shot("report");
      await click("Inventory");
      await click("Receive stock");
      await fill("product", "Sample");
      await w.locator("[name=unit]").selectOption("box");
      await fill("qty", "10");
      await fill("cost", "5");
      await fill("price", "20");
      await click("Record movement");
      await click("Receive stock");
      await fill("product", "Sample");
      await w.locator("[name=unit]").selectOption("box");
      await fill("qty", "1");
      await fill("cost", "5");
      await fill("price", "20");
      await fill("batch", "Priority");
      const now = new Date();
      const day = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 10);
      await fill("expiry", day);
      await click("Record movement");
      await wait("Expires today");
      await click("Schedule");
      await click("Review inventory");
      await click("0–30 days · 1");
      assert.equal(await w.locator(".stock-row").count(), 1);
      await click("All lots · 2");
      await w.getByRole("button", { name: "Sale", exact: true }).last().click();
      await fill("qty", "2");
      await w.locator("select[name=pid]").selectOption({ index: 1 });
      await wait("Earliest expiry first");
      assert.match(
        await w.locator(".pick-list").innerText(),
        /Priority[\s\S]*No expiry date/,
      );
      await shot("expiry-picks");
      await click("Record sale and charge");
      await wait("Sale recorded. Collect the payment under Billing.");
      await click("Reports");
      await click("Record salary");
      await w.locator("select[name=employee]").selectOption({ index: 1 });
      await fill("amount", "750");
      await fill("description", "Demo");
      await click("Save payment record");
      await click("Generate report");
      await wait("₱690.00");
      await wait("₱750.00");
      await wait("₱200.00");
      await wait("₱10.00");
      await shot("report-stock");
      await click("Inventory");
      await click("Unpack");
      await w.locator("[name=unit]").selectOption("tablet");
      await fill("packSize", "100");
      await fill("blisterSize", "10");
      await fill("price", "2");
      await w.getByLabel(/I verified the package size/).check();
      await click("Confirm unpacking");
      await w.getByText("Sample · 900 tablet", { exact: true }).waitFor();
      await click("Clinic use");
      await w.getByLabel("Quantity in").selectOption({ label: "Blister × 10" });
      await fill("qty", "2");
      await click("Record movement");
      await w.getByText("Sample · 880 tablet", { exact: true }).waitFor();
      const db = new (require("node:sqlite").DatabaseSync)(
        path.join(profile, "docisin.db"),
      );
      const add = db.prepare("INSERT INTO audit(actor,action) VALUES(1,?)");
      for (let i = 1; i <= 220; i++) add.run("chart #" + i);
      db.close();
      await click("Audit");
      const next = w.getByRole("button", { name: "Next page" }).first();
      await w
        .locator("tbody tr")
        .first()
        .getByText("chart #220", { exact: true })
        .waitFor();
      await next.click();
      await w
        .locator("tbody tr")
        .first()
        .getByText("chart #195", { exact: true })
        .waitFor();
      await w
        .getByRole("combobox", { name: "Events per page" })
        .selectOption("100");
      await w.locator("tbody tr").nth(99).waitFor();
      await w.getByRole("button", { name: "Last page" }).first().click();
      await w.locator("tbody").getByText("setup", { exact: true }).waitFor();
      await w
        .getByRole("combobox", { name: "Period" })
        .selectOption("previous");
      await wait("No events recorded for this period.");
      console.log("Patient, visit and audit pagination workflow passed.");
    } catch (e) {
      console.log((await w.locator("body").innerText()).slice(-800));
      throw e;
    }
  } finally {
    await app.close();
  }
}
run();
