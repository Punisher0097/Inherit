"use client";

import Link from "next/link";
import { useVaults } from "@/components/app/useVaults";
import { vaultState, STATE_LABEL } from "@/lib/vault";

export default function Beneficiaries() {
  const vaults = useVaults();
  const rows = (vaults ?? []).flatMap((v) => v.beneficiaries.map((b) => ({ v, b })));
  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Beneficiaries</p>
        <h1 className="display">Who receives <em>what.</em></h1>
        <p className="muted lede-s">Every recipient across your vaults. Allocations change only while a vault is active and only by its owner.</p>
      </header>
      {!vaults ? (
        <p className="loading mono">Loading…</p>
      ) : (
        <table className="tbl big">
          <thead>
            <tr><th>Recipient</th><th>Address</th><th>Vault</th><th className="r">Share</th><th className="r">Vault state</th></tr>
          </thead>
          <tbody>
            {rows.map(({ v, b }) => (
              <tr key={v.id + b.id}>
                <td className="serif">{b.label}</td>
                <td className="mono dim">{b.address.length > 20 ? `${b.address.slice(0, 6)}…${b.address.slice(-6)}` : b.address}</td>
                <td><Link href={`/app/vault/${v.id}`}>{v.name}</Link></td>
                <td className="r mono">{b.pct}%</td>
                <td className="r muted small">{b.claimed ? "Claimed" : STATE_LABEL[vaultState(v)]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
