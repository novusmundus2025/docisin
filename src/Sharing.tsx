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
  const [ip, choose] = useState(live.addresses?.[0] || "");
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
                Connect to a private Wi-Fi or Ethernet network and reopen the
                app.
              </p>
            )}
            <button
              className="share-button"
              disabled={busy || !ip}
              onClick={() => send({ action: "hostStart", ip })}
            >
              Start sharing
            </button>
          </>
        ) : (
          <>
            <p>
              On the other device, choose <b>Join a clinic</b> on the sign-in or
              setup screen. Use this host address and one-time code. Share the
              code privately.
            </p>
            {live.invite && left > 0 && (
              <div className="invite">
                <small>Pairing code · {left}s remaining</small>
                <code>{live.invite.match(/.{1,4}/g)?.join(" ")}</code>
              </div>
            )}
            <div className="row share-button">
              <button
                disabled={busy}
                onClick={() => send({ action: "invite" })}
              >
                New pairing code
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
