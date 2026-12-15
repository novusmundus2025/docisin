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
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      clinic.run({ action: "logout" });
      document.body.hidden = true;
    } else location.reload();
  });
  await import("../src/ui");
}
boot().catch(fatal);
