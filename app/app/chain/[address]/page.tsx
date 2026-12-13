"use client";

import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { StateBadge, fmtAmt, fmtDate } from "@/components/app/VaultView";
import { asVault, explorer, loadChainVault, useSend, type ChainVault } from "@/components/app/chain";
import * as C from "@/lib/inheritClient";
import { STATE_NOTE, canCheckIn, deadlines, remaining, sandFraction, split, vaultState } from "@/lib/vault";

const MiniHourglass = dynamic(() => import("@/components/app/MiniHourglass").then((m) => m.MiniHourglass), { ssr: false, loading: () => <div className="mini-hg" /> });
const pad = (n: number) => String(n).padStart(2, "0");

export default function ChainVaultPage() {
  const { address } = useParams<{ address: string }>();
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const tx = useSend();
  const [cv, setCv] = useState<ChainVault | null | undefined>(undefined);
  const [flips, setFlips] = useState(0);
  const [amount, setAmount] = useState("");
  const [, tick] = useState(0);

  const key = (() => { try { return new PublicKey(address); } catch { return null; } })();

  const load = useCallback(async () => {
    if (!key) return setCv(null);
    try { setCv(await loadChainVault(connection, key)); } catch { setCv(null); }
  }, [connection, address]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); const id = setInterval(() => tick((t) => t + 1), 1000); return () => clearInterval(id); }, [load]);

  if (cv === undefined) return <div className="loading mono">Reading vault from devnet…</div>;
  if (!cv || !key)
    return (
      <div className="empty">
        <h1 className="display">Vault not found.</h1>
        <p className="muted">No INHERIT vault exists at this address on devnet.</p>
        <Link className="btn-ghost" href="/app/vaults">Back to vaults</Link>
      </div>
    );

  const v = asVault(cv);
  const s = vaultState(v);
  const isOwner = !!publicKey && cv.v.owner.equals(publicKey);
  const myIndex = publicKey ? cv.v.beneficiaries.findIndex((b) => b.wallet.equals(publicKey)) : -1;
  const { toInactivity, toGrace } = remaining(v);
  const { graceEnds } = deadlines(v);
  const t = split(s === "GRACE_PERIOD" ? toGrace : toInactivity);

  const run = async (ixs: Parameters<typeof tx.send>[0], after?: () => void) => {
    const sig = await tx.send(ixs);
    if (sig) { after?.(); await load(); }
  };

  const lamports = () => BigInt(Math.round(Number(amount.replace(",", ".")) * LAMPORTS_PER_SOL));

  return (
    <div className="vault">
      <Link href="/app/vaults" className="back mono">← Vaults</Link>
      <section className="vault-hero">
        <div className="vault-hero-l">
          <p className="eyebrow">On-chain vault · devnet</p>
          <h1 className="display vault-name">{v.name}</h1>
          <div className="vault-status">
            <StateBadge s={s} />
            <p className="muted">{STATE_NOTE[s]}</p>
            <a className="link small" href={explorer(address, "address")} target="_blank" rel="noreferrer">View on Solana Explorer ↗</a>
          </div>
          <div className="balance">
            <span className="k">Held in vault</span>
            <div className="balance-rows">
              <div><b>{fmtAmt(cv.sol)}</b> <span className="mono">SOL</span></div>
              {cv.tokens.map((h) => <div key={h.mint}><b>{fmtAmt(h.ui)}</b> <span className="mono">{h.symbol}</span></div>)}
            </div>
          </div>
          {(s === "ACTIVE" || s === "CHECK_IN_DUE" || s === "GRACE_PERIOD") && (
            <div className="checkin">
              <span className="k">{s === "GRACE_PERIOD" ? "Grace period ends in" : "Next check-in due in"}</span>
              <div className="count small">
                <div><b>{t.d}</b><small>Days</small></div>
                <div><b>{pad(t.h)}</b><small>Hours</small></div>
                <div><b>{pad(t.m)}</b><small>Minutes</small></div>
                <div className="sec"><b>{pad(t.s)}</b><small>Seconds</small></div>
              </div>
            </div>
          )}

          {isOwner && canCheckIn(v) && (
            <div className="stack" style={{ maxWidth: 520 }}>
              <div className="actions-row">
                <button className="btn-primary" disabled={tx.busy} onClick={() => run([C.checkInIx(publicKey!, key)], () => setFlips((f) => f + 1))}>
                  {tx.busy ? "Waiting for wallet…" : "Confirm presence"}
                </button>
              </div>
              <div className="actions-row">
                <label className="field" style={{ flex: 1 }}>
                  <span>Amount (SOL)</span>
                  <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" />
                </label>
                <button className="btn-ghost" disabled={tx.busy || !(Number(amount) > 0)} onClick={() => run([C.depositSolIx(publicKey!, key, lamports())], () => setAmount(""))}>Deposit</button>
                <button className="btn-ghost" disabled={tx.busy || !(Number(amount) > 0)} onClick={() => run([C.withdrawSolIx(publicKey!, key, lamports())], () => setAmount(""))}>Withdraw</button>
              </div>
              {cv.tokens.map((h) => (
                <div className="actions-row" key={h.mint}>
                  <span className="muted small">{fmtAmt(h.ui)} {h.symbol}</span>
                  <button className="link" disabled={tx.busy || h.amount === 0n} onClick={() => run([C.withdrawTokenIx(publicKey!, key, new PublicKey(h.mint), h.amount, h.tokenProgram)])}>Withdraw all</button>
                </div>
              ))}
              {cv.tokens.every((h) => h.amount === 0n) && (
                <button className="link dim" style={{ justifySelf: "start" }} disabled={tx.busy} onClick={() => confirm("Close this vault and return all SOL to your wallet?") && run([C.closeVaultIx(publicKey!, key)], () => location.assign("/app/vaults"))}>Close vault</button>
              )}
            </div>
          )}
          {!publicKey && <p className="muted small">Connect the owner or a beneficiary wallet to act on this vault.</p>}
          {tx.error && <p className="err" role="alert">{tx.error}</p>}
          {tx.sig && <p className="muted small">Confirmed · <a className="link" href={explorer(tx.sig)} target="_blank" rel="noreferrer">{tx.sig.slice(0, 12)}… ↗</a></p>}
        </div>
        <div className="vault-hero-r">
          <MiniHourglass fraction={s === "CLAIMABLE" || s === "DISTRIBUTED" ? 1 : sandFraction(v)} flips={flips} flowing={s === "ACTIVE" || s === "CHECK_IN_DUE"} />
          <p className="mono hg-cap">{Math.round(sandFraction(v) * 100)}% of inactivity period elapsed</p>
        </div>
      </section>

      <section className="vault-grid">
        <div className="block">
          <h3 className="h3">Beneficiaries</h3>
          <table className="tbl">
            <thead><tr><th>Recipient</th><th>Address</th><th className="r">Share</th><th className="r">Status</th></tr></thead>
            <tbody>
              {v.beneficiaries.map((b, i) => (
                <tr key={b.id}>
                  <td>{b.label}{i === myIndex && <em className="muted"> · you</em>}</td>
                  <td className="mono dim">{b.address.slice(0, 6)}…{b.address.slice(-6)}</td>
                  <td className="r mono">{b.pct}%</td>
                  <td className="r">
                    {s === "CLAIMABLE" || s === "DISTRIBUTED" ? (
                      i === myIndex ? (
                        <span className="confirm-inline">
                          {!b.claimed && <button className="link" disabled={tx.busy} onClick={() => run([C.claimSolIx(publicKey!, key, i)])}>Claim SOL</button>}
                          {cv.tokens.map((h) => (
                            <button key={h.mint} className="link" disabled={tx.busy} onClick={() => run([C.claimTokenIx(publicKey!, key, new PublicKey(h.mint), i, h.tokenProgram)])}>Claim {h.symbol}</button>
                          ))}
                          {b.claimed && <span className="muted small">SOL claimed</span>}
                        </span>
                      ) : (
                        <span className="muted small">{b.claimed ? "SOL claimed" : "Open"}</span>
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
          <h3 className="h3">Policy · enforced on-chain</h3>
          <dl className="policy">
            <div><dt>Owner</dt><dd className="mono">{cv.v.owner.toBase58().slice(0, 6)}…{cv.v.owner.toBase58().slice(-6)}{isOwner && " · you"}</dd></div>
            <div><dt>Inactivity period</dt><dd>{v.inactivityDays} days</dd></div>
            <div><dt>Grace period</dt><dd>{v.graceDays} days</dd></div>
            <div><dt>Last check-in</dt><dd>{fmtDate(v.lastCheckIn)}</dd></div>
            <div><dt>Claims open</dt><dd>{fmtDate(graceEnds)}</dd></div>
            <div><dt>Program</dt><dd><a className="mono" href={explorer(C.PROGRAM_ID.toBase58(), "address")} target="_blank" rel="noreferrer">{C.PROGRAM_ID.toBase58().slice(0, 8)}… ↗</a></dd></div>
          </dl>
        </div>
      </section>
    </div>
  );
}
