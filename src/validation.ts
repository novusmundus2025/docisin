export class InputError extends Error {}
export function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new InputError(message);
}
export function val(x: unknown, max = 3000) {
  check(
    typeof x === "string" && x.trim() && x.length <= max,
    "Check the required fields and lengths.",
  );
  return x.trim();
}
export function date(x: unknown) {
  const d = val(x, 10);
  check(
    /^\d{4}-\d\d-\d\d$/.test(d) &&
      !isNaN(Date.parse(d)) &&
      new Date(d).toISOString().startsWith(d),
    "Enter a valid date.",
  );
  return d;
}
