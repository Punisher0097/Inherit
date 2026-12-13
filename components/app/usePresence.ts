"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import bs58 from "bs58";
import { useState } from "react";
import { canCheckIn, now, updateVault, type Vault } from "@/lib/vault";
import { presenceMessage } from "@/lib/program";

/**
 * Simulated check-in. If a wallet is connected the owner signs an off-chain
 * message (no transaction, no fee). The program-backed check-in lives in
 * lib/program.ts and is disabled until the program is deployed.
 */
export function usePresence() {
  const { publicKey, signMessage } = useWallet();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm(v: Vault) {
    if (!canCheckIn(v)) {
      setError("This vault can no longer be reset: its grace period has ended.");
      return false;
    }
    setBusy(true);
    setError(null);
    try {
      const at = now(v);
      let signature: string | undefined;
      if (publicKey && signMessage) {
        const sig = await signMessage(new TextEncoder().encode(presenceMessage(v, at)));
        signature = bs58.encode(sig);
      }
      updateVault(v.id, (x) => ({
        ...x,
        lastCheckIn: at,
        events: [
          ...x.events,
          {
            at,
            kind: "checkin",
            text: signature ? `Presence confirmed — signed by ${publicKey!.toBase58().slice(0, 4)}…${publicKey!.toBase58().slice(-4)} (simulation)` : "Presence confirmed without wallet (simulation)",
            signature,
          },
        ],
      }));
      return true;
    } catch (e) {
      setError((e as Error).message?.includes("reject") ? "Signature request was declined." : (e as Error).message || "Signing failed.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { confirm, busy, error, signer: publicKey?.toBase58() ?? null };
}
