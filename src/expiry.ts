import type { Lot } from "./shared";

export function expiryStatus(expiry: string, today: string) {
  if (!expiry) return { level: "unknown", label: "No expiry date" };
  // ISO calendar dates at UTC midnight avoid daylight-saving offsets.
  const days = (Date.parse(expiry) - Date.parse(today)) / 86400000;
  if (days < 0) return { level: "expired", label: "Expired" };
  return {
    level:
      days <= 30
        ? "urgent"
        : days <= 60
          ? "soon"
          : days <= 90
            ? "watch"
            : "fresh",
    label:
      days === 0
        ? "Expires today"
        : days === 1
          ? "Expires tomorrow"
          : "Expires in " + days + " days",
  };
}

export function eligibleLots(
  lots: Lot[],
  item: Lot,
  kind: string,
  today: string,
) {
  if (kind === "Discard") return item.remaining ? [item] : [];
  // Keep distinct strengths, formulations and units separate. Use receipt order for ties.
  return lots
    .filter(
      (l) =>
        l.name === item.name &&
        l.unit === item.unit &&
        l.remaining > 0 &&
        (!l.expiry || l.expiry >= today) &&
        (kind !== "Sale" || l.price > 0),
    )
    .sort(
      (a, b) =>
        Number(!a.expiry) - Number(!b.expiry) ||
        a.expiry.localeCompare(b.expiry) ||
        a.id - b.id,
    );
}

export function allocate(lots: Lot[], qty: number) {
  const picks: { lot: Lot; qty: number }[] = [];
  if (!Number.isInteger(qty) || qty < 1) return [];
  for (const lot of lots) {
    const take = Math.min(lot.remaining, qty);
    picks.push({ lot, qty: take });
    qty -= take;
    if (!qty) return picks;
  }
  return [];
}

export function pickKey(picks: ReturnType<typeof allocate>) {
  return JSON.stringify(picks.map(({ lot, qty }) => [lot.id, qty, lot.price]));
}
