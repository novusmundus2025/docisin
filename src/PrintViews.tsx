import { GuidedField } from "./GuidedField";
import { useState, useRef, useEffect } from "react";
import { Printer, ArrowLeft } from "lucide-react";
import {
  defaultBranding,
  documentTypes,
  emptyCredentials,
  code,
  pesos,
  type PrintData,
  type PrintView,
  type Branding,
  type DocumentType,
  type Command,
  type State,
} from "./shared";
import { displayDate, displayTimestamp } from "./controls";
import "./print.css";
type Props = {
  s: State;
  busy: boolean;
  send: (c: Command) => Promise<boolean>;
};
const titles: Record<DocumentType, string> = {
  "Payment receipt": "Payment receipt",
  Statement: "Statement of account",
  Prescription: "Prescription",
  Certificate: "Medical certificate",
  Referral: "Referral",
  "Clinical note": "Clinical note",
};
function Sheet({
  doc: d,
  brand: b,
  reprint,
}: Pick<PrintView, "doc" | "brand" | "reprint">) {
  const t = b.templates[d.type],
    data = d.data || {},
    receipt = d.type === "Payment receipt",
    rx = d.type === "Prescription",
    cert = d.type === "Certificate",
    doctor = d.credentials,
    signer = receipt ? d.attendingDoctor : d.author,
    qualification = doctor?.qualification.trim();
  const ref =
    {
      Statement: "SOA",
      "Payment receipt": "PAY",
      Prescription: "RX",
      Referral: "REF",
      Certificate: "CERT",
      "Clinical note": "NOTE",
    }[d.type] +
    "-" +
    String(d.id).padStart(6, "0");
  return (
    <div className="paper" data-paper={t.paper}>
      <div className="letterhead" data-position={b.position}>
        {t.logo && b.logo && (
          <img data-size={b.size} alt="Clinic logo" src={b.logo} />
        )}
        <div>
          <strong>{b.name}</strong>
          {b.registered && b.registered !== b.name && <div>{b.registered}</div>}
          <div>{b.address}</div>
          <div>
            {[b.contact, b.email, b.website].filter(Boolean).join(" · ")}
          </div>
          <div>{b.header}</div>
        </div>
      </div>
      <div className="paper-meta">
        <b>{cert ? data.Type || titles.Certificate : titles[d.type]}</b>
        <span>
          {ref}
          {reprint && " · REPRINT"}
        </span>
      </div>
      <div className="paper-person">
        <div>
          <strong>{d.patient}</strong>
          <div>
            {code(d.pid)}
            {d.dob && " · Born " + displayDate(d.dob)}
          </div>
        </div>
        <div>
          {displayTimestamp(d.at)}
          {d.visit ? <div>Visit #{d.visit}</div> : null}
        </div>
      </div>
      <div className="paper-body">
        {t.watermark && b.logo && (
          <img src={b.logo} className="watermark" alt="" />
        )}
        {receipt && d.lines ? (
          <>
            <div className="paper-total">
              <span>Amount received</span>
              <b>{pesos(-d.lines[0].amount)}</b>
            </div>
            <div className="paper-row">
              Payment details <b>{d.lines[0].description}</b>
            </div>
            <div className="paper-row">
              Balance after payment <b>{pesos(d.balance!)}</b>
            </div>
            <div className="paper-row">
              Received by <b>{d.author}</b>
            </div>
          </>
        ) : d.lines ? (
          <>
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Description</th>
                  <th>Amount</th>
                </tr>
              </thead>
              <tbody>
                {d.lines.map((l, i) => (
                  <tr key={i}>
                    <td>{displayTimestamp(l.at).split(" · ")[0]}</td>
                    <td>
                      {l.amount < 0 ? "Payment · " : ""}
                      {l.description}
                    </td>
                    <td>{pesos(l.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="paper-total">
              Balance due <b>{pesos(d.balance!)}</b>
            </div>
            <div>Prepared by {d.author}</div>
          </>
        ) : rx ? (
          (d.rxItems || [data]).map((data, index) => (
            <div key={index} className="rx-item">
              <div className="rx">
                <span>{d.rxItems ? index + 1 + "." : "℞"}</span>
                <strong>
                  {data.Medication} {data.Strength}
                </strong>
              </div>
              <div className="rx-directions">
                {[data.Dose, data.Route, data.Frequency, data.Duration]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
              <div>{data.Instructions}</div>
              {data.Quantity && (
                <div className="paper-field">
                  <b>Prescribed quantity · {data.Quantity}</b>
                  <div>{data.Supply}</div>
                </div>
              )}
            </div>
          ))
        ) : cert ? (
          <>
            <div className="purpose">Purpose · {data.Purpose}</div>
            <div className="attestation">{data.Statement}</div>
          </>
        ) : (
          <>
            {Object.entries(data).map(
              ([k, v]) =>
                v && (
                  <div className="paper-field" key={k}>
                    <b>{k}</b>
                    <div>{v}</div>
                  </div>
                ),
            )}
            {!doctor && <div>Recorded by {d.author}</div>}
          </>
        )}
      </div>
      <div className="sign-block" data-side={t.stampSide}>
        {t.stamp && b.stamp && <img src={b.stamp} alt="Clinic stamp" />}
        <div className="signer">
          <div className="ink-space" />
          <div className="sign-label">Doctor’s signature</div>
          {doctor && signer && (
            <>
              <strong>
                {[
                  signer,
                  qualification?.toLowerCase() !==
                    signer.trim().toLowerCase() && qualification,
                ]
                  .filter(Boolean)
                  .join(", ")}
              </strong>
              <div>{doctor.specialty}</div>
              <div>
                {[
                  doctor.prc && "PRC " + doctor.prc,
                  doctor.ptr && "PTR " + doctor.ptr,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
            </>
          )}
        </div>
      </div>
      <div className="paper-end">
        {b.footer && <div>{b.footer}</div>}
        {d.lines && <b>THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX.</b>}
        <div>DocIsIn preview · Sample only</div>
      </div>
    </div>
  );
}
declare global {
  interface Window {
    ClinicPrinter?: {
      print: (html: string, paper: string) => void;
      choosingImage: () => boolean;
    };
  }
}
async function printSheet(
  el: HTMLElement,
  paper: string,
  cancelled: () => boolean,
) {
  await Promise.all(
    Array.from(el.querySelectorAll("img")).map((i) => i.decode()),
  );
  if (cancelled()) return;
  if (window.ClinicPrinter) {
    const styles = Array.from(document.styleSheets)
      .flatMap((s) => Array.from(s.cssRules).map((r) => r.cssText))
      .join("\n");
    window.ClinicPrinter.print(
      '<!doctype html><html><head><meta charset="UTF-8"><style>' +
        styles +
        "</style></head><body>" +
        el.outerHTML +
        "</body></html>",
      paper,
    );
  } else window.print();
}
export function DocumentPreview({
  s,
  busy,
  send,
  center,
}: Props & { center: boolean }) {
  const view = s.printView!;
  const [printing, set] = useState(false);
  const [failure, fail] = useState("");
  const sheet = useRef<HTMLDivElement>(null);
  const paper = view.brand.templates[view.doc.type].paper;
  useEffect(() => {
    if (!printing || busy) return;
    const el = sheet.current!;
    let cancelled = false;
    async function run() {
      try {
        await printSheet(el, paper, () => cancelled);
      } catch {
        fail(
          "Could not prepare the document for printing. Check the clinic images and try again.",
        );
      } finally {
        if (!cancelled) set(false);
      }
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, [printing, busy, paper]);
  return (
    <main className="print-screen">
      <div className="print-toolbar">
        <button
          className="plain"
          disabled={printing || busy}
          onClick={() => send({ action: "state" })}
        >
          <ArrowLeft />
          {center ? "Back to Print Center" : "Back to chart"}
        </button>
        <b>Print preview · {paper}</b>
        <button
          disabled={printing || busy}
          onClick={async () => {
            fail("");
            if (await send(view.request)) set(true);
          }}
        >
          <Printer />
          {view.reprint ? "Reprint" : "Print"}
        </button>
      </div>
      <p>
        The doctor signs the printed copy by hand. The first print request saves
        this version, even if the print dialog is canceled.
      </p>
      {failure && <div role="alert">{failure}</div>}
      <div ref={sheet} className="print-page">
        <Sheet {...view} />
      </div>
    </main>
  );
}
async function imageData(file: File) {
  if (!["image/png", "image/jpeg"].includes(file.type) || file.size > 5000000)
    throw Error("Choose a PNG or JPEG up to 5 MB.");
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    for (const edge of [700, 480, 320]) {
      const scale = Math.min(1, edge / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      canvas
        .getContext("2d")!
        .drawImage(image, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL("image/png");
      if (url.length <= 700000) return url;
    }
    throw Error("Please choose a smaller image.");
  } finally {
    image.close();
  }
}
export function BrandingSettings({
  s,
  busy,
  send,
  addDoctor,
}: Props & { addDoctor: () => void }) {
  const [b, change] = useState(s.branding!),
    [type, select] = useState<DocumentType>("Prescription"),
    [gray, mono] = useState(false),
    [error, fail] = useState(""),
    [saved, mark] = useState(false),
    [loading, load] = useState(false);
  const proof = useRef<HTMLDivElement>(null);
  const [testing, setTesting] = useState(false);
  const [printError, setPrintError] = useState("");
  async function testPrint() {
    setTesting(true);
    setPrintError("");
    try {
      if (!(await send({ action: "testPrint" }))) return;
      const el = proof.current;
      if (!el) return;
      const copy = el.cloneNode(true) as HTMLDivElement;
      copy.className = "print-page sample-print" + (gray ? " gray" : "");
      if (window.ClinicPrinter) copy.classList.remove("sample-print");
      else document.body.append(copy);
      try {
        await printSheet(copy, t.paper, () => !el.isConnected);
      } finally {
        copy.remove();
      }
    } catch {
      setPrintError(
        "Unable to prepare the sample. Check the images and try again.",
      );
    } finally {
      setTesting(false);
    }
  }
  const doctors = s.staff!.filter((u) => u.roles.includes("Doctor"));
  const [selected, pick] = useState<number>();
  const doctor =
    doctors.find((d) => d.id === selected) ??
    doctors.find((d) => !d.disabled) ??
    doctors[0];
  const cred = (doctor && b.doctors[doctor.id]) || emptyCredentials;
  const t = b.templates[type];
  function update(patch: Partial<Branding>) {
    mark(false);
    change((old) => ({ ...old, ...patch }));
  }
  function template(patch: Partial<typeof t>) {
    update({ templates: { ...b.templates, [type]: { ...t, ...patch } } });
  }
  const financial = type === "Payment receipt" || type === "Statement";
  const [at] = useState(() => new Date().toISOString());
  const sample: PrintData = {
    type,
    pid: 1,
    patient: "Sample Patient",
    id: 1,
    at,
    author: financial ? "Sample Cashier" : doctor?.name || "Sample Doctor",
    attendingDoctor: type === "Payment receipt" ? doctor?.name : undefined,
    credentials: type === "Statement" || !doctor ? undefined : cred,
    data:
      type === "Prescription"
        ? {
            Medication: "Sample medicine",
            Strength: "XX mg",
            Dose: "Sample dose",
            Instructions: "Preview only. Do not dispense.",
          }
        : type === "Certificate"
          ? {
              Purpose: "Sample purpose",
              Statement: "The doctor’s statement will appear here.",
            }
          : { Notes: "Sample clinical text." },
    lines: financial
      ? [
          {
            at,
            amount: type === "Statement" ? 50000 : -50000,
            description: type === "Statement" ? "Consultation" : "Cash",
          },
        ]
      : undefined,
    balance: type === "Statement" ? 50000 : 0,
  };
  return (
    <div className="branding-grid">
      <form
        className="brand-editor"
        onSubmit={async (e) => {
          e.preventDefault();
          mark(await send({ action: "branding", branding: b }));
        }}
      >
        <article>
          <h3>Doctor credentials</h3>
          {doctor ? (
            <>
              <p>
                These details appear below the signature line on new
                prescriptions, certificates, referrals and payment receipts.
                Receipts use the attending doctor when identifiable. The cashier
                appears separately.
              </p>
              <label>
                Doctor
                <select
                  value={doctor.id}
                  onChange={(e) => pick(Number(e.target.value))}
                >
                  {doctors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} · @{d.username}
                      {d.disabled ? " (suspended)" : ""}
                    </option>
                  ))}
                </select>
              </label>
              {Object.entries({
                qualification: "Credentials after name (e.g. MD)",
                specialty: "Specialization",
                prc: "PRC license number",
                ptr: "PTR number",
              }).map(([k, label]) =>
                k === "specialty" ? (
                  <GuidedField
                    key={doctor.id + "-specialty"}
                    name="specialty"
                    label={label}
                    initial={cred.specialty}
                    prompt="Select a specialty (optional)"
                    required={false}
                    options={[
                      "General Practice",
                      "Family Medicine",
                      "Internal Medicine",
                      "Pediatrics",
                      "Obstetrics and Gynecology",
                      "General Surgery",
                      "Dermatology",
                      "Ophthalmology",
                      "Psychiatry",
                    ]}
                    custom="Enter the doctor's specialty"
                    maxLength={120}
                    onValue={(specialty) =>
                      update({
                        doctors: {
                          ...b.doctors,
                          [doctor.id]: { ...cred, specialty },
                        },
                      })
                    }
                  />
                ) : (
                  <label key={k}>
                    {label}
                    <input
                      name={k}
                      placeholder={
                        k === "qualification"
                          ? "MD – the name is added automatically"
                          : k === "prc"
                            ? "Enter PRC license number"
                            : "Enter PTR number"
                      }
                      value={cred[k as keyof typeof cred]}
                      maxLength={["prc", "ptr"].includes(k) ? 50 : 120}
                      onChange={(e) =>
                        update({
                          doctors: {
                            ...b.doctors,
                            [doctor.id]: { ...cred, [k]: e.target.value },
                          },
                        })
                      }
                    />
                  </label>
                ),
              )}
            </>
          ) : (
            <>
              <p>
                No staff account has the Doctor role. Add a doctor to enter
                their qualifications, specialization, PRC license number and PTR
                number.
              </p>
              <button type="button" disabled={busy} onClick={addDoctor}>
                Add doctor
              </button>
            </>
          )}
        </article>
        <article>
          <h3>Clinic letterhead</h3>
          <p>
            Use clinic artwork only. Keep all personal signatures off uploaded
            images.
          </p>
          {(["logo", "stamp"] as const).map((k) => (
            <div key={k} className="upload-row">
              <label>
                Clinic {k}
                <input
                  disabled={loading || busy}
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (!f) return;
                    load(true);
                    fail("");
                    try {
                      update({ [k]: await imageData(f) });
                    } catch {
                      fail(
                        "Unable to load image. Choose a valid PNG or JPEG up to 5 MB.",
                      );
                    } finally {
                      load(false);
                    }
                  }}
                />
              </label>
              {b[k] && (
                <>
                  <img alt={"Uploaded " + k} src={b[k]} />
                  <button
                    type="button"
                    className="plain"
                    onClick={() => update({ [k]: "" })}
                  >
                    Remove {k}
                  </button>
                </>
              )}
            </div>
          ))}
          {error && <div role="alert">{error}</div>}
          <div className="pair">
            <label>
              Logo position
              <select
                value={b.position}
                onChange={(e) =>
                  update({ position: e.target.value as Branding["position"] })
                }
              >
                {["Left", "Center", "Right"].map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            <label>
              Logo size
              <select
                value={b.size}
                onChange={(e) =>
                  update({ size: e.target.value as Branding["size"] })
                }
              >
                {["Small", "Medium", "Large"].map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
          </div>
          {Object.entries({
            name: "Clinic name on documents",
            registered: "Registered name",
            address: "Clinic address",
            contact: "Telephone",
            email: "Email",
            website: "Website",
            header: "Additional header",
            footer: "Footer",
          }).map(([key, label]) => (
            <label key={key}>
              {label}
              <input
                name={key}
                placeholder={
                  (
                    {
                      name: "Name shown on the letterhead",
                      registered: "Registered business name",
                      address: "Street, barangay, city and province",
                      contact: "Area code and phone number",
                      email: "clinic@example.com",
                      website: "https://example.com",
                      header: "Clinic hours or department",
                      footer: "Closing note or contact details",
                    } as Record<string, string>
                  )[key]
                }
                required={key === "name"}
                value={b[key as keyof Branding] as string}
                maxLength={key === "name" ? 120 : 240}
                onChange={(e) => update({ [key]: e.target.value })}
              />
            </label>
          ))}
        </article>
        <div className="brand-save">
          {saved && <p role="status">Branding saved.</p>}
          <button disabled={loading || busy}>Save branding</button>
        </div>
      </form>
      <article className="brand-preview">
        <div className="row preview-title">
          <h3>Document preview</h3>
          <button
            type="button"
            disabled={busy || loading || testing}
            onClick={testPrint}
          >
            <Printer />
            Test Print
          </button>
        </div>
        <p>
          Test Print uses the current layout and sample data. It does not issue
          a patient document.
        </p>
        {printError && <div role="alert">{printError}</div>}
        <div className="pair">
          <label>
            Document type
            <select
              value={type}
              onChange={(e) => select(e.target.value as DocumentType)}
            >
              {documentTypes.map((k) => (
                <option key={k} value={k}>
                  {titles[k]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Paper size
            <select
              value={t.paper}
              onChange={(e) =>
                template({ paper: e.target.value as typeof t.paper })
              }
            >
              {["A4", "A5", "80 mm", "58 mm"].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="row">
          {(["logo", "stamp", "watermark"] as const).map((k) => (
            <label key={k} className="check">
              <input
                type="checkbox"
                checked={t[k]}
                onChange={(e) => template({ [k]: e.target.checked })}
              />
              Show {k}
            </label>
          ))}
          <label className="check">
            <input
              type="checkbox"
              checked={gray}
              onChange={(e) => mono(e.target.checked)}
            />
            Grayscale preview
          </label>
        </div>
        {t.stamp && (
          <label>
            Stamp position
            <select
              value={t.stampSide}
              onChange={(e) =>
                template({ stampSide: e.target.value as typeof t.stampSide })
              }
            >
              <option>Left</option>
              <option>Right</option>
            </select>
          </label>
        )}
        <p>
          These options apply to this document type. Watermarks use the clinic
          logo. For thermal paper, select the matching roll in the printer
          dialog.
        </p>
        <button
          type="button"
          className="plain"
          onClick={() => {
            const templates = { ...b.templates };
            for (const key of documentTypes)
              templates[key] = { ...t, paper: templates[key].paper };
            update({ templates });
          }}
        >
          Apply artwork to all documents
        </button>
        <div ref={proof} className={gray ? "proof gray" : "proof"}>
          <Sheet brand={b} doc={sample} reprint={false} />
        </div>
        <button
          type="button"
          className="plain"
          onClick={() => template(defaultBranding(s.clinic).templates[type])}
        >
          Reset this layout
        </button>
      </article>
    </div>
  );
}

export function PrintCenter({
  s,
  busy,
  send,
  changePatient,
  filter,
  select,
}: Props & {
  changePatient: () => void;
  filter: string;
  select: (k: string) => void;
}) {
  const patient = s.patients!.find((p) => p.id === s.selected)!;
  const ledger = (s.charges || []).filter((c) => c.pid === patient.id);
  const entries = (s.items || []).filter(
    (i) => i.id > 0 && i.pid === patient.id,
  );
  const docs = [
    ...entries.map((i) => ({
      id: i.id,
      source: "entry",
      group:
        i.kind === "Certificate"
          ? "Certificates"
          : i.kind === "Prescription"
            ? "Prescriptions"
            : i.kind === "Referral"
              ? "Referrals"
              : "Other records",
      label:
        i.kind === "Certificate"
          ? i.data.Type || "Medical certificate"
          : i.kind === "Document"
            ? "Attachment details"
            : i.kind,
      at: i.at,
      by: i.author,
    })),
    ...ledger
      .filter((c) => c.amount < 0)
      .map((c) => ({
        id: c.id,
        source: "receipt",
        group: "Billing",
        label: "Payment receipt · " + pesos(-c.amount),
        at: c.at,
        by: c.author,
      })),
  ].sort((a, b) => b.at.localeCompare(a.at) || b.id - a.id);
  if (ledger.length)
    docs.unshift({
      id: 0,
      source: "statement",
      group: "Billing",
      label: "Statement of account",
      at: "",
      by: "All charges and payments",
    });
  const visible = docs.filter((d) => filter === "All" || d.group === filter);
  return (
    <>
      <article className="row preview-title">
        <div>
          <b>{patient.name}</b>
          <p>
            {code(patient.id)}
            {patient.dob && " · Born " + displayDate(patient.dob)}
          </p>
        </div>
        <button className="plain" onClick={changePatient}>
          Change patient
        </button>
      </article>
      <div className="row subtabs">
        {[
          "All",
          ...(s.items
            ? ["Certificates", "Prescriptions", "Referrals", "Other records"]
            : []),
          ...(s.charges ? ["Billing"] : []),
        ].map((k) => (
          <button key={k} aria-pressed={filter === k} onClick={() => select(k)}>
            {k}
          </button>
        ))}
      </div>
      <article>
        {visible.map((d) => (
          <div className="line print-record" key={d.source + d.id}>
            <div>
              <b>{d.label}</b>
              <p>
                {d.at && displayTimestamp(d.at) + " · "}
                {d.by}
              </p>
            </div>
            <button
              disabled={busy}
              onClick={async () => {
                if (
                  await send({
                    action: "previewDocument",
                    pid: patient.id,
                    id: d.id,
                    source: d.source,
                  })
                )
                  window.scrollTo(0, 0);
              }}
            >
              <Printer />
              Print
            </button>
          </div>
        ))}
        {!visible.length && (
          <p>
            No saved{" "}
            {filter === "All"
              ? "documents"
              : filter === "Billing"
                ? "billing documents"
                : filter.toLowerCase()}{" "}
            for this patient.
          </p>
        )}
      </article>
      {s.user?.roles.includes("Doctor") && (
        <p>
          Create new documents under Patients → Open chart. Select Certificate,
          Prescription or Referral, then choose Save &amp; preview.
        </p>
      )}
    </>
  );
}
