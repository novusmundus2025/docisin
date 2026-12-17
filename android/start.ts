import { remote } from "./client";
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
  const native = window.LocalLink;
  type Profile = { backup?: string; name: string; ip: string; id: string };
  let profiles: Profile[] = JSON.parse(native?.profiles?.() || "[]");
  const old = native?.saved?.()?.split("|");
  if (old?.[0] === "DOC1" && old.length === 3 && !profiles.length) {
    profiles = [{ name: "Previously paired clinic", ip: old[1], id: old[2] }];
    native?.profilesSave(JSON.stringify(profiles));
  }
  function list() {
    return [
      ...profiles,
      ...remote.list().filter((p) => !profiles.some((s) => s.id === p.id)),
    ];
  }
  function scan(kind: "bluetooth" | "discover") {
    return new Promise<{ name: string; ip: string }[]>((resolve) => {
      const timer = setTimeout(
        () => resolve([]),
        kind === "bluetooth" ? 30000 : 5000,
      );
      const finish = (json: string) => {
        clearTimeout(timer);
        resolve(JSON.parse(json));
      };
      if (kind === "bluetooth") {
        window.pairedReply = finish;
        native?.bluetooth();
      } else {
        window.discoveryReply = finish;
        native?.listen();
      }
    });
  }
  window.clinic = async (request) => {
    if (blocked) throw Error("Storage unavailable");
    if (remote.connected) {
      if (!["switchClinic", "leave"].includes(request.action))
        return remote.send(request);
      await remote.send({ action: "logout" });
      native?.disconnect();
      remote.clear();
      return clinic.run({ action: "state" });
    }
    if (request.action === "switchClinic")
      return clinic.run({ action: "logout" });
    if (
      [
        "connections",
        "discover",
        "bluetooth",
        "forgetClinic",
        "resumeClinic",
      ].includes(request.action)
    ) {
      const state = clinic.snapshot();
      if (state.user) return { state, error: "Sign out first." };
      const id = String(request.id);
      if (request.action === "forgetClinic") {
        remote.forget(id);
        profiles = profiles.filter((p) => p.id !== id);
        native?.profilesSave(JSON.stringify(profiles));
      }
      const live = {
        mode: "local" as const,
        revision: 0,
        saved: list(),
        nearby: undefined as { name: string; ip: string }[] | undefined,
      };
      if (request.action === "resumeClinic") {
        const saved = profiles.find((p) => p.id === id);
        try {
          return saved
            ? await remote.android(saved.ip, id, "", "", () => {}, saved.backup)
            : await remote.resume(id);
        } catch {
          native?.disconnect();
          return {
            state: { ...state, live },
            error: "Clinic unavailable. Check your connection or pair again.",
          };
        }
      }
      if (request.action === "discover" || request.action === "bluetooth")
        live.nearby = await scan(request.action);
      return { state: { ...state, live } };
    }
    if (request.action === "scanAndroid") {
      const state = clinic.snapshot();
      if (state.user) return { state, error: "Sign out before joining." };
      const link = window.LocalLink!;
      const prompt = (detail: string) =>
        window.dispatchEvent(new CustomEvent("clinicCode", { detail }));
      try {
        const value = await new Promise<string>((resolve) => {
          window.scanReply = resolve;
          link.scan();
        });
        const [tag, address, pin, token] = value.split("|");
        const ip = address === "BT" ? String(request.ip) : address;
        if (address === "BT" && !ip.startsWith("BT:")) throw Error();
        if (address !== "BT" && String(request.ip || "").startsWith("BT:"))
          throw Error();
        if (
          tag !== "DOC1" ||
          !pin ||
          (request.action === "scanAndroid" && !token)
        )
          throw Error();
        const backup =
          typeof request.backup === "string" && request.backup.startsWith("BT:")
            ? request.backup
            : undefined;
        const result = await remote.android(
          ip,
          pin,
          token || "",
          link.model(),
          prompt,
          backup,
        );
        profiles = [
          { id: pin, ip, backup, name: result.state.clinic },
          ...profiles.filter((p) => p.id !== pin),
        ].slice(0, 24);
        link.profilesSave(JSON.stringify(profiles));
        return result;
      } catch {
        return {
          state,
          error:
            "Check the selected connection and request a fresh QR code. For Bluetooth, select the paired host before scanning.",
        };
      } finally {
        prompt("");
        window.scanReply = undefined;
      }
    }
    if (request.action === "join") {
      const state = clinic.snapshot();
      if (state.user) return { state, error: "Sign out before joining." };
      try {
        return await remote.join(request);
      } catch {
        return {
          state,
          error: "Unable to pair. Check the connection and one-time code.",
        };
      }
    }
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
      if (!pickerOpened) {
        if (remote.connected)
          void remote
            .send({ action: "logout" })
            .finally(() => native?.disconnect());
        clinic.run({ action: "logout" });
      }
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
