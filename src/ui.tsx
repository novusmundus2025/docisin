import { useEffect, useState, FormEvent } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Database,
  Eye,
  EyeOff,
  LogOut,
  Plus,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { Command, roles, State } from "./shared";
import "./style.css";

const localDate = (date = new Date()) =>
  new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
function Brand() {
  return (
    <strong className="brand">
      <i>
        <Activity size={27} />
      </i>
      DocIsIn
    </strong>
  );
}
function Identity() {
  return (
    <>
      <label>
        Full name
        <input name="name" placeholder="Juan Santos" required maxLength={90} />
      </label>
      <label>
        Username
        <input
          name="username"
          placeholder="juan.santos"
          autoCapitalize="none"
          required
          maxLength={40}
        />
      </label>
    </>
  );
}
function Password({ title = "Password", confirm = true }) {
  const [show, toggle] = useState(false);
  return (
    <>
      <label>
        {title}
        <div className="secret">
          <input
            type={show ? "text" : "password"}
            name="password"
            required
            autoComplete={confirm ? "new-password" : "current-password"}
            maxLength={256}
            placeholder={
              confirm ? "At least 12 characters" : "Enter your password"
            }
          />
          <button
            type="button"
            aria-label={show ? "Hide password" : "Show password"}
            onClick={() => toggle(!show)}
          >
            {show ? <EyeOff /> : <Eye />}
          </button>
        </div>
      </label>
      {confirm && (
        <label>
          Confirm password
          <input
            type={show ? "text" : "password"}
            required
            name="confirm"
            maxLength={256}
            autoComplete="new-password"
            placeholder="Repeat password"
          />
        </label>
      )}
    </>
  );
}
function App() {
  const [s, set] = useState<State>(),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [modal, open] = useState(""),
    [page, tab] = useState("Schedule"),
    [day, date] = useState(localDate());
  async function send(request: Command) {
    if (busy) return;
    wait(true);
    fail("");
    try {
      const r = await window.clinic(request);
      set(r.state);
      if (!r.state.user) {
        tab("Schedule");
        date(localDate());
        open("");
      }
      if (r.error) fail(r.error);
      else {
        open("");
        if (request.action === "visit") date(String(request.day));
      }
    } catch {
      fail("Cannot reach the local database. Restart DocIsIn.");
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
    return () => clearTimeout(timer);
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
              Manage appointments, walk-ins and your care team from this
              computer.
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
            <div className="note">Preview · Use fictional data only</div>
          </form>
        </main>
      </section>
    );
  }
  function show(which: string) {
    fail("");
    open(which);
  }
  const visits = s.visits?.filter((v) => v.day === day) ?? [];
  const team = page === "Staff";
  function shift(n: number) {
    const d = new Date(day + "T12:00:00");
    d.setDate(d.getDate() + n);
    date(localDate(d));
  }
  return (
    <section className="desk">
      <nav>
        <Brand />
        {s.visits && (
          <button
            className={team ? "" : "active"}
            onClick={() => tab("Schedule")}
          >
            <CalendarDays />
            Schedule
          </button>
        )}
        {s.staff && (
          <button className={team ? "active" : ""} onClick={() => tab("Staff")}>
            <Users />
            Staff
          </button>
        )}
        <footer>
          <div>
            <b>{user.name}</b>
            <p>{user.roles.join(", ")}</p>
          </div>
          <button
            aria-label="Sign out"
            onClick={() => send({ action: "logout" })}
          >
            <LogOut />
          </button>
        </footer>
      </nav>
      <main>
        <header>
          <div>
            <small>{s.clinic}</small>
            <h2>
              {team ? "Clinic staff" : s.visits ? "Schedule" : "My account"}
            </h2>
          </div>
          {team ? (
            <button onClick={() => show("staff")}>
              <Plus />
              Add staff
            </button>
          ) : (
            !!s.doctors?.length && (
              <div className="row">
                <button className="plain" onClick={() => show("walk")}>
                  <Plus />
                  Walk-in
                </button>
                <button onClick={() => show("book")}>
                  <Plus />
                  Appointment
                </button>
              </div>
            )
          )}
        </header>
        {!modal && alert}
        {team ? (
          <article>
            {s.staff?.map((u) => (
              <div className="line" key={u.id}>
                <b>{u.name}</b>
                <span>@{u.username}</span>
                <span>{u.roles.join(", ")}</span>
              </div>
            ))}
          </article>
        ) : s.visits ? (
          <>
            <div className="row">
              <button
                className="plain"
                aria-label="Previous day"
                onClick={() => shift(-1)}
              >
                <ChevronLeft />
              </button>
              <input
                aria-label="Schedule date"
                type="date"
                value={day}
                onChange={(e) => e.target.value && date(e.target.value)}
              />
              <button
                className="plain"
                aria-label="Next day"
                onClick={() => shift(1)}
              >
                <ChevronRight />
              </button>
              <button className="plain" onClick={() => date(localDate())}>
                Today
              </button>
            </div>
            <div className="stats">
              {["Booked", "Waiting", "In consultation", "Completed"].map(
                (status) => (
                  <article key={status}>
                    {status}
                    <h2>{visits.filter((v) => v.status === status).length}</h2>
                  </article>
                ),
              )}
            </div>
            <article>
              <h3>Patient queue</h3>
              {!visits.length && (
                <div className="empty">
                  <ClipboardList size={38} />
                  <h3>
                    {s.doctors?.length
                      ? "No visits for this day"
                      : "Add a doctor to get started"}
                  </h3>
                  <p>
                    {s.doctors?.length
                      ? "Book an appointment or register a walk-in."
                      : "A Super Admin can create doctor accounts in Staff."}
                  </p>
                </div>
              )}
              {visits.map((v) => (
                <div className="line" key={v.id}>
                  <span>{v.time || "Walk-in"}</span>
                  <div>
                    <b>{v.patient}</b>
                    <p>{v.doctor}</p>
                  </div>
                  <em>{v.status}</em>
                  {v.status !== "Completed" &&
                    (v.status === "Booked" || v.doctorId === user.id) && (
                      <button
                        disabled={busy}
                        onClick={() =>
                          send({
                            action: "advance",
                            id: v.id,
                            status: v.status,
                          })
                        }
                      >
                        {v.status === "Booked"
                          ? "Check in"
                          : v.status === "Waiting"
                            ? "Start"
                            : "Finish"}
                      </button>
                    )}
                </div>
              ))}
            </article>
          </>
        ) : (
          <p>
            Signed in as {user.name}. Billing is not available in this preview.
          </p>
        )}
        <div className="note">Standalone preview · Use fictional data only</div>
      </main>
      {modal && (
        <div className="overlay">
          <form
            role="dialog"
            aria-modal="true"
            onSubmit={submit(modal === "staff" ? "staff" : "visit")}
          >
            <header>
              <h2>
                {modal === "staff"
                  ? "Add staff"
                  : modal === "walk"
                    ? "New walk-in"
                    : "New appointment"}
              </h2>
              <button
                aria-label="Close"
                type="button"
                className="plain"
                onClick={() => show("")}
              >
                <X />
              </button>
            </header>
            {modal === "staff" ? (
              <>
                <div className="pair">
                  <Identity />
                </div>
                <label>Roles</label>
                <div className="row">
                  {roles.map((r) => (
                    <label className="check" key={r}>
                      <input type="checkbox" name="role" value={r} />
                      {r}
                    </label>
                  ))}
                </div>
                <Password title="Temporary password" />
              </>
            ) : (
              <>
                <label>
                  Patient name
                  <input required name="patient" maxLength={90} />
                </label>
                <label>
                  Doctor
                  <select name="doctor">
                    {s.doctors?.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} (@{d.username})
                      </option>
                    ))}
                  </select>
                </label>
                {modal === "book" ? (
                  <div className="pair">
                    <label>
                      Date
                      <input
                        type="date"
                        required
                        name="day"
                        defaultValue={day}
                      />
                    </label>
                    <label>
                      Time
                      <input type="time" required name="time" />
                    </label>
                  </div>
                ) : (
                  <>
                    <input type="hidden" name="day" value={localDate()} />
                    <input type="hidden" name="time" value="" />
                    <p>This patient will join today's queue.</p>
                  </>
                )}
              </>
            )}
            {alert}
            <button disabled={busy}>
              {modal === "staff"
                ? "Create account"
                : modal === "walk"
                  ? "Add to queue"
                  : "Book appointment"}
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
