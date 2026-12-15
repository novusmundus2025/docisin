import { useState, type FormEvent } from "react";
import { ArrowDownToLine, Printer, Plus } from "lucide-react";
import {
  type State,
  type Command,
  type Business,
  type Service,
  type Item,
  serviceTypes,
  certificateTypes,
  clinicalService,
  pesos,
  code,
} from "./shared";
import { localDate, displayDate, displayTimestamp, Pager } from "./controls";
export type Actions = {
  s: State;
  busy: boolean;
  send: (c: Command) => Promise<boolean>;
};
function fee(b: Business, service: Service) {
  return (b.fees[service] || 0) / 100;
}
function Amount({
  value,
  name = "amount",
  label = "Amount (₱)",
  free = false,
}: {
  value?: number;
  name?: string;
  label?: string;
  free?: boolean;
}) {
  return (
    <label>
      {label}
      <input
        type="number"
        name={name}
        defaultValue={value}
        min={free ? 0 : 0.01}
        max={99999999.99}
        step=".01"
        required
        inputMode="decimal"
      />
    </label>
  );
}
export function ClinicalFee({ kind, b }: { kind: string; b: Business }) {
  const [charge, toggle] = useState(false),
    [service, set] = useState<Service>(clinicalService[kind]);
  return (
    <div className="fee-box">
      {kind === "Certificate" && (
        <label>
          Certificate type
          <select
            name="certificateType"
            onChange={(e) => set(e.target.value as Service)}
          >
            {certificateTypes.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
      )}
      {kind === "Consultation" && (
        <label>
          Service
          <select
            name="service"
            onChange={(e) => set(e.target.value as Service)}
          >
            <option>Consultation</option>
            <option>Follow-up consultation</option>
          </select>
        </label>
      )}
      <label className="check">
        <input
          type="checkbox"
          name="bill"
          checked={charge}
          onChange={(e) => toggle(e.target.checked)}
        />
        Add a service charge
      </label>
      {charge ? (
        <Amount
          key={service}
          value={fee(b, service) || undefined}
          label="Service fee (₱)"
        />
      ) : (
        <p>No charge will be added.</p>
      )}
      {kind === "Prescription" && (
        <p>
          Issuing a prescription never sells or removes medicine from stock.
        </p>
      )}
    </div>
  );
}
export function ChargeFields({ b, item }: { b: Business; item?: Item }) {
  const [category, set] = useState(
    item ? item.data.Type || clinicalService[item.kind] : "Other",
  );
  return (
    <>
      {item ? (
        <>
          <p>
            {category} · Entry #{item.id}
          </p>
          <input type="hidden" name="category" value={category} />
          <input type="hidden" name="entryId" value={item.id} />
        </>
      ) : (
        <label>
          Category
          <select
            name="category"
            value={category}
            onChange={(e) => set(e.target.value)}
          >
            <option>Other</option>
            {serviceTypes.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
      )}
      <Amount key={category} value={fee(b, category as Service) || undefined} />
      {!item && (
        <label>
          Service description
          <input
            name="description"
            required={category === "Other"}
            maxLength={150}
            placeholder={category}
          />
        </label>
      )}
    </>
  );
}
function form(e: FormEvent<HTMLFormElement>) {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget));
}
export function Services({ s, send, busy }: Actions) {
  const b = s.business!;
  const [active, set] = useState(b.inventory),
    [saved, mark] = useState(false);
  return (
    <article>
      <h3>Services & pricing</h3>
      <p>
        Default fees in Philippine pesos. Enter zero for a free service. Staff
        choose when to add a charge. Changes only affect new transactions.
      </p>
      <form
        className="business-form"
        onChange={() => mark(false)}
        onSubmit={async (e) =>
          mark(await send({ ...form(e), action: "pricing" }))
        }
      >
        <div className="pair">
          {serviceTypes.map((k) => (
            <Amount key={k} name={k} free label={k} value={fee(b, k)} />
          ))}
        </div>
        <div className="fee-box">
          <label className="check">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => set(e.target.checked)}
              name="inventory"
            />
            Track clinic stock
          </label>
          {active && (
            <label className="check">
              <input type="checkbox" name="sales" defaultChecked={b.sales} />
              Allow medicine sales
            </label>
          )}
          <p>
            Keep stock tracking off if patients fill prescriptions elsewhere.
            Turning it off preserves past transactions.
          </p>
        </div>
        <button disabled={busy}>Save settings</button>
        {saved && <p role="status">Pricing and inventory settings saved.</p>}
      </form>
    </article>
  );
}

