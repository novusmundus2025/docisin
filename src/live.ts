import { createServer, connect, type Server, type TLSSocket } from "node:tls";
import {
  randomBytes,
  randomInt,
  generateKeyPairSync,
  X509Certificate,
} from "node:crypto";
import { networkInterfaces } from "node:os";
import { pki, md } from "node-forge";
import { Clinic } from "./clinic";
import type { Command, Result, LiveInfo } from "./shared";
import { port, privateIP, Remote, type Exchange } from "./network";

function identity() {
  const keys = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
    publicKeyEncoding: { type: "spki", format: "pem" },
  });
  const cert = pki.createCertificate();
  cert.publicKey = pki.publicKeyFromPem(keys.publicKey);
  cert.serialNumber = "01" + randomBytes(15).toString("hex");
  cert.validity.notBefore = new Date(Date.now() - 86400000);
  cert.validity.notAfter = new Date(Date.now() + 365 * 86400000);
  const subject = [
    { name: "commonName", value: "DocIsIn " + cert.serialNumber },
  ];
  cert.setSubject(subject);
  cert.setIssuer(subject);
  cert.setExtensions([
    { name: "basicConstraints", cA: false },
    { name: "keyUsage", digitalSignature: true, keyEncipherment: true },
    { name: "extKeyUsage", serverAuth: true, clientAuth: true },
  ]);
  cert.sign(pki.privateKeyFromPem(keys.privateKey), md.sha256.create());
  return { key: keys.privateKey, cert: pki.certificateToPem(cert) };
}
function fingerprint(cert: string | Buffer) {
  return new X509Certificate(cert).fingerprint256
    .replaceAll(":", "")
    .toLowerCase();
}
function addresses() {
  return [
    ...new Set(
      Object.values(networkInterfaces())
        .flatMap((a) => a || [])
        .filter((i) => !i.internal && privateIP(i.address))
        .map((i) => i.address),
    ),
  ];
}
export const exchange: Exchange = (link, cmd) =>
  new Promise((resolve, reject) => {
    // Each host session has a fresh self-signed certificate. Verify its out-of-band
    // fingerprint before sending any pairing code, credential or clinic command.
    const socket = connect(
      {
        host: link.ip,
        port,
        minVersion: "TLSv1.3",
        cert: link.cert,
        key: link.key,
        rejectUnauthorized: false,
      },
      () => {
        const peer = socket.getPeerCertificate();
        if (!peer.raw || fingerprint(peer.raw).slice(0, 32) !== link.pin) {
          socket.destroy(Error("Host fingerprint mismatch."));
          return;
        }
        socket.write(JSON.stringify(cmd) + "\n");
      },
    );
    const parts: Buffer[] = [];
    socket.setTimeout(9000, () =>
      socket.destroy(Error("Connection timed out.")),
    );
    socket.on("data", (chunk) => parts.push(chunk));
    socket.on("error", reject);
    socket.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(parts).toString()));
      } catch {
        reject(Error("Incomplete host reply."));
      }
    });
  });
