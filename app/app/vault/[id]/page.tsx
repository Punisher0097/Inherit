"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useVaults } from "@/components/app/useVaults";
import { VaultView } from "@/components/app/VaultView";

export default function VaultPage() {
  const { id } = useParams<{ id: string }>();
  const vaults = useVaults();
  if (!vaults) return <div className="loading mono">Loading vault…</div>;
  const v = vaults.find((x) => x.id === id);
  if (!v)
    return (
      <div className="empty">
        <h1 className="display">Vault not found.</h1>
        <p className="muted">Simulated vaults live only in the browser that created them.</p>
        <Link className="btn-ghost" href="/app/vaults">Back to vaults</Link>
      </div>
    );
  return (
    <>
      <Link href="/app/vaults" className="back mono">← Vaults</Link>
      <VaultView v={v} />
    </>
  );
}
