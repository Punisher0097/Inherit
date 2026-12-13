// Solana program integration layer.
//
// Custody model (production): funds live in program-derived vault accounts
// controlled by an independently reviewed on-chain program — never in a
// server wallet or a database timer. All enforceable timing uses the
// on-chain Clock sysvar (unix_timestamp).
//
// Accounts (planned):
//   Vault       PDA ["vault", owner, vault_seed]
//               owner, last_check_in, inactivity_secs, grace_secs,
//               beneficiaries[{ wallet, bps, claimed }], guardians[], status
//   VaultTokens ATA owned by the Vault PDA for each SPL mint (USDC, …)
//   Letter      off-chain ciphertext; only a hash is committed on-chain
//
// Instructions (planned):
//   create_vault(policy)        owner signs; policy is immutable except via update_policy
//   deposit(mint, amount)       owner signs
//   check_in()                  owner signs; allowed while now < last_check_in + inactivity + grace
//   update_policy(policy)       owner signs; same window as check_in
//   withdraw(mint, amount)      owner signs; same window as check_in
//   claim(beneficiary)          beneficiary signs; allowed once now >= last_check_in + inactivity + grace
//
// Until the program is deployed and reviewed, PROGRAM_ID is null and every
// builder below refuses to produce a transaction. The app runs as a
// clearly labelled local simulation instead. We never simulate success of a
// mainnet transaction.

import type { Vault } from "./vault";

export const PROGRAM_ID: string | null = "FL2zCJfao9QuCxXutgbgyJAdT3FgrUvHN3EsBe4rKHk7"; // devnet
export const CLUSTER = "devnet" as const;

export class ProgramNotDeployed extends Error {
  constructor() {
    super("The INHERIT program is not deployed yet. This vault exists only as a local simulation.");
  }
}

export function isLive() {
  return PROGRAM_ID !== null;
}

export function prepareCreateVault(_v: Vault): never {
  throw new ProgramNotDeployed();
}
export function prepareCheckIn(_v: Vault): never {
  throw new ProgramNotDeployed();
}
export function prepareClaim(_v: Vault, _beneficiary: string): never {
  throw new ProgramNotDeployed();
}

/** Message the owner signs (off-chain) for a simulated presence confirmation. */
export function presenceMessage(v: Vault, at: number) {
  return [
    "INHERIT — presence confirmation",
    "SIMULATION · no transaction · no funds move",
    `Vault: ${v.name} (${v.id})`,
    `Time: ${new Date(at).toISOString()}`,
  ].join("\n");
}

export function isValidAddress(a: string) {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a.trim());
}
