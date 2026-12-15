export const prefix = "pbkdf2-sha256-600000:";
export function hash(pass: string, salt: string) {
  if (!salt.startsWith(prefix)) throw Error("Incompatible account");
  const key = window.Vault.derive(pass, salt.slice(prefix.length));
  if (!key || key.length !== 64) throw Error("Cannot derive key");
  return Uint8Array.from(key.match(/../g)!, (v) => parseInt(v, 16));
}
export function credentials(pass: string) {
  const salt =
    prefix +
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
  return [salt, hash(pass, salt)] as const;
}
export function timingSafeEqual(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a[i] ^ b[i];
  return mismatch === 0;
}
