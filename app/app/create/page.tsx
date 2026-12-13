"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { WalletButton } from "@/components/app/WalletButton";
import { sealLetter } from "@/lib/letters";
import { isValidAddress } from "@/lib/program";
import { PublicKey, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { useConnection } from "@solana/wallet-adapter-react";
import * as C from "@/lib/inheritClient";
import { USDC_DEVNET, explorer, useProgramLive, useSend } from "@/components/app/chain";
import { DAY, loadVaults, saveVaults, totalPct, uid, type Asset, type AssetSymbol, type Beneficiary, type Letter, type Vault } from "@/lib/vault";

const STEPS = ["Name", "Assets", "Beneficiaries", "Inactivity", "Grace", "Letters", "Review", "Confirm"];
const PERIODS = [30, 90, 180, 365];
const GRACES = [7, 14, 30, 60];

type Draft = {
  name: string;
  assets: Asset[];
  bens: Beneficiary[];
  inactivity: number;
  customInactivity: string;
  grace: number;
  customGrace: string;
  letters: { to: string; title: string; body: string }[];
  pass: string;
};

export default function Create() {
  const router = useRouter();
  const { publicKey } = useWallet();
  const { connection } = useConnection();
  const live = useProgramLive();
  const tx = useSend();
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  const [d, setD] = useState<Draft>({
    name: "",
    assets: [{ symbol: "SOL", amount: 0 }],
    bens: [{ id: uid(), label: "", address: "", pct: 100 }],
    inactivity: 180,
    customInactivity: "",
    grace: 30,
    customGrace: "",
    letters: [],
    pass: "",
  });
  const [saving, setSaving] = useState(false);

  const inactivity = d.inactivity === -1 ? Number(d.customInactivity) || 0 : d.inactivity;
  const grace = d.grace === -1 ? Number(d.customGrace) || 0 : d.grace;
  const total = totalPct(d.bens);

  const problems: string[] = (() => {
    switch (step) {
      case 0: return d.name.trim() ? [] : ["Give the vault a name."];
      case 1: return d.assets.some((a) => !(a.amount > 0)) ? ["Each asset needs an amount above zero."] : d.assets.some((a) => a.symbol === "SPL" && !isValidAddress(a.mint ?? "")) ? ["Enter a valid SPL token mint address."] : [];
      case 2: {
        const p = [];
        if (total !== 100) p.push(`Allocations add up to ${total}%. They must total 100%.`);
        if (d.bens.some((b) => !isValidAddress(b.address))) p.push("Every recipient needs a valid Solana address.");
        if (d.bens.some((b) => !b.label.trim())) p.push("Give every recipient a label.");
        return p;
      }
      case 3: return inactivity >= 7 && inactivity <= 3650 ? [] : ["Choose an inactivity period between 7 and 3650 days."];
      case 4: return grace >= 1 && grace <= 365 ? [] : ["Choose a grace period between 1 and 365 days."];
      case 5: return d.letters.length && d.pass.length < 10 ? ["Letters need a passphrase of at least 10 characters."] : [];
      default: return [];
    }
  })();

  const go = (n: number) => {
    setDir(n > step ? 1 : -1);
    setStep(n);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));
  const setBen = (i: number, p: Partial<Beneficiary>) => set({ bens: d.bens.map((b, j) => (j === i ? { ...b, ...p } : b)) });
  const setAsset = (i: number, p: Partial<Asset>) => set({ assets: d.assets.map((a, j) => (j === i ? { ...a, ...p } : a)) });
  const equalSplit = () => {
    const n = d.bens.length;
    const base = Math.floor(100 / n);
    set({ bens: d.bens.map((b, i) => ({ ...b, pct: i === 0 ? 100 - base * (n - 1) : base })) });
  };

  const save = async () => {
    setSaving(true);
    const t = Date.now();
    const letters: Letter[] = [];
    for (const l of d.letters.filter((l) => l.body.trim())) {
      letters.push({ id: uid(), to: l.to, title: l.title || "Untitled letter", createdAt: t, ...(await sealLetter(l.body, d.pass)) });
    }
    const v: Vault = {
      id: uid(),
      name: d.name.trim(),
      createdAt: t,
      lastCheckIn: t,
      inactivityDays: inactivity,
      graceDays: grace,
      assets: d.assets,
      beneficiaries: d.bens.map((b) => ({ ...b, label: b.label.trim(), address: b.address.trim() })),
      letters,
      events: [{ at: t, kind: "create", text: publicKey ? `Vault created by ${publicKey.toBase58().slice(0, 4)}…${publicKey.toBase58().slice(-4)} (simulation)` : "Vault created (simulation)" }],
      owner: publicKey?.toBase58(),
      clockOffset: 0,
      simulation: true,
    };
    saveVaults([v, ...loadVaults()]);
    router.push(`/app/vault/${v.id}`);
  };

  const createOnChain = async () => {
    if (!publicKey) return;
    const seed = BigInt(Date.now()) * 1000n + BigInt(Math.floor(Math.random() * 1000));
    const bps = d.bens.map((b) => Math.round(b.pct * 100));
    if (bps.reduce((a, x) => a + x, 0) !== 10000) return alert("Shares must total exactly 100% (two decimals at most).");
    const vault = C.vaultPda(publicKey, seed);
    const ixs = [
      C.createVaultIx(publicKey, seed, {
        inactivitySecs: inactivity * 86400,
        graceSecs: grace * 86400,
        beneficiaries: d.bens.map((b, i) => ({ wallet: new PublicKey(b.address.trim()), bps: bps[i] })),
      }),
    ];
    for (const a of d.assets) {
      if (a.symbol === "SOL") ixs.push(C.depositSolIx(publicKey, vault, BigInt(Math.round(a.amount * LAMPORTS_PER_SOL))));
      else {
        const mint = a.symbol === "USDC" ? USDC_DEVNET : new PublicKey(a.mint!.trim());
        const info = await connection.getParsedAccountInfo(mint);
        const data = info.value?.data as { parsed?: { info?: { decimals?: number } } } | undefined;
        const decimals = data?.parsed?.info?.decimals;
        if (decimals === undefined || !info.value) return alert(`Token mint ${mint.toBase58()} was not found on devnet.`);
        const tp = info.value.owner.equals(C.TOKEN_2022_PROGRAM_ID) ? C.TOKEN_2022_PROGRAM_ID : C.TOKEN_PROGRAM_ID;
        ixs.push(C.depositTokenIx(publicKey, vault, mint, BigInt(Math.round(a.amount * 10 ** decimals)), tp));
      }
    }
    const sig = await tx.send(ixs);
    if (sig) {
      try { const n = JSON.parse(localStorage.getItem("inherit.names") || "{}"); n[vault.toBase58()] = d.name.trim(); localStorage.setItem("inherit.names", JSON.stringify(n)); } catch {}
      router.push(`/app/chain/${vault.toBase58()}`);
    }
  };

  return (
    <div className="create">
      <ol className="steps" aria-label="Progress">
        {STEPS.map((s, i) => (
          <li key={s} className={i === step ? "on" : i < step ? "done" : ""}>
            <button onClick={() => i < step && go(i)} disabled={i > step} aria-current={i === step ? "step" : undefined}>
              <span className="mono">{String(i + 1).padStart(2, "0")}</span> {s}
            </button>
          </li>
        ))}
      </ol>

      <div className="step" key={step} style={{ ["--dir" as string]: dir }}>
        <div className="step-l">
          <p className="eyebrow">Step {String(step + 1).padStart(2, "0")} / 08</p>
          <h1 className="display step-title">
            {[
              <>Name your <em>vault.</em></>,
              <>What it <em>holds.</em></>,
              <>Who it is <em>for.</em></>,
              <>How long <em>is silence?</em></>,
              <>A last <em>window.</em></>,
              <>Words to <em>leave.</em></>,
              <>Read it <em>once more.</em></>,
              <>Seal the <em>vault.</em></>,
            ][step]}
          </h1>
          <p className="muted step-note">
            {[
              "Only you and your beneficiaries will see this name.",
              "Choose what the vault will hold. In the live protocol you deposit after creation and can add more at any time while the vault is active.",
              "Add each recipient’s wallet address and share. Shares must add up to exactly 100%.",
              "If you do not confirm your presence within this period, the grace period begins. Each confirmation restarts the clock.",
              "During the grace period you can still confirm your presence and the vault returns to normal. Once it ends, beneficiaries can claim.",
              "Optional. Letters are encrypted in your browser. INHERIT never asks for your seed phrase or private keys — for letters or anything else.",
              "This is the complete policy. Check every recipient, share and condition.",
              "Choose how to continue.",
            ][step]}
          </p>
        </div>

        <div className="step-r">
          {step === 0 && (
            <label className="field big">
              <span>Vault name</span>
              <input autoFocus value={d.name} onChange={(e) => set({ name: e.target.value })} placeholder="Family vault" maxLength={48} />
            </label>
          )}

          {step === 1 && (
            <div className="stack">
              {d.assets.map((a, i) => (
                <div className="asset-row" key={i}>
                  <div className="seg" role="radiogroup" aria-label="Asset">
                    {(["SOL", "USDC", "SPL"] as AssetSymbol[]).map((s) => (
                      <button key={s} type="button" role="radio" aria-checked={a.symbol === s} className={a.symbol === s ? "on" : ""} onClick={() => setAsset(i, { symbol: s })}>
                        {s === "SPL" ? "Other SPL" : s}
                      </button>
                    ))}
                  </div>
                  {a.symbol === "SPL" && (
                    <label className="field">
                      <span>Token mint</span>
                      <input className="mono" value={a.mint ?? ""} onChange={(e) => setAsset(i, { mint: e.target.value })} placeholder="Mint address" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
                    </label>
                  )}
                  <label className="field">
                    <span>Amount</span>
                    <input inputMode="decimal" value={a.amount || ""} onChange={(e) => setAsset(i, { amount: Number(e.target.value.replace(",", ".")) || 0 })} placeholder="0.00" />
                  </label>
                  {d.assets.length > 1 && (
                    <button className="link dim" onClick={() => set({ assets: d.assets.filter((_, j) => j !== i) })}>Remove</button>
                  )}
                </div>
              ))}
              <button className="btn-ghost" onClick={() => set({ assets: [...d.assets, { symbol: "USDC", amount: 0 }] })}>Add asset</button>
            </div>
          )}

          {step === 2 && (
            <div className="stack">
              <div className="allocviz" aria-hidden>
                {d.bens.map((b, i) => (
                  <span key={b.id} style={{ width: `${Math.max(0, b.pct)}%`, opacity: 1 - (i % 4) * 0.2 }}>
                    <i className="mono">{b.pct}%</i>
                  </span>
                ))}
              </div>
              <p className={`mono small total ${total === 100 ? "ok" : "bad"}`}>Total {total}% {total === 100 ? "" : `· ${total > 100 ? "over" : "under"} by ${Math.abs(100 - total)}%`}</p>
              {d.bens.map((b, i) => (
                <div className="ben-row" key={b.id}>
                  <label className="field">
                    <span>Label</span>
                    <input value={b.label} onChange={(e) => setBen(i, { label: e.target.value })} placeholder="e.g. Daughter" />
                  </label>
                  <label className="field">
                    <span>Wallet address</span>
                    <input className="mono" value={b.address} onChange={(e) => setBen(i, { address: e.target.value })} placeholder="Solana address" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-invalid={!!b.address && !isValidAddress(b.address)} />
                  </label>
                  <label className="field pct">
                    <span>Share</span>
                    <input inputMode="decimal" value={b.pct} onChange={(e) => setBen(i, { pct: Number(e.target.value.replace(",", ".")) || 0 })} />
                  </label>
                  {d.bens.length > 1 && (
                    <button className="link dim" onClick={() => set({ bens: d.bens.filter((_, j) => j !== i) })} aria-label={`Remove ${b.label || "recipient"}`}>Remove</button>
                  )}
                </div>
              ))}
              <div className="actions-row">
                <button className="btn-ghost" onClick={() => set({ bens: [...d.bens, { id: uid(), label: "", address: "", pct: 0 }] })} disabled={d.bens.length >= 10}>Add recipient</button>
                <button className="btn-ghost" onClick={equalSplit}>Split equally</button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="stack">
              <div className="choices">
                {PERIODS.map((p) => (
                  <button key={p} className={`choice ${d.inactivity === p ? "on" : ""}`} onClick={() => set({ inactivity: p })}>
                    <b className="serif">{p}</b>
                    <span className="mono">days</span>
                  </button>
                ))}
                <button className={`choice ${d.inactivity === -1 ? "on" : ""}`} onClick={() => set({ inactivity: -1 })}>
                  <b className="serif">—</b>
                  <span className="mono">Custom</span>
                </button>
              </div>
              {d.inactivity === -1 && (
                <label className="field">
                  <span>Days (7 – 3650)</span>
                  <input inputMode="numeric" autoFocus value={d.customInactivity} onChange={(e) => set({ customInactivity: e.target.value.replace(/\D/g, "") })} />
                </label>
              )}
              <p className="muted small">With {inactivity || "—"} days, a check-in made today keeps the vault active until {inactivity ? new Date(Date.now() + inactivity * DAY).toDateString() : "—"}.</p>
            </div>
          )}

          {step === 4 && (
            <div className="stack">
              <div className="choices">
                {GRACES.map((p) => (
                  <button key={p} className={`choice ${d.grace === p ? "on" : ""}`} onClick={() => set({ grace: p })}>
                    <b className="serif">{p}</b>
                    <span className="mono">days</span>
                  </button>
                ))}
                <button className={`choice ${d.grace === -1 ? "on" : ""}`} onClick={() => set({ grace: -1 })}>
                  <b className="serif">—</b>
                  <span className="mono">Custom</span>
                </button>
              </div>
              {d.grace === -1 && (
                <label className="field">
                  <span>Days (1 – 365)</span>
                  <input inputMode="numeric" autoFocus value={d.customGrace} onChange={(e) => set({ customGrace: e.target.value.replace(/\D/g, "") })} />
                </label>
              )}
              <ol className="timeline">
                <li><span className="mono">Day 0</span>You confirm presence. The clock starts.</li>
                <li><span className="mono">Day {inactivity}</span>No check-in yet. Grace period begins. You can still reset the vault with one confirmation.</li>
                <li><span className="mono">Day {inactivity + grace}</span>Grace period ends. Check-ins close and beneficiaries may claim their shares.</li>
              </ol>
            </div>
          )}

          {step === 5 && (
            <div className="stack">
              {d.letters.map((l, i) => (
                <div className="letter-draft" key={i}>
                  <label className="field">
                    <span>For</span>
                    <select value={l.to} onChange={(e) => set({ letters: d.letters.map((x, j) => (j === i ? { ...x, to: e.target.value } : x)) })}>
                      {d.bens.map((b) => <option key={b.id} value={b.label}>{b.label || "Unnamed recipient"}</option>)}
                    </select>
                  </label>
                  <label className="field">
                    <span>Title</span>
                    <input value={l.title} onChange={(e) => set({ letters: d.letters.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })} />
                  </label>
                  <label className="field">
                    <span>Letter</span>
                    <textarea rows={5} value={l.body} onChange={(e) => set({ letters: d.letters.map((x, j) => (j === i ? { ...x, body: e.target.value } : x)) })} />
                  </label>
                  <button className="link dim" onClick={() => set({ letters: d.letters.filter((_, j) => j !== i) })}>Remove letter</button>
                </div>
              ))}
              <button className="btn-ghost" onClick={() => set({ letters: [...d.letters, { to: d.bens[0]?.label ?? "", title: "", body: "" }] })}>Add a letter</button>
              {d.letters.length > 0 && (
                <label className="field">
                  <span>Passphrase for these letters</span>
                  <input type="password" value={d.pass} onChange={(e) => set({ pass: e.target.value })} autoComplete="new-password" />
                </label>
              )}
              <p className="muted small">You can skip this step and write letters later.</p>
            </div>
          )}

          {step === 6 && (
            <dl className="review">
              <div><dt>Vault</dt><dd className="serif big">{d.name}</dd></div>
              <div><dt>Assets</dt><dd>{d.assets.map((a, i) => <div key={i}>{a.amount} {a.symbol === "SPL" ? `SPL · ${a.mint?.slice(0, 8)}…` : a.symbol}</div>)}</dd></div>
              <div>
                <dt>Recipients</dt>
                <dd>
                  {d.bens.map((b) => (
                    <div key={b.id} className="rv-ben"><span>{b.label}</span><span className="mono dim">{b.address.slice(0, 6)}…{b.address.slice(-6)}</span><span className="mono">{b.pct}%</span></div>
                  ))}
                </dd>
              </div>
              <div><dt>Inactivity</dt><dd>{inactivity} days without a check-in starts the grace period.</dd></div>
              <div><dt>Grace</dt><dd>{grace} more days during which you can still reset. After that, claims open.</dd></div>
              <div><dt>Letters</dt><dd>{d.letters.filter((l) => l.body.trim()).length || "None"}</dd></div>
              <div><dt>Fees</dt><dd>No protocol fee is set. A live vault would also need Solana network fees and a refundable rent deposit for its accounts; your wallet shows the exact amounts before you sign.</dd></div>
              <div><dt>Not covered</dt><dd>INHERIT acts only on missed check-ins. It does not detect death or any other cause.</dd></div>
            </dl>
          )}

          {step === 7 && (
            <div className="stack confirm">
              <div className={`option ${live ? "" : "off"}`}>
                <p className="mono k">Real vault · Solana devnet</p>
                <p>
                  {live === null
                    ? "Checking the program on devnet…"
                    : live
                      ? "Create the vault on-chain and deposit the assets in one transaction. Devnet uses test tokens with no real value. Your wallet shows the network fee and the refundable rent deposit before you sign."
                      : "Unavailable: the INHERIT program is not deployed on devnet yet."}
                </p>
                {live && (publicKey ? (
                  <div className="actions-row">
                    <button className="btn-primary" onClick={createOnChain} disabled={tx.busy}>{tx.busy ? "Waiting for wallet…" : "Create on devnet"}</button>
                  </div>
                ) : (
                  <WalletButton />
                ))}
                {tx.error && <p className="err" role="alert">{tx.error}</p>}
                {tx.sig && <p className="muted small">Confirmed · <a className="link" href={explorer(tx.sig)} target="_blank" rel="noreferrer">view transaction ↗</a></p>}
                <p className="muted small">Mainnet stays closed until the program has been independently audited.</p>
              </div>
              <div className="option">
                <p className="mono k">Simulated preview · this browser only</p>
                <p>Save the policy locally to explore states, check-ins and claims. No transaction is sent and nothing is deposited.</p>
                <div className="actions-row">
                  <button className="btn-primary" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save simulated vault"}</button>
                  {!publicKey && <WalletButton />}
                </div>
                {publicKey && <p className="muted small">Owner recorded as <span className="mono">{publicKey.toBase58()}</span>.</p>}
              </div>
            </div>
          )}

          {problems.length > 0 && (
            <ul className="problems" role="alert">
              {problems.map((p) => <li key={p}>{p}</li>)}
            </ul>
          )}

          <div className="step-nav">
            {step > 0 && <button className="btn-text" onClick={() => go(step - 1)}>← Back</button>}
            {step < 7 && (
              <button className="btn-primary" onClick={() => go(step + 1)} disabled={problems.length > 0}>
                Continue <span>→</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
