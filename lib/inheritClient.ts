// Instruction builders and account decoding for the INHERIT program.
// Hand-written against programs/inherit (Anchor 0.31 layout, Borsh encoding).

import { PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";

export const PROGRAM_ID = new PublicKey("FL2zCJfao9QuCxXutgbgyJAdT3FgrUvHN3EsBe4rKHk7");
export const TOKEN_PROGRAM_ID = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
export const TOKEN_2022_PROGRAM_ID = new PublicKey("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");
export const ATA_PROGRAM_ID = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");

const D = {
  create_vault: [29, 237, 247, 208, 193, 82, 54, 135],
  check_in: [209, 253, 4, 217, 250, 241, 207, 50],
  update_policy: [212, 245, 246, 7, 163, 151, 18, 57],
  deposit_sol: [108, 81, 78, 117, 125, 155, 56, 200],
  withdraw_sol: [145, 131, 74, 136, 65, 137, 42, 38],
  deposit_token: [11, 156, 96, 218, 39, 163, 180, 19],
  withdraw_token: [136, 235, 181, 5, 101, 109, 57, 81],
  claim_sol: [139, 113, 179, 189, 190, 30, 132, 195],
  claim_token: [116, 206, 27, 191, 166, 19, 0, 73],
  close_vault: [141, 103, 17, 126, 72, 75, 29, 29],
};
const VAULT_DISC = [211, 8, 232, 43, 2, 152, 117, 119];

export interface PolicyIn {
  inactivitySecs: number;
  graceSecs: number;
  beneficiaries: { wallet: PublicKey; bps: number }[];
  lettersHash?: Uint8Array;
}

// ─── tiny borsh writer ────────────────────────────────────────────────────
class W {
  private b: number[] = [];
  u8(n: number) { this.b.push(n & 255); return this; }
  u16(n: number) { return this.u8(n).u8(n >> 8); }
  u32(n: number) { for (let i = 0; i < 4; i++) this.u8(Number((BigInt(n) >> BigInt(8 * i)) & 255n)); return this; }
  u64(n: bigint | number) { const x = BigInt.asUintN(64, BigInt(n)); for (let i = 0; i < 8; i++) this.u8(Number((x >> BigInt(8 * i)) & 255n)); return this; }
  i64(n: bigint | number) { return this.u64(BigInt.asUintN(64, BigInt(n))); }
  bytes(a: ArrayLike<number>) { for (let i = 0; i < a.length; i++) this.u8(a[i]); return this; }
  key(k: PublicKey) { return this.bytes(k.toBytes()); }
  done() { return Buffer.from(this.b); }
}

function policy(w: W, p: PolicyIn) {
  w.i64(p.inactivitySecs).i64(p.graceSecs).u32(p.beneficiaries.length);
  for (const b of p.beneficiaries) w.key(b.wallet).u16(b.bps);
  w.bytes(p.lettersHash ?? new Uint8Array(32));
}

// ─── addresses ────────────────────────────────────────────────────────────
export function vaultPda(owner: PublicKey, seed: bigint) {
  const s = new W().u64(seed).done();
  return PublicKey.findProgramAddressSync([Buffer.from("vault"), owner.toBuffer(), s], PROGRAM_ID)[0];
}
export function snapshotPda(vault: PublicKey, mint: PublicKey) {
  return PublicKey.findProgramAddressSync([Buffer.from("snap"), vault.toBuffer(), mint.toBuffer()], PROGRAM_ID)[0];
}
export function ata(owner: PublicKey, mint: PublicKey, tokenProgram = TOKEN_PROGRAM_ID) {
  return PublicKey.findProgramAddressSync([owner.toBuffer(), tokenProgram.toBuffer(), mint.toBuffer()], ATA_PROGRAM_ID)[0];
}

const m = (pubkey: PublicKey, isSigner = false, isWritable = false) => ({ pubkey, isSigner, isWritable });
const ix = (keys: ReturnType<typeof m>[], data: Buffer) => new TransactionInstruction({ programId: PROGRAM_ID, keys, data });

// ─── instructions ─────────────────────────────────────────────────────────
export function createVaultIx(owner: PublicKey, seed: bigint, p: PolicyIn) {
  const w = new W().bytes(D.create_vault).u64(seed);
  policy(w, p);
  return ix([m(owner, true, true), m(vaultPda(owner, seed), false, true), m(SystemProgram.programId)], w.done());
}
export function checkInIx(owner: PublicKey, vault: PublicKey) {
  return ix([m(owner, true, true), m(vault, false, true)], new W().bytes(D.check_in).done());
}
export function updatePolicyIx(owner: PublicKey, vault: PublicKey, p: PolicyIn) {
  const w = new W().bytes(D.update_policy);
  policy(w, p);
  return ix([m(owner, true, true), m(vault, false, true)], w.done());
}
export function depositSolIx(owner: PublicKey, vault: PublicKey, lamports: bigint) {
  return ix([m(owner, true, true), m(vault, false, true), m(SystemProgram.programId)], new W().bytes(D.deposit_sol).u64(lamports).done());
}
export function withdrawSolIx(owner: PublicKey, vault: PublicKey, lamports: bigint) {
  return ix([m(owner, true, true), m(vault, false, true)], new W().bytes(D.withdraw_sol).u64(lamports).done());
}
export function depositTokenIx(owner: PublicKey, vault: PublicKey, mint: PublicKey, amount: bigint, tp = TOKEN_PROGRAM_ID) {
  return ix(
    [m(owner, true, true), m(vault), m(mint), m(ata(owner, mint, tp), false, true), m(ata(vault, mint, tp), false, true), m(tp), m(ATA_PROGRAM_ID), m(SystemProgram.programId)],
    new W().bytes(D.deposit_token).u64(amount).done(),
  );
}
export function withdrawTokenIx(owner: PublicKey, vault: PublicKey, mint: PublicKey, amount: bigint, tp = TOKEN_PROGRAM_ID) {
  return ix(
    [m(owner, true, true), m(vault), m(mint), m(ata(owner, mint, tp), false, true), m(ata(vault, mint, tp), false, true), m(tp), m(ATA_PROGRAM_ID), m(SystemProgram.programId)],
    new W().bytes(D.withdraw_token).u64(amount).done(),
  );
}
export function claimSolIx(beneficiary: PublicKey, vault: PublicKey, index: number) {
  return ix([m(beneficiary, true, true), m(vault, false, true)], new W().bytes(D.claim_sol).u8(index).done());
}
export function claimTokenIx(beneficiary: PublicKey, vault: PublicKey, mint: PublicKey, index: number, tp = TOKEN_PROGRAM_ID) {
  return ix(
    [m(beneficiary, true, true), m(vault), m(mint), m(snapshotPda(vault, mint), false, true), m(ata(vault, mint, tp), false, true), m(ata(beneficiary, mint, tp), false, true), m(tp), m(ATA_PROGRAM_ID), m(SystemProgram.programId)],
    new W().bytes(D.claim_token).u8(index).done(),
  );
}
export function closeVaultIx(owner: PublicKey, vault: PublicKey) {
  return ix([m(owner, true, true), m(vault, false, true)], new W().bytes(D.close_vault).done());
}

// ─── decoding ─────────────────────────────────────────────────────────────
export interface OnchainVault {
  address: PublicKey;
  owner: PublicKey;
  seed: bigint;
  createdAt: number;
  lastCheckIn: number;
  inactivitySecs: number;
  graceSecs: number;
  beneficiaries: { wallet: PublicKey; bps: number }[];
  lettersHash: Uint8Array;
  solSnapshot: bigint;
  solClaimedMask: number;
}

export function decodeVault(address: PublicKey, data: Uint8Array): OnchainVault {
  const b = Buffer.from(data);
  for (let i = 0; i < 8; i++) if (b[i] !== VAULT_DISC[i]) throw new Error("Not an INHERIT vault account");
  let o = 8;
  const key = () => { const k = new PublicKey(b.subarray(o, o + 32)); o += 32; return k; };
  const u64 = () => { const v = b.readBigUInt64LE(o); o += 8; return v; };
  const i64 = () => { const v = b.readBigInt64LE(o); o += 8; return Number(v); };
  const owner = key();
  const seed = u64();
  o += 1; // bump
  const createdAt = i64();
  const lastCheckIn = i64();
  const inactivitySecs = i64();
  const graceSecs = i64();
  const n = b.readUInt32LE(o); o += 4;
  const beneficiaries = [];
  for (let i = 0; i < n; i++) { const wallet = key(); const bps = b.readUInt16LE(o); o += 2; beneficiaries.push({ wallet, bps }); }
  const lettersHash = new Uint8Array(b.subarray(o, o + 32)); o += 32;
  const solSnapshot = u64();
  const solClaimedMask = b.readUInt16LE(o);
  return { address, owner, seed, createdAt, lastCheckIn, inactivitySecs, graceSecs, beneficiaries, lettersHash, solSnapshot, solClaimedMask };
}

/** Owner vaults: memcmp on the owner field (offset 8). */
export const ownerFilter = (owner: PublicKey) => [{ memcmp: { offset: 8, bytes: owner.toBase58() } }];
/** Raw first-8-byte filter, base58 of the Vault discriminator. */
export const VAULT_DISC_BYTES = Uint8Array.from(VAULT_DISC);
