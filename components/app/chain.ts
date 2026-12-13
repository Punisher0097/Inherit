"use client";

import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { Connection, LAMPORTS_PER_SOL, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import { useCallback, useEffect, useState } from "react";
import * as C from "@/lib/inheritClient";
import { DAY, type Vault } from "@/lib/vault";

export const USDC_DEVNET = new PublicKey("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU");

/** True once the program account exists and is executable on the connected cluster. */
export function useProgramLive() {
  const { connection } = useConnection();
  const [live, setLive] = useState<boolean | null>(null);
  useEffect(() => {
    let off = false;
    connection
      .getAccountInfo(C.PROGRAM_ID)
      .then((a) => !off && setLive(!!a?.executable))
      .catch(() => !off && setLive(false));
    return () => {
      off = true;
    };
  }, [connection]);
  return live;
}

export interface ChainHolding { mint: string; amount: bigint; decimals: number; ui: number; tokenProgram: PublicKey; symbol: string }
export interface ChainVault {
  v: C.OnchainVault;
  sol: number; // spendable SOL
  tokens: ChainHolding[];
}

async function holdings(connection: Connection, vault: PublicKey): Promise<ChainHolding[]> {
  const out: ChainHolding[] = [];
  for (const tp of [C.TOKEN_PROGRAM_ID, C.TOKEN_2022_PROGRAM_ID]) {
    const r = await connection.getParsedTokenAccountsByOwner(vault, { programId: tp });
    for (const { account } of r.value) {
      const info = account.data.parsed.info;
      const mint: string = info.mint;
      out.push({
        mint,
        amount: BigInt(info.tokenAmount.amount),
        decimals: info.tokenAmount.decimals,
        ui: Number(info.tokenAmount.uiAmountString),
        tokenProgram: tp,
        symbol: mint === USDC_DEVNET.toBase58() ? "USDC" : `${mint.slice(0, 4)}…`,
      });
    }
  }
  return out;
}

export async function loadChainVault(connection: Connection, address: PublicKey): Promise<ChainVault | null> {
  const acc = await connection.getAccountInfo(address);
  if (!acc || !acc.owner.equals(C.PROGRAM_ID)) return null;
  const v = C.decodeVault(address, acc.data);
  const rent = await connection.getMinimumBalanceForRentExemption(acc.data.length);
  return { v, sol: Math.max(0, acc.lamports - rent) / LAMPORTS_PER_SOL, tokens: await holdings(connection, address) };
}

export async function listOwnerVaults(connection: Connection, owner: PublicKey) {
  const r = await connection.getProgramAccounts(C.PROGRAM_ID, { filters: C.ownerFilter(owner) });
  return r.map((x) => C.decodeVault(x.pubkey, x.account.data));
}

export function savedName(addr: string): string | undefined {
  try { return JSON.parse(localStorage.getItem("inherit.names") || "{}")[addr]; } catch { return undefined; }
}

/** Adapter to the shared state machine (times in ms). */
export function asVault(c: ChainVault, chainNowMs?: number): Vault {
  const v = c.v;
  return {
    id: v.address.toBase58(),
    name: savedName(v.address.toBase58()) ?? `Vault ${v.address.toBase58().slice(0, 4)}…${v.address.toBase58().slice(-4)}`,
    createdAt: v.createdAt * 1000,
    lastCheckIn: v.lastCheckIn * 1000,
    inactivityDays: v.inactivitySecs / (DAY / 1000),
    graceDays: v.graceSecs / (DAY / 1000),
    assets: [{ symbol: "SOL", amount: c.sol }, ...c.tokens.map((t) => ({ symbol: (t.symbol === "USDC" ? "USDC" : "SPL") as "USDC" | "SPL", mint: t.mint, amount: t.ui }))],
    beneficiaries: v.beneficiaries.map((b, i) => ({
      id: String(i),
      label: `Beneficiary ${String.fromCharCode(65 + i)}`,
      address: b.wallet.toBase58(),
      pct: b.bps / 100,
      claimed: (v.solClaimedMask & (1 << i)) !== 0,
    })),
    letters: [],
    events: [],
    clockOffset: chainNowMs ? chainNowMs - Date.now() : 0,
    simulation: true,
  };
}

/** Send instructions through the connected wallet and wait for confirmation. */
export function useSend() {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sig, setSig] = useState<string | null>(null);
  const send = useCallback(
    async (ixs: TransactionInstruction[]) => {
      if (!publicKey) throw new Error("Connect a wallet first.");
      setBusy(true);
      setError(null);
      setSig(null);
      try {
        const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
        const tx = new Transaction({ feePayer: publicKey, blockhash, lastValidBlockHeight }).add(...ixs);
        const sim = await connection.simulateTransaction(tx);
        if (sim.value.err) {
          const log = sim.value.logs?.find((l) => l.includes("Error Message:"));
          throw new Error(log ? log.split("Error Message:")[1].trim() : `Simulation failed: ${JSON.stringify(sim.value.err)}`);
        }
        const s = await sendTransaction(tx, connection);
        await connection.confirmTransaction({ signature: s, blockhash, lastValidBlockHeight }, "confirmed");
        setSig(s);
        return s;
      } catch (e) {
        const m = (e as Error).message || "Transaction failed.";
        setError(/reject|denied|cancel/i.test(m) ? "You declined the request in your wallet." : m);
        return null;
      } finally {
        setBusy(false);
      }
    },
    [connection, publicKey, sendTransaction],
  );
  return { send, busy, error, sig };
}

export const explorer = (sigOrAddr: string, kind: "tx" | "address" = "tx") => `https://explorer.solana.com/${kind}/${sigOrAddr}?cluster=devnet`;
