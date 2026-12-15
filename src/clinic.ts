import { DatabaseSync } from "node:sqlite";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
import { roles, User, Visit, State, Result, Command } from "./shared";

class InputError extends Error {}
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new InputError(message);
}
function field(value: unknown, max = 90) {
  check(
    typeof value === "string" && value.trim() && value.length <= max,
    "Check the required fields.",
  );
  return value.trim();
}
function password(value: unknown) {
  check(
    typeof value === "string" &&
      value.length <= 256 &&
      value.trim().length >= 12,
    "Use at least 12 characters for the password.",
  );
  return value;
}
function username(value: unknown) {
  const u = field(value, 40).toLowerCase();
  check(
    /^[a-z0-9._-]{3,40}$/.test(u),
    "Use 3–40 letters, digits, dots, underscores or hyphens for the username.",
  );
  return u;
}
function hash(p: string, salt: string) {
  return scryptSync(p, salt, 64, {
    N: 131072,
    r: 8,
    p: 1,
    maxmem: 192 * 1024 * 1024,
  });
}
function credentials(p: string) {
  const salt = randomBytes(16).toString("hex");
  return [salt, hash(p, salt)] as const;
}
const publicFields = "id,name,username,roles";
function profile(row: any): User {
  return {
    id: row.id,
    name: row.name,
    username: row.username,
    roles: JSON.parse(row.roles),
  };
}
export class Clinic {
  private db: DatabaseSync;
  private current?: User;
  private changing = false;
  private last = 0;
  private clinic = "";
  private marker: string;
  constructor(file: string) {
    this.marker = file + ".configured";
    const configured = existsSync(this.marker);
    if (configured && !existsSync(file)) throw Error("Missing database");
    this.db = new DatabaseSync(file);
    this.db.exec(`PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS clinic(id INTEGER PRIMARY KEY CHECK(id=1),name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT,username TEXT UNIQUE,roles TEXT,salt TEXT,digest BLOB,temporary INTEGER);
CREATE TABLE IF NOT EXISTS visits(id INTEGER PRIMARY KEY,patient TEXT,doctor INTEGER REFERENCES users(id),day TEXT,time TEXT,status TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS bookings ON visits(doctor,day,time) WHERE time!='';
CREATE TABLE IF NOT EXISTS audit(at TEXT DEFAULT CURRENT_TIMESTAMP,actor INTEGER,action TEXT);
CREATE TABLE IF NOT EXISTS attempts(id INTEGER PRIMARY KEY, failures INTEGER,until INTEGER);
INSERT OR IGNORE INTO attempts VALUES(1,0,0);`);
    this.clinic = String(
      this.db.prepare("SELECT name FROM clinic").get()?.name ?? "",
    );
    if (configured && !this.clinic) throw Error("Incomplete clinic data");
  }
  close() {
    this.db.close();
  }
  private has(role: string) {
    return this.current?.roles.includes(role);
  }
  private canSchedule() {
    return ["Super Admin", "Admin", "Secretary", "Nurse", "Doctor"].some((r) =>
      this.has(r),
    );
  }
  private state(): State {
    const state: State = {
      clinic: this.clinic,
      user: this.current,
      change: this.changing,
    };
    if (!this.current || this.changing) return state;
    const users = this.db
      .prepare("SELECT " + publicFields + " FROM users ORDER BY name")
      .all()
      .map(profile);
    if (this.has("Super Admin")) state.staff = users;
    if (this.canSchedule()) {
      state.doctors = users.filter((u) => u.roles.includes("Doctor"));
      state.visits = this.db
        .prepare(
          "SELECT v.id,v.patient,u.name as doctor,v.doctor as doctorId,v.day,v.time,v.status FROM visits v JOIN users u ON u.id=v.doctor ORDER BY v.day,v.time,v.id",
        )
        .all() as unknown as Visit[];
    }
    return state;
  }
  private logout() {
    this.current = undefined;
    this.changing = false;
  }
  run(c: Command): Result {
    if (Date.now() - this.last >= 300000) this.logout();
    this.last = Date.now();
    try {
      this.db.exec("BEGIN IMMEDIATE");
      this.apply(c);
      if (!["state", "logout"].includes(c.action))
        this.db
          .prepare("INSERT INTO audit(actor,action) VALUES (?,?)")
          .run(this.current?.id ?? null, c.action);
      this.db.exec("COMMIT");
      return { state: this.state() };
    } catch (e) {
      if (this.db.isTransaction) this.db.exec("ROLLBACK");
      if (!(e instanceof InputError)) {
        this.logout();
        this.clinic = String(
          this.db.prepare("SELECT name FROM clinic").get()?.name ?? "",
        );
      }
      return {
        state: this.state(),
        error:
          e instanceof InputError
            ? e.message
            : "Could not save the change. Check local storage.",
      };
    }
  }
  private apply(c: Command) {
    if (c.action === "state") return;
    if (c.action === "logout") return this.logout();
    if (c.action === "setup" || c.action === "staff") {
      const setup = c.action === "setup";
      check(
        setup
          ? !this.clinic && !this.db.prepare("SELECT id FROM users").get()
          : this.has("Super Admin") && !this.changing,
        "Access denied.",
      );
      const id = username(c.username);
      const selected = setup
        ? ["Super Admin", ...(c.doctor ? ["Doctor"] : [])]
        : c.roles;
      check(
        Array.isArray(selected) &&
          selected.length &&
          (setup || selected.every((r) => roles.includes(r))),
        "Choose a staff role.",
      );
      check(
        !this.db.prepare("SELECT id FROM users WHERE username=?").get(id),
        "Username already in use.",
      );
      const clinic = setup ? field(c.clinic) : this.clinic;
      this.db
        .prepare(
          "INSERT INTO users(name,username,roles,salt,digest,temporary) VALUES(?,?,?,?,?,?)",
        )
        .run(
          field(c.name),
          id,
          JSON.stringify(selected),
          ...credentials(password(c.password)),
          Number(!setup),
        );
      if (setup) {
        this.db.prepare("INSERT INTO clinic VALUES(1,?)").run(clinic);
        writeFileSync(this.marker, "1");
        this.clinic = clinic;
      }
      return;
    }
    if (c.action === "login") {
      this.logout();
      const a = this.db.prepare("SELECT * FROM attempts").get()!;
      check(
        Number(a.until) <= Date.now(),
        "Too many attempts. Try again in a minute.",
      );
      const row = this.db
        .prepare("SELECT * FROM users WHERE username=?")
        .get(username(c.username));
      const key = hash(
        String(c.password).slice(0, 257),
        String(row?.salt ?? "none"),
      );
      if (!row || !timingSafeEqual(key, row.digest as Uint8Array)) {
        const failed = Number(a.failures) + 1;
        this.db
          .prepare("UPDATE attempts SET failures=?,until=?")
          .run(failed % 5, failed >= 5 ? Date.now() + 60000 : 0);
        this.db.exec("COMMIT");
        throw new InputError("Incorrect username or password.");
      }
      this.db.exec("UPDATE attempts SET failures=0,until=0");
      this.current = profile(row);
      this.changing = !!row.temporary;
      return;
    }
    check(this.current, "Please sign in again.");
    if (this.changing && c.action === "change") {
      const p = password(c.password);
      const old = this.db
        .prepare("SELECT salt,digest FROM users WHERE id=?")
        .get(this.current.id)!;
      check(
        !timingSafeEqual(hash(p, String(old.salt)), old.digest as Uint8Array),
        "Choose a different password.",
      );
      this.db
        .prepare("UPDATE users SET salt=?,digest=?,temporary=0 WHERE id=?")
        .run(...credentials(p), this.current.id);
      this.changing = false;
      return;
    }
    check(!this.changing && this.canSchedule(), "Access denied.");
    if (c.action === "visit") {
      const day = field(c.day, 10),
        time = c.time === "" ? "" : field(c.time, 5);
      check(
        /^\d{4}-\d\d-\d\d$/.test(day) &&
          !isNaN(Date.parse(day)) &&
          new Date(day).toISOString().startsWith(day),
        "Choose a valid date.",
      );
      check(
        !time || /^([01]\d|2[0-3]):[0-5]\d$/.test(time),
        "Choose a valid time.",
      );
      const doctor = Number(c.doctor);
      check(
        this.state().doctors?.some((u) => u.id === doctor),
        "Select a doctor.",
      );
      check(
        !time ||
          !this.db
            .prepare(
              "SELECT id FROM visits WHERE doctor=? AND day=? AND time=?",
            )
            .get(doctor, day, time),
        "This doctor already has a booking at that time.",
      );
      this.db
        .prepare(
          "INSERT INTO visits(patient,doctor,day,time,status) VALUES(?,?,?,?,?)",
        )
        .run(field(c.patient), doctor, day, time, time ? "Booked" : "Waiting");
      return;
    }
    if (c.action === "advance") {
      const r = this.db
        .prepare("SELECT * FROM visits WHERE id=?")
        .get(Number(c.id));
      check(
        r && r.status === c.status && r.status !== "Completed",
        "Visit has changed.",
      );
      if (r.status !== "Booked")
        check(
          this.has("Doctor") && r.doctor === this.current.id,
          "Only the assigned doctor can progress this visit.",
        );
      this.db
        .prepare("UPDATE visits SET status=? WHERE id=?")
        .run(
          r.status === "Booked"
            ? "Waiting"
            : r.status === "Waiting"
              ? "In consultation"
              : "Completed",
          Number(c.id),
        );
      return;
    }
    throw new InputError("Unknown operation.");
  }
}
