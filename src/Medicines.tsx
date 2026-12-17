import { GuidedField, PaymentFields, units } from "./GuidedField";
import { packChoices } from "./packaging";
import { useState } from "react";
import type { Business, MedicineOrder, Lot } from "./shared";
import { pesos } from "./shared";
import type { Actions } from "./BusinessViews";
import { localDate, displayDate, displayTimestamp } from "./controls";
import { eligibleLots, allocate, pickKey } from "./expiry";

export function EnableInventory({ busy, send }: Actions) {
  const [sales, allow] = useState(false);
  return (
    <article>
      <h3>Start tracking clinic stock</h3>
      <p>
        Receive medicines by batch and expiry date. You can still write external
        prescriptions while tracking is off.
      </p>
      <label className="check">
        <input
          type="checkbox"
          checked={sales}
          onChange={(e) => allow(e.target.checked)}
        />
        Allow medicine sales
      </label>
      <button
        className="share-button"
        disabled={busy}
        onClick={() => send({ action: "enableInventory", sales })}
      >
        Enable inventory
      </button>
    </article>
  );
}
function available(lots: Lot[], item: Lot, kind: string) {
  return eligibleLots(lots, item, kind, localDate()).reduce(
    (n, l) => n + l.remaining,
    0,
  );
}
const prescriptionChoices = {
  rxUnit: {
    label: "Unit",
    prompt: "Select a unit",
    custom: "Enter the dispensing unit",
    options: units,
  },
  Route: {
    label: "Route · How to use",
    prompt: "Select a route",
    custom: "Enter how to use the medicine",
    options: [
      "Oral (by mouth)",
      "Topical (on the skin)",
      "Inhalation (breathed in)",
      "Sublingual (under the tongue)",
      "Ophthalmic (eye)",
      "Otic (ear)",
      "Nasal (nose)",
      "Intravenous (into a vein)",
      "Intramuscular (into a muscle)",
      "Subcutaneous (under the skin)",
      "Rectal",
      "Vaginal",
    ],
  },
  Frequency: {
    label: "Frequency · How often",
    prompt: "Select a frequency",
    custom: "Enter the full schedule",
    options: [
      "Once daily",
      "Twice daily",
      "Three times daily",
      "Four times daily",
      "Every 6 hours",
      "Every 8 hours",
      "Every 12 hours",
      "Once weekly",
    ],
  },
  Duration: {
    label: "Duration · How long",
    prompt: "Select a duration",
    custom: "Enter the length of treatment",
    options: [
      "Single dose",
      "1 day",
      "3 days",
      "5 days",
      "7 days",
      "10 days",
      "14 days",
      "30 days",
    ],
  },
  Instructions: {
    label: "Instructions",
    prompt: "Select instructions",
    custom: "Enter the full instructions for the patient",
    options: [
      "Before meals",
      "With meals",
      "After meals",
      "At bedtime",
      "No additional instructions",
    ],
  },
};

function PrescriptionChoice({
  field,
}: {
  field: keyof typeof prescriptionChoices;
}) {
  return (
    <GuidedField
      {...prescriptionChoices[field]}
      name={field}
      customLabel={
        "Custom " + (field === "rxUnit" ? "unit" : field.toLowerCase())
      }
      multiline={field === "Instructions"}
      maxLength={field === "rxUnit" ? 30 : 3000}
    />
  );
}

