import init, { type Database, type SqlValue } from "sql.js";
import wasm from "sql.js/dist/sql-wasm-browser.wasm?url";
declare global {
  interface Window {
    Vault: {
      read(): string;
      write(bytes: string): boolean;
      derive(pass: string, salt: string): string;
    };
  }
}
let sql: Database;
let configured = false,
  dirty = false;
function encode(a: Uint8Array) {
  let s = "";
  for (let i = 0; i < a.length; i += 16384)
    s += String.fromCharCode(...a.subarray(i, i + 16384));
  return btoa(s);
}
export async function start() {
  const engine = await init({ locateFile: () => wasm });
  const encoded = window.Vault.read();
  if (encoded === null || encoded === "ERROR")
    throw Error("Cannot open encrypted storage");
  configured = !!encoded;
  sql = new engine.Database(
    encoded
      ? Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))
      : undefined,
  );
}
export function persist() {
  if (!dirty) return;
  const bytes = sql.export();
  sql.run("PRAGMA foreign_keys=ON");
  if (!window.Vault.write(encode(bytes))) throw Error("Storage unavailable");
  dirty = false;
  configured = true;
}
export const existsSync = () => configured;
// The authenticated snapshot is also the configuration marker.
export function writeFileSync() {}
export function saveBackup() {
  throw Error("Desktop only");
}
export function loadBackup() {
  throw Error("Desktop only");
}
export class DatabaseSync {
  isTransaction = false;
  private pending = false;
  exec(statement: string) {
    sql.exec(statement);
    if (statement.startsWith("BEGIN")) this.isTransaction = true;
    if (statement === "COMMIT" || statement === "ROLLBACK") {
      if (statement === "COMMIT" && this.pending) dirty = true;
      this.pending = false;
      this.isTransaction = false;
    }
  }
  prepare(statement: string) {
    function all(...values: SqlValue[]) {
      const st = sql.prepare(statement);
      try {
        st.bind(values);
        const result = [];
        while (st.step()) result.push(st.getAsObject());
        return result;
      } finally {
        st.free();
      }
    }
    return {
      all,
      get: (...values: SqlValue[]) => all(...values)[0],
      run: (...values: SqlValue[]) => {
        sql.run(statement, values);
        this.pending = true;
        const changes = sql.getRowsModified();
        return {
          changes,
          lastInsertRowid: sql.exec("SELECT last_insert_rowid()")[0]
            .values[0][0],
        };
      },
    };
  }
  close() {
    sql.close();
  }
}
