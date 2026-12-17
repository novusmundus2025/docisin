import { Duplex } from "node:stream";
import { randomBytes } from "node:crypto";
import { autoDetect } from "@serialport/bindings-cpp";
import { SerialPortStream } from "@serialport/stream";

export async function bluetoothPorts() {
  try {
    return (await autoDetect().list())
      .filter((p) =>
        process.platform === "win32"
          ? /^COM[0-9]+$/i.test(p.path) &&
            /BTH|Bluetooth/i.test(
              [
                p.pnpId,
                p.manufacturer,
                (p as { friendlyName?: string }).friendlyName,
              ].join(" "),
            )
          : /^\/dev\/tty\./.test(p.path) &&
            !p.vendorId &&
            !/debug-console|usb/i.test(p.path),
      )
      .map((p) => p.path);
  } catch {
    return [];
  }
}

// One paired serial link carries short, independently authenticated TLS streams.
// A new stream ID for each request lets both ends recover after a radio drop.
export class Radio {
  private streams = new Map<string, Duplex>();
  private partial = "";
  private closed = false;
  constructor(
    private wire: Duplex,
    private accept?: (channel: Duplex) => void,
    private ended?: () => void,
  ) {
    wire.on("error", () => this.close());
    wire.on("close", () => this.close());
    wire.on("end", () => this.close());
    wire.on("data", (bytes: Buffer) => {
      this.partial += bytes.toString("ascii");
      let pos;
      while ((pos = this.partial.indexOf("\n")) >= 0) {
        const line = this.partial.slice(0, pos);
        this.partial = this.partial.slice(pos + 1);
        if (line.length > 8209 || !/^[0-9a-f]{16}:[a-zA-Z0-9+/=]*$/.test(line))
          continue;
        const id = line.slice(0, 16),
          body = line.slice(17);
        let stream = this.streams.get(id);
        if (!body) {
          stream?.push(null);
          continue;
        }
        if (!stream && this.accept && this.streams.size < 8) {
          stream = this.channel(id);
          this.accept(stream);
        }
        stream?.push(Buffer.from(body, "base64"));
      }
      if (this.partial.length > 8209) this.partial = "";
    });
  }
  channel(id = randomBytes(8).toString("hex")) {
    if (this.closed) throw Error("Bluetooth disconnected");
    const wire = this.wire;
    const stream = new Duplex({
      read() {},
      write(data: Buffer, _encoding, done) {
        let i = 0;
        function next(err?: Error | null) {
          if (err || i >= data.length) return done(err);
          const chunk = data.subarray(i, i + 4096);
          i += chunk.length;
          wire.write(id + ":" + chunk.toString("base64") + "\n", next);
        }
        next();
      },
      final(done) {
        wire.write(id + ":\n", done);
      },
    });
    stream.on("error", () => {});
    const timeout = setTimeout(() => stream.destroy(), 45000);
    stream.on("finish", () => {
      if (this.accept) stream.push(null);
    });
    stream.on("close", () => {
      clearTimeout(timeout);
      this.streams.delete(id);
    });
    this.streams.set(id, stream);
    return stream;
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    for (const s of this.streams.values())
      s.destroy(Error("Bluetooth disconnected"));
    this.streams.clear();
    if (this.wire instanceof SerialPortStream && this.wire.isOpen)
      this.wire.close(() => {});
    else this.wire.destroy();
    this.ended?.();
  }
}
export async function openRadio(
  path: string,
  accept?: (channel: Duplex) => void,
  ended?: () => void,
) {
  if (!(await bluetoothPorts()).includes(path))
    throw Error("Select a paired Bluetooth serial port");
  const wire = new SerialPortStream({
    binding: autoDetect(),
    path,
    baudRate: 115200,
    autoOpen: false,
  });
  await new Promise<void>((resolve, reject) => {
    let expired = false;
    const timer = setTimeout(() => {
      expired = true;
      reject(Error("Bluetooth unavailable"));
    }, 12000);
    wire.open((err) => {
      clearTimeout(timer);
      if (expired && !err) {
        wire.close(() => {});
        return;
      }
      if (err) reject(err);
      else resolve();
    });
  });
  return new Radio(wire, accept, ended);
}
