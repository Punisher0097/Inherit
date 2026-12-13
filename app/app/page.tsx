"use client";

import Link from "next/link";
import { useVaults } from "@/components/app/useVaults";
import { VaultView } from "@/components/app/VaultView";

export default function Overview() {
  const vaults = useVaults();
  if (!vaults) return <div className="loading mono">Loading vaults…</div>;
  if (!vaults.length)
    return (
      <div className="empty">
        <h1 className="display">No vaults yet.</h1>
        <Link className="btn-primary" href="/app/create">Create your vault <span>↗</span></Link>
      </div>
    );
  return (
    <>
      {vaults.length > 1 && (
        <p className="muted small switcher">
          Showing <b>{vaults[0].name}</b>. <Link href="/app/vaults">All {vaults.length} vaults →</Link>
        </p>
      )}
      <VaultView v={vaults[0]} />
    </>
  );
}
