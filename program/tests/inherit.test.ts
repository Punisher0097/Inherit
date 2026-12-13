// End-to-end tests of the compiled program (target/deploy/inherit.so) in LiteSVM.
import { Clock, FailedTransactionMetadata, LiteSVM } from "litesvm";
import { Keypair, LAMPORTS_PER_SOL, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import {
  MINT_SIZE, createInitializeMint2Instruction, createAssociatedTokenAccountIdempotentInstruction,
  createMintToInstruction, getAccount, AccountLayout,
} from "@solana/spl-token";
import { SystemProgram } from "@solana/web3.js";
import * as C from "../../inherit/lib/inheritClient";

const DAY = 86_400;
let pass = 0, fail = 0;
function ok(name: string, cond: boolean, extra = "") {
  if (cond) { pass++; console.log("  ✓", name); } else { fail++; console.log("  ✗", name, extra); }
}

const svm = new LiteSVM();
svm.addProgramFromFile(C.PROGRAM_ID, `${__dirname}/../target/deploy/inherit.so`);

function send(ixs: TransactionInstruction[], signers: Keypair[]) {
  const tx = new Transaction();
  tx.recentBlockhash = svm.latestBlockhash();
  tx.feePayer = signers[0].publicKey;
  tx.add(...ixs);
  tx.sign(...signers);
  const r = svm.sendTransaction(tx);
  svm.expireBlockhash();
  if (r instanceof FailedTransactionMetadata) return { ok: false, err: r.meta().logs().join("\n") + String(r.err()) };
  return { ok: true, err: "" };
}
function warp(seconds: number) {
  const c = svm.getClock();
  svm.setClock(new Clock(c.slot + 1n, c.epochStartTimestamp, c.epoch, c.leaderScheduleEpoch, c.unixTimestamp + BigInt(seconds)));
}
const bal = (k: PublicKey) => svm.getBalance(k) ?? 0n;
const vaultOf = (k: PublicKey) => C.decodeVault(k, svm.getAccount(k)!.data);
const tokenAmt = (k: PublicKey) => AccountLayout.decode(svm.getAccount(k)!.data).amount;

const owner = Keypair.generate();
const a = Keypair.generate(), b = Keypair.generate(), c = Keypair.generate(), stranger = Keypair.generate();
for (const k of [owner, a, b, c, stranger]) svm.airdrop(k.publicKey, 100n * BigInt(LAMPORTS_PER_SOL));

const policy = {
  inactivitySecs: 180 * DAY,
  graceSecs: 30 * DAY,
  beneficiaries: [{ wallet: a.publicKey, bps: 4000 }, { wallet: b.publicKey, bps: 3500 }, { wallet: c.publicKey, bps: 2500 }],
};
const seed = 1n;
const vault = C.vaultPda(owner.publicKey, seed);

console.log("create & validation");
ok("rejects shares ≠ 100%", !send([C.createVaultIx(owner.publicKey, seed, { ...policy, beneficiaries: policy.beneficiaries.slice(0, 2) })], [owner]).ok);
ok("rejects owner as beneficiary", !send([C.createVaultIx(owner.publicKey, seed, { ...policy, beneficiaries: [{ wallet: owner.publicKey, bps: 10000 }] })], [owner]).ok);
ok("rejects duplicate wallet", !send([C.createVaultIx(owner.publicKey, seed, { ...policy, beneficiaries: [{ wallet: a.publicKey, bps: 5000 }, { wallet: a.publicKey, bps: 5000 }] })], [owner]).ok);
ok("rejects inactivity < 1 day", !send([C.createVaultIx(owner.publicKey, seed, { ...policy, inactivitySecs: 60 })], [owner]).ok);
let r = send([C.createVaultIx(owner.publicKey, seed, policy)], [owner]);
ok("creates vault", r.ok, r.err);
const v0 = vaultOf(vault);
ok("stores policy", v0.beneficiaries.length === 3 && v0.inactivitySecs === 180 * DAY && v0.owner.equals(owner.publicKey));
ok("cannot create twice", !send([C.createVaultIx(owner.publicKey, seed, policy)], [owner]).ok);

console.log("SOL + tokens");
r = send([C.depositSolIx(owner.publicKey, vault, 10n * BigInt(LAMPORTS_PER_SOL))], [owner]);
ok("deposit 10 SOL", r.ok, r.err);
r = send([C.withdrawSolIx(owner.publicKey, vault, 1n * BigInt(LAMPORTS_PER_SOL))], [owner]);
ok("owner withdraws 1 SOL", r.ok, r.err);
ok("stranger cannot withdraw", !send([C.withdrawSolIx(stranger.publicKey, vault, 1n)], [stranger]).ok);
ok("cannot withdraw more than balance", !send([C.withdrawSolIx(owner.publicKey, vault, 100n * BigInt(LAMPORTS_PER_SOL))], [owner]).ok);

const mint = Keypair.generate();
const rent = svm.minimumBalanceForRentExemption(BigInt(MINT_SIZE));
const ownerAta = C.ata(owner.publicKey, mint.publicKey);
r = send([
  SystemProgram.createAccount({ fromPubkey: owner.publicKey, newAccountPubkey: mint.publicKey, lamports: Number(rent), space: MINT_SIZE, programId: C.TOKEN_PROGRAM_ID }),
  createInitializeMint2Instruction(mint.publicKey, 6, owner.publicKey, null),
  createAssociatedTokenAccountIdempotentInstruction(owner.publicKey, ownerAta, owner.publicKey, mint.publicKey),
  createMintToInstruction(mint.publicKey, ownerAta, owner.publicKey, 1_000_000_000n),
], [owner, mint]);
ok("mint test USDC", r.ok, r.err);
r = send([C.depositTokenIx(owner.publicKey, vault, mint.publicKey, 1_000_000_000n)], [owner]);
ok("deposit 1000 tokens", r.ok, r.err);
r = send([C.withdrawTokenIx(owner.publicKey, vault, mint.publicKey, 100_000_000n)], [owner]);
ok("owner withdraws 100 tokens", r.ok, r.err);
ok("vault token balance 900", tokenAmt(C.ata(vault, mint.publicKey)) === 900_000_000n);

console.log("timeline");
ok("claim blocked while active", !send([C.claimSolIx(a.publicKey, vault, 0)], [a]).ok);
warp(170 * DAY);
r = send([C.checkInIx(owner.publicKey, vault)], [owner]);
ok("check-in at day 170", r.ok, r.err);
warp(185 * DAY); // inactivity passed → grace
ok("claim blocked during grace", !send([C.claimSolIx(a.publicKey, vault, 0)], [a]).ok);
r = send([C.checkInIx(owner.publicKey, vault)], [owner]);
ok("owner can still reset during grace", r.ok, r.err);
ok("stranger cannot check in", !send([C.checkInIx(stranger.publicKey, vault)], [stranger]).ok);
warp(210 * DAY + 1); // inactivity + grace over
ok("owner cannot check in after grace", !send([C.checkInIx(owner.publicKey, vault)], [owner]).ok);
ok("owner cannot withdraw after grace", !send([C.withdrawSolIx(owner.publicKey, vault, 1n)], [owner]).ok);
ok("owner cannot change policy after grace", !send([C.updatePolicyIx(owner.publicKey, vault, policy)], [owner]).ok);
ok("owner cannot close after grace", !send([C.closeVaultIx(owner.publicKey, vault)], [owner]).ok);

console.log("claims");
const vaultRent = svm.minimumBalanceForRentExemption(BigInt(svm.getAccount(vault)!.data.length));
const pool = bal(vault) - vaultRent;
ok("wrong signer for index", !send([C.claimSolIx(b.publicKey, vault, 0)], [b]).ok);
ok("stranger cannot claim", !send([C.claimSolIx(stranger.publicKey, vault, 0)], [stranger]).ok);
const bBefore = bal(b.publicKey);
r = send([C.claimSolIx(b.publicKey, vault, 1)], [b]);
ok("B claims SOL first", r.ok, r.err);
const got = bal(b.publicKey) - bBefore + 5000n;
ok("B got 35%", got === (pool * 3500n) / 10000n, `${got} vs ${(pool * 3500n) / 10000n}`);
ok("B cannot claim twice", !send([C.claimSolIx(b.publicKey, vault, 1)], [b]).ok);
const aBefore = bal(a.publicKey);
r = send([C.claimSolIx(a.publicKey, vault, 0)], [a]);
ok("A claims SOL", r.ok, r.err);
ok("A got 40% of snapshot (order-independent)", bal(a.publicKey) - aBefore + 5000n === (pool * 4000n) / 10000n);
r = send([C.claimSolIx(c.publicKey, vault, 2)], [c]);
ok("C claims SOL", r.ok, r.err);
ok("vault keeps rent, dust < 3 lamports", bal(vault) - vaultRent < 3n);

r = send([C.claimTokenIx(c.publicKey, vault, mint.publicKey, 2)], [c]);
ok("C claims tokens", r.ok, r.err);
ok("C got 25% of 900", tokenAmt(C.ata(c.publicKey, mint.publicKey)) === 225_000_000n);
r = send([C.claimTokenIx(a.publicKey, vault, mint.publicKey, 0)], [a]);
ok("A claims tokens", r.ok, r.err);
ok("A got 40% of 900", tokenAmt(C.ata(a.publicKey, mint.publicKey)) === 360_000_000n);
ok("A cannot claim tokens twice", !send([C.claimTokenIx(a.publicKey, vault, mint.publicKey, 0)], [a]).ok);
r = send([C.claimTokenIx(b.publicKey, vault, mint.publicKey, 1)], [b]);
ok("B claims tokens", r.ok, r.err);
ok("vault tokens fully distributed", tokenAmt(C.ata(vault, mint.publicKey)) === 0n);
const fin = vaultOf(vault);
ok("all SOL claims recorded", fin.solClaimedMask === 0b111);

console.log("update & close");
const seed2 = 2n;
const v2 = C.vaultPda(owner.publicKey, seed2);
send([C.createVaultIx(owner.publicKey, seed2, policy)], [owner]);
r = send([C.updatePolicyIx(owner.publicKey, v2, { ...policy, inactivitySecs: 30 * DAY, beneficiaries: [{ wallet: a.publicKey, bps: 10000 }] })], [owner]);
ok("update policy", r.ok, r.err);
ok("policy updated", vaultOf(v2).beneficiaries.length === 1 && vaultOf(v2).inactivitySecs === 30 * DAY);
send([C.depositSolIx(owner.publicKey, v2, 2n * BigInt(LAMPORTS_PER_SOL))], [owner]);
const oBefore = bal(owner.publicKey);
r = send([C.closeVaultIx(owner.publicKey, v2)], [owner]);
ok("close vault", r.ok, r.err);
ok("owner gets SOL + rent back", bal(owner.publicKey) - oBefore > 2n * BigInt(LAMPORTS_PER_SOL) - 10000n);
ok("vault account gone", !svm.getAccount(v2) || svm.getAccount(v2)!.lamports === 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
