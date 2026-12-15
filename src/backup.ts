import { printTables } from "./printing";
import { businessTables } from "./business";
import { DatabaseSync } from "node:sqlite";
import {
  randomBytes,
  createCipheriv,
  createDecipheriv,
  scryptSync,
} from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const tables = [
  "clinic",
  "users",
  "login_limits",
  "suspended",
  "patients",
  "visits",
  "entries",
  "drafts",
  "tasks",
  "ledger",
  "cancellations",
  "audit",
  ...businessTables,
  ...printTables,
];
const magic = Buffer.from("DocIsIn-3");
function key(password: string, salt: Buffer) {
  if (
    typeof password !== "string" ||
    password.trim().length < 12 ||
    password.length > 256
  )
    throw Error("Password length");
  return scryptSync(password, salt, 32, {
    N: 131072,
    r: 8,
    p: 1,
    maxmem: 192 * 1024 * 1024,
  });
}
export function saveBackup(db: DatabaseSync, path: string, password: string) {
  const salt = randomBytes(16),
    iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(password, salt), iv);
  const data = Object.fromEntries(
    tables.map((name) => [name, db.prepare("SELECT * FROM " + name).all()]),
  );
  const body = cipher.update(
    JSON.stringify(data, (_, v) =>
      v instanceof Uint8Array ? { blob: Buffer.from(v).toString("base64") } : v,
    ),
  );
  writeFileSync(
    path,
    Buffer.concat([magic, salt, iv, body, cipher.final(), cipher.getAuthTag()]),
    { flag: "wx", mode: 0o600 },
  );
}
export function loadBackup(db: DatabaseSync, path: string, password: string) {
  if (
    db.prepare("SELECT id FROM clinic").get() ||
    db.prepare("SELECT id FROM users").get()
  )
    throw Error("Already configured");
  const bytes = readFileSync(path);
  const header = bytes.subarray(0, magic.length);
  const legacy = header.equals(Buffer.from("DocIsIn-1"));
  const v2 = header.equals(Buffer.from("DocIsIn-2"));
  if (!legacy && !v2 && !header.equals(magic)) throw Error("Invalid file");
  const pos = magic.length;
  const cipher = createDecipheriv(
    "aes-256-gcm",
    key(password, bytes.subarray(pos, pos + 16)),
    bytes.subarray(pos + 16, pos + 28),
  );
  cipher.setAuthTag(bytes.subarray(-16));
  const data = JSON.parse(
    Buffer.concat([
      cipher.update(bytes.subarray(pos + 28, -16)),
      cipher.final(),
    ]).toString(),
    (_, v) => (typeof v?.blob === "string" ? Buffer.from(v.blob, "base64") : v),
  );
  for (const name of tables) {
    if ((legacy || v2) && printTables.includes(name)) continue;
    if (legacy && businessTables.includes(name) && !Object.hasOwn(data, name))
      continue;
    const columns = db
      .prepare("PRAGMA table_info(" + name + ")")
      .all()
      .map((r) => String(r.name));
    const insert = db.prepare(
      "INSERT INTO " +
        name +
        " VALUES(" +
        columns.map(() => "?").join(",") +
        ")",
    );
    for (const row of data[name])
      insert.run(
        ...columns.map((col) =>
          col === "first_name" || col === "family_name"
            ? (row[col] ?? null)
            : row[col],
        ),
      );
  }
  if (
    !db.prepare("SELECT name FROM clinic").get()?.name ||
    !db
      .prepare(
        "SELECT id FROM users WHERE EXISTS (SELECT 1 FROM json_each(users.roles) WHERE value='Super Admin')",
      )
      .get()
  )
    throw Error("Invalid clinic");
}
