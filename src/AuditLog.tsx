import { useEffect } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";
import {
  auditSizes,
  auditPeriods,
  type AuditPage,
  type Command,
} from "./shared";

export function AuditLog({
  data,
  busy,
  send,
}: {
  data?: AuditPage;
  busy: boolean;
  send: (c: Command) => Promise<boolean>;
}) {
  useEffect(() => {
    void send({ action: "auditPage" });
  }, []);
  if (!data)
    return (
      <article aria-busy={busy}>
        {busy ? "Loading audit log…" : "Audit log unavailable."}
      </article>
    );
  const { period, size, page, pages, total, events } = data;
  const first = (page - 1) * size;
  const load = async (
    changes: Partial<Pick<AuditPage, "period" | "page" | "size">>,
  ) => {
    if (await send({ action: "auditPage", period, size, page: 1, ...changes }))
      window.scrollTo(0, 0);
  };
  const now = new Date();
  const month = (offset: number) =>
    new Date(now.getFullYear(), now.getMonth() + offset, 1).toLocaleDateString(
      "en",
      { year: "numeric", month: "long" },
    );
  const monthLabels = {
    ...auditPeriods,
    current: month(0),
    previous: month(-1),
  };
  const pager = (
    <div className="audit-pager">
      <span aria-live="polite">
        {total
          ? `${first + 1}–${first + events.length} of ${total.toLocaleString()} events`
          : "0 events"}
      </span>
      <div className="row">
        <button
          className="plain"
          disabled={busy || page === 1}
          aria-label="First page"
          onClick={() => load({ page: 1 })}
        >
          <ChevronsLeft />
        </button>
        <button
          className="plain"
          disabled={busy || page === 1}
          aria-label="Previous page"
          onClick={() => load({ page: page - 1 })}
        >
          <ChevronLeft />
        </button>
        <strong>
          Page {page} of {pages}
        </strong>
        <button
          className="plain"
          disabled={busy || page === pages}
          aria-label="Next page"
          onClick={() => load({ page: page + 1 })}
        >
          <ChevronRight />
        </button>
        <button
          className="plain"
          disabled={busy || page === pages}
          aria-label="Last page"
          onClick={() => load({ page: pages })}
        >
          <ChevronsRight />
        </button>
      </div>
    </div>
  );
  return (
    <article className="audit-log">
      <div className="row audit-filters">
        <label>
          Period
          <select
            value={period}
            disabled={busy}
            onChange={(e) =>
              load({ period: e.target.value as AuditPage["period"] })
            }
          >
            {Object.entries(monthLabels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Events per page
          <select
            value={size}
            disabled={busy}
            onChange={(e) => load({ size: Number(e.target.value) })}
          >
            {auditSizes.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <button className="plain" disabled={busy} onClick={() => load({})}>
          Refresh
        </button>
      </div>
      <p>
        {period === "both" ? month(-1) + " – " + month(0) : monthLabels[period]}{" "}
        · Local time · Newest first
      </p>
      {pager}
      {total === 0 ? (
        <p className="empty">No events recorded for this period.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>When</th>
              <th>User</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {events.map((a) => {
              const time = new Date(a.at.replace(" ", "T") + "Z");
              return (
                <tr key={a.id}>
                  <td>
                    {time.toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                    <p>{time.toLocaleTimeString()}</p>
                  </td>
                  <td>
                    <b>{a.name}</b>
                    {a.username && <p>@{a.username}</p>}
                  </td>
                  <td>{a.action}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {pages > 1 && pager}
    </article>
  );
}
