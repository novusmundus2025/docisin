import { useEffect } from "react";
import { Pager, displayTimestamp } from "./controls";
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
    <Pager
      page={page}
      pages={pages}
      first={first}
      count={events.length}
      total={total}
      unit="events"
      busy={busy}
      onPage={(page) => load({ page })}
    />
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
              const [day, time] = displayTimestamp(a.at).split(" · ");
              return (
                <tr key={a.id}>
                  <td>
                    {day}
                    <p>{time}</p>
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
