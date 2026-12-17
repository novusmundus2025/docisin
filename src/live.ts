import { readFile, rename, writeFile, rm } from "node:fs/promises";
import { bluetoothPorts, openRadio, Radio } from "./bluetooth";
import { announce, nearby } from "./discovery";
import type { Duplex } from "node:stream";
import type { Link } from "./network";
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
export function transport(
  link: Link,
  cmd: Command,
  channel?: Duplex,
): Promise<any> {
  return new Promise<any>((resolve, reject) => {
    // Each host session has a fresh self-signed certificate. Verify its out-of-band
    // fingerprint before sending any pairing code, credential or clinic command.
    const socket = connect(
      {
        ...(channel ? { socket: channel } : { host: link.ip, port }),
        minVersion: "TLSv1.3",
        cert: link.cert,
        key: link.key,
        rejectUnauthorized: false,
      },
      () => {
        const peer = socket.getPeerCertificate();
        if (
          ![32, 64].includes(link.pin.length) ||
          !peer.raw ||
          fingerprint(peer.raw).slice(0, link.pin.length) !== link.pin
        ) {
          socket.destroy(Error("Host fingerprint mismatch."));
          return;
        }
        socket.write(JSON.stringify(cmd) + "\n");
      },
    );
    const parts: Buffer[] = [];
    const timer = setTimeout(
      () => socket.destroy(Error("Connection timed out.")),
      channel ? 30000 : 10000,
    );
    socket.on("close", () => {
      clearTimeout(timer);
      channel?.destroy();
      reject(Error("Connection closed."));
    });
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
}
export const exchange: Exchange = (link, c) => transport(link, c);
type Client = { clinic: Clinic; name: string; id: string };
export class LiveClinic {
  private server?: Server;
  private ip = "";
  private pin = "";
  private token = "";
  private expires = 0;
  private attempts = 0;
  private androidToken = "";
  private fullPin = "";
  private pending?: {
    id: string;
    name: string;
    code: string;
    key: string;
    until: number;
  };
  private cancelPairing() {
    this.token = "";
    this.androidToken = "";
    this.pending = undefined;
  }
  private androidInvite() {
    this.cancelPairing();
    this.androidToken = randomBytes(32).toString("hex");
    this.expires = Date.now() + 120000;
    this.revision++;
  }
  private decide(c: Command) {
    const p = this.pending;
    if (
      !p ||
      p.id !== c.device ||
      Date.now() >= p.until ||
      this.peers.size >= 12
    )
      throw Error();
    if (c.action === "approveAndroid") {
      this.peers.set(p.key, {
        name: p.name,
        id: p.id,
        clinic: new Clinic(this.file),
      });
    }
    this.pending = undefined;
    this.revision++;
  }
  private peers = new Map<string, Client>();
  private receipts = new WeakMap<Client, Map<string, string>>();
  private sockets = new Set<TLSSocket>();
  private revision = 0;
  private broadcast?: () => void;
  private radio?: Radio;
  private clientRadio?: Promise<Radio>;
  private path = "";
  private ports: string[] = [];
  private closeClient() {
    const pending = this.clientRadio;
    this.clientRadio = undefined;
    pending?.then(
      (r) => r.close(),
      () => {},
    );
  }
  private remote = new Remote(
    async (link, c) => {
      if (!link.ip.startsWith("BT:")) return exchange(link, c);
      const path = link.ip.slice(3);
      if (path !== this.path) this.closeClient();
      this.path = path;
      if (!this.clientRadio) {
        const opening = openRadio(path, undefined, () => {
          if (this.clientRadio === opening) this.clientRadio = undefined;
        });
        this.clientRadio = opening;
        opening.catch(() => {
          if (this.clientRadio === opening) this.clientRadio = undefined;
        });
      }
      const radio = await this.clientRadio;
      try {
        return await transport(link, c, radio.channel());
      } catch (e) {
        this.closeClient();
        throw e;
      }
    },
    {
      read: async (id) => {
        try {
          return await readFile(this.file + "." + id + ".notes", "utf8");
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code === "ENOENT") return "";
          throw e;
        }
      },
      write: async (id, data) => {
        const path = this.file + "." + id + ".notes";
        if (!data) {
          await rm(path, { force: true });
          return;
        }
        await writeFile(path + ".new", data, { mode: 0o600 });
        await rename(path + ".new", path);
      },
    },
    () => this.closeClient(),
  );
  constructor(
    private clinic: Clinic,
    private file: string,
    private profiles?: {
      load: () => Promise<string>;
      save: (data: string) => Promise<void>;
    },
  ) {}
  private loaded?: Promise<void>;
  private loadProfiles() {
    return (this.loaded ??= (async () => {
      if (this.profiles) this.remote.restore(await this.profiles.load());
    })().catch(() => {}));
  }
  private admin() {
    return this.clinic.sessionUser()?.roles.includes("Super Admin");
  }
  private info(): LiveInfo {
    const admin = this.admin();
    return {
      mode: this.server ? "hosting" : "local",
      revision: this.revision,
      ip: this.ip,
      ports: this.ports,
      saved: this.remote.list(),
      advertising: !!this.broadcast,
      backup: !!this.radio && privateIP(this.ip),
      ...(admin
        ? {
            addresses: addresses(),
            androidQR:
              this.androidToken && Date.now() < this.expires
                ? [
                    "DOC1",
                    this.ip === "Bluetooth" ? "BT" : this.ip,
                    this.fullPin,
                    this.androidToken,
                  ].join("|")
                : undefined,
            pending: this.pending && {
              id: this.pending.id,
              name: this.pending.name,
              code: this.pending.code,
              until: this.pending.until,
            },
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
    this.cancelPairing();
    this.token = String(randomInt(100000000)).padStart(8, "0");
    this.attempts = 0;
    this.expires = Date.now() + 300000;
    this.revision++;
  }
  private async start(ip: string, advertise: boolean, backup = "") {
    const bt = ip.startsWith("BT:");
    if (this.server || (!bt && !addresses().includes(ip))) throw Error();
    const keys = identity();
    this.fullPin = fingerprint(keys.cert);
    this.pin = this.fullPin.slice(0, 32);
    const server = createServer(
      {
        ...keys,
        minVersion: "TLSv1.3",
        requestCert: true,
        rejectUnauthorized: false,
        handshakeTimeout: 5000,
      },
      (socket) => {
        if (
          server !== this.server ||
          (socket.remoteAddress
            ? !privateIP(socket.remoteAddress)
            : !(bt || this.radio))
        ) {
          socket.destroy();
          return;
        }
        this.sockets.add(socket);
        socket.on("close", () => this.sockets.delete(socket));
        socket.on("error", () => {});
        socket.setTimeout(!socket.remoteAddress ? 30000 : 10000, () =>
          socket.destroy(),
        );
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
    if (bt) {
      this.radio = await openRadio(
        ip.slice(3),
        (stream) => server.emit("connection", stream),
        () => {
          if (this.server === server) this.stop();
        },
      );
    } else
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, ip, () => {
          server.removeListener("error", reject);
          resolve();
        });
      });
    if (!bt && backup) {
      try {
        this.radio = await openRadio(
          backup,
          (stream) => server.emit("connection", stream),
          () => {
            if (this.server === server) {
              this.radio = undefined;
              this.revision++;
            }
          },
        );
      } catch (e) {
        server.close();
        throw e;
      }
    }
    server.on("error", () => this.stop());
    if (!this.admin()) {
      if (server.listening) server.close();
      this.radio?.close();
      throw Error();
    }
    this.server = server;
    this.ip = bt ? "Bluetooth" : ip;
    if (!bt && advertise)
      this.broadcast = announce(ip, this.clinic.snapshot().clinic);
    this.invite();
  }
  private handle(key: string, c: Command) {
    if (c.action === "androidPair") {
      if (
        !this.admin() ||
        !key ||
        this.peers.has(key) ||
        !this.androidToken ||
        this.androidToken !== c.token ||
        Date.now() >= this.expires ||
        this.peers.size >= 12
      )
        throw Error();
      this.androidToken = "";
      const name =
        String(c.device || "Android")
          .replace(/[^a-zA-Z0-9 ._-]/g, "")
          .trim()
          .slice(0, 40) || "Android";
      const id = randomBytes(8).toString("hex");
      const code = String(randomInt(1000000)).padStart(6, "0");
      this.pending = { id, key, name, code, until: Date.now() + 120000 };
      this.revision++;
      this.clinic.logSharing("Android requested " + id);
      return { code };
    }
    if (c.action === "androidStatus") {
      if (!key) throw Error();
      if (this.peers.has(key)) return { approved: true };
      if (
        this.pending?.key === key &&
        this.pending.until > Date.now() &&
        this.admin()
      )
        return { pending: true };
      throw Error();
    }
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
        "androidInvite",
        "approveAndroid",
        "rejectAndroid",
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
    // The two transports share a single authenticated session and receipt list.
    if (
      c.operation &&
      typeof c.operation === "string" &&
      /^[a-f0-9]{32}$/.test(c.operation)
    ) {
      const user = peer.clinic.sessionUser();
      if (!user) throw Error();
      const id = user.id + "/" + c.operation;
      const receipts = this.receipts.get(peer) || new Map<string, string>();
      this.receipts.set(peer, receipts);
      if (receipts.has(id)) {
        const result = this.execute(
          peer.clinic,
          { action: "state" },
          true,
        ) as Result;
        result.error =
          receipts.get(id) ||
          "This change was already received. Review the host record before continuing.";
        return result;
      }
      const result = this.execute(peer.clinic, c, true) as Result;
      receipts.set(id, result.error || "");
      if (receipts.size > 128) receipts.delete(receipts.keys().next().value!);
      return result;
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
      ? {
          mode: "joined",
          revision: this.revision,
          ip: this.ip,
          backup: !!this.radio && privateIP(this.ip),
        }
      : this.info();
    if (remote && r.state.user && !r.state.change) {
      try {
        Object.assign(r, { localKey: session.emergencyKey() });
      } catch {
        /* A local storage failure must not hide a confirmed change. */
      }
    }
    return r;
  }
  private stop() {
    for (const socket of this.sockets) socket.destroy();
    if (this.server?.listening) this.server.close();
    this.server = undefined;
    this.broadcast?.();
    this.broadcast = undefined;
    this.radio?.close();
    this.radio = undefined;
    for (const p of this.peers.values()) p.clinic.close();
    this.peers.clear();
    this.ip = "";
    this.pin = "";
    this.fullPin = "";
    this.cancelPairing();
    this.revision++;
  }
  async run(c: Command) {
    if (this.remote.connected) {
      if (!["switchClinic", "leave"].includes(c.action))
        return this.remote.send(c);
      await this.remote.send({ action: "logout" });
      this.remote.clear();
      this.closeClient();
      return this.execute(this.clinic, { action: "state" });
    }
    if (c.action === "switchClinic") {
      this.cancelPairing();
      return this.execute(this.clinic, { action: "logout" });
    }
    if (
      ["connections", "discover", "forgetClinic", "resumeClinic"].includes(
        c.action,
      )
    ) {
      if (this.clinic.snapshot().user) throw Error();
      await this.loadProfiles();
      if (c.action === "resumeClinic") {
        try {
          return await this.remote.resume(String(c.id));
        } catch {
          this.closeClient();
          return {
            state: { ...this.clinic.snapshot(), live: this.info() },
            error:
              "Clinic unavailable. Check the host or pair again if sharing restarted.",
          };
        }
      }
      if (c.action === "forgetClinic") {
        this.remote.forget(String(c.id));
        await this.profiles?.save(this.remote.serialize());
      }
      this.ports = await bluetoothPorts();
      const live = { ...this.info(), addresses: addresses() };
      if (c.action === "discover") live.nearby = await nearby();
      return { state: { ...this.clinic.snapshot(), live } };
    }
    if (c.action === "ports" && this.admin()) {
      this.ports = await bluetoothPorts();
      return this.execute(this.clinic, { action: "state" });
    }
    if (c.action === "join") {
      if (this.clinic.snapshot().user) throw Error();
      try {
        await this.loadProfiles();
        const result = await this.remote.join(c);
        if (c.remember && this.profiles) {
          try {
            await this.profiles.save(this.remote.serialize());
          } catch {
            result.error =
              "Connected, but device storage is unavailable. Sign in now and pair again after quitting.";
          }
        }
        return result;
      } catch {
        this.closeClient();
        return {
          state: { ...this.clinic.snapshot(), live: this.info() },
          error:
            "Unable to pair. Check the selected connection and one-time code.",
        };
      }
    }
    if (
      [
        "hostStart",
        "hostStop",
        "invite",
        "revoke",
        "androidInvite",
        "approveAndroid",
        "rejectAndroid",
      ].includes(c.action)
    ) {
      try {
        if (!this.admin()) throw Error();
        if (c.action === "hostStart")
          await this.start(
            String(c.ip),
            c.advertise === true,
            String(c.backup || ""),
          );
        else if (c.action === "hostStop") this.stop();
        else if (c.action === "invite" && this.server) this.invite();
        else if (c.action === "androidInvite" && this.server)
          this.androidInvite();
        else if (
          (c.action === "approveAndroid" || c.action === "rejectAndroid") &&
          this.server
        )
          this.decide(c);
        else if (c.action === "revoke") {
          const entry = [...this.peers].find(([, p]) => p.id === c.device);
          if (!entry) throw Error();
          this.peers.delete(entry[0]);
          entry[1].clinic.close();
          this.revision++;
        } else throw Error();
        this.clinic.logSharing(c.action + (c.device ? " " + c.device : ""));
      } catch {
        return {
          state: { ...this.clinic.snapshot(), live: this.info() },
          error:
            "Unable to change sharing. Check the host address, account and port.",
        };
      }
      return this.execute(this.clinic, { action: "state" });
    }
    if (c.action === "logout") this.cancelPairing();
    return this.execute(this.clinic, c);
  }
  lock() {
    if (this.remote.connected) {
      this.remote.lock();
    } else {
      this.cancelPairing();
      this.clinic.run({ action: "logout" });
    }
  }
  close() {
    this.stop();
    if (this.remote.connected) this.remote.lock();
    this.clinic.close();
  }
}
