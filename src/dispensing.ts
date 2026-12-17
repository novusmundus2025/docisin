import type { DatabaseSync } from "node:sqlite";
import type { Command, User, Lot, MedicineOrder, State } from "./shared";
import { rxField } from "./shared";
import { check, val } from "./validation";
import { businessState, manage } from "./business";
import { allocate, eligibleLots, pickKey } from "./expiry";

export function migrateDispensing(db: DatabaseSync) {
  const columns = db.prepare("PRAGMA table_info(medicine_orders)").all();
  const legacy = columns.length > 0 && !columns.some((c) => c.name === "line");
  if (legacy)
    db.exec("ALTER TABLE medicine_orders RENAME TO single_medicine_orders");
  db.exec(`CREATE TABLE IF NOT EXISTS medicine_orders(
 id INTEGER NOT NULL REFERENCES entries, pid INTEGER NOT NULL REFERENCES patients, product TEXT NOT NULL,
 unit TEXT NOT NULL, qty INTEGER NOT NULL CHECK(qty>0), plan TEXT NOT NULL,
 outcome TEXT, supplied INTEGER, actor INTEGER REFERENCES users, closed TEXT,
 charge INTEGER REFERENCES ledger, payment INTEGER REFERENCES ledger, batches TEXT,
 line INTEGER NOT NULL DEFAULT 1 CHECK(line>=1),PRIMARY KEY(id,line));`);
  if (legacy)
    db.exec(`INSERT INTO medicine_orders SELECT *,1 FROM single_medicine_orders;
 DROP TABLE single_medicine_orders;`);
  db.exec(
    `CREATE INDEX IF NOT EXISTS medicine_patient ON medicine_orders(pid);`,
  );
}

