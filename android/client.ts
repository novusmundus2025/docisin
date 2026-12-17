import { Remote } from "../src/network";
declare global {
  interface Window {
    discoveryReply?: (data: string) => void;
    pairedReply?: (data: string) => void;
    scanReply?: (value: string) => void;
    LocalLink?: {
      notesRead: (id: string) => string;
      notesWrite: (id: string, data: string) => boolean;
      bluetooth: () => void;
      disconnect: () => void;
      profiles: () => string;
      profilesSave: (data: string) => void;
      listen: () => void;
      scan: () => void;
      saved: () => string;
      model: () => string;
      exchange: (
        id: number,
        ip: string,
        pin: string,
        cert: string,
        key: string,
        data: string,
      ) => void;
    };
    liveReply?: (id: number, data: string) => void;
  }
}
let seq = 0;
const pending = new Map<number, (data: string) => void>();
window.liveReply = (id, data) => pending.get(id)?.(data);
export const remote = new Remote(
  (link, c) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      const timeout = window.setTimeout(
        () => {
          pending.delete(id);
          reject(Error("Host timed out"));
        },
        link.ip.startsWith("BT:") ? 42000 : 18000,
      );
      pending.set(id, (data) => {
        clearTimeout(timeout);
        pending.delete(id);
        try {
          resolve(
            JSON.parse(
              new TextDecoder().decode(
                Uint8Array.from(atob(data), (v) => v.charCodeAt(0)),
              ),
            ),
          );
        } catch {
          reject(Error("Connection lost"));
        }
      });
      window.LocalLink!.exchange(
        id,
        link.ip,
        link.pin,
        link.cert || "",
        link.key || "",
        JSON.stringify(c),
      );
    }),
  {
    read: async (id) => window.LocalLink!.notesRead(id),
    write: async (id, data) => {
      if (!window.LocalLink!.notesWrite(id, data))
        throw Error("Storage unavailable");
    },
  },
  () => window.LocalLink?.disconnect(),
);