export function MedicineFields({
  business,
  multi,
}: {
  business: Business;
  multi: boolean;
}) {
  const [keys, setKeys] = useState([1]);
  return (
    <>
      <p className="notice">
        Choose the source for each medicine. Clinic items go to Billing for
        review. Saving does not release stock.
      </p>
      {keys.map((key, i) => (
        <div className="rx-fields" key={key}>
          <div className="row">
            <h3>Medicine {i + 1}</h3>
            {keys.length > 1 && (
              <button
                type="button"
                className="plain"
                aria-label={"Remove medicine " + (i + 1)}
                onClick={() => setKeys(keys.filter((k) => k !== key))}
              >
                Remove
              </button>
            )}
          </div>
          <MedicineLine business={business} />
          <div className="pair">
            <label>
              Strength · Per unit
              <input
                name="Strength"
                required
                maxLength={3000}
                placeholder="Amount in mg or mg/mL"
              />
            </label>
            <label>
              Dose · Each time
              <input
                name="Dose"
                required
                maxLength={3000}
                placeholder="Amount with unit, e.g. mL"
              />
            </label>
            <PrescriptionChoice field="Route" />
            <PrescriptionChoice field="Frequency" />
            <PrescriptionChoice field="Duration" />
            <PrescriptionChoice field="Instructions" />
          </div>
        </div>
      ))}
      {multi ? (
        <button
          type="button"
          className="plain"
          onClick={() => setKeys([...keys, keys[keys.length - 1] + 1])}
        >
          Add medicine
        </button>
      ) : (
        <p>Update the host to add more medicines to this prescription.</p>
      )}
    </>
  );
}
function MedicineLine({ business: b }: { business: Business }) {
  const lots = b.lots || [];
  const products = Array.from(
    new Map(lots.map((l) => [JSON.stringify([l.name, l.unit]), l])).values(),
  );
  const [choice, select] = useState("");
  const [qty, count] = useState("");
  const [plan, source] = useState("Pending");
  const item = lots.find((l) => String(l.id) === choice);
  const n = item ? available(lots, item, plan) : 0;
  return (
    <>
      <label>
        Medicine source
        <select
          name="rxLot"
          value={choice}
          onChange={(e) => {
            select(e.target.value);
            source("Pending");
          }}
        >
          <option value="">
            Write a prescription for an external pharmacy
          </option>
          {products.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name} · {available(lots, l, "Free issue")} {l.unit} available
            </option>
          ))}
        </select>
      </label>
      <div className="pair" key={choice}>
        <label>
          Medication
          <input
            name="Medication"
            required
            readOnly={!!item}
            defaultValue={item?.name || ""}
            placeholder="Medicine name"
          />
        </label>
        {item ? (
          <label>
            Unit
            <input name="rxUnit" readOnly value={item.unit} />
          </label>
        ) : (
          <PrescriptionChoice field="rxUnit" />
        )}
        <label>
          Prescribed quantity
          <input
            type="number"
            min="1"
            max="1000000"
            required
            name="rxQty"
            placeholder="Total units to dispense"
            value={qty}
            onChange={(e) => count(e.target.value)}
          />
        </label>
        <label>
          Fulfillment
          <select
            name="rxPlan"
            value={item ? plan : "External"}
            onChange={(e) => source(e.target.value)}
          >
            {item && <option value="Pending">Pending patient decision</option>}
            {item && b.sales && <option value="Sale">Clinic sale</option>}
            {item && <option value="Free issue">Free medicine</option>}
            <option value="External">Buy externally</option>
          </select>
        </label>
      </div>
      <p className="notice">
        {!item || plan === "External"
          ? "Buy externally · No clinic stock or medicine charge."
          : n === 0
            ? "No eligible stock. Choose external pharmacy or leave pending."
            : n +
              " " +
              item.unit +
              " available" +
              (Number(qty) > n
                ? " · " +
                  (Number(qty) - n) +
                  " would need to be bought externally."
                : "")}
      </p>
    </>
  );
}

