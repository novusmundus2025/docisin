import { Emergency, uncertain, type StoragePort } from "./emergency";
import type { Command, Result } from "./shared";
export const port = 47831;
export function privateIP(ip: string) {
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return false;
  const [a, b] = ip.split(".").map(Number);
  return (
    ip.split(".").every((n) => Number(n) <= 255 && String(Number(n)) === n) &&
    (a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31))
  );
}
export function endpoint(ip: string) {
  return (
    privateIP(ip) || (ip.startsWith("BT:") && ip.length > 3 && ip.length <= 200)
  );
}
export type Link = {
  backup?: string;
  ip: string;
  pin: string;
  cert?: string;
  key?: string;
};
export type Exchange = (link: Link, c: Command) => Promise<any>;
export class Remote {
  private link?: Link;
  private lost = false;
  private saved = new Map<string, { name: string; link: Link }>();
  private persistent = new Set<string>();
  restore(data: string) {
    if (!data) return;
    for (const { link, name } of JSON.parse(data)) {
      if (
        !endpoint(link.ip) ||
        !/^[a-f0-9]{32}$/.test(link.pin) ||
        !link.key ||
        !link.cert
      )
        continue;
      this.persistent.add(link.pin);
      this.saved.set(link.pin, { name, link });
    }
  }
  serialize() {
    return JSON.stringify(
      [...this.saved.values()]
        .filter((v) => this.persistent.has(v.link.pin))
        .slice(-24),
    );
  }
  list() {
    return Array.from(this.saved, ([id, { name, link }]) => ({
      id,
      name,
      ip: link.ip,
    }));
  }
  forget(id: string) {
    this.persistent.delete(id);
    this.saved.delete(id);
  }
  private save() {
    if (!this.link) return;
    const link = this.link;
    this.saved.set(link.pin, { name: this.name, link });
  }
  async resume(id: string) {
    const entry = this.saved.get(id);
    if (!entry) throw Error();
    const result = await this.begin(entry.link);
    if (
      !result?.state?.clinic ||
      result.state.user ||
      result.state.live?.mode !== "joined"
    )
      throw Error();
    this.link = entry.link;
    this.name = result.state.clinic;
    this.lost = false;
    return result;
  }
  private name = "";
  private vault?: Emergency;
  private lastUser = 0;
  private activeBackup = false;
  private canRetryWrites = false;
  private refreshRoute = false;
  lock() {
    const conn = this.link;
    const backup = this.activeBackup;
    this.clear();
    if (!conn) return;
    void this.exchange(
      backup && conn.backup ? { ...conn, ip: conn.backup } : conn,
      { action: "logout" },
    )
      .catch(() => {})
      .finally(() => this.release?.());
  }
  private nextCheck = 0;
  private until = 0;
  private queue = Promise.resolve();
  constructor(
    private exchange: Exchange,
    storage?: StoragePort,
    private release?: () => void,
  ) {
    if (storage) this.vault = new Emergency(storage);
  }
  private async begin(link: Link) {
    this.activeBackup = false;
    try {
      return await this.exchange(link, { action: "logout" });
    } catch (e) {
      if (!link.backup) throw e;
      const r = await this.exchange(
        { ...link, ip: link.backup },
        { action: "logout" },
      );
      this.activeBackup = true;
      this.nextCheck = Date.now() + 15000;
      return r;
    }
  }
  private resetAccess() {
    this.vault?.clear();
    this.until = 0;
    this.lastUser = 0;
    this.canRetryWrites = false;
  }
  get connected() {
    return !!this.link;
  }
  clear() {
    this.resetAccess();
    this.activeBackup = false;
    this.link = undefined;
    this.name = "";
    this.lost = false;
  }
  async android(
    ip: string,
    pin: string,
    token: string,
    device: string,
    prompt: (code: string) => void,
    backup?: string,
  ) {
    if (!endpoint(ip) || !/^[0-9a-f]{64}$/.test(pin)) throw Error();
    const link: Link = {
      ip,
      pin,
      key: "AndroidKeyStore",
      backup: privateIP(ip) && backup?.startsWith("BT:") ? backup : undefined,
    };
    if (token) {
      if (!/^[0-9a-f]{64}$/.test(token)) throw Error();
      const req = await this.exchange(link, {
        action: "androidPair",
        token,
        device,
      });
      if (!/^\d{6}$/.test(req.code)) throw Error();
      prompt(req.code);
      const end = Date.now() + 120000;
      while (true) {
        if (Date.now() >= end) throw Error();
        await new Promise((r) => setTimeout(r, 1500));
        const status = await this.exchange(link, { action: "androidStatus" });
        if (status.approved) break;
        if (!status.pending) throw Error();
      }
    }
    const result = await this.begin(link);
    if (
      !result?.state?.clinic ||
      result.state.user ||
      result.state.live?.mode !== "joined"
    )
      throw Error();
    this.name = result.state.clinic;
    this.link = link;
    this.save();
    this.lost = false;
    return result;
  }
  async join(c: Command) {
    const ip = String(c.ip).trim(),
      code = String(c.code).replace(/[\s-]/g, "").toLowerCase();
    if (!endpoint(ip) || !/^[0-9a-f]{32}\d{8}$/.test(code))
      throw Error("Check the private IPv4 address and pairing code.");
    const pin = code.slice(0, 32);
    const pair = await this.exchange(
      { ip, pin },
      {
        action: "pair",
        token: code.slice(-8),
        device: String(c.device || "Clinic device").slice(0, 40),
      },
    );
    if (!pair.key || !pair.cert || !pair.clinic)
      throw Error("Pairing failed. Request a fresh code on the host.");
    this.name = pair.clinic;
    this.activeBackup = false;
    this.link = {
      ip,
      pin,
      cert: pair.cert,
      key: pair.key,
      backup:
        privateIP(ip) &&
        typeof c.backup === "string" &&
        c.backup.startsWith("BT:")
          ? c.backup
          : undefined,
    };
    if (c.remember) this.persistent.add(pin);
    this.lost = false;
    this.save();
    return this.send({ action: "state" });
  }

