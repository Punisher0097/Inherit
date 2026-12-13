"use client";

import Link from "next/link";
import { useState } from "react";
import {
  DAY,
  STATE_LABEL,
  STATE_NOTE,
  canCheckIn,
  deadlines,
  now,
  remaining,
  sandFraction,
  split,
  updateVault,
  vaultState,
  type Vault,
  type VaultEvent,
  type VaultState,
} from "@/lib/vault";
import dynamic from "next/dynamic";
const MiniHourglass = dynamic(() => import("./MiniHourglass").then((m) => m.MiniHourglass), { ssr: false, loading: () => <div className="mini-hg" /> });
import { usePresence } from "./usePresence";

const pad = (n: number) => String(n).padStart(2, "0");
export const fmtDate = (t: number) =>
  new Date(t).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";
export const fmtAmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 4 });

export function StateBadge({ s }: { s: VaultState }) {
  return (
    <span className={`state state-${s.toLowerCase()}`}>
      <i aria-hidden /> {STATE_LABEL[s]}
    </span>
  );
}

export function AllocationBar({ v }: { v: Vault }) {
  return (
    <div className="allocbar" aria-hidden>
      {v.beneficiaries.map((b, i) => (
        <span key={b.id} style={{ flexGrow: b.pct, opacity: 1 - i * 0.22 }} />
      ))}
    </div>
  );
}

export function ActivityList({ events, limit }: { events: (VaultEvent & { vault?: string })[]; limit?: number }) {
  const list = [...events].sort((a, b) => b.at - a.at).slice(0, limit ?? 999);
  if (!list.length) return <p className="muted">No activity yet.</p>;
  return (
    <ol className="activity">
      {list.map((e, i) => (
        <li key={i}>
          <time className="mono">{fmtDate(e.at)}</time>
          <span>
            {e.text}
            {e.vault && <em> · {e.vault}</em>}
          </span>
          {e.signature && <code className="mono sig" title={e.signature}>sig {e.signature.slice(0, 10)}…</code>}
        </li>
      ))}
    </ol>
  );
}

function Count({ ms }: { ms: number }) {
  const t = split(ms);
  return (
    <div className="count small">
      <div><b>{t.d}</b><small>Days</small></div>
      <div><b>{pad(t.h)}</b><small>Hours</small></div>
      <div><b>{pad(t.m)}</b><small>Minutes</small></div>
      <div className="sec"><b>{pad(t.s)}</b><small>Seconds</small></div>
    </div>
  );
}

