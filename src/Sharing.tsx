import { QRCodeSVG } from "qrcode.react";
import { useState, useEffect } from "react";
import type { Command, LiveInfo } from "./shared";
export function Sharing({
  live,
  busy,
  send,
}: {
  live: LiveInfo;
  busy: boolean;
  send: (cmd: Command) => Promise<boolean>;
}) {
  const [copied, copy] = useState("");
  const [ip, choose] = useState(live.addresses?.[0] || "");
  const [mode, selectMode] = useState("Automatic");
  const [port, selectPort] = useState("");
  const [backup, chooseBackup] = useState("");
  const [advertise, setAdvertise] = useState(false);
  const bt = mode === "Bluetooth" || (mode === "Automatic" && !ip);
  const endpoint = bt ? (port ? "BT:" + port : "") : ip;
  const [now, tick] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const left = Math.max(0, Math.ceil(((live.expires || 0) - now) / 1000));
  const hosting = live.mode === "hosting";
  return (
    <>
      <article>
        <header>
          <div>
            <h3>{hosting ? "Hosting on " + live.ip : "Share this clinic"}</h3>
            <p>
              Keep this computer awake and DocIsIn open. Use a private clinic
              network. Each device signs in with its own staff account.
            </p>
          </div>
        </header>
        {!hosting ? (
          <>
            <div className="invite">
              <b>Need a device code?</b>
              <p>
                Choose a connection and start sharing. Your one-time device code
                will appear here. On Android, you can also scan a QR code.
              </p>
            </div>
            <label>
              Connection
              <select
                value={mode}
                disabled={busy}
                onChange={(e) => {
                  selectMode(e.target.value);
                  if (e.target.value === "Bluetooth")
                    void send({ action: "ports" });
                }}
              >
                <option>Automatic</option>
                <option>Wi-Fi / LAN</option>
                <option>Bluetooth</option>
              </select>
            </label>
            {bt ? (
              <>
                <p>
                  Pair the devices in system settings. Select the incoming
                  Bluetooth serial port. One client can use the port at a time.
                  No Wi-Fi is needed.
                </p>
                <label>
                  Incoming Bluetooth port
                  <select
                    value={port}
                    onChange={(e) => selectPort(e.target.value)}
                  >
                    <option value="">Choose a port</option>
                    {live.ports?.map((path) => (
                      <option key={path}>{path}</option>
                    ))}
                  </select>
                </label>
                <button
                  className="plain"
                  disabled={busy}
                  onClick={() => send({ action: "ports" })}
                >
                  Refresh ports
                </button>
                {!live.ports?.length && (
                  <p>
                    Refresh after setting up a Bluetooth serial port. A
                    Bluetooth network with a private address can also use Wi-Fi
                    / LAN mode.
                  </p>
                )}
              </>
            ) : (
              <>
                <label>
                  Local network address
                  <select value={ip} onChange={(e) => choose(e.target.value)}>
                    {live.addresses?.map((a) => (
                      <option key={a}>{a}</option>
                    ))}
                  </select>
                </label>
                {!live.addresses?.length && (
                  <p>
                    Connect to a private Wi-Fi or Ethernet network and reopen
                    the app.
                  </p>
                )}
                {mode === "Automatic" && (
                  <>
                    <label>
                      Bluetooth backup
                      <select
                        value={backup}
                        onChange={(e) => chooseBackup(e.target.value)}
                      >
                        <option value="">Off · Wi-Fi / LAN only</option>
                        {live.ports?.map((path) => (
                          <option key={path} value={path}>
                            {path}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      className="plain"
                      disabled={busy}
                      onClick={() => {
                        chooseBackup("");
                        void send({ action: "ports" });
                      }}
                    >
                      Find Bluetooth ports
                    </button>
                    <p>
                      Optional. Select the incoming port for a paired device.
                      Only one client can use this backup at a time.
                    </p>
                  </>
                )}
                <label className="check">
                  <input
                    type="checkbox"
                    checked={advertise}
                    onChange={(e) => setAdvertise(e.target.checked)}
                  />
                  Announce the clinic name on this private network
                </label>
                <p>
                  Wi-Fi, Ethernet, private hotspots and Bluetooth network
                  adapters can use a local address.
                </p>
              </>
            )}
            <button
              className="share-button"
              disabled={busy || !endpoint}
              onClick={() =>
                send({
                  action: "hostStart",
                  ip: endpoint,
                  advertise,
                  backup: mode === "Automatic" && !bt ? backup : "",
                })
              }
            >
              Start sharing
            </button>
          </>
        ) : (
          <>
            {live.ip === "Bluetooth" && (
              <p>
                Bluetooth serial is on. Choose Bluetooth on the staff device and
                select this computer before pairing.
              </p>
            )}
            {live.backup && (
              <p>
                Bluetooth backup is listening. Choose the paired device on the
                client before joining.
              </p>
            )}
            {live.advertising && (
              <p>Clinic name visible on this private network.</p>
            )}
            {live.pending && live.pending.until > now ? (
              <section className="android-pair">
                <h3>{live.pending.name}</h3>
                <p>Approve only if this code matches the Android screen.</p>
                <code>{live.pending.code}</code>
                <div className="row">
                  <button
                    disabled={busy}
                    onClick={() =>
                      send({
                        action: "approveAndroid",
                        device: live.pending?.id,
                      })
                    }
                  >
                    Approve device
                  </button>
                  <button
                    className="plain danger"
                    disabled={busy}
                    onClick={() =>
                      send({
                        action: "rejectAndroid",
                        device: live.pending?.id,
                      })
                    }
                  >
                    Reject
                  </button>
                </div>
              </section>
            ) : live.androidQR && left > 0 ? (
              <section className="android-pair">
                <p>
                  Open DocIsIn Tablet → Join a clinic → Scan QR. Compare both
                  codes before approval.
                </p>
                <QRCodeSVG
                  value={live.androidQR}
                  level="M"
                  size={288}
                  marginSize={4}
                />
                <small>Single use · {left}s remaining</small>
              </section>
            ) : (
              <p>
                {live.invite && left > 0
                  ? "Share this code privately with one device."
                  : "No active code. Choose New device code or Pair Android."}
              </p>
            )}
            {live.invite && left > 0 && (
              <div className="invite">
                <b>Device pairing code</b>
                <p>
                  Host · {live.ip} · Single use · {left}s left
                </p>
                <code>{live.invite.match(/.{1,4}/g)?.join(" ")}</code>
                <button
                  type="button"
                  className="plain"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(live.invite!);
                      copy(live.invite!);
                    } catch {
                      const range = document.createRange();
                      range.selectNodeContents(
                        document.querySelector(".invite code")!,
                      );
                      window.getSelection()?.removeAllRanges();
                      window.getSelection()?.addRange(range);
                      copy("select");
                    }
                  }}
                >
                  {copied === live.invite
                    ? "Code copied"
                    : copied === "select"
                      ? "Selected · press Ctrl+C or ⌘C"
                      : "Copy device code"}
                </button>
              </div>
            )}
            <div className="row share-button">
              <button
                disabled={busy}
                onClick={() => send({ action: "androidInvite" })}
              >
                Pair Android
              </button>
              <button
                disabled={busy}
                onClick={() => send({ action: "invite" })}
              >
                New device code
              </button>
              <button
                className="plain danger"
                disabled={busy}
                onClick={() => send({ action: "hostStop" })}
              >
                Stop sharing
              </button>
            </div>
          </>
        )}
      </article>
      {hosting && (
        <article>
          <h3>Paired devices</h3>
          {!live.devices?.length && <p>No devices paired.</p>}
          {live.devices?.map((d) => (
            <div className="line" key={d.id}>
              <div>
                <b>{d.name}</b>
                <p>{d.id}</p>
              </div>
              <button
                className="plain danger"
                disabled={busy}
                onClick={() => send({ action: "revoke", device: d.id })}
              >
                Revoke
              </button>
            </div>
          ))}
        </article>
      )}
      <article>
        <h3>How sharing works</h3>
        <p>
          All changes go directly to this computer. Other devices do not merge
          or copy their local clinics. Signing out here keeps sharing active.
          Stopping sharing or quitting the host disconnects everyone. Pair again
          after restarting. Allow TCP port 47831 only on the private clinic
          network.
        </p>
      </article>
    </>
  );
}