type Client = { clinic: Clinic; name: string; id: string };
export class LiveClinic {
  private server?: Server;
  private ip = "";
  private pin = "";
  private token = "";
  private expires = 0;
  private attempts = 0;
  private peers = new Map<string, Client>();
  private sockets = new Set<TLSSocket>();
  private revision = 0;
  private remote = new Remote(exchange);
  constructor(
    private clinic: Clinic,
    private file: string,
  ) {}
  private admin() {
    return this.clinic.sessionUser()?.roles.includes("Super Admin");
  }
  private info(): LiveInfo {
    const admin = this.admin();
    return {
      mode: this.server ? "hosting" : "local",
      revision: this.revision,
      ip: this.ip,
      ...(admin
        ? {
            addresses: addresses(),
            devices: Array.from(this.peers.values(), ({ name, id }) => ({
              name,
              id,
            })),
            invite:
              this.token && this.expires > Date.now()
                ? this.pin + this.token
                : undefined,
            expires: this.expires,
          }
        : {}),
    };
  }
  private invite() {
    this.token = String(randomInt(100000000)).padStart(8, "0");
    this.attempts = 0;
    this.expires = Date.now() + 300000;
    this.revision++;
  }
  private async start(ip: string) {
    if (this.server || !addresses().includes(ip)) throw Error();
    const keys = identity();
    this.pin = fingerprint(keys.cert).slice(0, 32);
    const server = createServer(
      {
        ...keys,
        minVersion: "TLSv1.3",
        requestCert: true,
        rejectUnauthorized: false,
        handshakeTimeout: 5000,
      },
      (socket) => {
        if (server !== this.server || !privateIP(socket.remoteAddress || "")) {
          socket.destroy();
          return;
        }
        this.sockets.add(socket);
        socket.on("close", () => this.sockets.delete(socket));
        socket.on("error", () => {});
        socket.setTimeout(10000, () => socket.destroy());
        const raw = socket.getPeerCertificate()?.raw;
        const key = raw ? fingerprint(raw) : "";
        let data = "";
        socket.setEncoding("utf8");
        socket.on("data", (part) => {
          if (socket.writableEnded) return;
          data += part;
          if (data.length > (this.peers.has(key) ? 8000000 : 500)) {
            socket.destroy();
            return;
          }
          if (!data.includes("\n")) return;
          try {
            const c = JSON.parse(data);
            if (
              !c ||
              typeof c.action !== "string" ||
              !/^\w{1,32}$/.test(c.action)
            )
              throw Error();
            const result = this.handle(key, c);
            socket.end(JSON.stringify(result) + "\n");
          } catch {
            socket.end('{"denied":true}\n');
          }
        });
      },
    );
    server.maxConnections = 32;
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, ip, () => {
        server.removeListener("error", reject);
        resolve();
      });
    });
    server.on("error", () => this.stop());
    this.server = server;
    this.ip = ip;
    this.invite();
  }
  private handle(key: string, c: Command) {
    if (c.action === "pair") {
      if (
        !this.admin() ||
        !this.token ||
        Date.now() >= this.expires ||
        this.peers.size >= 12
      )
        throw Error();
      if (this.token !== c.token) {
        if (++this.attempts >= 5) {
          this.token = "";
          this.revision++;
        }
        throw Error();
      }
      this.token = "";
      const keys = identity();
      const id = randomBytes(6).toString("hex");
      const device = String(c.device || "Device")
        .replace(/[\x00-\x1f]/g, "")
        .slice(0, 40);
      this.peers.set(fingerprint(keys.cert), {
        id,
        name: device,
        clinic: new Clinic(this.file),
      });
      this.clinic.logSharing("Device paired " + id);
      this.revision++;
      return { ...keys, clinic: this.clinic.snapshot().clinic };
    }
    const peer = this.peers.get(key);
    if (
      !peer ||
      [
        "backup",
        "restore",
        "setup",
        "hostStart",
        "hostStop",
        "invite",
        "revoke",
        "join",
      ].includes(c.action)
    )
      throw Error();
    if (c.action === "leave") {
      this.peers.delete(key);
      peer.clinic.close();
      this.revision++;
      return { ok: true };
    }
    return this.execute(peer.clinic, c, true);
  }
  private execute(
    session: Clinic,
    c: Command,
    remote = false,
  ): Result | boolean | { unchanged: true } {
    if (c.action === "activity") return session.activity();
    if (
      c.action === "sync" &&
      session.sessionUser() &&
      c.revision === this.revision
    )
      return { unchanged: true };
    const r =
      c.action === "sync" ? { state: session.snapshot() } : session.run(c);
    if (
      !r.error &&
      ![
        "sync",
        "state",
        "login",
        "logout",
        "chart",
        "auditPage",
        "report",
        "exportReport",
        "previewDocument",
        "testPrint",
        "backup",
      ].includes(c.action)
    )
      this.revision++;
    r.state.live = remote
      ? { mode: "joined", revision: this.revision, ip: this.ip }
      : this.info();
    return r;
  }
  private stop() {
    for (const socket of this.sockets) socket.destroy();
    this.server?.close();
    this.server = undefined;
    for (const p of this.peers.values()) p.clinic.close();
    this.peers.clear();
    this.ip = "";
    this.pin = "";
    this.token = "";
    this.revision++;
  }
  async run(c: Command) {
    if (this.remote.connected) {
      if (c.action !== "leave") return this.remote.send(c);
      await this.remote.send(c);
      this.remote.clear();
      return this.execute(this.clinic, { action: "state" });
    }
    if (c.action === "join") {
      if (this.server || this.clinic.snapshot().user) throw Error();
      try {
        return await this.remote.join(c);
      } catch {
        return {
          state: this.clinic.snapshot(),
          error:
            "Unable to pair. Check the Wi-Fi, host address and one-time code.",
        };
      }
    }
    if (["hostStart", "hostStop", "invite", "revoke"].includes(c.action)) {
      try {
        if (!this.admin()) throw Error();
        if (c.action === "hostStart") await this.start(String(c.ip));
        else if (c.action === "hostStop") this.stop();
        else if (c.action === "invite" && this.server) this.invite();
        else if (c.action === "revoke") {
          const entry = [...this.peers].find(([, p]) => p.id === c.device);
          if (!entry) throw Error();
          this.peers.delete(entry[0]);
          entry[1].clinic.close();
          this.revision++;
        } else throw Error();
        this.clinic.logSharing(
          c.action + (c.action === "revoke" ? " " + c.device : ""),
        );
      } catch {
        return {
          state: { ...this.clinic.snapshot(), live: this.info() },
          error:
            "Unable to change sharing. Check the host address, account and port.",
        };
      }
      return this.execute(this.clinic, { action: "state" });
    }
    if (c.action === "logout") this.token = "";
    return this.execute(this.clinic, c);
  }
  lock() {
    if (this.remote.connected) {
      void this.remote.send({ action: "leave" });
      this.remote.clear();
    } else {
      this.token = "";
      this.clinic.run({ action: "logout" });
    }
  }
  close() {
    this.stop();
    if (this.remote.connected) void this.remote.send({ action: "leave" });
    this.clinic.close();
  }
}
