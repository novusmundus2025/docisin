// Run the packaged web assets offline with a test stand-in for the native keystore.
const { chromium } = require("playwright-core");
const path = require("node:path");
const assert = require("node:assert/strict");
async function test() {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const w = await browser.newPage({
      hasTouch: true,
      isMobile: true,
      viewport: { width: 800, height: 1210 },
    });
    w.on("pageerror", console.error);
    w.on("console", (m) => {
      if (m.type() === "error") console.error(m.text());
    });
    w.setDefaultTimeout(5000);
    await w.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.hostname !== "appassets.androidplatform.net")
        return route.abort();
      return route.fulfill({
        path: path.join("build/tablet/web", url.pathname),
      });
    });
    await w.addInitScript(() => {
      window.Vault = {
        read: () => localStorage.getItem("testdb") || "",
        write: (data) => {
          localStorage.setItem("testdb", data);
          return true;
        },
        derive: (p) =>
          p
            .padEnd(32, "0")
            .split("")
            .map((c) => c.charCodeAt(0).toString(16))
            .join(""),
      };
    });
    await w.goto("https://appassets.androidplatform.net/index.html");
    const fill = (n, v) => w.locator('[name="' + n + '"]').fill(v);
    const tap = (name) => w.getByRole("button", { name, exact: true }).tap();
    const check = async (name) => {
      assert.equal(
        await w.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
      );
      await w.screenshot({
        path: "build/tablet/" + name + ".png",
        fullPage: true,
      });
    };
    await fill("clinic", "Sample Family Clinic");
    await fill("firstName", "Lara");
    await fill("familyName", "Cruz");
    await fill("username", "demo");
    await fill("password", "fictionaltest");
    await fill("confirm", "fictionaltest");
    await w.check("[name=doctor]");
    await check("setup");
    await tap("Create clinic");
    const login = async () => {
      await w.getByText("Welcome back").waitFor();
      await fill("username", "demo");
      await fill("password", "fictionaltest");
      await tap("Sign in");
      await tap("Not now");
    };
    await login();
    await tap("Inventory");
    await w.getByLabel("Allow medicine sales").check();
    await tap("Enable inventory");
    await tap("Receive stock");
    await w.getByLabel("Receive as").selectOption("Box");
    await w.locator("[name=unit]").selectOption("tablet");
    for (const [field, value] of Object.entries({
      product: "Demo medicine",
      packSize: "100",
      blisterSize: "10",
      cost: "500",
      price: "8",
      qty: "10",
      lowStock: "985",
    }))
      await fill(field, value);
    await check("receive-box");
    await tap("Record movement");
    await w.getByText("Demo medicine · 1000 tablet", { exact: true }).waitFor();
    await tap("Clinic use");
    await fill("qty", "15");
    await tap("Record movement");
    await w.getByText(/9 boxes × 100 .*85 loose/).waitFor();
    await w.getByText(/985 tablet available · reorder at 985/).waitFor();
    await check("piece-balance");
    await tap("Branding");
    await w
      .locator(".upload-row input")
      .first()
      .setInputFiles("public/docisin.png");
    await w.getByText("Remove logo").waitFor();
    await fill("address", "Sample address");
    await w.getByLabel("Document type").selectOption("Certificate");
    await tap("Save branding");
    await w.getByText("Branding saved.").waitFor();
    await check("branding");
    await tap("Staff");
    await tap("Edit name");
    await fill("familyName", "De la Cruz");
    await tap("Save");
    await w.getByText("Lara De la Cruz", { exact: true }).first().waitFor();
    await tap("Patients");
    await tap("New patient");
    await fill("firstName", "Sample");
    await fill("familyName", "Del Rosario");
    await fill("dob", "1994-07-01");
    const sex = w.locator('select[name="Sex"]');
    assert.deepEqual(await sex.locator("option").allTextContents(), [
      "Select sex",
      "Male",
      "Female",
      "Non-binary",
    ]);
    await sex.selectOption("Non-binary");
    await tap("Save");
    await tap("Patients");
    await w.locator("input[type=search]").fill("Del Rosario, Sample");
    await tap("Open chart");
    await tap("Edit patient");
    assert.equal(
      await w.locator("[name=familyName]").inputValue(),
      "Del Rosario",
    );
    assert.equal(await sex.inputValue(), "Non-binary");
    await check("names");
    await w.setViewportSize({ width: 360, height: 740 });
    await w.locator("[name=Email]").scrollIntoViewIfNeeded();
    assert.ok(
      await w.getByRole("dialog", { name: "Edit patient" }).evaluate((el) => {
        const body = el.querySelector(".dialog-body");
        return (
          body.scrollWidth <= body.clientWidth &&
          el.getBoundingClientRect().top >= 0 &&
          el.getBoundingClientRect().bottom <= innerHeight
        );
      }),
    );
    await check("phone-entry");
    await w.setViewportSize({ width: 800, height: 1210 });
    await tap("Save");
    await tap("Prescription");
    await w.locator("[name=rxUnit]").selectOption("Other");
    await fill("rxUnit", "sample unit");
    await w.locator("[name=Route]").selectOption("Other");
    await w.locator("[name=Route]").scrollIntoViewIfNeeded();
    await w.locator("[name=Instructions]").scrollIntoViewIfNeeded();
    await check("prescription-fields");
    await w.setViewportSize({ width: 360, height: 740 });
    await w.locator("[name=Route]").scrollIntoViewIfNeeded();
    assert.ok(
      await w
        .locator(".dialog-body")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    );
    await check("prescription-phone");
    await w.setViewportSize({ width: 800, height: 1210 });
    await tap("Close");
    await tap("Walk-in");
    await tap("Add to queue");
    await tap("Start");
    await tap("Consult");
    await fill("Assessment", "Sample");
    await fill("Plan", "Sample plan");
    await w.locator("[name=details]").selectOption("Review results");
    await fill("due", "2027-02-02");
    await tap("Sign and finish visit");
    await w.getByText(/Sample plan/).waitFor();
    await check("portrait");
    await w.reload();
    await login();
    await tap("Follow-ups");
    await tap("Book");
    await fill("time", "09:00");
    await tap("Book appointment");
    await w.getByText("Check in").waitFor();
    await w.setViewportSize({ width: 1210, height: 800 });
    await check("landscape");
    await tap("Reports");
    await tap("Generate report");
    await w.getByText("Charges billed").waitFor();
    await check("report");
    await tap("Audit");
    await w.locator("tbody tr").first().waitFor();
    await w.getByRole("combobox", { name: "Period" }).selectOption("previous");
    await w.getByText("No events recorded for this period.").waitFor();
    await w.getByRole("combobox", { name: "Period" }).selectOption("both");
    await w.locator("tbody tr").first().waitFor();
    await w.setViewportSize({ width: 800, height: 1200 });
    await check("audit");
    await w.setViewportSize({ width: 360, height: 740 });
    await check("phone-audit");
    for (const name of [
      "Schedule",
      "Follow-ups",
      "Services",
      "Branding",
      "Staff",
      "Reports",
      "Patients",
    ]) {
      await tap(name);
      if (name === "Reports") await tap("Generate report");
      await check("phone-" + name);
    }
    await tap("Open chart");
    await tap("Documents");
    await w.getByText("No documents recorded yet.").waitFor();
    await check("phone-chart");
    await tap("Certificate");
    await w.locator("[name=Purpose]").selectOption("Other");
    await fill("Purpose", "Sample");
    await fill("Statement", "Sample statement");
    await tap("Save");
    await w
      .locator("article")
      .filter({ hasText: "Certificate #" })
      .getByRole("button", { name: "Print", exact: true })
      .tap();
    await w.getByText("Sample address").waitFor();
    await check("phone-certificate");
    await w.evaluate(() => {
      window.ClinicPrinter = {
        choosingImage: () => false,
        print: (html, paper) => {
          window.samplePrint = { html, paper };
        },
      };
    });
    await tap("Print");
    await w.waitForFunction(() => !!window.samplePrint);
    const job = await w.evaluate(() => window.samplePrint);
    assert.equal(job.paper, "A4");
    assert.ok(job.html.includes('class="ink-space"></div>'));
    assert.ok(job.html.includes("data:image/png"));
    assert.ok(!job.html.includes("Back to chart"));
    await tap("Back to chart");
    await tap("Print Center");
    await tap("View documents");
    await tap("Certificates");
    await check("phone-print-center");
    await tap("Print");
    await w.getByText("Reprint", { exact: true }).waitFor();
    await tap("Back to Print Center");
    await tap("Branding");
    await w.evaluate(() => (window.samplePrint = null));
    await tap("Test Print");
    await w.waitForFunction(() => !!window.samplePrint);
    const sample = await w.evaluate(() => window.samplePrint.html);
    assert.ok(
      sample.includes("Sample Patient") && !sample.includes("Del Rosario"),
    );
    console.log(
      "Offline tablet UI passed: setup, patient, walk-in, consultation, reload, follow-up booking and orientation checks",
    );
  } finally {
    await browser.close();
  }
}
test();