  send(c: Command): Promise<Result> {
    const link = this.link;
    const result = this.queue.then(() => {
      if (!link || this.link !== link) throw Error("Connection changed");
      return this.run(link, c);
    });
    this.queue = result.then(
      () => {},
      () => {},
    );
    return result;
  }
  private offline(conn: Link, error?: string): Result {
    if (this.until <= Date.now()) this.resetAccess();
    return {
      state: {
        clinic: this.name,
        live: {
          mode: "disconnected",
          revision: 0,
          ip: conn.ip,
          route: this.until ? "local" : undefined,
          localUntil: this.until,
          notes: this.vault?.entries,
          storageError: !!this.until && !this.vault?.entries,
        },
      },
      error,
    };
  }
  private async run(conn: Link, c: Command): Promise<Result> {
    if (c.action === "localNote" || c.action === "dismissNote") {
      const saving = c.action === "localNote";
      if (this.lost && this.until <= Date.now())
        return this.offline(conn, "Sign in again.");
      if (!this.vault?.entries || saving !== this.lost)
        throw Error("Local notes unavailable");
      try {
        await this.vault.update(
          saving ? String(c.text || "") : undefined,
          saving ? undefined : String(c.at),
        );
      } catch {
        if (this.lost)
          return this.offline(
            conn,
            "Could not save the note. Keep a separate record.",
          );
        throw Error("Could not remove the note.");
      }
      if (this.lost) return this.offline(conn);
      c = { action: "state" };
    }
    if (c.action === "localLock") {
      this.resetAccess();
      return this.offline(conn);
    }
    if (this.lost && !["logout", "reconnect"].includes(c.action))
      return this.offline(conn, "The host is offline.");
    const cmd: Command =
      c.action === "reconnect" ? { action: "logout" } : { ...c };
    const mutating = !!uncertain(cmd);
    if (mutating && this.lastUser && conn.backup && this.canRetryWrites) {
      cmd.operation = Array.from(
        crypto.getRandomValues(new Uint8Array(16)),
        (v) => v.toString(16).padStart(2, "0"),
      ).join("");
    }
    const retryable =
      !!cmd.operation ||
      [
        "state",
        "chart",
        "sync",
        "activity",
        "logout",
        "report",
        "auditPage",
      ].includes(cmd.action);
    const before = this.activeBackup;
    const check = before && c.action === "sync" && Date.now() >= this.nextCheck;
    if (check) this.nextCheck = Date.now() + 15000;
    const first = before && !check && !this.lost;
    const attempt = async (backup: boolean) => {
      const route = backup ? { ...conn, ip: conn.backup! } : conn;
      const request =
        cmd.action === "sync" && (before !== backup || this.refreshRoute)
          ? { ...cmd, revision: -1 }
          : cmd;
      const r = await this.exchange(route, request);
      if (r == null) throw Error();
      if (!r.denied) {
        this.activeBackup = backup;
        if (backup && !before) this.nextCheck = Date.now() + 15000;
        if (before && !backup) this.release?.();
      }
      return r;
    };
    let result: any;
    try {
      try {
        result = await attempt(first);
      } catch (e) {
        if (!conn.backup || !retryable) throw e;
        result = await attempt(!first);
      }
      if (result.denied) {
        this.resetAccess();
        this.lost = true;
        this.release?.();
        return this.offline(
          conn,
          "Host denied access. Ask the Super Admin to check this device.",
        );
      }
    } catch {
      if (this.link !== conn) throw Error("Connection changed");
      this.lost = true;
      if (cmd.action === "logout" && c.action !== "reconnect")
        this.resetAccess();
      if (this.lastUser && !this.until) this.until = Date.now() + 300000;
      const text = uncertain(c);
      let message =
        "Host unavailable. Check the last change before entering it again.";
      if (text && this.vault?.entries && this.until > Date.now()) {
        try {
          await this.vault.update(text);
          message =
            "Confirmation lost. A local note was saved. Check the host before entering this change again.";
        } catch {
          message =
            "Confirmation lost and the local note could not be saved. Keep a separate record.";
        }
      }
      return this.offline(conn, message);
    }
    if (this.link !== conn) throw Error("Connection changed");
    this.lost = false;
    if (before !== this.activeBackup) this.refreshRoute = true;
    const state = result.state;
    if (state?.live) {
      this.refreshRoute = false;
      const secret = result.localKey;
      delete result.localKey;
      if (!state.user || state.change) this.resetAccess();
      else {
        this.lastUser = state.user.id;
        this.canRetryWrites = !!secret && !!state.live.backup;
        if (secret && this.vault) {
          try {
            await this.vault.unlock(secret);
          } catch {
            this.vault.clear();
          }
        } else this.vault?.clear();
      }
      state.live.route =
        this.activeBackup || conn.ip.startsWith("BT:") ? "bluetooth" : "lan";
      state.live.backup = !!conn.backup && !!state.live.backup;
      state.live.notes = this.vault?.entries;
      state.live.storageError =
        !!state.user && !state.change && !this.vault?.entries;
    }
    return result;
  }
}
