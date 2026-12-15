import { useState } from "react";
import { Activity, Eye, EyeOff } from "lucide-react";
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
