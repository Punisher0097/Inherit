# INHERIT

Programmable inheritance vaults on Solana. An owner deposits SOL or SPL tokens, names beneficiaries and shares, and confirms presence with a signed check-in. If no check-in happens within the inactivity period plus a grace period, beneficiaries can claim their shares. The protocol only knows whether a check-in happened — it does not detect death.

- `app/`, `components/`, `lib/` — Next.js site and app (Three.js hourglass, vault UI, Wallet Standard).
- `program/` — Anchor program (`programs/inherit`) and LiteSVM end-to-end tests (`tests/`).

**Status:** pre-release, not audited. Deployed on devnet only: `FL2zCJfao9QuCxXutgbgyJAdT3FgrUvHN3EsBe4rKHk7`. Do not use with real funds.

```bash
npm install && npm run dev                       # web
cd program/programs/inherit && cargo build-sbf --arch v0
cd ../../tests && npm install && npx tsx inherit.test.ts
```
