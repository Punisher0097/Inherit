"use client";

import Link from "next/link";
import { useVaults } from "@/components/app/useVaults";
import { StateBadge, fmtAmt, fmtDate } from "@/components/app/VaultView";
import { deadlines, resetDemo, vaultState } from "@/lib/vault";
import { ChainVaultList } from "@/components/app/ChainVaultList";

export default function Vaults() {
  const vaults = useVaults();
  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Vaults</p>
        <h1 className="display">Your vaults.</h1>
        <Link className="btn-primary" href="/app/create">Create a vault <span>↗</span></Link>
      </header>
      <ChainVaultList />
      <h3 className="h3" style={{ marginTop: 56 }}>Simulations · this browser</h3>
      {!vaults ? (
        <p className="loading mono">Loading…</p>
      ) : (
        <table className="tbl big">
          <thead>
            <tr><th>Vault</th><th>State</th><th>Assets</th><th>Recipients</th><th className="r">Claims open</th></tr>
          </thead>
          <tbody>
            {vaults.map((v) => (
              <tr key={v.id} className="rowlink">
                <td><Link href={`/app/vault/${v.id}`} className="serif">{v.name}</Link></td>
                <td><StateBadge s={vaultState(v)} /></td>
                <td className="mono">{v.assets.map((a) => `${fmtAmt(a.amount)} ${a.symbol}`).join(" · ")}</td>
                <td>{v.beneficiaries.length}</td>
                <td className="r mono dim">{fmtDate(deadlines(v).graceEnds)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="muted small foot-note">
        Simulated vaults are stored in this browser only.{" "}
        <button className="link" onClick={() => confirm("Remove every simulated vault in this browser and restore the example?") && resetDemo()}>
          Reset simulation
        </button>
      </p>
    </div>
  );
}