export function VaultView({ v }: { v: Vault }) {
  const s = vaultState(v);
  const { toInactivity, toGrace } = remaining(v);
  const { inactivityEnds, graceEnds } = deadlines(v);
  const presence = usePresence();
  const [flips, setFlips] = useState(0);
  const [claimFor, setClaimFor] = useState<string | null>(null);

  const doConfirm = async () => {
    const ok = await presence.confirm(v);
    if (ok) setFlips((f) => f + 1);
  };

  const travel = (days: number) =>
    updateVault(v.id, (x) => ({ ...x, clockOffset: x.clockOffset + days * DAY, events: [...x.events, { at: now(x) + days * DAY, kind: "clock", text: `Simulated clock moved forward ${days} days` }] }));
  const resetClock = () => updateVault(v.id, (x) => ({ ...x, clockOffset: 0 }));

  const claim = (id: string) => {
    updateVault(v.id, (x) => {
      const b = x.beneficiaries.find((y) => y.id === id)!;
      return {
        ...x,
        beneficiaries: x.beneficiaries.map((y) => (y.id === id ? { ...y, claimed: true } : y)),
        events: [...x.events, { at: now(x), kind: "claim", text: `${b.label} claimed ${b.pct}% (simulation)` }],
      };
    });
    setClaimFor(null);
  };

  const headline =
    s === "CLAIMABLE" || s === "DISTRIBUTED" ? null : s === "GRACE_PERIOD" ? { label: "Grace period ends in", ms: toGrace } : { label: "Next check-in due in", ms: toInactivity };

  return (
    <div className="vault">
      <section className="vault-hero">
        <div className="vault-hero-l">
          <p className="eyebrow">Vault · {v.id === "example" ? "example" : v.id}</p>
          <h1 className="display vault-name">{v.name}</h1>
          <div className="vault-status">
            <StateBadge s={s} />
            <p className="muted">{STATE_NOTE[s]}</p>
          </div>

          <div className="balance">
            <span className="k">Held in vault</span>
            <div className="balance-rows">
              {v.assets.map((a) => (
                <div key={a.symbol + (a.mint ?? "")}>
                  <b>{fmtAmt(a.amount)}</b> <span className="mono">{a.symbol === "SPL" ? a.mint?.slice(0, 6) + "… SPL" : a.symbol}</span>
                </div>
              ))}
            </div>
          </div>

          {headline && (
            <div className="checkin">
              <span className="k">{headline.label}</span>
              <Count ms={headline.ms} />
            </div>
          )}

          <div className="actions-row">
            {canCheckIn(v) ? (
              <button className="btn-primary" onClick={doConfirm} disabled={presence.busy}>
                {presence.busy ? "Waiting for signature…" : presence.signer ? "Confirm presence — sign" : "Confirm presence"}
              </button>
            ) : (
              <span className="muted small">Check-ins closed at {fmtDate(graceEnds)}.</span>
            )}
            {!presence.signer && canCheckIn(v) && <span className="muted small">Connect a wallet to sign the confirmation. Without one it is recorded unsigned.</span>}
          </div>
          {presence.error && <p className="err" role="alert">{presence.error}</p>}
        </div>

        <div className="vault-hero-r">
          <MiniHourglass fraction={s === "CLAIMABLE" || s === "DISTRIBUTED" ? 1 : sandFraction(v)} flips={flips} flowing={s === "ACTIVE" || s === "CHECK_IN_DUE"} />
          <p className="mono hg-cap">{Math.round(sandFraction(v) * 100)}% of inactivity period elapsed</p>
        </div>
      </section>

      <section className="vault-grid">
        <div className="block">
          <h3 className="h3">Beneficiaries</h3>
          <AllocationBar v={v} />
          <table className="tbl">
            <thead>
              <tr><th>Recipient</th><th>Address</th><th className="r">Share</th><th className="r">Status</th></tr>
            </thead>
            <tbody>
              {v.beneficiaries.map((b) => (
                <tr key={b.id}>
                  <td>{b.label}</td>
                  <td className="mono dim">{b.address.length > 20 ? `${b.address.slice(0, 6)}…${b.address.slice(-6)}` : b.address}</td>
                  <td className="r mono">{b.pct}%</td>
                  <td className="r">
                    {b.claimed ? (
                      <span className="muted small">Claimed</span>
                    ) : s === "CLAIMABLE" ? (
                      claimFor === b.id ? (
                        <span className="confirm-inline">
                          <button className="link" onClick={() => claim(b.id)}>Confirm claim</button>
                          <button className="link dim" onClick={() => setClaimFor(null)}>Cancel</button>
                        </span>
                      ) : (
                        <button className="link" onClick={() => setClaimFor(b.id)}>Simulate claim</button>
                      )
                    ) : (
                      <span className="muted small">Locked</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="block">
          <h3 className="h3">Policy</h3>
          <dl className="policy">
            <div><dt>Inactivity period</dt><dd>{v.inactivityDays} days</dd></div>
            <div><dt>Grace period</dt><dd>{v.graceDays} days</dd></div>
            <div><dt>Last check-in</dt><dd>{fmtDate(v.lastCheckIn)}</dd></div>
            <div><dt>Inactivity ends</dt><dd>{fmtDate(inactivityEnds)}</dd></div>
            <div><dt>Claims open</dt><dd>{fmtDate(graceEnds)}</dd></div>
            <div><dt>Letters</dt><dd>{v.letters.length ? `${v.letters.length} sealed` : "None"} · <Link href="/app/letters">Manage</Link></dd></div>
          </dl>
        </div>

        <div className="block">
          <h3 className="h3">Activity</h3>
          <ActivityList events={v.events} limit={6} />
        </div>

        <div className="block sim-controls">
          <h3 className="h3">Simulation clock</h3>
          <p className="muted small">
            Step through time to see every state. Simulated time: <span className="mono">{fmtDate(now(v))}</span>
          </p>
          <div className="actions-row">
            <button className="btn-ghost" onClick={() => travel(7)}>+7 days</button>
            <button className="btn-ghost" onClick={() => travel(30)}>+30 days</button>
            <button className="btn-ghost" onClick={() => travel(90)}>+90 days</button>
            <button className="btn-ghost" onClick={resetClock} disabled={!v.clockOffset}>Reset clock</button>
          </div>
        </div>
      </section>
    </div>
  );
}