export function MedicineCard({
  order: r,
  s,
  busy,
  send,
}: Actions & { order: MedicineOrder }) {
  const [open, toggle] = useState(false);
  const [kind, choose] = useState(
    r.plan === "Free issue" ? "Free issue" : r.plan === "Sale" ? "Sale" : "",
  );
  const [qty, count] = useState("");
  const [reference, referenceSet] = useState("");
  const [review, setReview] = useState("");
  const lots = s.business?.lots || s.dispensingLots || [];
  const product = lots.find((l) => l.name === r.product && l.unit === r.unit);
  const eligible = product
    ? eligibleLots(lots, product, kind, localDate())
    : [];
  const stock = eligible.reduce((n, l) => n + l.remaining, 0);
  const max = Math.min(stock, r.qty);
  const external = kind === "External";
  const choices = packChoices(eligible);
  const [factor, setFactor] = useState(1);
  const supply = external
    ? 0
    : Number.isInteger(Number(qty)) &&
        (factor === 1 || choices.some(([, n]) => n === factor))
      ? Number(qty) * factor
      : 0;
  const picks = external ? [] : allocate(eligible, supply);
  const total = picks.reduce((n, p) => n + p.qty * p.lot.price, 0);
  const canRelease = s.user!.roles.some((role) =>
    ["Cashier", "Doctor", "Super Admin"].includes(role),
  );
  const valid =
    external ||
    ((kind === "Sale" ? s.business?.sales : kind === "Free issue") &&
      supply > 0 &&
      supply <= max &&
      picks.length > 0);
  const key = JSON.stringify([kind, qty, pickKey(picks)]);
  function change(value: string) {
    choose(value);
    referenceSet("");
    setFactor(1);
    setReview("");
    count(
      value !== "External" && product
        ? String(Math.min(r.qty, available(lots, product, value)))
        : "",
    );
  }
  return (
    <div className="rx-card">
      <header>
        <div>
          <b>
            {r.medicine} · {r.strength}
          </b>
          <p>
            Rx #{r.id}
            {r.multiple ? " · Item " + r.line : ""} · {r.qty} {r.unit} ·{" "}
            {r.author} · {displayDate(r.at.slice(0, 10))}
          </p>
        </div>
        {!r.outcome && canRelease && (
          <button
            disabled={busy}
            onClick={() => {
              if (!open) change(kind);
              toggle(!open);
            }}
          >
            {open ? "Cancel" : "Review medicine"}
          </button>
        )}
      </header>
      {r.outcome ? (
        <>
          <p>
            <b>
              Clinic supplied {r.supplied} {r.unit}
            </b>{" "}
            ·{" "}
            {r.outcome === "Sale"
              ? "Paid sale"
              : r.outcome === "Free issue"
                ? "Free medicine"
                : "External pharmacy"}
          </p>
          <p>
            {r.qty === r.supplied
              ? "Fully supplied · Nothing to buy externally."
              : "Buy externally · " +
                (r.qty - Number(r.supplied)) +
                " " +
                r.unit}
          </p>
          <p>
            {r.batches} {r.releasedBy} · {displayTimestamp(r.closed!)}
          </p>
        </>
      ) : (
        <p>
          Pending · {r.plan === "Pending" ? "Patient to decide" : r.plan} · No
          stock released
        </p>
      )}
      {open && !r.outcome && canRelease && (
        <>
          <div className="pair">
            <label>
              Supply method
              <select value={kind} onChange={(e) => change(e.target.value)}>
                <option value="">Choose with patient</option>
                {s.business?.sales && <option value="Sale">Clinic sale</option>}
                {s.business?.inventory && (
                  <option value="Free issue">Free medicine</option>
                )}
                <option value="External">Buy externally</option>
              </select>
            </label>
            {kind && !external && choices.length > 0 && (
              <label>
                Supply unit
                <select
                  value={factor}
                  onChange={(e) => {
                    setFactor(Number(e.target.value));
                    count("1");
                    setReview("");
                  }}
                >
                  <option value={1}>{r.unit}</option>
                  {choices.map(([name, n]) => (
                    <option key={name} value={n} disabled={n > max}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {kind && !external && (
              <label>
                Supply from clinic · {stock} {r.unit} available
                <input
                  type="number"
                  min={1}
                  max={Math.floor(max / factor)}
                  value={qty}
                  onChange={(e) => {
                    count(e.target.value);
                    setReview("");
                  }}
                />
              </label>
            )}
          </div>
          {kind === "Sale" && (
            <div className="pair">
              <PaymentFields
                onValue={(value) => {
                  referenceSet(value);
                  setReview("");
                }}
              />
            </div>
          )}
          {kind &&
            (!valid ? (
              <p role="alert">
                Choose an available quantity or buy externally.
              </p>
            ) : (
              <>
                <div className="pick-list">
                  {picks.map(({ lot, qty }) => (
                    <p key={lot.id}>
                      {qty} {lot.unit} · Lot #{lot.id} {lot.batch} ·{" "}
                      {lot.expiry
                        ? displayDate(lot.expiry)
                        : "No expiry date — verify before use"}{" "}
                      {kind === "Sale" && pesos(qty * lot.price)}
                    </p>
                  ))}
                  <p>
                    Clinic supply · {supply} {r.unit} · Buy externally ·{" "}
                    {r.qty - supply} {r.unit}
                  </p>
                  <b>
                    {kind === "Sale"
                      ? "Collect " + pesos(total) + " for this medicine"
                      : "No medicine charge"}
                  </b>
                </div>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={review === key}
                    onChange={(e) => setReview(e.target.checked ? key : "")}
                  />
                  {external
                    ? "Patient will buy the full quantity externally."
                    : (kind === "Sale" ? "Payment collected. " : "") +
                      "I verified the patient, medicine, batches and quantity for release."}
                </label>
                <button
                  disabled={
                    busy ||
                    review !== key ||
                    (kind === "Sale" && !reference.trim())
                  }
                  onClick={async () => {
                    if (
                      await send({
                        action: "dispense",
                        pid: r.pid,
                        id: r.id,
                        line: r.line,
                        kind,
                        qty: supply,
                        picks: pickKey(picks),
                        paid: total,
                        reference,
                        confirm: true,
                      })
                    )
                      toggle(false);
                  }}
                >
                  {external
                    ? "Confirm external purchase plan"
                    : kind === "Sale"
                      ? "Record payment and release"
                      : "Release free medicine"}
                </button>
              </>
            ))}
        </>
      )}
    </div>
  );
}
