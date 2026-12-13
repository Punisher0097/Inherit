"use client";

import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { listOwnerVaults, savedName, useProgramLive } from "./chain";
import type { OnchainVault } from "@/lib/inheritClient";
import { fmtDate } from "./VaultView";

export function ChainVaultList() {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const live = useProgramLive();
  const router = useRouter();
  const [list, setList] = useState<OnchainVault[] | null>(null);
  const [addr, setAddr] = useState("");
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!live || !publicKey) return setList(null);
    listOwnerVaults(connection, publicKey).then(setList).catch(() => setList([]));
  }, [live, publicKey, connection]);

  const open = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      router.push(`/app/chain/${new PublicKey(addr.trim()).toBase58()}`);
    } catch {
      setErr("That is not a valid address.");
    }
  };

  return (
    <section className="chain-list">
      <h3 className="h3">On-chain · devnet</h3>
      {live === false && <p className="muted small">The INHERIT program is not deployed on devnet yet.</p>}
      {live && !publicKey && <p className="muted small">Connect a wallet to see the vaults you own.</p>}
      {live && publicKey && list === null && <p className="muted small mono">Reading devnet…</p>}
      {live && publicKey && list?.length === 0 && <p className="muted small">No on-chain vaults for this wallet yet. <Link className="link" href="/app/create">Create one</Link></p>}
      {list && list.length > 0 && (
        <table className="tbl big">
          <thead><tr><th>Vault</th><th>Recipients</th><th className="r">Claims open</th></tr></thead>
          <tbody>
            {list.map((v) => {
              const a = v.address.toBase58();
              return (
                <tr key={a} className="rowlink">
                  <td><Link className="serif" href={`/app/chain/${a}`}>{savedName(a) ?? `${a.slice(0, 4)}…${a.slice(-4)}`}</Link></td>
                  <td>{v.beneficiaries.length}</td>
                  <td className="r mono dim">{fmtDate((v.lastCheckIn + v.inactivitySecs + v.graceSecs) * 1000)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <form className="unlock open-addr" onSubmit={open}>
        <input className="mono" value={addr} onChange={(e) => (setAddr(e.target.value), setErr(null))} placeholder="Open a vault by address (e.g. as a beneficiary)" aria-label="Vault address" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        <button className="btn-ghost" disabled={!addr.trim()}>Open</button>
      </form>
      {err && <p className="err">{err}</p>}
    </section>
  );
}
