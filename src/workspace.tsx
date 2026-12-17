import { NavLinks } from "./NavLinks";
import { GuidedField, PaymentFields, prompts } from "./GuidedField";
import { MedicineFields, MedicineCard, EnableInventory } from "./Medicines";
import { Radio } from "lucide-react";
import { Sharing } from "./Sharing";
import { BrandingSettings, DocumentPreview, PrintCenter } from "./PrintViews";
import { Stamp } from "lucide-react";
import {
  Services,
  Stock,
  ExpiryAlert,
  Reports,
  ClinicalFee,
  ChargeFields,
} from "./BusinessViews";
import { clinicalService, pesos as money } from "./shared";
import { SlidersHorizontal, Boxes } from "lucide-react";
import { AuditLog } from "./AuditLog";
import { useEffect, useLayoutEffect, useState, FormEvent, useRef } from "react";
import {
  CalendarDays,
  Users,
  FolderHeart,
  LogOut,
  CalendarClock,
  Wallet,
  ChartColumn,
  ShieldCheck,
  Plus,
  X,
  ChevronLeft,
  ChevronRight,
  Printer,
  Search,
} from "lucide-react";
import {
  State,
  Command,
  Patient,
  Item,
  Task,
  code,
  forms,
  demographics,
  sexOptions,
  roles,
} from "./shared";
import {
  Brand,
  Identity,
  NameFields,
  Password,
  localDate,
  displayDate,
  displayTimestamp,
} from "./controls";
function age(d: string) {
  if (!d) return "Birth date missing";
  const today = localDate();
  return (
    displayDate(d) +
    " · Age " +
    (Number(today.slice(0, 4)) -
      Number(d.slice(0, 4)) -
      Number(today.slice(5) < d.slice(5)))
  );
}
type Props = {
  s: State;
  busy: boolean;
  error: string;
  fail: (x: string) => void;
  send: (c: Command) => Promise<boolean>;
};
export function Workspace({ s, busy, error, fail, send }: Props) {
  const user = s.user!,
    doctor = user.roles.includes("Doctor");
  const [page, go] = useState(s.visits ? "Schedule" : "Billing"),
    [modal, open] = useState(""),
    [centerPatient, selectCenterPatient] = useState(0),
    [query, search] = useState(""),
    [day, date] = useState(localDate()),
    [visit, pick] = useState(0),
    [task, link] = useState<Task>(),
    [section, choose] = useState("Overview"),
    [staff, employee] = useState(0),
    [original, correct] = useState(0),
    [pid, target] = useState(0),
    [filter, filterBy] = useState(""),
    [today, tick] = useState(localDate());
  useEffect(() => {
    const id = setInterval(() => tick(localDate()), 30000);
    return () => clearInterval(id);
  }, []);
  const patients = s.patients || [],
    visits = s.visits || [],
    items = s.items || [],
    tasks = s.tasks || [],
    charges = s.charges || [];
  const patient = (id: number) => patients.find((p) => p.id === id)!;
  const p = patient(s.selected || 0);
  const mine = visits.filter((v) => v.pid === p?.id).reverse();
  const assigned = mine.filter(
    (v) =>
      v.doctorId === user.id &&
      ["Completed", "In consultation"].includes(v.status),
  );
  const active = assigned.filter((v) => v.status === "In consultation");
  const scheduled = visits.filter((v) => v.day === day);
  const balance = (id: number) =>
    charges.filter((c) => c.pid === id).reduce((n, c) => n + c.amount, 0);
  const due = tasks.filter((t) => t.status !== "Closed" && t.due <= today);
  const allergy =
    items.find((i) => i.kind === "History" && i.data["Allergies and reactions"])
      ?.data["Allergies and reactions"] || "Unknown";
  const [existing, selectExisting] = useState("");
  const match = (p: Patient, q: string) =>
    [p.name, p.familyName + " " + p.firstName, p.dob, p.phone, code(p.id)]
      .join(" ")
      .toLowerCase()
      .includes(q.toLowerCase().replace(/,?\s+/g, " ").trim());
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = dialog.current;
    if (!modal || !el) return;
    el.showModal();
    return () => el.close();
  }, [modal]);
  function nav(key: string) {
    go(key);
    selectCenterPatient(0);
    search("");
    filterBy("");
    choose("Overview");
    fail("");
    window.scrollTo(0, 0);
  }
  function show(key: string, id = 0, v = 0, t?: Task) {
    clearTimeout(timer.current);
    if (key === "Edit patient")
      originalPatient.current = JSON.stringify(patient(id));
    notice("");
    fail("");
    if (key !== "Service fee") selectBill(undefined);
    selectExisting("");
    target(id);
    pick(v);
    link(t);
    open(key);
  }
  async function chart(id: number, tab = "Overview", consult = 0) {
    if (await send({ action: "chart", pid: id })) {
      nav("Chart");
      choose(tab);
      if (consult) show("Consultation", id, consult);
    }
  }
  const originalPatient = useRef("");
  const timer = useRef<number | undefined>(undefined);
  const [saved, notice] = useState("");
  useEffect(() => () => clearTimeout(timer.current), []);
  function autosave(e: FormEvent<HTMLFormElement>) {
    if (modal !== "Consultation") return;
    clearTimeout(timer.current);
    const form = e.currentTarget;
    notice("Saving draft…");
    timer.current = window.setTimeout(async () => {
      try {
        const result = await window.clinic({
          ...Object.fromEntries(new FormData(form)),
          action: "entry",
          kind: "Consultation",
          pid,
          visit,
          draft: true,
        });
        if (!result.state.user) location.reload();
        else
          notice(
            result.error ||
              (s.live?.mode === "joined"
                ? "Draft saved on host"
                : "Draft saved locally"),
          );
      } catch {
        notice("Unable to save draft");
      }
    }, 600);
  }
  const [billItem, selectBill] = useState<Item>();
  const booking = ["Walk-in", "Appointment", "Reschedule"].includes(modal),
    registration = ["New patient", "Edit patient"].includes(modal),
    entry = Object.hasOwn(forms, modal);
  const savedSex = patient(pid)?.info.Sex || "";
  const draft = items.find((i) => i.kind === "Draft" && i.visit === visit);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    clearTimeout(timer.current);
    const f = new FormData(e.currentTarget);
    if (f.has("confirm") && f.get("password") !== f.get("confirm"))
      return fail("Passwords do not match.");
    const action =
      modal === "Service fee"
        ? "serviceCharge"
        : modal === "Edit staff name"
          ? "renameStaff"
          : registration
            ? "patient"
            : booking
              ? "visit"
              : entry
                ? "entry"
                : modal === "Backup"
                  ? "backup"
                  : modal === "Add staff"
                    ? "staff"
                    : modal === "Reset password"
                      ? "reset"
                      : modal === "Review"
                        ? "resolve"
                        : modal === "Charge" || modal === "Payment"
                          ? "ledger"
                          : modal === "Missed" || modal === "Cancelled"
                            ? "cancel"
                            : "task";
    const c: Command = {
      pid,
      visit,
      reschedule: modal === "Reschedule" ? visit : 0,
      ...Object.fromEntries(f),
      action,
      kind: modal,
      roles: f.getAll("role"),
      task: task?.id,
      original,
      id: staff,
      preview:
        (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
        "preview",
      draft:
        (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
        "draft",
    };
    if (modal === "Prescription" && !s.medicines)
      return fail("Update the host to 0.9.0 before prescribing.");
    if (modal === "Prescription") {
      const fields = [
        ...forms.Prescription,
        "rxLot",
        "rxUnit",
        "rxQty",
        "rxPlan",
      ];
      const rows = f
        .getAll("Medication")
        .map((_, i) =>
          Object.fromEntries(fields.map((k) => [k, f.getAll(k)[i]])),
        );
      Object.assign(c, rows[0]);
      if (rows.length > 1) {
        if (!s.multiRx)
          return fail("Update the host to save several medicines together.");
        c.additionalMedicines = rows.slice(1);
      }
    }
    if (modal === "Edit patient") c.previous = originalPatient.current;
    if (modal === "Walk-in") {
      c.day = localDate();
      c.time = "";
    }
    if (modal === "Document") {
      const file = f.get("file") as File | null;
      if (file && file.size > 5 * 1024 * 1024)
        return fail("Maximum file size is 5 MB.");
      c.file = "";
      if (file && file.size)
        c.file = await new Promise((resolve) => {
          const r = new FileReader();
          r.onload = () => resolve(r.result);
          r.onerror = () => resolve("invalid");
          r.readAsDataURL(file);
        });
    }
    if (await send(c)) {
      open("");
      if (modal === "Backup") nav("Audit");
      if (registration) nav("Chart");
      if (booking) {
        nav("Schedule");
        date(String(c.day));
      }
      if (action === "entry") {
        choose("Timeline");
        window.scrollTo(0, 0);
      }
    }
  }
  const tabs = [
    ["Schedule", CalendarDays, s.visits],
    ["Patients", FolderHeart, s.visits],
    ["Follow-ups", CalendarClock, s.tasks],
    ["Billing", Wallet, s.charges],
    ["Print Center", Printer, s.items || s.charges],
    ["Reports", ChartColumn, s.staff || doctor],
    ["Inventory", Boxes, s.staff || s.business?.lots],
    ["Services", SlidersHorizontal, s.staff],
    ["Branding", Stamp, s.staff],
    ["Staff", Users, s.staff],
    ["Audit", ShieldCheck, s.staff],
    [
      "Live sharing",
      Radio,
      s.staff && !window.tablet && s.live?.mode !== "joined",
    ],
  ] as const;
  const add = (label: string, id = 0, secondary = false) => (
    <button
      className={secondary ? "plain" : ""}
      onClick={() => show(label, id)}
    >
      <Plus />
      {label}
    </button>
  );
  const finder = (
    <div className="finder">
      <Search size={18} />
      <input
        type="search"
        aria-label="Search patients"
        placeholder="Search patients"
        title="Search by name, patient ID, birth date or mobile"
        value={query}
        onChange={(e) => search(e.target.value)}
      />
    </div>
  );
  function taskList(list: Task[]) {
    return (
      <article>
        {!list.length && <p>No matching requests.</p>}
        {list.map((t) => (
          <div className="line" key={t.id}>
            <div>
              <button className="link" onClick={() => chart(t.pid)}>
                {patient(t.pid).name}
              </button>
              <p>
                {t.kind} · {t.assigned}
              </p>
            </div>
            <div>
              <b
                className={
                  t.due < today && t.status !== "Closed" ? "danger" : ""
                }
              >
                {t.due < today && t.status !== "Closed" ? "Overdue · " : ""}
                {displayDate(t.due)}
              </b>
              <p>
                {t.status}{" "}
                {t.booking &&
                  displayDate(visits.find((v) => v.id === t.booking)?.day)}
              </p>
              {t.details}
            </div>
            {t.status === "Open" && t.kind === "Follow-up" && (
              <button onClick={() => show("Appointment", t.pid, 0, t)}>
                Book
              </button>
            )}
            {t.status !== "Closed" &&
              doctor &&
              visits.some(
                (v) => v.id === t.visit && v.doctorId === user.id,
              ) && (
                <button
                  className="plain"
                  onClick={() => show("Review", t.pid, t.visit, t)}
                >
                  Review
                </button>
              )}
          </div>
        ))}
      </article>
    );
  }
  function queue(list: typeof visits) {
    return (
      <article>
        <h3>Patient queue</h3>
        {!list.length && (
          <div className="empty">
            <CalendarDays />
            <h3>
              {s.doctors?.length
                ? "No visits for this day"
                : "Add a doctor to get started"}
            </h3>
            <p>
              {s.doctors?.length
                ? "Book an appointment or register a walk-in."
                : "Create a doctor account in Staff."}
            </p>
          </div>
        )}
        {list.map((v) => (
          <div className="line visit-line" key={v.id}>
            <div>
              {v.time || "Walk-in"}
              <p>{displayDate(v.day)}</p>
            </div>
            <div>
              <button className="link" onClick={() => chart(v.pid)}>
                {v.patient}
              </button>
              <p>
                {code(v.pid)} · {v.doctor}
              </p>
            </div>
            <em data-status={v.status}>{v.status}</em>
            <div className="row visit-actions">
              {v.status === "Booked" && (
                <>
                  <button
                    onClick={() =>
                      send({ action: "advance", id: v.id, status: v.status })
                    }
                  >
                    Check in
                  </button>
                  <button
                    className="plain"
                    onClick={() => show("Reschedule", v.pid, v.id)}
                  >
                    Reschedule
                  </button>
                  <button
                    className="plain danger"
                    onClick={() => show("Missed", v.pid, v.id)}
                  >
                    Missed
                  </button>
                  <button
                    className="plain danger"
                    onClick={() => show("Cancelled", v.pid, v.id)}
                  >
                    Cancel
                  </button>
                </>
              )}
              {v.doctorId === user.id && v.status === "Waiting" && (
                <button
                  onClick={() =>
                    send({ action: "advance", id: v.id, status: v.status })
                  }
                >
                  Start
                </button>
              )}
              {v.doctorId === user.id && v.status === "In consultation" && (
                <>
                  <button onClick={() => chart(v.pid, "Timeline", v.id)}>
                    Consult
                  </button>
                  <button
                    className="link"
                    onClick={() =>
                      send({ action: "advance", id: v.id, status: v.status })
                    }
                  >
                    Finish
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
      </article>
    );
  }
  function print(name: string, source: string, id: number) {
    return (
      <button
        className="plain"
        type="button"
        disabled={busy}
        onClick={async () => {
          if (await send({ action: "previewDocument", source, pid: p.id, id }))
            window.scrollTo(0, 0);
        }}
      >
        <Printer />
        {name}
      </button>
    );
  }
  if (s.printView)
    return (
      <DocumentPreview
        center={page === "Print Center"}
        s={s}
        busy={busy}
        send={send}
      />
    );
  const billing = page === "Billing";
  const chartMode = page === "Chart" && p;
  const currentPage = chartMode
    ? section === "Billing" || !s.visits
      ? "Billing"
      : "Patients"
    : page;
  const visibleItems = items
    .filter((i) =>
      section === "Medications"
        ? i.kind === "Prescription" ||
          i.kind === "Correction" ||
          i.data["Current medicines"]
        : section === "Documents"
          ? ["Document", "Lab result", "Referral", "Certificate"].includes(
              i.kind,
            )
          : true,
    )
    .slice(0, section === "Overview" ? 3 : undefined);
  const patientTabs = [
    "Overview",
    ...(s.items ? ["Timeline", "Medications", "Documents"] : []),
    ...(s.visits ? ["Visits", "Requests"] : []),
    ...(s.charges ? ["Billing"] : []),
  ];
  return (
    <section className="desk">
      <nav className="workspaceNav" aria-label="Clinic navigation">
        <Brand />
        <NavLinks>
          {tabs.map(
            ([key, Icon, ok]) =>
              ok && (
                <button
                  key={key}
                  aria-current={currentPage === key ? "page" : undefined}
                  onClick={() => nav(key)}
                >
                  <Icon />
                  {key}
                  {key === "Follow-ups" && due.length > 0 && (
                    <b className="danger">{due.length}</b>
                  )}
                </button>
              ),
          )}
        </NavLinks>
        <footer>
          <div>
            <b>{user.name}</b>
            <p>{user.roles.join(", ")}</p>
          </div>
          <button
            aria-label="Sign out" title="Sign out"
            onClick={() => send({ action: "logout" })}
          >
            <LogOut />
          </button>
        </footer>
      </nav>
      <main>
        <header>
          <div>
            <div className="clinic-heading">
              <small>{s.clinic}</small>
              <button
                className="plain switch-clinic"
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm(
                      "Sign out and choose another clinic? Unsaved changes will be lost." +
                        (s.live?.mode === "hosting"
                          ? " This computer will keep hosting."
                          : ""),
                    )
                  )
                    void send({ action: "switchClinic" });
                }}
              >
                Switch clinic
              </button>
            </div>
            <h2>
              {chartMode ? p.name : page === "Staff" ? "Clinic staff" : page}
            </h2>
            {chartMode && (
              <p>
                {code(p.id)} · {age(p.dob)}
                {p.phone && " · " + p.phone}
              </p>
            )}
          </div>
          <div className="row">
            {page === "Schedule" &&
              s.staff &&
              !window.tablet &&
              s.live?.mode !== "joined" && (
                <button className="plain" onClick={() => nav("Live sharing")}>
                  <Radio />
                  Device code
                </button>
              )}
            {page === "Staff" && (
              <>
                {add("Add staff")}
                {!window.tablet && s.live?.mode !== "joined" && (
                  <button className="plain" onClick={() => show("Backup")}>
                    Backup
                  </button>
                )}
              </>
            )}
            {(page === "Schedule" || page === "Patients") &&
              add("New patient", 0, page === "Schedule" && !!s.doctors?.length)}
            {(page === "Schedule" || chartMode) && !!s.doctors?.length && (
              <>
                {add("Walk-in", chartMode ? p.id : 0, true)}
                {add("Appointment", chartMode ? p.id : 0)}
              </>
            )}
          </div>
        </header>
        {s.live && s.live.mode !== "local" && page !== "Live sharing" && (
          <div className={"live-status " + (s.live.route || "")}>
            <Radio size={17} />
            {s.live.mode === "hosting"
              ? "Hosting · " + s.live.ip
              : s.live.route === "bluetooth"
                ? "Bluetooth · " + s.clinic
                : "Wi-Fi / LAN · " + s.live.ip}
            {s.live.backup && s.live.route !== "bluetooth"
              ? " · Bluetooth backup ready"
              : ""}
            {s.live.route === "bluetooth" && s.live.backup
              ? " · Checking for Wi-Fi"
              : ""}
          </div>
        )}
        {page === "Schedule" && s.business?.lots && (
          <ExpiryAlert
            lots={s.business.lots}
            today={today}
            open={() => nav("Inventory")}
          />
        )}
        {s.live?.storageError && (
          <p role="alert">Emergency notes are unavailable on this device.</p>
        )}
        {!!s.live?.notes?.length && (
          <details className="emergency">
            <summary>
              {s.live.notes.length} local{" "}
              {s.live.notes.length === 1 ? "note" : "notes"} to review
            </summary>
            <p>
              Check each note against the host before entering anything. Nothing
              here is posted automatically.
            </p>
            {s.live.notes.map((n) => (
              <div key={n.at}>
                <small>{new Date(n.at).toLocaleString()}</small>
                <p className="saved-note">{n.text}</p>
                <button
                  className="plain"
                  disabled={busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        "Remove this reviewed note from this device?",
                      )
                    )
                      void send({ action: "dismissNote", at: n.at });
                  }}
                >
                  Mark reviewed and remove
                </button>
              </div>
            ))}
          </details>
        )}
        {page === "Live sharing" && s.live && (
          <Sharing live={s.live} busy={busy} send={send} />
        )}
        {error && !modal && <div role="alert">{error}</div>}
        {page === "Print Center" && (
          <>
            {!s.items && (
              <p className="notice">
                Your account has access to billing documents. A Doctor or Nurse
                account can print certificates, prescriptions and other clinical
                records.
              </p>
            )}
            {centerPatient && p?.id === centerPatient ? (
              <PrintCenter
                s={s}
                busy={busy}
                send={send}
                filter={filter || "All"}
                select={filterBy}
                changePatient={() => {
                  filterBy("");
                  selectCenterPatient(0);
                  window.scrollTo(0, 0);
                }}
              />
            ) : (
              <>
                <p className="print-intro">
                  Choose a patient to preview and print their saved documents.
                </p>
                {finder}
                <article>
                  {patients
                    .filter((x) => match(x, query))
                    .map((x) => (
                      <div className="line patient-line" key={x.id}>
                        <div>
                          <b>{x.name}</b>
                          <small>{code(x.id)}</small>
                        </div>
                        <span>{age(x.dob)}</span>
                        <button
                          disabled={busy}
                          onClick={async () => {
                            if (await send({ action: "chart", pid: x.id })) {
                              selectCenterPatient(x.id);
                              window.scrollTo(0, 0);
                            }
                          }}
                        >
                          View documents
                        </button>
                      </div>
                    ))}
                  {!patients.some((x) => match(x, query)) && (
                    <p>No matching patients.</p>
                  )}
                </article>
              </>
            )}
          </>
        )}
        {page === "Schedule" && (
          <>
            <div className="row day-picker">
              <button
                className="plain"
                aria-label="Previous day"
                onClick={() => {
                  const d = new Date(day + "T12:00");
                  d.setDate(d.getDate() - 1);
                  date(localDate(d));
                }}
              >
                <ChevronLeft />
              </button>
              <input
                type="date"
                aria-label="Schedule date"
                value={day}
                onChange={(e) => e.target.value && date(e.target.value)}
              />
              <button
                className="plain"
                aria-label="Next day"
                onClick={() => {
                  const d = new Date(day + "T12:00");
                  d.setDate(d.getDate() + 1);
                  date(localDate(d));
                }}
              >
                <ChevronRight />
              </button>
              <button className="plain" onClick={() => date(localDate())}>
                Today
              </button>
              {due.length > 0 && (
                <button className="plain" onClick={() => nav("Follow-ups")}>
                  {due.length} due for review
                </button>
              )}
            </div>
            <div className="stats">
              {["Booked", "Waiting", "In consultation", "Completed"].map(
                (status) => (
                  <article key={status}>
                    {status}
                    <h2>
                      {scheduled.filter((v) => v.status === status).length}
                    </h2>
                  </article>
                ),
              )}
            </div>
            {queue(scheduled)}
          </>
        )}
        {billing && s.medicines?.some((r) => !r.outcome) && (
          <article>
            <h3>Medicines awaiting a decision</h3>
            {patients
              .filter((x) =>
                s.medicines!.some((r) => r.pid === x.id && !r.outcome),
              )
              .map((x) => (
                <div key={x.id} className="line">
                  <div>
                    <b>{x.name}</b>
                    <p>
                      {code(x.id)} ·{" "}
                      {
                        s.medicines!.filter((r) => r.pid === x.id && !r.outcome)
                          .length
                      }{" "}
                      pending
                    </p>
                  </div>
                  <button onClick={() => chart(x.id, "Billing")}>
                    View medicines
                  </button>
                </div>
              ))}
          </article>
        )}
        {(page === "Patients" || billing) && (
          <>
            {finder}
            <article>
              {patients
                .filter((x) => match(x, query))
                .map((x) => (
                  <div className="line patient-line" key={x.id}>
                    <div>
                      <button
                        className="link"
                        onClick={() =>
                          chart(x.id, billing ? "Billing" : "Overview")
                        }
                      >
                        {x.name}
                      </button>
                      <small>{code(x.id)}</small>
                    </div>
                    <span>{age(x.dob)}</span>
                    <span>
                      {billing ? money(balance(x.id)) : x.phone || "—"}
                    </span>
                    <button
                      className="plain"
                      onClick={() =>
                        chart(x.id, billing ? "Billing" : "Overview")
                      }
                    >
                      {billing ? "Account" : "Open chart"}
                    </button>
                  </div>
                ))}
              {!patients.some((x) => match(x, query)) && (
                <p>No patients found.</p>
              )}
            </article>
          </>
        )}
        {chartMode && (
          <>
            {s.items && (
              <div className="notice">
                <b>Allergies and reactions</b> · {allergy}
              </div>
            )}
            <div className="row subtabs">
              {patientTabs.map((k) => (
                <button
                  aria-pressed={section === k}
                  key={k}
                  onClick={() => choose(k)}
                >
                  {k}
                </button>
              ))}
            </div>
            {s.items &&
              ["Overview", "Timeline", "Medications", "Documents"].includes(
                section,
              ) && (
                <div
                  className="row tools chart-tools"
                  role="group"
                  aria-label="Add to chart"
                >
                  {[
                    "History",
                    "Vitals",
                    "Lab result",
                    "Document",
                    ...(doctor
                      ? [
                          "Prescription",
                          "Certificate",
                          "Referral",
                          "Follow-up",
                          "Lab",
                        ]
                      : []),
                  ].map((k) => (
                    <button
                      className="plain"
                      key={k}
                      onClick={() =>
                        show(
                          k,
                          p.id,
                          active[0]?.id ||
                            (k === "Certificate" ? 0 : assigned[0]?.id) ||
                            0,
                        )
                      }
                    >
                      <Plus />
                      {k}
                    </button>
                  ))}
                  {active.map((v) => (
                    <button
                      key={v.id}
                      onClick={() => show("Consultation", p.id, v.id)}
                    >
                      Consult · {displayDate(v.day)} #{v.id}
                    </button>
                  ))}
                </div>
              )}
            {section === "Overview" && (
              <article>
                <header>
                  <h3>Patient information</h3>
                  {s.visits && (
                    <button
                      className="plain"
                      onClick={() => show("Edit patient", p.id)}
                    >
                      Edit patient
                    </button>
                  )}
                </header>
                <div className="details">
                  {Object.entries({
                    "First name": p.firstName,
                    "Family name": p.familyName,
                    "Date of birth": displayDate(p.dob),
                    ...p.info,
                  }).map(([k, v]) => (
                    <div key={k}>
                      <p>{k}</p>
                      {v || "—"}
                    </div>
                  ))}
                </div>
              </article>
            )}
            {section === "Visits" && queue(mine)}
            {section === "Requests" &&
              taskList(tasks.filter((t) => t.pid === p.id))}
            {section === "Billing" &&
              s.medicines?.some((r) => r.pid === p.id) && (
                <article>
                  <h3>Prescribed medicines</h3>
                  {s.medicines
                    .filter((r) => r.pid === p.id)
                    .map((r) => (
                      <MedicineCard
                        key={r.id + "-" + r.line}
                        order={r}
                        s={s}
                        busy={busy}
                        send={send}
                      />
                    ))}
                </article>
              )}
            {section === "Billing" && (
              <article>
                <header>
                  <div>
                    <small>OUTSTANDING</small>
                    <h2>{money(balance(p.id))}</h2>
                  </div>
                  <div className="row">
                    {add("Charge", p.id, balance(p.id) > 0)}
                    {balance(p.id) > 0 && add("Payment", p.id)}
                    {charges.some((c) => c.pid === p.id) &&
                      print("Statement", "statement", 0)}
                  </div>
                </header>
                {charges
                  .filter((c) => c.pid === p.id)
                  .map((c) => (
                    <div className="line ledger-line" key={c.id}>
                      <div>
                        {c.description}
                        <p>
                          #{c.id} · {c.author}
                        </p>
                      </div>
                      <span>{displayTimestamp(c.at)}</span>
                      <b>{money(c.amount)}</b>
                      {c.amount < 0 && print("Receipt", "receipt", c.id)}
                    </div>
                  ))}
              </article>
            )}
            {s.items && (
              <>
                {["Timeline", "Medications", "Documents", "Overview"].includes(
                  section,
                ) && (
                  <>
                    <h3>
                      {section === "Overview" ? "Recent entries" : section}
                    </h3>
                    {!visibleItems.length && (
                      <article className="empty">
                        <p>
                          {section === "Medications"
                            ? "No medications recorded yet."
                            : section === "Documents"
                              ? "No documents recorded yet."
                              : "No clinical entries yet."}
                        </p>
                      </article>
                    )}
                    {visibleItems.map((i) => (
                      <article key={i.id || "d" + i.visit}>
                        <header>
                          <div>
                            <small>
                              {i.kind} {i.id ? "#" + i.id : ""}{" "}
                              {i.visit ? " · Visit #" + i.visit : ""}
                            </small>
                            <p>
                              {i.author} ·{" "}
                              {i.at ? displayTimestamp(i.at) : "Saved locally"}
                            </p>
                          </div>
                          <div className="row">
                            {doctor &&
                              i.id > 0 &&
                              clinicalService[i.kind] &&
                              assigned.some((v) => v.id === i.visit) &&
                              (charges.some((c) => c.entryId === i.id) ? (
                                <small>Billed</small>
                              ) : (
                                <button
                                  className="plain"
                                  onClick={() => {
                                    selectBill(i);
                                    show("Service fee", p.id);
                                  }}
                                >
                                  Add fee
                                </button>
                              ))}
                            {doctor && !!i.id && (
                              <button
                                className="plain"
                                onClick={() => {
                                  correct(i.id);
                                  show("Correction", p.id, i.visit || 0);
                                }}
                              >
                                Correct
                              </button>
                            )}
                            {!!i.id && print("Print", "entry", i.id)}
                          </div>
                        </header>
                        {i.kind === "Prescription" &&
                          s.medicines
                            ?.filter((r) => r.id === i.id)
                            .map((r) => (
                              <MedicineCard
                                key={r.id + "-" + r.line}
                                order={r}
                                s={s}
                                busy={busy}
                                send={send}
                              />
                            ))}
                        {Object.entries(i.data)
                          .filter(([k, v]) => k !== "file" && v)
                          .map(([k, v]) => (
                            <div className="entry" key={k}>
                              <b>{k}</b> {v}
                            </div>
                          ))}
                        {i.data.file && (
                          <a
                            href={i.data.file}
                            download={
                              "document-" +
                              i.id +
                              "." +
                              i.data.file.split(";")[0].split("/")[1]
                            }
                          >
                            Save attachment
                          </a>
                        )}
                      </article>
                    ))}
                  </>
                )}
              </>
            )}
          </>
        )}
        {page === "Follow-ups" && (
          <>
            <div className="row subtabs">
              {["Active", "Due", "Closed", "All"].map((k) => (
                <button
                  aria-pressed={(filter || "Active") === k}
                  key={k}
                  onClick={() => filterBy(k)}
                >
                  {k}
                </button>
              ))}
            </div>
            {taskList(
              tasks.filter(
                (t) =>
                  filter === "All" ||
                  (filter === "Due"
                    ? due.includes(t)
                    : filter === "Closed"
                      ? t.status === "Closed"
                      : t.status !== "Closed"),
              ),
            )}
          </>
        )}
        {page === "Branding" && s.staff && (
          <BrandingSettings
            addDoctor={() => show("Add staff")}
            s={s}
            busy={busy}
            send={send}
          />
        )}
        {page === "Staff" && (
          <article>
            {s.staff?.map((u) => (
              <div className="line" key={u.id}>
                <div>
                  <b>{u.name}</b>
                  <button
                    className="link"
                    onClick={() => {
                      employee(u.id);
                      show("Edit staff name");
                    }}
                  >
                    Edit name
                  </button>
                </div>
                <span>@{u.username}</span>
                <span>
                  {u.roles.join(", ")} {u.disabled ? " · Inactive" : ""}
                </span>
                {u.id !== user.id && (
                  <button
                    className="link"
                    onClick={() =>
                      send({
                        action: u.disabled ? "enable" : "suspend",
                        id: u.id,
                      })
                    }
                  >
                    {u.disabled ? "Activate" : "Deactivate"}
                  </button>
                )}
                {u.id !== user.id && (
                  <button
                    className="plain"
                    onClick={() => {
                      employee(u.id);
                      show("Reset password");
                    }}
                  >
                    Reset password
                  </button>
                )}
              </div>
            ))}
          </article>
        )}
        {page === "Audit" && s.staff && (
          <AuditLog
            key={today.slice(0, 7)}
            data={s.audit}
            busy={busy}
            send={send}
          />
        )}
        {page === "Reports" && <Reports s={s} busy={busy} send={send} />}
        {page === "Services" && s.staff && (
          <Services s={s} busy={busy} send={send} />
        )}
        {page === "Inventory" && s.staff && !s.business?.inventory && (
          <EnableInventory s={s} send={send} busy={busy} />
        )}
        {page === "Inventory" && s.business?.lots && (
          <Stock s={s} busy={busy} send={send} />
        )}
        <div className="note">Preview · Use fictional data only</div>
      </main>
      {modal && (
        <dialog
          ref={dialog}
          className="overlay"
          aria-labelledby="modal-title"
          onCancel={(e) => {
            e.preventDefault();
            if (!busy) show("");
          }}
        >
          <form
            key={modal}

            onSubmit={submit}
            onInput={autosave}
          >
            <header>
              <div>
                <h2 id="modal-title">
                  {modal === "Appointment"
                    ? "New appointment"
                    : modal === "Walk-in"
                      ? "New walk-in"
                      : modal}
                </h2>
                {pid > 0 && (
                  <p>
                    {patient(pid).name} · {code(pid)} ·{" "}
                    {displayDate(patient(pid).dob)}
                  </p>
                )}
              </div>
              <button
                type="button"
                disabled={busy}
                className="plain"
                aria-label="Close"
                onClick={() => show("")}
              >
                <X />
              </button>
            </header>
            <div className="dialog-body">
              {modal === "Edit staff name" && (
                <div className="pair">
                  <NameFields person={s.staff?.find((u) => u.id === staff)} />
                </div>
              )}
              {registration && (
                <div className="pair">
                  <NameFields person={patient(pid)} />
                  <label>
                    Date of birth
                    <input
                      type="date"
                      max={today}
                      required
                      name="dob"
                      defaultValue={patient(pid)?.dob}
                    />
                  </label>
                  {demographics.map((n) => (
                    <label key={n}>
                      {n}
                      {n === "Sex" ? (
                        <select name="Sex" defaultValue={savedSex}>
                          <option value="">Select sex</option>
                          {savedSex && !sexOptions.includes(savedSex) && (
                            <option value={savedSex}>
                              {savedSex} (previous entry)
                            </option>
                          )}
                          {sexOptions.map((value) => (
                            <option key={value} value={value}>
                              {value}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          name={n}
                          placeholder={prompts[n]}
                          defaultValue={patient(pid)?.info[n]}
                        />
                      )}
                    </label>
                  ))}
                </div>
              )}
              {booking && (
                <>
                  {!pid && (
                    <>
                      <label>
                        Existing patient
                        <select
                          name="pid"
                          value={existing}
                          onChange={(e) => selectExisting(e.target.value)}
                        >
                          <option value="">Register a new patient</option>
                          {patients.map((x) => (
                            <option value={x.id} key={x.id}>
                              {x.name} · {displayDate(x.dob)} · {code(x.id)}
                            </option>
                          ))}
                        </select>
                      </label>
                      {!existing && (
                        <div className="pair">
                          <NameFields />
                        </div>
                      )}
                    </>
                  )}
                  <label>
                    Doctor
                    <select
                      name="doctor"
                      defaultValue={
                        visits.find((v) => v.id === (task?.visit || visit))
                          ?.doctorId
                      }
                    >
                      {s.doctors?.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} (@{d.username})
                        </option>
                      ))}
                    </select>
                  </label>
                  {modal !== "Walk-in" ? (
                    <div className="pair">
                      <label>
                        Date
                        <input
                          type="date"
                          name="day"
                          required
                          defaultValue={
                            task?.due ||
                            visits.find((v) => v.id === visit)?.day ||
                            day
                          }
                        />
                      </label>
                      <label>
                        Time
                        <input type="time" name="time" required />
                      </label>
                    </div>
                  ) : (
                    <p>Join today's waiting queue.</p>
                  )}
                </>
              )}
              {modal === "Add staff" && (
                <>
                  <div className="pair">
                    <Identity />
                  </div>
                  <div className="row">
                    {roles.map((r) => (
                      <label className="check" key={r}>
                        <input
                          type="checkbox"
                          name="role"
                          value={r}
                          defaultChecked={page === "Branding" && r === "Doctor"}
                          required={page === "Branding" && r === "Doctor"}
                        />
                        {r}
                      </label>
                    ))}
                  </div>
                </>
              )}
              {modal === "Backup" && (
                <>
                  <p>
                    Save an encrypted copy of the entire clinic to a new file.
                    Keep this passphrase separately. Restore is available during
                    first setup.
                  </p>
                  <Password title="Backup passphrase" />
                </>
              )}
              {["Add staff", "Reset password"].includes(modal) && (
                <Password title="Temporary password" />
              )}
              {(modal === "Charge" || modal === "Service fee") && (
                <ChargeFields b={s.business!} item={billItem} />
              )}
              {modal === "Payment" && (
                <>
                  <label>
                    Amount (₱)
                    <input
                      name="amount"
                      placeholder="0.00"
                      type="number"
                      min=".01"
                      step=".01"
                      required
                    />
                  </label>
                  <PaymentFields />
                </>
              )}
              {["Missed", "Cancelled"].includes(modal) && (
                <p>
                  Mark this booking as {modal.toLowerCase()}? Any linked
                  follow-up will return to the open list.
                </p>
              )}
              {[
                "Prescription",
                "Certificate",
                "Referral",
                "Follow-up",
                "Lab",
                "Vitals",
                "Document",
                "Lab result",
                "History",
              ].includes(modal) && (
                <label>
                  Linked visit
                  <select
                    name="visit"
                    required
                    defaultValue={
                      visit ||
                      (["Certificate", "Prescription"].includes(modal)
                        ? "standalone"
                        : "")
                    }
                  >
                    {["Certificate", "Prescription"].includes(modal) && (
                      <option value="standalone">
                        New {modal.toLowerCase()}-only visit today
                      </option>
                    )}
                    {["Vitals", "History", "Document", "Lab result"].includes(
                      modal,
                    ) && <option value="0">General patient record</option>}
                    {(["Vitals", "History", "Document", "Lab result"].includes(
                      modal,
                    )
                      ? mine
                      : assigned
                    ).map((v) => (
                      <option key={v.id} value={v.id}>
                        {displayDate(v.day)} · #{v.id} · {v.doctor}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {modal === "Referral" && !assigned.length && (
                <p className="notice">
                  Start a visit assigned to you before issuing this document.
                </p>
              )}
              {modal === "Prescription" && (
                <MedicineFields business={s.business!} multi={!!s.multiRx} />
              )}
              {modal === "Prescription" && (
                <p className="notice">Allergies and reactions · {allergy}</p>
              )}
              {entry && modal !== "Prescription" && (
                <div
                  className={
                    ["Consultation", "History", "Correction"].includes(modal)
                      ? "stack"
                      : "pair"
                  }
                >
                  {forms[modal].map((n) =>
                    n === "Purpose" ? (
                      <GuidedField
                        key={n}
                        name={n}
                        label="Purpose"
                        prompt="Select a purpose"
                        options={[
                          "Work attendance",
                          "School attendance",
                          "Return to work",
                          "Return to school",
                          "Travel",
                          "Insurance",
                        ]}
                        custom="Describe the purpose of the certificate"
                      />
                    ) : n === "Outcome" ? (
                      <GuidedField
                        key={n}
                        name={n}
                        label="Outcome"
                        prompt="Select a contact outcome"
                        options={[
                          "Reached patient",
                          "No answer",
                          "Left a message",
                          "Rescheduled",
                          "Declined follow-up",
                        ]}
                        custom="Describe the contact outcome"
                      />
                    ) : (
                      <label key={n}>
                        {n}
                        {[
                          "Consultation",
                          "History",
                          "Correction",
                          "Lab result",
                          "Document",
                          "Certificate",
                        ].includes(modal) ? (
                          <textarea
                            name={n}
                            placeholder={
                              n === "Reason"
                                ? "Why this record needs correction"
                                : prompts[n]
                            }
                            defaultValue={
                              modal === "Consultation" ? draft?.data[n] : ""
                            }
                          />
                        ) : (
                          <input
                            name={n}
                            placeholder={
                              n === "Reason"
                                ? "Reason for referral and question to address"
                                : prompts[n]
                            }
                          />
                        )}
                      </label>
                    ),
                  )}
                </div>
              )}
              {entry && clinicalService[modal] && (
                <ClinicalFee b={s.business!} kind={modal} />
              )}
              {modal === "Document" && !window.tablet && (
                <label>
                  Attachment · PDF, JPG or PNG, up to 5 MB
                  <input
                    type="file"
                    name="file"
                    accept="image/png,image/jpeg,application/pdf"
                  />
                </label>
              )}
              {["Consultation", "Follow-up", "Lab"].includes(modal) && (
                <>
                  <label>
                    {modal === "Consultation"
                      ? "Follow-up date (optional)"
                      : "Due date"}
                    <input
                      type="date"
                      name="due"
                      required={modal !== "Consultation"}
                      defaultValue={draft?.data.due}
                    />
                  </label>
                  {modal === "Lab" ? (
                    <GuidedField
                      name="details"
                      label="Test requested"
                      prompt="Select a test"
                      options={[
                        "Complete blood count",
                        "Urinalysis",
                        "Fasting blood glucose",
                        "Lipid profile",
                        "HbA1c",
                      ]}
                      custom="Enter the full test request"
                      multiline
                    />
                  ) : (
                    <GuidedField
                      name="details"
                      label="Follow-up reason"
                      prompt="Select a reason"
                      options={[
                        "Review results",
                        "Medication review",
                        "Monitor progress",
                        "Repeat examination",
                        "Post-procedure check",
                      ]}
                      custom="Enter follow-up reason and details"
                      required={modal !== "Consultation"}
                      initial={draft?.data.details}
                    />
                  )}
                </>
              )}
              {modal === "Review" && (
                <label>
                  Review outcome and next steps
                  <textarea
                    name="outcome"
                    placeholder="Findings, action taken and next steps"
                    required
                  />
                </label>
              )}
            </div>
            <div className="dialog-footer">
              {error && <div role="alert">{error}</div>}
              {modal === "Consultation" && <p aria-live="polite">{saved}</p>}
              <div className="row">
                {modal === "Consultation" && (
                  <button
                    className="plain"
                    formNoValidate
                    value="draft"
                    disabled={busy}
                  >
                    Save draft
                  </button>
                )}
                <button
                  disabled={busy}
                  className={
                    ["Prescription", "Certificate", "Referral"].includes(modal)
                      ? "plain"
                      : ""
                  }
                >
                  {(
                    {
                      "Walk-in": "Add to queue",
                      Appointment: "Book appointment",
                      "Add staff": "Create account",
                      Consultation: "Sign and finish visit",
                      Review: "Close request",
                    } as Record<string, string>
                  )[modal] || "Save"}
                </button>
                {["Prescription", "Certificate", "Referral"].includes(
                  modal,
                ) && (
                  <button disabled={busy} value="preview">
                    <Printer />
                    Save &amp; preview
                  </button>
                )}
              </div>
            </div>
          </form>
        </dialog>
      )}
    </section>
  );
}
