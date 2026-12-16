import { Workspace } from "./workspace";
import { useEffect, useState, FormEvent, useRef } from "react";
import { createRoot } from "react-dom/client";
import { ArrowRight, Database, ShieldCheck } from "lucide-react";
import { Brand, Identity, Password } from "./controls";
import { Command, State } from "./shared";
import "./style.css";
function App() {
  const [joining, join] = useState(false);
  const generation = useRef(0);
  const [restore, recover] = useState(false);
  const [s, set] = useState<State>(),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  async function send(request: Command) {
    if (busy) return false;
    generation.current++;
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
      if (!r.error) {
        recover(false);
        join(false);
      }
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
  const mode = s?.live?.mode;
  const linked = mode === "joined" || mode === "disconnected";
  useEffect(() => {
    if (
      !s?.user ||
      s.change ||
      busy ||
      (mode !== "hosting" && mode !== "joined")
    )
      return;
    let stopped = false,
      pending = false;
    const epoch = generation.current;
    const id = setInterval(async () => {
      if (stopped || pending || document.hidden) return;
      pending = true;
      try {
        const result = await window.clinic({
          action: "sync",
          revision: s.live?.revision,
        });
        if (stopped || generation.current !== epoch || !result.state) return;
        if (!result.state.user) {
          set(result.state);
          fail(result.error || "Please sign in again.");
          return;
        }
        set((prev) => ({
          ...result.state,
          printView: prev?.printView,
          report: prev?.report,
          audit: prev?.audit,
        }));
      } catch {
        if (!stopped)
          fail("Unable to refresh the clinic. Check the connection.");
      } finally {
        pending = false;
      }
    }, 2000);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [busy, mode, s?.user?.id, s?.live?.revision, s?.change]);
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
  }, [s?.user?.id]);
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
    if (joining || mode === "disconnected")
      return (
        <section className="welcome">
          <aside>
            <Brand />
          </aside>
          <main>
            <form onSubmit={submit("join")}>
              <h2>
                {mode === "disconnected" ? "Connection lost" : "Join a clinic"}
              </h2>
              {mode === "disconnected" ? (
                <>
                  <p>
                    Check that {s.live?.ip} is still sharing on the clinic
                    network. Review the last change before entering it again.
                  </p>
                  {alert}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => send({ action: "reconnect" })}
                  >
                    Reconnect
                  </button>
                  <button
                    type="button"
                    className="plain"
                    disabled={busy}
                    onClick={() => send({ action: "leave" })}
                  >
                    Disconnect
                  </button>
                </>
              ) : (
                <>
                  <p>
                    On the host, open Live sharing. Enter the address and
                    one-time code shown there. The local database on this device
                    stays separate.
                  </p>
                  <label>
                    Host address
                    <input
                      name="ip"
                      required
                      placeholder="192.168.1.20"
                      autoComplete="off"
                    />
                  </label>
                  <label>
                    Pairing code
                    <input
                      name="code"
                      required
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </label>
                  <label>
                    Device name
                    <input
                      name="device"
                      maxLength={40}
                      required
                      placeholder="Reception desk"
                    />
                  </label>
                  {alert}
                  <button disabled={busy}>Connect to host</button>
                  <button
                    disabled={busy}
                    className="plain"
                    type="button"
                    onClick={() => {
                      join(false);
                      fail("");
                    }}
                  >
                    Back
                  </button>
                </>
              )}
            </form>
          </main>
        </section>
      );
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
            <Database size={16} />{" "}
            {linked
              ? "Live · " + s.live?.ip
              : mode === "hosting"
                ? "Hosting · " + s.live?.ip
                : "Standalone · Local storage"}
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
                  : linked
                    ? "Sign in with your staff account for " +
                      s.clinic +
                      " on " +
                      s.live?.ip
                    : mode === "hosting"
                      ? "Live sharing is on at " + s.live?.ip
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
            {!s.change && mode !== "hosting" && (
              <button
                type="button"
                className="plain"
                disabled={busy}
                onClick={() => {
                  fail("");
                  if (linked) void send({ action: "leave" });
                  else join(true);
                }}
              >
                {linked ? "Disconnect from clinic" : "Join a clinic"}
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