export function Stock({ s, busy, send }: Actions) {
  const b = s.business!,
    lots = b.lots || [];
  const [mode, set] = useState(""),
    [id, select] = useState(0),
    [qty, count] = useState("1"),
    [result, notice] = useState("");
  const lot = lots.find((l) => l.id === id);
  function change(m: string, n = 0) {
    set(m);
    select(n);
    count("1");
    notice("");
  }
  const receive = mode === "Receive";
  return (
    <>
      <header>
        <p>Stock changes only when you record a movement.</p>
        {s.staff && (
          <button onClick={() => change("Receive")}>
            <Plus />
            Receive stock
          </button>
        )}
      </header>
      {result && <p role="status">{result}</p>}
      {mode && (
        <article>
          <header>
            <h3>
              {mode} {lot && " · " + lot.name + " · Lot #" + lot.id}
            </h3>
            <button className="plain" onClick={() => change("")}>
              Cancel
            </button>
          </header>
          <form
            className="business-form"
            key={mode + id}
            onSubmit={async (e) => {
              const values = form(e);
              if (
                await send({ ...values, action: "stock", kind: mode, lot: id })
              ) {
                change("");
                notice(
                  mode === "Sale"
                    ? "Sale recorded. Collect the payment under Billing."
                    : mode + " recorded.",
                );
              }
            }}
          >
            <div className="pair">
              {receive && (
                <>
                  <label>
                    Item name
                    <input name="product" required maxLength={90} />
                  </label>
                  <label>
                    Unit
                    <input
                      name="unit"
                      required
                      placeholder="Box, piece, pack"
                      maxLength={30}
                    />
                  </label>
                  <label>
                    Batch
                    <input name="batch" maxLength={50} />
                  </label>
                  <label>
                    Expiry date
                    <input type="date" name="expiry" />
                  </label>
                  <Amount name="cost" label="Cost per unit (₱)" free />
                  {b.sales && (
                    <Amount
                      name="price"
                      label="Sale price per unit (₱)"
                      free
                      value={0}
                    />
                  )}
                </>
              )}
              <label>
                Quantity
                <input
                  type="number"
                  required
                  name="qty"
                  min={1}
                  max={lot?.remaining || 1000000}
                  step={1}
                  value={qty}
                  onChange={(e) => count(e.target.value)}
                />
              </label>
              {(mode === "Sale" || mode === "Free issue") && (
                <label>
                  Patient
                  <select name="pid" required defaultValue="">
                    <option value="">Select a patient</option>
                    {s.patients?.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} · {code(p.id)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            {lot && (
              <p className="notice">
                {mode === "Sale"
                  ? "Add " +
                    pesos(lot.price * Number(qty)) +
                    " to this patient’s bill."
                  : "No charge."}{" "}
                Remove {qty} {lot.unit} from stock.
              </p>
            )}
            <button disabled={busy}>
              {mode === "Sale" ? "Record sale and charge" : "Record movement"}
            </button>
          </form>
        </article>
      )}
      <article>
        <h3>Stock by lot</h3>
        {!lots.length && <p>No stock received yet.</p>}
        {lots.map((l) => {
          const expired = !!l.expiry && l.expiry < localDate();
          return (
            <div key={l.id} className="stock-row">
              <div>
                <b>
                  {l.name} · {l.remaining} {l.unit}
                </b>
                <p>
                  Lot #{l.id} {l.batch}{" "}
                  {l.expiry && " · Expires " + displayDate(l.expiry)}{" "}
                  {expired && " · Expired"}
                </p>
                <p>
                  Unit cost {pesos(l.cost)}{" "}
                  {b.sales && l.price > 0 && " · Price " + pesos(l.price)}
                </p>
              </div>
              {l.remaining > 0 && (
                <div className="row">
                  {(expired
                    ? ["Discard"]
                    : [
                        "Clinic use",
                        "Free issue",
                        "Discard",
                        ...(b.sales && l.price > 0 ? ["Sale"] : []),
                      ]
                  ).map((k) => (
                    <button
                      key={k}
                      className={k === "Sale" ? "" : "plain"}
                      onClick={() => change(k, l.id)}
                    >
                      {k}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </article>
    </>
  );
}

function download(s: State) {
  const r = s.report!;
  const rows = [
    [s.clinic, "DocIsIn", r.from, r.to],
    ["Generated", r.generated, s.user!.username],
    ["Group", "Description", "Count", "Amount (PHP)"],
    ...r.rows.map((row) => [
      row.group,
      row.label,
      row.count,
      row.amount === null ? "" : (row.amount / 100).toFixed(2),
    ]),
    ["Totals", "Billed", "", (r.billed / 100).toFixed(2)],
    ["Totals", "Collected", "", (r.received / 100).toFixed(2)],
    ...(r.stockCost === undefined
      ? []
      : [
          ["Totals", "Stock out at cost", "", (r.stockCost / 100).toFixed(2)],
          ["Totals", "Other expenses paid", "", (r.expenses! / 100).toFixed(2)],
          ["Totals", "Salaries paid", "", (r.salaries! / 100).toFixed(2)],
        ]),
  ];
  const csv = rows
    .map((row) =>
      row
        .map(
          (v) =>
            '"' +
            String(v)
              .replace(/^([\s]*[=+@-])/, "'$1")
              .replaceAll('"', '""') +
            '"',
        )
        .join(","),
    )
    .join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }),
  );
  a.download = "DocIsIn-" + r.from + "-" + r.to + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export function Reports({ s, send, busy }: Actions) {
  const [from, start] = useState(localDate()),
    [to, end] = useState(localDate()),
    [page, turn] = useState(1),
    [mode, set] = useState(""),
    [msg, notice] = useState("");
  const r =
    s.report?.from === from && s.report.to === to ? s.report : undefined;
  function preset(key: string) {
    const now = new Date(),
      d = new Date(),
      last = new Date();
    if (key === "Yesterday") {
      d.setDate(d.getDate() - 1);
      last.setDate(last.getDate() - 1);
    }
    if (key === "This week") d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    if (key === "This month") d.setDate(1);
    if (key === "Last month") {
      d.setDate(1);
      d.setMonth(d.getMonth() - 1);
      last.setDate(0);
    }
    if (key === "This year") d.setMonth(0, 1);
    start(localDate(d));
    end(localDate(last));
    turn(1);
  }
  const pages = Math.ceil((r?.rows.length || 0) / 25);
  return (
    <>
      {s.staff && (
        <div className="row tools">
          {["Expense", "Salary"].map((k) => (
            <button
              key={k}
              className="plain"
              onClick={() => {
                set(k);
                notice("");
              }}
            >
              <Plus />
              Record {k.toLowerCase()}
            </button>
          ))}
        </div>
      )}
      {mode && (
        <article>
          <header>
            <h3>Record {mode.toLowerCase()} paid</h3>
            <button className="plain" onClick={() => set("")}>
              Cancel
            </button>
          </header>
          <form
            className="business-form"
            key={mode}
            onSubmit={async (e) => {
              const fields = form(e);
              if (await send({ ...fields, action: "outgoing", kind: mode })) {
                notice(
                  mode +
                    " recorded for " +
                    fields.day +
                    ". Generate a report to review it.",
                );
                set("");
              }
            }}
          >
            <div className="pair">
              <label>
                Date paid
                <input
                  type="date"
                  name="day"
                  defaultValue={localDate()}
                  max={localDate()}
                  required
                />
              </label>
              <Amount />
              {mode === "Salary" && (
                <label>
                  Employee
                  <select required name="employee" defaultValue="">
                    <option value="">Select employee</option>
                    {s.staff?.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} (@{u.username})
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Description
                <input
                  name="description"
                  required
                  maxLength={150}
                  placeholder={
                    mode === "Salary"
                      ? "Pay period and reference"
                      : "Rent, utilities, etc."
                  }
                />
              </label>
            </div>
            <p>
              {mode === "Expense"
                ? "Exclude stock purchases and salaries already recorded separately."
                : "Record the actual payment. No deductions are calculated."}
            </p>
            <button disabled={busy}>Save payment record</button>
          </form>
        </article>
      )}
      {msg && <p role="status">{msg}</p>}
      <article className="report">
        <form
          className="business-form"
          onSubmit={async (e) => {
            e.preventDefault();
            notice("");
            turn(1);
            await send({ action: "report", from, to });
          }}
        >
          <div className="row tools">
            {[
              "Today",
              "Yesterday",
              "This week",
              "This month",
              "Last month",
              "This year",
            ].map((k) => (
              <button
                type="button"
                className="plain"
                key={k}
                onClick={() => preset(k)}
              >
                {k}
              </button>
            ))}
          </div>
          <div className="row audit-filters">
            <label>
              Date from
              <input
                required
                type="date"
                value={from}
                onChange={(e) => start(e.target.value)}
              />
            </label>
            <label>
              Date to
              <input
                required
                type="date"
                min={from}
                value={to}
                onChange={(e) => end(e.target.value)}
              />
            </label>
            <button disabled={busy}>Generate report</button>
          </div>
        </form>
        {!r ? (
          <p>Choose a date range. Both dates are included.</p>
        ) : (
          <>
            <header>
              <div>
                <h3>
                  {displayDate(from)}
                  {from !== to && " – " + displayDate(to)}
                </h3>
                <p>
                  {s.user?.name} · {displayTimestamp(r.generated)}
                </p>
              </div>
              {!window.tablet && (
                <div className="row">
                  <button
                    className="plain"
                    onClick={async () => {
                      if (await send({ action: "exportReport", from, to }))
                        download(s);
                    }}
                  >
                    <ArrowDownToLine />
                    CSV
                  </button>
                  <button
                    className="plain"
                    onClick={(e) => {
                      const el = e.currentTarget.closest("article")!;
                      el.classList.add("printing");
                      window.print();
                      el.classList.remove("printing");
                    }}
                  >
                    <Printer />
                    Print
                  </button>
                </div>
              )}
            </header>
            <div className="figures">
              {[
                ["Charges billed", r.billed],
                ["Payments received", r.received],
                ["Stock out at cost", r.stockCost],
                ["Other expenses paid", r.expenses],
                ["Salaries paid", r.salaries],
              ].map(
                ([k, v]) =>
                  v !== undefined && (
                    <div key={k}>
                      <p>{k}</p>
                      <b>{pesos(Number(v))}</b>
                    </div>
                  ),
              )}
            </div>
            <p>
              Visits use the scheduled date. Clinical entries, charges and
              payments use their recording dates. A prescription is counted once
              per saved entry. It does not count as a sale.
            </p>
            <div className="audit-log" id="report-table">
              <table>
                <thead>
                  <tr>
                    <th>Group</th>
                    <th>Activity</th>
                    <th>Count / units</th>
                    <th>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {r.rows.map((row, i) => (
                    <tr
                      key={i}
                      className={
                        Math.floor(i / 25) + 1 === page ? "" : "other-page"
                      }
                    >
                      <td>{row.group}</td>
                      <td>{row.label}</td>
                      <td>{row.count}</td>
                      <td>{row.amount === null ? "—" : pesos(row.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {pages > 1 && (
              <Pager
                page={page}
                pages={pages}
                total={r.rows.length}
                first={(page - 1) * 25}
                count={Math.min(25, r.rows.length - (page - 1) * 25)}
                unit="rows"
                busy={busy}
                onPage={(n) => {
                  turn(n);
                  document
                    .getElementById("report-table")
                    ?.scrollIntoView({ block: "start" });
                }}
              />
            )}
          </>
        )}
      </article>
    </>
  );
}
