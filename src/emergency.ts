import type { Command } from "./shared";

export type StoragePort = {
  read: (id: string) => Promise<string>;
  write: (id: string, data: string) => Promise<void>;
};
export type LocalNote = { at: string; text: string };

// Only the authenticated host supplies the user-specific key. The file name
// contains a one-way identifier, and neither store receives plaintext.
export class Emergency {
  private key?: CryptoKey;
  private id = "";
  private notes: LocalNote[] = [];
  private loaded = false;
  private secret = "";
  constructor(private storage: StoragePort) {}
  clear() {
    this.secret = "";
    this.key = undefined;
    this.notes = [];
    this.id = "";
    this.loaded = false;
  }
  async unlock(secret: string) {
    if (this.secret === secret && this.loaded) return;
    this.clear();
    if (!/^[a-f0-9]{64}$/.test(secret)) throw Error();
    const bytes = Uint8Array.from(secret.match(/../g)!, (v) => parseInt(v, 16));
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const id = Array.from(new Uint8Array(digest), (v) =>
      v.toString(16).padStart(2, "0"),
    ).join("");
    const key = await crypto.subtle.importKey("raw", bytes, "AES-GCM", false, [
      "encrypt",
      "decrypt",
    ]);
    const raw = await this.storage.read(id);
    let notes: LocalNote[] = [];
    if (raw) {
      const data = Uint8Array.from(atob(raw), (v) => v.charCodeAt(0));
      const plain = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: data.slice(0, 12) },
        key,
        data.slice(12),
      );
      notes = JSON.parse(new TextDecoder().decode(plain));
      if (!Array.isArray(notes)) throw Error();
    }
    this.secret = secret;
    this.id = id;
    this.key = key;
    this.notes = notes;
    this.loaded = true;
  }
  get entries() {
    return this.loaded ? this.notes : undefined;
  }
  async update(text?: string, remove?: string) {
    const key = this.key,
      id = this.id;
    if (!key || !this.loaded) throw Error();
    const notes = this.notes.filter((n) => n.at !== remove);
    if (text) {
      if (!text.trim() || text.length > 6000 || notes.length >= 100)
        throw Error();
      notes.push({ at: new Date().toISOString(), text: text.trim() });
    }
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = new Uint8Array(
      await crypto.subtle.encrypt(
        { name: "AES-GCM", iv },
        key,
        new TextEncoder().encode(JSON.stringify(notes)),
      ),
    );
    let binary = String.fromCharCode(...iv);
    for (let i = 0; i < data.length; i += 8192)
      binary += String.fromCharCode(...data.subarray(i, i + 8192));
    await this.storage.write(id, notes.length ? btoa(binary) : "");
    if (this.key === key) this.notes = notes;
  }
}
export function uncertain(c: Command) {
  if (
    ![
      "patient",
      "entry",
      "visit",
      "advance",
      "ledger",
      "serviceCharge",
      "stock",
      "dispense",
      "outgoing",
      "task",
      "resolve",
      "cancel",
    ].includes(c.action)
  )
    return;
  const fields = Object.entries(c).filter(
    ([k, v]) =>
      ![
        "action",
        "previous",
        "password",
        "confirm",
        "content",
        "data",
        "file",
        "operation",
      ].includes(k) &&
      ["string", "number"].includes(typeof v) &&
      String(v).length < 5000 &&
      v !== "",
  );
  return (
    "Unconfirmed " +
    c.action +
    " — check the host before entering again.\n" +
    fields.map(([k, v]) => k + " · " + v).join("\n")
  ).slice(0, 6000);
}
