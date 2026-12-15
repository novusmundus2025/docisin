import type { DatabaseSync } from "node:sqlite";
import {
  auditSizes,
  auditPeriods,
  type Command,
  type AuditPage,
} from "./shared";
import { check } from "./records";

// SQLite timestamps are UTC. Resolve each boundary at local midnight independently
// so a timezone offset change during a month does not shift the other boundary.
export function auditPage(
  db: DatabaseSync,
  c: Command,
  now = new Date(Date.now()),
): AuditPage {
  const period = c.period ?? "both";
  const size = Number(c.size ?? auditSizes[0]);
  const requested = Number(c.page ?? 1);
  check(
    typeof period === "string" && Object.hasOwn(auditPeriods, period),
    "Choose a valid audit period.",
  );
  check(
    auditSizes.includes(size) &&
      Number.isSafeInteger(requested) &&
      requested > 0,
    "Choose a valid audit page.",
  );
  const boundary = (offset: number) =>
    new Date(now.getFullYear(), now.getMonth() + offset, 1)
      .toISOString()
      .slice(0, 19)
      .replace("T", " ");
  const start = boundary(period === "current" ? 0 : -1);
  const end = boundary(period === "previous" ? 0 : 1);
  const where = period === "all" ? "" : "WHERE a.at>=? AND a.at<?";
  const params = where ? [start, end] : [];
  const total = Number(
    db.prepare("SELECT count(*) AS total FROM audit a " + where).get(...params)!
      .total,
  );
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(requested, pages);
  const events = db
    .prepare(
      `SELECT a.rowid id,a.at,a.action,coalesce(u.name,'System') name,u.username
 FROM audit a LEFT JOIN users u ON u.id=a.actor ${where}
 ORDER BY a.at DESC,a.rowid DESC LIMIT ? OFFSET ?`,
    )
    .all(...params, size, (page - 1) * size) as unknown as AuditPage["events"];
  return {
    period: period as AuditPage["period"],
    size,
    page,
    pages,
    total,
    events,
  };
}
