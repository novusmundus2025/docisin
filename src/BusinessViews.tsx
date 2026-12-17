import { scanBatch } from "./scanner";
import { GuidedField, units as dispensingUnits } from "./GuidedField";
import {
  lowStock,
  packBreakdown,
  packChoices,
  packTypes,
  packageName,
} from "./packaging";
import { allocate, eligibleLots, expiryStatus, pickKey } from "./expiry";
import { useState, type FormEvent } from "react";
import { ArrowDownToLine, Printer, Plus } from "lucide-react";
import {
  type State,
  type Lot,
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
        placeholder="0.00"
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
            placeholder={
              category === "Other" ? "Describe the service or charge" : category
            }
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

const levels = {
  expired: "Expired",
  urgent: "0–30 days",
  soon: "31–60 days",
  watch: "61–90 days",
  fresh: "Over 90 days",
  unknown: "No date",
};
export function ExpiryAlert({
  lots,
  open,
  today,
}: {
  lots: Lot[];
  open: () => void;
  today: string;
}) {
  const active = lots.filter((l) => l.remaining && l.expiry);
  const expired = active.filter((l) => l.expiry < today).length;
  const upcoming = active.filter(
    (l) => l.expiry >= today && expiryStatus(l.expiry, today).level !== "fresh",
  ).length;
  const low = lowStock(lots, today);
  if (!expired && !upcoming && !low.length) return null;
  return (
    <div className="expiry-alert">
      <div>
        <b>{low.length ? "Inventory alerts" : "Stock expiry"}</b>
        {!!low.length && (
          <p>
            Low stock · {low.length} {low.length === 1 ? "item" : "items"} at or
            below the reorder level
          </p>
        )}
        <p>
          {expired} expired · {upcoming} {upcoming === 1 ? "lot" : "lots"}{" "}
          expiring within 90 days
        </p>
      </div>
      <button className="plain" onClick={open}>
        Review inventory
      </button>
    </div>
  );
}
function Receiving({
  old,
  sales,
  packaging,
}: {
  old?: Lot;
  sales: boolean;
  packaging: boolean;
}) {
  const [pack, setPack] = useState(
    old ? packageName(old.unit) || old.unit : "",
  );
  const [size, setSize] = useState("");
  const [unit, setUnit] = useState("");
  const [qty, count] = useState(String(old?.remaining || 1));
  const [cost, setCost] = useState(old ? String(old.cost / 100) : "");
  const factor = pack ? Number(size) : 1;
  const units = Number(qty) * factor;
  const unitCost = Number(cost) / factor;
  const label = unit.trim() || "piece";
  return (
    <>
      {old && (
        <p className="notice">
          Convert all {old.remaining} {old.unit} in lot #{old.id} {old.batch}.
          Batch, expiry and past transactions stay unchanged. Check the physical
          count before confirming.
        </p>
      )}
      <div className="pair">
        {!old && (
          <>
            <label>
              Item name
              <input
                name="product"
                required
                maxLength={90}
                placeholder="Include strength and formulation"
              />
            </label>
            {packaging && (
              <GuidedField
                name="pack"
                label="Receive as"
                required={false}
                options={packTypes}
                prompt="Individual units"
                custom="Package name, e.g. carton"
                customLabel="Custom package"
                maxLength={30}
                onValue={setPack}
                onChoice={() => {
                  setSize("");
                  setCost("");
                  count("1");
                }}
              />
            )}
            <label>
              Batch
              <input
                name="batch"
                placeholder="Batch or lot number"
                maxLength={50}
              />
            </label>
              <button className="scanBatch" type="button"
                onClick={e=>scanBatch(e.currentTarget.form?.querySelector('input[name=batch]') ?? null)}>
                Scan QR or barcode
              </button>
            <label>
              Expiry date
              <input type="date" name="expiry" />
            </label>
          </>
        )}
        <GuidedField
          label="Dispensing unit"
          name="unit"
          options={dispensingUnits}
          prompt="Select a unit"
          custom="Enter the smallest unit released"
          onValue={setUnit}
          maxLength={30}
        />
        <label>
          {old ? "Packages remaining" : pack ? "Packages received" : "Quantity"}
          <input
            name="qty"
            type="number"
            min="1"
            max="1000000"
            required
            readOnly={!!old}
            value={qty}
            onChange={(e) => count(e.target.value)}
          />
        </label>
        {pack && (
          <label>
            Pieces per {pack.toLowerCase()}
            <input
              type="number"
              min="2"
              max="1000000"
              required
              value={size}
              name="packSize"
              placeholder="Units in one package"
              onChange={(e) => setSize(e.target.value)}
            />
          </label>
        )}
        {pack && pack.toLowerCase() !== "blister" && (
          <label>
            Pieces per blister (optional)
            <input
              type="number"
              min="2"
              max="1000000"
              name="blisterSize"
              placeholder="Only for inner blisters"
            />
          </label>
        )}
        <label>
          Cost per {pack.toLowerCase() || label} (₱)
          <input
            type="number"
            name="cost"
            placeholder="0.00"
            min="0"
            max="99999999.99"
            step=".01"
            inputMode="decimal"
            required
            readOnly={!!old}
            value={cost}
            onChange={(e) => setCost(e.target.value)}
          />
        </label>
        {sales && (
          <Amount
            name="price"
            label={"Sale price per " + label + " (₱)"}
            free
            value={0}
          />
        )}
        {packaging && (
          <label>
            Low-stock alert in dispensing units
            <input
              type="number"
              min="0"
              max="1000000"
              name="lowStock"
              placeholder="Keep previous level or 0"
            />
          </label>
        )}
      </div>
      {pack && Number.isInteger(factor) && factor > 1 && units > 0 && (
        <div className="pick-list" aria-live="polite">
          <b>
            {qty} × {factor} = {units.toLocaleString("en-PH")} {label}
          </b>
          {cost !== "" && (
            <p>
              {pesos(Number(cost) * Number(qty) * 100)} total cost ·{" "}
              {new Intl.NumberFormat("en-PH", {
                style: "currency",
                currency: "PHP",
                minimumFractionDigits: 2,
                maximumFractionDigits: 6,
              }).format(unitCost)}{" "}
              per {label}
            </p>
          )}
        </div>
      )}
      {old && (
        <label className="check">
          <input type="checkbox" required />I verified the package size and
          remaining quantity.
        </label>
      )}
    </>
  );
}

export function Stock({ s, busy, send }: Actions) {
  const b = s.business!,
    lots = b.lots || [];
  const [mode, set] = useState(""),
    [id, select] = useState(0),
    [qty, count] = useState("1"),
    [result, notice] = useState("");
  const [filter, filterBy] = useState("");
  const [factor, setFactor] = useState(1);
  const [snapshot, freeze] = useState<Lot[]>([]);
  const today = localDate();
  const status = (l: Lot) => expiryStatus(l.expiry, today);
  const active = lots.filter((l) => l.remaining > 0);
  const visible = (
    filter ? active.filter((l) => status(l).level === filter) : [...lots]
  ).sort(
    (a, b) =>
      Number(!a.remaining) - Number(!b.remaining) ||
      Number(!a.expiry) - Number(!b.expiry) ||
      a.expiry.localeCompare(b.expiry) ||
      a.id - b.id,
  );
  const lot = snapshot.find((l) => l.id === id);
  const eligible = lot ? eligibleLots(snapshot, lot, mode, today) : [];
  const available = eligible.reduce((sum, l) => sum + l.remaining, 0);
  const units = Number.isInteger(Number(qty)) ? Number(qty) * factor : 0;
  const picks = allocate(eligible, units);
  const choices = packChoices(eligible);
  const low = lowStock(lots, today);
  const current = lots.find((l) => l.id === id);
  const stale =
    lot &&
    (!current ||
      !current.remaining ||
      pickKey(picks) !==
        pickKey(allocate(eligibleLots(lots, current, mode, today), units)));
  const total = picks.reduce((sum, p) => sum + p.qty * p.lot.price, 0);
  function change(m: string, n = 0) {
    freeze(lots);
    setFactor(1);
    window.scrollTo(0, 0);
    set(m);
    select(n);
    count("1");
    notice("");
  }
  const unpack = mode === "Unpack";
  const receive = mode === "Receive" || unpack;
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
              {mode}{" "}
              {unpack
                ? lot?.name
                : lot &&
                  " · " +
                    lot.name +
                    " · " +
                    available +
                    " " +
                    lot.unit +
                    " available"}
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
                await send({
                  ...values,
                  qty: receive ? values.qty : units,
                  action: "stock",
                  kind: mode,
                  lot: id,
                  picks: pickKey(picks),
                })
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
            {receive ? (
              <Receiving
                old={unpack ? lot : undefined}
                sales={b.sales}
                packaging={!!b.packaging}
              />
            ) : (
              <div className="pair">
                {!!choices.length && (
                  <label>
                    Quantity in
                    <select
                      value={factor}
                      onChange={(e) => {
                        setFactor(Number(e.target.value));
                        count("1");
                      }}
                    >
                      <option value={1}>{lot?.unit}</option>
                      {choices.map(([name, n]) => (
                        <option key={name} value={n}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label>
                  Quantity
                  <input
                    type="number"
                    required
                    name="qty"
                    min={1}
                    max={Math.floor(Math.min(available, 1000000) / factor)}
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
            )}
            {lot &&
              !receive &&
              (stale ? (
                <p role="alert">
                  Stock changed. Cancel and reopen this item to review the new
                  batches.
                </p>
              ) : !picks.length ? (
                <p role="alert">
                  Enter a whole quantity within the available stock.
                </p>
              ) : (
                <div className="pick-list" aria-live="polite">
                  <b>
                    {mode === "Discard"
                      ? "Discard selected lot"
                      : "Earliest expiry first"}
                  </b>
                  {factor > 1 && (
                    <p>
                      {qty} × {factor} = {units} {lot.unit} · Check the actual
                      batches below.
                    </p>
                  )}
                  {picks.map(({ lot: l, qty: n }) => (
                    <p key={l.id}>
                      <strong>
                        {n} {l.unit}
                      </strong>{" "}
                      · Lot #{l.id} {l.batch} ·{" "}
                      {l.expiry
                        ? displayDate(l.expiry)
                        : "No expiry date — verify before use"}{" "}
                      {mode === "Sale" && " · " + pesos(l.price * n)}
                    </p>
                  ))}
                  <p>
                    {mode === "Sale"
                      ? "Add " + pesos(total) + " to this patient’s bill."
                      : "No charge."}
                  </p>
                </div>
              ))}
            <button disabled={busy || (!receive && (stale || !picks.length))}>
              {unpack
                ? "Confirm unpacking"
                : mode === "Sale"
                  ? "Record sale and charge"
                  : "Record movement"}
            </button>
          </form>
        </article>
      )}
      <article>
        {!!low.length && (
          <div className="notice">
            <b>Low stock · unexpired units across batches</b>
            {low.map((i) => (
              <p key={JSON.stringify([i.name, i.unit])}>
                {i.name} · {i.qty} {i.unit} available · reorder at {i.limit}
              </p>
            ))}
          </div>
        )}
        <h3>Stock by lot</h3>
        {lots.length > 0 && (
          <>
            <p>
              Choose a range to filter available lots. Sales, free issues and
              clinic use select the earliest expiry for the same item and unit.
            </p>
            <div className="expiry-filters">
              <button
                className="plain"
                aria-pressed={!filter}
                onClick={() => filterBy("")}
              >
                All lots · {lots.length}
              </button>
              {Object.entries(levels).map(([key, label]) => (
                <button
                  key={key}
                  className={"expiry " + key}
                  aria-pressed={filter === key}
                  onClick={() => filterBy(key)}
                >
                  {label} ·{" "}
                  {active.filter((l) => status(l).level === key).length}
                </button>
              ))}
            </div>
          </>
        )}
        {!lots.length ? (
          <p>No stock received yet.</p>
        ) : (
          !visible.length && <p>No available lots in this range.</p>
        )}
        {visible.map((l) => {
          const expired = !!l.expiry && l.expiry < localDate();
          return (
            <div key={l.id} className="stock-row">
              <div>
                <b>
                  {l.name} · {l.remaining} {l.unit}
                </b>
                <p>
                  {packBreakdown(l) && <>{packBreakdown(l)} · </>}
                  Lot #{l.id} {l.batch}{" "}
                  {l.expiry && " · Expires " + displayDate(l.expiry)}{" "}
                  {l.remaining > 0 ? (
                    <span className={"expiry " + status(l).level}>
                      {status(l).label}
                    </span>
                  ) : (
                    " · Out of stock"
                  )}
                </p>
                <p>
                  {l.pack && l.packCost != null && l.packSize
                    ? pesos(l.packCost) +
                      " per " +
                      l.pack.toLowerCase() +
                      " · " +
                      new Intl.NumberFormat("en-PH", {
                        style: "currency",
                        currency: "PHP",
                        maximumFractionDigits: 6,
                      }).format(l.packCost / l.packSize / 100) +
                      " per " +
                      l.unit
                    : "Unit cost " + pesos(l.cost)}{" "}
                  {b.sales &&
                    l.price > 0 &&
                    " · Price " + pesos(l.price) + " per " + l.unit}
                  {!!l.blisterSize && " · " + l.blisterSize + " per blister"}
                </p>
              </div>
              {l.remaining > 0 && (
                <div className="row">
                  {(expired
                    ? ["Discard"]
                    : [
                        ...(s.staff &&
                        b.packaging &&
                        !l.pack &&
                        packageName(l.unit)
                          ? ["Unpack"]
                          : []),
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
          [
            "Totals",
            "Medicine gross profit",
            "",
            ((r.medicineProfit ?? 0) / 100).toFixed(2),
          ],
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
              {mode === "Salary" ? (
                <label>
                  Description
                  <input
                    name="description"
                    required
                    maxLength={150}
                    placeholder="Pay period and reference"
                  />
                </label>
              ) : (
                <GuidedField
                  name="description"
                  label="Expense"
                  prompt="Select an expense"
                  options={[
                    "Rent",
                    "Electricity",
                    "Water",
                    "Internet",
                    "Office supplies",
                    "Cleaning",
                    "Maintenance",
                    "Transport",
                  ]}
                  custom="Expense description and reference"
                  maxLength={150}
                />
              )}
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
                ["Medicine gross profit", r.medicineProfit],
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
