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
export type Link = { ip: string; pin: string; cert?: string; key?: string };
export type Exchange = (link: Link, c: Command) => Promise<any>;
export class Remote {
  private link?: Link;
  private lost = false;
  private name = "";
  constructor(private exchange: Exchange) {}
  get connected() {
    return !!this.link;
  }
  clear() {
    this.link = undefined;
    this.name = "";
    this.lost = false;
  }
  async join(c: Command) {
    const ip = String(c.ip).trim(),
      code = String(c.code).replace(/[\s-]/g, "").toLowerCase();
    if (!privateIP(ip) || !/^[0-9a-f]{32}\d{8}$/.test(code))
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
    this.link = { ip, pin, cert: pair.cert, key: pair.key };
    this.lost = false;
    return this.send({ action: "state" });
  }
  async send(c: Command): Promise<Result> {
    const conn = this.link!;
    try {
      if (
        this.lost &&
        c.action !== "reconnect" &&
        c.action !== "logout" &&
        c.action !== "leave"
      )
        throw Error();
      const result = await this.exchange(
        conn,
        c.action === "reconnect" ? { action: "logout" } : c,
      );
      if (result == null || result.denied) throw Error();
      this.lost = false;
      return result;
    } catch {
      this.lost = true;
      return {
        state: {
          clinic: this.name,
          live: { mode: "disconnected", ip: conn.ip, revision: 0 },
        },
        error:
          "Host unavailable or access revoked. Reconnect and verify the last change before trying again. No changes are queued.",
      };
    }
  }
}
