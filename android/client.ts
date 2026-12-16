import { Remote } from "../src/network";
declare global {
  interface Window {
    LocalLink?: {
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
      const timeout = window.setTimeout(() => {
        pending.delete(id);
        reject(Error("Host timed out"));
      }, 18000);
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
);
