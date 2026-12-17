import { useEffect, useState } from "react";
import type { Command, LiveInfo } from "./shared";
import { Bluetooth, Wifi, RefreshCw } from "lucide-react";

type Option = { name: string; ip: string };
export function Connections({
  busy,
  send,
  pairCode,
}: {
  busy: boolean;
  send: (c: Command) => Promise<boolean>;
  pairCode: string;
}) {
  const [mode, setMode] = useState("Automatic");
  const [info, setInfo] = useState<LiveInfo>();
  const [found, setFound] = useState<Option[]>([]);
  const [backup, chooseBackup] = useState("");
  const [options, setOptions] = useState<Option[]>([]);
  const [searched, search] = useState(false);
  const [ip, select] = useState("");
  const [scanning, scan] = useState(false);
  const [epoch, refresh] = useState(0);
  const bt = mode === "Bluetooth";
  useEffect(() => {
    let cancel = false;
    scan(true);
    setFound([]);
    (async () => {
      const r = await window.clinic({ action: "connections" });
      if (cancel) return;
      setInfo(r.state.live);
      if (
        mode === "Automatic" &&
        !window.tablet &&
        !r.state.live?.addresses?.length &&
        r.state.live?.ports?.length
      ) {
        setMode("Bluetooth");
        return;
      }
      if (bt && !window.tablet) {
        setFound(
          (r.state.live?.ports || []).map((path) => ({
            name: path,
            ip: "BT:" + path,
          })),
        );
      } else if (mode !== "Wi-Fi / LAN") {
        const result = await window.clinic({
          action: bt ? "bluetooth" : "discover",
        });
        if (!cancel) setFound(result.state.live?.nearby || []);
      }
    })()
      .catch(() => {})
      .finally(() => {
        if (!cancel) scan(false);
      });
    return () => {
      cancel = true;
    };
  }, [mode, epoch]);
  const saved = info?.saved?.filter(
    (o) => mode === "Automatic" || o.ip.startsWith("BT:") === bt,
  );
  return (
    <>
      <p>
        Switching clinics signs you out. Each clinic has its own staff accounts
        and records.
      </p>
      <div className="connection-modes" role="group" aria-label="Connection">
        {["Automatic", "Wi-Fi / LAN", "Bluetooth"].map((option) => (
          <button
            key={option}
            type="button"
            className={mode === option ? "" : "plain"}
            aria-pressed={mode === option}
            disabled={busy}
            onClick={() => {
              chooseBackup("");
              setMode(option);
              select("");
            }}
          >
            {option}
          </button>
        ))}
      </div>
      {!!saved?.length && (
        <div className="clinic-options">
          <b>Paired clinics</b>
          {saved.map((item) => (
            <div key={item.id} className="clinic-choice">
              <button
                type="button"
                className="plain"
                disabled={busy}
                onClick={() => send({ action: "resumeClinic", id: item.id })}
              >
                {item.ip.startsWith("BT:") ? <Bluetooth /> : <Wifi />}
                <span>
                  {item.name}
                  <small>{item.ip}</small>
                </span>
              </button>
              <button
                type="button"
                className="link"
                disabled={busy}
                onClick={async () => {
                  if (await send({ action: "forgetClinic", id: item.id }))
                    refresh((n) => n + 1);
                }}
              >
                Forget
              </button>
            </div>
          ))}
        </div>
      )}
      {mode !== "Wi-Fi / LAN" && (
        <div className="clinic-options">
          <div className="clinic-choice">
            <b>{bt ? "Bluetooth serial" : "Nearby clinics"}</b>
            <button
              className="link"
              type="button"
              disabled={busy || scanning}
              onClick={() => refresh((n) => n + 1)}
            >
              <RefreshCw size={15} />
              Refresh
            </button>
          </div>
          {bt && (
            <p>
              Pair in system settings first.{" "}
              {window.tablet
                ? "Choose the paired computer before scanning its QR."
                : "Select the outgoing Bluetooth port for the host."}
            </p>
          )}
          {scanning ? (
            <p>Looking for {bt ? "paired devices" : "clinic announcements"}…</p>
          ) : !found.length ? (
            <p>
              {bt
                ? "No compatible devices found. Check Bluetooth permissions and pairing."
                : "No announcements found. Enter the address, scan a QR on Android or select Bluetooth."}
            </p>
          ) : (
            found.map((item) => (
              <button
                key={item.ip}
                disabled={busy}
                type="button"
                className="plain"
                aria-pressed={ip === item.ip}
                onClick={() => select(item.ip)}
              >
                {item.name} · {item.ip}
              </button>
            ))
          )}
        </div>
      )}
      {mode === "Automatic" && (
        <div className="backup-select">
          <label>
            Bluetooth backup
            <select
              name="backup"
              value={backup}
              disabled={busy}
              onChange={(e) => chooseBackup(e.target.value)}
            >
              <option value="">Off · Wi-Fi / LAN only</option>
              {options.map((o) => (
                <option key={o.ip} value={o.ip}>
                  {o.name} · {o.ip}
                </option>
              ))}
            </select>
          </label>
          <button
            className="link"
            type="button"
            disabled={busy}
            onClick={async () => {
              const r = await window.clinic({
                action: window.tablet ? "bluetooth" : "connections",
              });
              setOptions(
                window.tablet
                  ? r.state.live?.nearby || []
                  : (r.state.live?.ports || []).map((path) => ({
                      name: "Port",
                      ip: "BT:" + path,
                    })),
              );
              chooseBackup("");
              search(true);
            }}
          >
            Find paired devices
          </button>
          <p>
            {searched && !options.length
              ? "No paired devices found. Pair in system settings first."
              : "Optional. Select this same host’s paired device or outgoing port before joining."}
          </p>
        </div>
      )}
      {window.tablet && (
        <section className="android-pair">
          <button
            type="button"
            disabled={busy || (bt && !ip)}
            onClick={() =>
              send({
                action: "scanAndroid",
                ip,
                backup: mode === "Automatic" ? backup : "",
              })
            }
          >
            Scan QR
          </button>
          {pairCode && (
            <>
              <code>{pairCode}</code>
              <p>Compare this code on the host and approve the device.</p>
            </>
          )}
        </section>
      )}
      <p>
        For manual pairing, use the one-time code shown in Live sharing on the
        host.
      </p>
      {bt ? (
        <input type="hidden" name="ip" value={ip} />
      ) : (
        <label>
          Host address
          <input
            name="ip"
            required
            value={ip}
            onChange={(e) => select(e.target.value)}
            placeholder="192.168.1.20"
            autoComplete="off"
          />
        </label>
      )}
      <label>
        Pairing code
        <input
          name="code"
          placeholder="Code from the host device"
          required
          autoComplete="off"
          spellCheck={false}
        />
      </label>
      <label>
        Device name
        <input
          name="device"
          maxLength={40}
          required
          placeholder="Reception desk"
        />
      </label>
      {!window.tablet && (
        <label className="check">
          <input name="remember" type="checkbox" />
          Remember this device until the host stops sharing
        </label>
      )}
      <button disabled={busy || !ip}>Connect to host</button>
    </>
  );
}
