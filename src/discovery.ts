import { createSocket } from "node:dgram";
import { networkInterfaces } from "node:os";
import { privateIP } from "./network";
const port = 47832;
export function announce(ip: string, name: string) {
  const adapter = Object.values(networkInterfaces())
    .flatMap((l) => l || [])
    .find((a) => a.address === ip);
  if (!adapter) return;
  const mask = adapter.netmask.split(".").map(Number);
  const address = ip
    .split(".")
    .map((part, i) => Number(part) | (255 - mask[i]))
    .join(".");
  if (!privateIP(address) || address === ip) return;
  const socket = createSocket("udp4");
  let stopped = false;
  const send = () => {
    if (!stopped)
      socket.send(
        Buffer.from("DOCISIN1 " + name.slice(0, 80)),
        port,
        address,
        () => {},
      );
  };
  let timer: NodeJS.Timeout | undefined;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    try {
      socket.close();
    } catch {}
  };
  socket.on("error", stop);
  socket.bind(0, ip, () => {
    if (!stopped) {
      socket.setBroadcast(true);
      send();
      timer = setInterval(send, 1500);
    }
  });
  return stop;
}
export function nearby() {
  return new Promise<{ name: string; ip: string }[]>((resolve) => {
    const found = new Map<string, string>();
    const socket = createSocket({ type: "udp4", reuseAddr: true });
    const finish = () => {
      clearTimeout(timer);
      try {
        socket.close();
      } catch {}
      resolve([...found].map(([ip, name]) => ({ ip, name })));
    };
    const timer = setTimeout(finish, 3300);
    socket.on("error", finish);
    socket.on("message", (b, r) => {
      if (b.length > 350 || !privateIP(r.address) || found.size >= 24) return;
      const text = b.toString();
      if (text.startsWith("DOCISIN1 "))
        found.set(r.address, text.slice(9, 89).replace(/[\x00-\x1f]/g, " "));
    });
    socket.bind(port);
  });
}
