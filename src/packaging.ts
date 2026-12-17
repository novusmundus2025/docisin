import type { Lot } from "./shared";

export const packTypes = ["Box", "Pack", "Blister", "Bottle"];

export function packageName(unit: string) {
  const match =
    /^(box|pack|packet|blister|bottle|carton|strip|case|vial|sachet|bag|tray)(?:es|s)?$/i.exec(
      unit.trim(),
    );
  return match?.[1].toLowerCase();
}

// Price the balance before and after a release. Rounding once per balance
// keeps every cent of the original cost even when a box is sold piecemeal.
export function balanceCost(units: number, size: number, packCost: number) {
  return (
    Math.floor(units / size) * packCost +
    Math.round(((units % size) * packCost) / size)
  );
}

export function packBreakdown(lot: Lot) {
  if (!lot.pack || !lot.packSize || lot.packSize <= 1) return "";
  const full = Math.floor(lot.remaining / lot.packSize);
  const loose = lot.remaining % lot.packSize;
  return (
    full +
    " " +
    lot.pack.toLowerCase() +
    (full === 1 ? "" : lot.pack.toLowerCase() === "box" ? "es" : "s") +
    " × " +
    lot.packSize +
    (loose ? " + " + loose + " loose" : "")
  );
}

export function packChoices(lots: Lot[]) {
  const choices = new Map<number, string>();
  for (const l of lots) {
    if (l.pack && l.packSize && l.packSize > 1)
      choices.set(l.packSize, l.pack + " × " + l.packSize);
    if (l.blisterSize) choices.set(l.blisterSize, "Blister × " + l.blisterSize);
  }
  return Array.from(choices, ([size, label]) => [label, size] as const);
}

export function lowStock(lots: Lot[], today: string) {
  const items = new Map<
    string,
    { name: string; unit: string; qty: number; limit: number; latest: number }
  >();
  for (const l of lots) {
    const key = JSON.stringify([l.name, l.unit]);
    const item = items.get(key) || {
      name: l.name,
      unit: l.unit,
      qty: 0,
      limit: 0,
      latest: 0,
    };
    if (!l.expiry || l.expiry >= today) item.qty += l.remaining;
    if (l.lowStock != null && l.id > item.latest) {
      item.limit = l.lowStock;
      item.latest = l.id;
    }
    items.set(key, item);
  }
  return [...items.values()].filter((i) => i.qty <= i.limit);
}
