import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { Algorithm, hashRawSync } from "@node-rs/argon2";
export { timingSafeEqual };
export const prefix = "argon2id-v1:";
export function hash(p: string, salt: string) {
  if (salt.startsWith("argon2id-v1:")) {
    return hashRawSync(p, {
      algorithm: Algorithm.Argon2id,
      salt: Buffer.from(salt.slice(12), "hex"),
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
      outputLen: 64,
    });
  }
  // Original accounts are upgraded only after a successful login.
  return scryptSync(p, salt, 64, {
    N: 131072,
    r: 8,
    p: 1,
    maxmem: 192 * 1024 * 1024,
  });
}
export function credentials(p: string) {
  const salt = "argon2id-v1:" + randomBytes(16).toString("hex");
  return [salt, hash(p, salt)] as const;
}
