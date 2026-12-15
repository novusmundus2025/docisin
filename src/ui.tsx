import { Workspace } from "./workspace";
import { useEffect, useState, FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { ArrowRight, Database, ShieldCheck } from "lucide-react";
import { Brand, Identity, Password } from "./controls";
import { Command, State } from "./shared";
import "./style.css";
function App() {
  const [restore, recover] = useState(false);
  const [s, set] = useState<State>(),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  async function send(request: Command) {
    if (busy) return false;
    wait(true);
    fail("");
    try {
      const r = await window.clinic(request);
      set((previous) =>
        r.state.audit && previous?.user?.id === r.state.user?.id
          ? { ...previous, ...r.state }
          : r.state,
      );
      if (r.error) fail(r.error);
      if (!r.error) recover(false);
      return !r.error;
    } catch {
      fail("Cannot reach the local database. Restart DocIsIn.");
      return false;
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void send({ action: "state" });
  }, []);
  useEffect(() => {
    if (!s?.user) return;
    let timer: number;
    const reset = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => void send({ action: "logout" }), 300000);
    };
    reset();
    let last = Date.now();
    const active = () => {
      if (Date.now() - last > 10000) {
        last = Date.now();
        reset();
        void window.clinic({ action: "activity" }).then((ok) => {
          if (!ok) location.reload();
        });
      }
    };
    window.addEventListener("keydown", active);
    window.addEventListener("pointerdown", active);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", active);
      window.removeEventListener("pointerdown", active);
    };
  }, [s]);
  function submit(action: string) {
    return (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const f = new FormData(event.currentTarget);
      if (f.has("confirm") && f.get("confirm") !== f.get("password"))
        return fail("Passwords do not match.");
      void send({ ...Object.fromEntries(f), action, roles: f.getAll("role") });
    };
  }
  const alert = error && <div role="alert">{error}</div>;
  if (!s) return <main>{alert || "Opening clinic…"}</main>;
  const user = s.user;
  if (!user || s.change) {
    const setup = !s.clinic;
    if (setup && restore)
      return (
        <section className="welcome">
          <aside>
            <Brand />
          </aside>
          <main>
            <form onSubmit={submit("restore")}>
              <h2>Restore clinic</h2>
              <p>
                Enter the backup passphrase, then select your .docisin file.
                This restores all accounts and records.
              </p>
              <Password title="Backup passphrase" confirm={false} />
              {alert}
              <button disabled={busy}>Choose backup and restore</button>
              <button
                className="plain"
                type="button"
                onClick={() => recover(false)}
              >
                Back
              </button>
            </form>
          </main>
        </section>
      );
    const action = setup ? "setup" : s.change ? "change" : "login";
    return (
      <section className="welcome">
        <aside>
          <Brand />
          <div className="intro">
            <small>CLINIC WORKSPACE</small>
            <h1>
              {setup ? (
                <>
                  Your clinic,
                  <br />
                  all in one place.
                </>
              ) : (
                s.clinic
              )}
            </h1>
            <p>
              Manage appointments, walk-ins and your care team from this device.
            </p>
          </div>
          <img src="./clinic.svg" alt="" />
          <footer>
            <Database size={16} /> Standalone · Local storage
          </footer>
        </aside>
        <main>
          <form key={action} onSubmit={submit(action)}>
            <small>
              <ShieldCheck size={17} />{" "}
              {setup ? "FIRST-TIME SETUP" : "STAFF ACCESS"}
            </small>
            <h2>
              {setup
                ? "Set up your clinic"
                : s.change
                  ? "Set a new password"
                  : "Welcome back"}
            </h2>
            <p>
              {setup
                ? "Create the first Super Admin account."
                : s.change
                  ? "Replace your temporary password to continue."
                  : "Sign in to your local workspace."}
            </p>
            {setup ? (
              <>
                <label>
                  Clinic name
                  <input
                    name="clinic"
                    placeholder="Santos Family Clinic"
                    required
                    maxLength={90}
                  />
                </label>
                <div className="pair">
                  <Identity />
                </div>
              </>
            ) : (
              !user && (
                <label>
                  Username
                  <input
                    name="username"
                    required
                    autoFocus
                    autoComplete="username"
                  />
                </label>
              )
            )}
            <Password confirm={setup || !!s.change} />
            {setup && (
              <label className="check">
                <input type="checkbox" name="doctor" /> I also practice as a
                doctor
              </label>
            )}
            {alert}
            <button disabled={busy}>
              {setup ? "Create clinic" : s.change ? "Save password" : "Sign in"}{" "}
              <ArrowRight />
            </button>
            {s.change && (
              <button
                type="button"
                className="plain"
                onClick={() => send({ action: "logout" })}
              >
                Sign out
              </button>
            )}
            {setup && !window.tablet && (
              <button
                type="button"
                className="link"
                onClick={() => recover(true)}
              >
                Restore from backup
              </button>
            )}
            <div className="note">Preview · Use fictional data only</div>
          </form>
        </main>
      </section>
    );
  }
  return <Workspace s={s} busy={busy} error={error} fail={fail} send={send} />;
}
createRoot(document.getElementById("root")!).render(<App />);
