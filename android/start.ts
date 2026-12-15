import { Clinic } from "../src/clinic";
import { start, persist } from "./store";
import "../src/style.css";
import "./tablet.css";
window.tablet = true;
function fatal() {
  document.body.textContent =
    "DocIsIn could not open or save tablet storage. Close and reopen the app. Do not clear its data.";
}
async function boot() {
  await start();
  const clinic = new Clinic("tablet");
  let blocked = false;
  window.clinic = async (request) => {
    if (blocked) throw Error("Storage unavailable");
    if (request.action === "activity")
      return clinic.activity() as unknown as Awaited<
        ReturnType<typeof window.clinic>
      >;
    try {
      const result = clinic.run(request);
      persist();
      return result;
    } catch (e) {
      blocked = true;
      fatal();
      throw e;
    }
  };
  let pickerOpened = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      document.body.hidden = true;
      pickerOpened = window.ClinicPrinter?.choosingImage() ? Date.now() : 0;
      if (!pickerOpened) clinic.run({ action: "logout" });
    } else if (
      pickerOpened &&
      Date.now() - pickerOpened < 60000 &&
      clinic.activity()
    ) {
      pickerOpened = 0;
      document.body.hidden = false;
    } else location.reload();
  });
  await import("../src/ui");
}
boot().catch(fatal);
