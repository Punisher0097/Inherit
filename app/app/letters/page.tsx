"use client";

import { useState } from "react";
import { useVaults } from "@/components/app/useVaults";
import { fmtDate } from "@/components/app/VaultView";
import { openLetter, sealLetter } from "@/lib/letters";
import { now, uid, updateVault, type Letter } from "@/lib/vault";

export default function Letters() {
  const vaults = useVaults();
  const [vaultId, setVaultId] = useState("");
  const [to, setTo] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [pass, setPass] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [opened, setOpened] = useState<Record<string, string>>({});
  const [unlock, setUnlock] = useState<{ id: string; pass: string } | null>(null);

  const v = vaults?.find((x) => x.id === (vaultId || vaults[0]?.id));

  const seal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!v) return;
    if (pass.length < 10) return setMsg("Use a passphrase of at least 10 characters.");
    setBusy(true);
    try {
      const sealed = await sealLetter(body, pass);
      const letter: Letter = { id: uid(), to: to || v.beneficiaries[0]?.label || "—", title: title || "Untitled letter", createdAt: now(v), ...sealed };
      updateVault(v.id, (x) => ({ ...x, letters: [...x.letters, letter], events: [...x.events, { at: now(x), kind: "letter", text: `Letter sealed for ${letter.to}` }] }));
      setTitle("");
      setBody("");
      setPass("");
      setMsg("Sealed. Only the ciphertext is stored. Share the passphrase with the recipient yourself — it is not saved anywhere.");
    } finally {
      setBusy(false);
    }
  };

  const doOpen = async (l: Letter) => {
    if (!unlock) return;
    try {
      const text = await openLetter(l, unlock.pass);
      setOpened((o) => ({ ...o, [l.id]: text }));
      setUnlock(null);
    } catch {
      setMsg("That passphrase does not open this letter.");
    }
  };

  return (
    <div className="page letters">
      <header className="page-head">
        <p className="eyebrow">Letters</p>
        <h1 className="display">Words that <em>outlast you.</em></h1>
        <p className="muted lede-s">
          Letters are encrypted in your browser with AES-256-GCM before they are stored. INHERIT never sees the text or the passphrase. Optional post-quantum key wrapping is planned and not enabled in this preview.
        </p>
      </header>

      {!vaults ? (
        <p className="loading mono">Loading…</p>
      ) : (
        <div className="letters-grid">
          <form className="letter-form" onSubmit={seal}>
            <label className="field">
              <span>Vault</span>
              <select value={v?.id} onChange={(e) => setVaultId(e.target.value)}>
                {vaults.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Recipient</span>
              <select value={to} onChange={(e) => setTo(e.target.value)}>
                {v?.beneficiaries.map((b) => <option key={b.id} value={b.label}>{b.label}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Title</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="For when you read this" />
            </label>
            <label className="field">
              <span>Letter</span>
              <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={8} required placeholder="Write freely. This text is encrypted before it leaves this field." />
            </label>
            <label className="field">
              <span>Passphrase</span>
              <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" required minLength={10} />
            </label>
            <button className="btn-primary" disabled={busy || !body}>{busy ? "Encrypting…" : "Seal letter"}</button>
            {msg && <p className="muted small" role="status">{msg}</p>}
          </form>

          <div className="letter-list">
            {vaults.flatMap((x) => x.letters.map((l) => ({ l, x }))).length === 0 && <p className="muted">No sealed letters yet.</p>}
            {vaults.flatMap((x) => x.letters.map((l) => ({ l, x }))).map(({ l, x }) => (
              <article key={l.id} className="letter">
                <header>
                  <h3 className="serif">{l.title}</h3>
                  <span className="mono dim">To {l.to} · {x.name} · {fmtDate(l.createdAt)}</span>
                </header>
                {opened[l.id] ? (
                  <p className="letter-body">{opened[l.id]}</p>
                ) : (
                  <>
                    <code className="mono cipher">{l.cipher.slice(0, 120)}…</code>
                    {unlock?.id === l.id ? (
                      <form className="unlock" onSubmit={(e) => (e.preventDefault(), doOpen(l))}>
                        <input type="password" autoFocus value={unlock.pass} onChange={(e) => setUnlock({ id: l.id, pass: e.target.value })} placeholder="Passphrase" aria-label="Passphrase" />
                        <button className="btn-ghost">Open</button>
                      </form>
                    ) : (
                      <button className="link" onClick={() => setUnlock({ id: l.id, pass: "" })}>Decrypt with passphrase</button>
                    )}
                  </>
                )}
              </article>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
