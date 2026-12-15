import { useState } from "react";
import {
  Activity,
  Eye,
  EyeOff,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";
export const localDate = (date = new Date()) =>
  new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
export function Brand() {
  return (
    <strong className="brand">
      <i>
        <Activity size={27} />
      </i>
      DocIsIn
    </strong>
  );
}
import type { NameParts } from "./shared";
export function NameFields({
  person,
}: {
  person?: NameParts & { name: string };
}) {
  return (
    <>
      {person && !person.firstName && (
        <p className="full-width">
          Previous name: {person.name}. Confirm the two parts below.
        </p>
      )}
      <label>
        First name
        <input
          required
          name="firstName"
          autoComplete="given-name"
          maxLength={90}
          placeholder="Juan Miguel"
          defaultValue={person?.firstName}
        />
      </label>
      <label>
        Family name
        <input
          required
          name="familyName"
          autoComplete="family-name"
          maxLength={90}
          placeholder="De la Cruz"
          defaultValue={person?.familyName}
        />
      </label>
    </>
  );
}
export function Identity() {
  return (
    <>
      <NameFields />
      <label className="full-width">
        Username
        <input
          name="username"
          placeholder="juan.santos"
          autoCapitalize="none"
          required
          maxLength={40}
        />
      </label>
    </>
  );
}
export function Password({ title = "Password", confirm = true }) {
  const [show, toggle] = useState(false);
  return (
    <>
      <label>
        {title}
        <div className="secret">
          <input
            type={show ? "text" : "password"}
            name="password"
            required
            autoComplete={confirm ? "new-password" : "current-password"}
            maxLength={256}
            placeholder={
              confirm ? "At least 12 characters" : "Enter your password"
            }
          />
          <button
            type="button"
            aria-label={show ? "Hide password" : "Show password"}
            onClick={() => toggle(!show)}
          >
            {show ? <EyeOff /> : <Eye />}
          </button>
        </div>
      </label>
      {confirm && (
        <label>
          Confirm password
          <input
            type={show ? "text" : "password"}
            required
            name="confirm"
            maxLength={256}
            autoComplete="new-password"
            placeholder="Repeat password"
          />
        </label>
      )}
    </>
  );
}

const dateFormat = new Intl.DateTimeFormat("en-PH", {
  day: "numeric",
  month: "short",
  year: "numeric",
});
const timeFormat = new Intl.DateTimeFormat("en-PH", {
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
  hour12: true,
});
export function displayDate(value?: string) {
  if (!value) return "—";
  const d = new Date(value + "T12:00:00");
  return Number.isNaN(d.valueOf()) ? value : dateFormat.format(d);
}
export function displayTimestamp(value: string) {
  const d = new Date(
    value.endsWith("Z") ? value : value.replace(" ", "T") + "Z",
  );
  return dateFormat.format(d) + " · " + timeFormat.format(d);
}
export function Pager({
  page,
  pages,
  total,
  first,
  count,
  unit,
  busy,
  onPage,
}: {
  page: number;
  pages: number;
  total: number;
  first: number;
  count: number;
  unit: string;
  busy: boolean;
  onPage: (n: number) => void;
}) {
  return (
    <div className="audit-pager">
      <span aria-live="polite">
        {total
          ? `${first + 1}–${first + count} of ${total.toLocaleString()} ${unit}`
          : `0 ${unit}`}
      </span>
      <div className="row">
        <button
          className="plain"
          disabled={busy || page === 1}
          aria-label="First page"
          onClick={() => onPage(1)}
        >
          <ChevronsLeft />
        </button>
        <button
          className="plain"
          disabled={busy || page === 1}
          aria-label="Previous page"
          onClick={() => onPage(page - 1)}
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
          onClick={() => onPage(page + 1)}
        >
          <ChevronRight />
        </button>
        <button
          className="plain"
          disabled={busy || page === pages}
          aria-label="Last page"
          onClick={() => onPage(pages)}
        >
          <ChevronsRight />
        </button>
      </div>
    </div>
  );
}
