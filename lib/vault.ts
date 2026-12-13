// Vault state machine. Mirrors the rules the on-chain program enforces
// (see lib/program.ts). In this build every vault is a local SIMULATION:
// nothing here moves funds or touches mainnet.

export type VaultState =
  | "ACTIVE"
  | "CHECK_IN_DUE"
  | "GRACE_PERIOD"
  | "CLAIMABLE"
  | "DISTRIBUTED";

export const STATE_LABEL: Record<VaultState, string> = {
  ACTIVE: "Active",
  CHECK_IN_DUE: "Check-in due",
  GRACE_PERIOD: "Grace period",
  CLAIMABLE: "Claimable",
  DISTRIBUTED: "Distributed",
};

export const STATE_NOTE: Record<VaultState, string> = {
  ACTIVE: "The owner has confirmed presence within the inactivity period.",
  CHECK_IN_DUE: "The inactivity period ends soon. One signed confirmation resets it.",
  GRACE_PERIOD: "The inactivity period has passed. The owner can still reset the vault until the grace period ends.",
  CLAIMABLE: "No check-in was completed within the inactivity and grace periods. Beneficiaries may claim their allocation. This says nothing about why the owner did not check in.",
  DISTRIBUTED: "Every beneficiary allocation has been claimed.",
};

export const DAY = 86_400_000;

export type AssetSymbol = "SOL" | "USDC" | "SPL";
export interface Asset { symbol: AssetSymbol; mint?: string; amount: number }
export interface Beneficiary { id: string; label: string; address: string; pct: number; claimed?: boolean }
export interface Letter { id: string; to: string; title: string; cipher: string; iv: string; salt: string; createdAt: number }
export interface VaultEvent { at: number; kind: string; text: string; signature?: string }

export interface Vault {
  id: string;
  name: string;
  createdAt: number;
  lastCheckIn: number;
  inactivityDays: number;
  graceDays: number;
  assets: Asset[];
  beneficiaries: Beneficiary[];
  letters: Letter[];
  events: VaultEvent[];
  owner?: string;
  /** Simulated clock offset so visitors can step through the states. */
  clockOffset: number;
  simulation: true;
}

export function now(v?: Vault) {
  return Date.now() + (v?.clockOffset ?? 0);
}

export function dueWindowMs(v: Vault) {
  return Math.min(7 * DAY, v.inactivityDays * DAY * 0.1);
}

export function vaultState(v: Vault, t = now(v)): VaultState {
  if (v.beneficiaries.length && v.beneficiaries.every((b) => b.claimed)) return "DISTRIBUTED";
  const elapsed = t - v.lastCheckIn;
  const inactivity = v.inactivityDays * DAY;
  if (elapsed < inactivity - dueWindowMs(v)) return "ACTIVE";
  if (elapsed < inactivity) return "CHECK_IN_DUE";
  if (elapsed < inactivity + v.graceDays * DAY) return "GRACE_PERIOD";
  return "CLAIMABLE";
}

/** The owner may reset until the grace period ends. */
export function canCheckIn(v: Vault) {
  const s = vaultState(v);
  return s === "ACTIVE" || s === "CHECK_IN_DUE" || s === "GRACE_PERIOD";
}

export function deadlines(v: Vault) {
  const inactivityEnds = v.lastCheckIn + v.inactivityDays * DAY;
  const graceEnds = inactivityEnds + v.graceDays * DAY;
  return { inactivityEnds, graceEnds };
}

export function remaining(v: Vault) {
  const { inactivityEnds, graceEnds } = deadlines(v);
  const t = now(v);
  return { toInactivity: inactivityEnds - t, toGrace: graceEnds - t };
}

/** Fraction of the inactivity period that has passed, 0..1. */
export function sandFraction(v: Vault) {
  return Math.min(1, Math.max(0, (now(v) - v.lastCheckIn) / (v.inactivityDays * DAY)));
}

export function split(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 };
}

export const PRICE_HINT: Record<AssetSymbol, string> = { SOL: "SOL", USDC: "USDC", SPL: "SPL" };

export function uid() {
  return Math.random().toString(36).slice(2, 10);
}

export function totalPct(b: Beneficiary[]) {
  return Math.round(b.reduce((a, x) => a + x.pct, 0) * 100) / 100;
}

// ─── Local persistence (simulation only) ───────────────────────────────

const KEY = "inherit.vaults.v1";

function example(): Vault {
  const t = Date.now();
  return {
    id: "example",
    name: "Example vault",
    createdAt: t - 40 * DAY,
    lastCheckIn: t - 12 * DAY,
    inactivityDays: 180,
    graceDays: 30,
    assets: [
      { symbol: "SOL", amount: 42.5 },
      { symbol: "USDC", amount: 18000 },
    ],
    beneficiaries: [
      { id: "b1", label: "Beneficiary A", address: "Example — no real address", pct: 40 },
      { id: "b2", label: "Beneficiary B", address: "Example — no real address", pct: 35 },
      { id: "b3", label: "Beneficiary C", address: "Example — no real address", pct: 25 },
    ],
    letters: [],
    events: [
      { at: t - 40 * DAY, kind: "create", text: "Vault created (simulation)" },
      { at: t - 12 * DAY, kind: "checkin", text: "Presence confirmed (simulation)" },
    ],
    clockOffset: 0,
    simulation: true,
  };
}

export function loadVaults(): Vault[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as Vault[];
  } catch {}
  const seeded = [example()];
  saveVaults(seeded);
  return seeded;
}

export function saveVaults(v: Vault[]) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(v));
    window.dispatchEvent(new Event("inherit:vaults"));
  } catch {}
}

export function updateVault(id: string, fn: (v: Vault) => Vault) {
  const all = loadVaults().map((v) => (v.id === id ? fn(v) : v));
  saveVaults(all);
}

export function resetDemo() {
  saveVaults([example()]);
}
