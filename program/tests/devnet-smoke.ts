import { Connection, Keypair, LAMPORTS_PER_SOL, sendAndConfirmTransaction, SystemProgram, Transaction, TransactionInstruction } from "@solana/web3.js";
import { MINT_SIZE, createInitializeMint2Instruction, createAssociatedTokenAccountIdempotentInstruction, createMintToInstruction, getAccount } from "@solana/spl-token";
import { readFileSync } from "fs";
import * as C from "../../inherit/lib/inheritClient";

const conn = new Connection("https://api.devnet.solana.com", "confirmed");
const owner = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(`${__dirname}/../keys/deployer.json`, "utf8"))));
const a = Keypair.generate(), b = Keypair.generate();
let pass = 0, fail = 0;
const ok = (n: string, c: boolean, e = "") => (c ? (pass++, console.log("  ✓", n)) : (fail++, console.log("  ✗", n, e)));
async function send(ixs: TransactionInstruction[], signers: Keypair[]) {
  try { const s = await sendAndConfirmTransaction(conn, new Transaction().add(...ixs), signers, { commitment: "confirmed" }); return { ok: true, s, e: "" }; }
  catch (e: any) { return { ok: false, s: "", e: String(e.message).slice(0, 300) }; }
}
(async () => {
  const seed = BigInt(Date.now());
  const vault = C.vaultPda(owner.publicKey, seed);
  const pol = { inactivitySecs: 86400, graceSecs: 86400, beneficiaries: [{ wallet: a.publicKey, bps: 6000 }, { wallet: b.publicKey, bps: 4000 }] };
  let r = await send([C.createVaultIx(owner.publicKey, seed, pol), C.depositSolIx(owner.publicKey, vault, BigInt(0.1 * LAMPORTS_PER_SOL))], [owner]);
  ok("create + deposit 0.1 SOL", r.ok, r.e); console.log("    vault", vault.toBase58(), r.s);
  const v = C.decodeVault(vault, (await conn.getAccountInfo(vault))!.data);
  ok("decoded policy", v.beneficiaries.length === 2 && v.owner.equals(owner.publicKey));
  const mint = Keypair.generate(); const oa = C.ata(owner.publicKey, mint.publicKey);
  r = await send([
    SystemProgram.createAccount({ fromPubkey: owner.publicKey, newAccountPubkey: mint.publicKey, lamports: await conn.getMinimumBalanceForRentExemption(MINT_SIZE), space: MINT_SIZE, programId: C.TOKEN_PROGRAM_ID }),
    createInitializeMint2Instruction(mint.publicKey, 6, owner.publicKey, null),
    createAssociatedTokenAccountIdempotentInstruction(owner.publicKey, oa, owner.publicKey, mint.publicKey),
    createMintToInstruction(mint.publicKey, oa, owner.publicKey, 1_000_000n),
    C.depositTokenIx(owner.publicKey, vault, mint.publicKey, 1_000_000n),
  ], [owner, mint]);
  ok("mint + deposit test token", r.ok, r.e);
  r = await send([C.checkInIx(owner.publicKey, vault)], [owner]); ok("check-in", r.ok, r.e);
  r = await send([C.withdrawTokenIx(owner.publicKey, vault, mint.publicKey, 1_000_000n), C.withdrawSolIx(owner.publicKey, vault, BigInt(0.05 * LAMPORTS_PER_SOL))], [owner]); ok("withdraw token + 0.05 SOL", r.ok, r.e);
  r = await send([C.updatePolicyIx(owner.publicKey, vault, { ...pol, inactivitySecs: 2 * 86400 })], [owner]); ok("update policy", r.ok, r.e);
  await conn.requestAirdrop(a.publicKey, 0).catch(() => {});
  const fund = await send([SystemProgram.transfer({ fromPubkey: owner.publicKey, toPubkey: a.publicKey, lamports: 0.01 * LAMPORTS_PER_SOL })], [owner]);
  r = await send([C.claimSolIx(a.publicKey, vault, 0)], [a]); ok("claim rejected while active", fund.ok && !r.ok && /NotClaimable|0x1779|6009/.test(r.e), r.e);
  r = await send([C.closeVaultIx(owner.publicKey, vault)], [owner]); ok("close vault", r.ok, r.e);
  ok("vault gone", !(await conn.getAccountInfo(vault)));
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