export function prescribe(
  db: DatabaseSync,
  id: number,
  pid: number,
  c: Command,
  user: User,
  data: Record<string, string>,
  line: number,
) {
  const qty = Number(c.rxQty),
    plan = String(c.rxPlan);
  check(
    Number.isInteger(qty) && qty >= 1 && qty <= 1000000,
    "Enter the prescribed quantity in whole units.",
  );
  check(
    ["Pending", "Sale", "Free issue", "External"].includes(plan),
    "Choose how to source the medicine.",
  );
  const config = businessState(db, user);
  const item = config.lots?.find((l) => l.id === Number(c.rxLot));
  check(
    !c.rxLot || item,
    "The selected medicine is no longer listed. Review the prescription.",
  );
  const unit = val(c.rxUnit, 30);
  check(
    !item || (item.name === data.Medication && item.unit === unit),
    "The prescribed product or unit does not match inventory.",
  );
  check(
    plan === "External" || item,
    "Choose a stocked item or select external pharmacy.",
  );
  check(plan !== "Sale" || config.sales, "Medicine sales are disabled.");
  db.prepare(
    "INSERT INTO medicine_orders(id,pid,product,unit,qty,plan,line) VALUES(?,?,?,?,?,?,?)",
  ).run(id, pid, item?.name || "", unit, qty, plan, line);
  if (plan === "External")
    db.prepare(
      "UPDATE medicine_orders SET supplied=0,outcome='External',actor=?,closed=CURRENT_TIMESTAMP WHERE id=? AND line=?",
    ).run(user.id, id, line);
}
export function orders(db: DatabaseSync, state: State, user: User) {
  const canRelease = user.roles.some((r) =>
    ["Cashier", "Doctor", "Super Admin"].includes(r),
  );
  if (!canRelease && !user.roles.includes("Nurse")) return;
  state.multiRx = true;
  const rows = db
    .prepare(
      `SELECT o.*,EXISTS(SELECT 1 FROM medicine_orders m WHERE m.id=o.id AND m.line=2) multiple,e.at,e.data,u.name author,a.name releasedBy FROM medicine_orders o JOIN entries e ON e.id=o.id JOIN users u ON u.id=e.actor LEFT JOIN users a ON a.id=o.actor WHERE o.pid=? OR (?=1 AND o.outcome IS NULL) ORDER BY o.id DESC,o.line`,
    )
    .all(state.selected || 0, canRelease ? 1 : 0);
  state.medicines = rows.map(({ data, ...row }) => {
    const info = JSON.parse(String(data));
    const line = Number(row.line);
    return {
      ...row,
      multiple: !!row.multiple,
      medicine: info[rxField("Medication", line)],
      strength: info[rxField("Strength", line)],
    };
  }) as unknown as MedicineOrder[];
  if (canRelease && state.business?.inventory && !state.business.lots) {
    state.dispensingLots = db
      .prepare(
        "SELECT id,name,unit,remaining,0 cost,price,expiry,batch,p.pack,p.packSize,p.blisterSize FROM lots LEFT JOIN stock_packs p ON p.lot=lots.id WHERE remaining>0 AND EXISTS (SELECT 1 FROM medicine_orders o WHERE o.product=lots.name AND o.unit=lots.unit AND o.outcome IS NULL)",
      )
      .all() as unknown as Lot[];
  }
}
export function dispense(db: DatabaseSync, c: Command, user: User) {
  check(
    user.roles.some((r) => ["Doctor", "Cashier", "Super Admin"].includes(r)),
    "Access denied.",
  );
  const line = Number(c.line ?? 1);
  check(
    c.line !== undefined ||
      !db
        .prepare("SELECT 1 FROM medicine_orders WHERE id=? AND line=2")
        .get(Number(c.id)),
    "Update this device to review individual medicines.",
  );
  const row = db
    .prepare("SELECT * FROM medicine_orders WHERE id=? AND pid=? AND line=?")
    .get(Number(c.id), Number(c.pid), line);
  check(
    row && !row.outcome,
    "This medicine is already resolved or unavailable. Refresh the patient’s account.",
  );
  const kind = String(c.kind),
    qty = Number(c.qty);
  check(
    ["Sale", "Free issue", "External"].includes(kind),
    "Choose how to supply this medicine.",
  );
  check(
    Number.isInteger(qty) &&
      qty <= Number(row.qty) &&
      (kind === "External" ? qty === 0 : qty > 0),
    "Check the quantity to supply.",
  );
  check(c.confirm === true, "Confirm the release and any external quantity.");
  let charge: number | null = null,
    payment: number | null = null,
    batches = "";
  if (qty) {
    const current = db
      .prepare("SELECT * FROM lots WHERE name=? AND unit=? AND remaining>0")
      .all(row.product, row.unit) as unknown as Lot[];
    const now = new Date();
    const today = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 10);
    const picks = current.length
      ? allocate(eligibleLots(current, current[0], kind, today), qty)
      : [];
    check(
      picks.length && pickKey(picks) === c.picks,
      "Stock or price changed. Review the eligible batches again.",
    );
    const total = picks.reduce((sum, p) => sum + p.qty * p.lot.price, 0);
    if (kind === "Sale")
      check(
        Number.isSafeInteger(total) && Number(c.paid) === total,
        "Check the amount collected.",
      );
    charge =
      manage(
        db,
        {
          action: "stock",
          kind,
          lot: picks[0].lot.id,
          picks: c.picks,
          pid: row.pid,
          qty,
        },
        user,
        true,
      ) ?? null;
    batches = picks
      .map((p) => "Lot #" + p.lot.id + " " + p.lot.batch + " × " + p.qty)
      .join(", ");
    if (kind === "Sale") {
      check(charge, "Unable to create the medicine charge.");
      payment = Number(
        db
          .prepare(
            "INSERT INTO ledger(pid,amount,description,actor) VALUES(?,?,?,?)",
          )
          .run(
            row.pid,
            -total,
            "Medicine payment · Rx #" +
              row.id +
              (line > 1 ? " item " + line : "") +
              " · " +
              row.product +
              " × " +
              qty +
              " " +
              row.unit +
              " · " +
              val(c.reference, 120),
            user.id,
          ).lastInsertRowid,
      );
    }
  }
  db.prepare(
    "UPDATE medicine_orders SET supplied=?,outcome=?,actor=?,closed=CURRENT_TIMESTAMP,charge=?,payment=?,batches=? WHERE id=? AND line=?",
  ).run(qty, kind, user.id, charge, payment, batches, row.id, line);
}
