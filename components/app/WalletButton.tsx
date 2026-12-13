"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { WalletReadyState } from "@solana/wallet-adapter-base";
import { useEffect, useRef, useState } from "react";

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

const INSTALL = [
  { name: "Phantom", url: "https://phantom.com/" },
  { name: "Solflare", url: "https://solflare.com/" },
  { name: "Backpack", url: "https://backpack.app/" },
];

export function WalletButton() {
  const { wallets, wallet, publicKey, connecting, select, connect, disconnect } = useWallet();
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const off = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", off);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", off);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  // connect after a wallet has been selected
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (!pending || !wallet) return;
    setPending(false);
    connect().catch((e: Error) => setErr(e.message || "Connection was cancelled."));
  }, [pending, wallet, connect]);

  const detected = wallets.filter((w) => w.readyState === WalletReadyState.Installed || w.readyState === WalletReadyState.Loadable);

  return (
    <div className="wallet" ref={box}>
      <button className="btn-ghost" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu">
        {publicKey ? (
          <>
            <span className="dot-live" /> <span className="mono">{short(publicKey.toBase58())}</span>
          </>
        ) : connecting ? (
          "Connecting…"
        ) : (
          "Connect wallet"
        )}
      </button>
      {open && (
        <div className="wallet-menu" role="menu">
          {publicKey ? (
            <>
              <p className="wm-meta mono">{wallet?.adapter.name} · devnet</p>
              <button role="menuitem" onClick={() => (disconnect(), setOpen(false))}>Disconnect</button>
            </>
          ) : (
            <>
              <p className="wm-meta mono">Wallet Standard · devnet</p>
              {detected.length ? (
                detected.map((w) => (
                  <button
                    role="menuitem"
                    key={w.adapter.name}
                    onClick={() => {
                      setErr(null);
                      select(w.adapter.name);
                      setPending(true);
                      setOpen(false);
                    }}
                  >
                    {w.adapter.icon && <img src={w.adapter.icon} alt="" width={16} height={16} />}
                    {w.adapter.name}
                  </button>
                ))
              ) : (
                <>
                  <p className="wm-note">No Solana wallet found in this browser.</p>
                  {INSTALL.map((w) => (
                    <a role="menuitem" key={w.name} href={w.url} target="_blank" rel="noreferrer">
                      Get {w.name} <span aria-hidden>↗</span>
                    </a>
                  ))}
                </>
              )}
              <p className="wm-note">INHERIT never asks for a seed phrase or private key.</p>
            </>
          )}
        </div>
      )}
      {err && <p className="wallet-err" role="alert">{err}</p>}
    </div>
  );
}
