import type { Metadata } from "next";
import Link from "next/link";
import { SiteShell } from "@/components/ui/SiteShell";

export const metadata: Metadata = { title: "Documentation — INHERIT" };

export default function Docs() {
  return (
    <SiteShell eyebrow="Documentation" title={<>How the protocol <em>keeps time.</em></>}>
      <nav className="toc">
        <a href="#lifecycle">Lifecycle</a>
        <a href="#states">States</a>
        <a href="#accounts">Accounts</a>
        <a href="#instructions">Instructions</a>
        <a href="#letters">Letters</a>
        <a href="#roadmap">Roadmap</a>
      </nav>
      <section className="doc-sec" id="lifecycle">
        <h2>Lifecycle</h2>
        <ol>
          <li>The owner creates a vault: recipients, shares that total 100%, an inactivity period and a grace period.</li>
          <li>The owner deposits SOL, USDC or compatible SPL tokens.</li>
          <li>The owner confirms presence with a signed wallet transaction. Each confirmation sets <code>last_check_in</code> to the on-chain time.</li>
          <li>If <code>now ≥ last_check_in + inactivity</code>, the grace period begins. The owner can still check in.</li>
          <li>If <code>now ≥ last_check_in + inactivity + grace</code>, check-ins close and each beneficiary can claim their share.</li>
        </ol>
      </section>
      <section className="doc-sec" id="states">
        <h2>States</h2>
        <dl className="policy">
          <div><dt>ACTIVE</dt><dd>Within the inactivity period.</dd></div>
          <div><dt>CHECK-IN DUE</dt><dd>The last 10% of the inactivity period, at most 7 days. Shown in the app only; the program treats it as active.</dd></div>
          <div><dt>GRACE PERIOD</dt><dd>The inactivity period has passed. The owner can still reset.</dd></div>
          <div><dt>CLAIMABLE</dt><dd>Grace has ended. Beneficiaries may claim. This says nothing about why no check-in happened.</dd></div>
          <div><dt>DISTRIBUTED</dt><dd>Every share has been claimed.</dd></div>
          <div><dt>PAUSED</dt><dd>Not supported. Pausing would require trusted guardians, which are planned and not part of the first program.</dd></div>
        </dl>
      </section>
      <section className="doc-sec" id="accounts">
        <h2>Accounts</h2>
        <pre className="mono">{`Vault        PDA ["vault", owner, seed]
  owner             Pubkey
  last_check_in     i64   (unix seconds, from Clock)
  inactivity_secs   i64
  grace_secs        i64
  beneficiaries     [{ wallet: Pubkey, bps: u16, claimed: bool }]  // Σ bps = 10_000
  letters_hash      [u8; 32]   // commitment to off-chain ciphertexts

VaultTokens  ATA owned by the Vault PDA, one per mint`}</pre>
      </section>
      <section className="doc-sec" id="instructions">
        <h2>Instructions</h2>
        <dl className="policy">
          <div><dt>create_vault</dt><dd>Owner signs. Validates shares total 10,000 bps.</dd></div>
          <div><dt>deposit</dt><dd>Owner signs. SOL or any SPL mint.</dd></div>
          <div><dt>check_in</dt><dd>Owner signs. Allowed until grace ends.</dd></div>
          <div><dt>update_policy / withdraw</dt><dd>Owner signs. Same window as check_in.</dd></div>
          <div><dt>claim</dt><dd>Beneficiary signs. Allowed once grace has ended; pays that beneficiary&rsquo;s share of each balance.</dd></div>
        </dl>
        <p>Devnet program: <code>FL2zCJfao9QuCxXutgbgyJAdT3FgrUvHN3EsBe4rKHk7</code>. Source and tests: <a href="https://github.com/Punisher0097/Inherit">github.com/Punisher0097/Inherit</a>. Additional instruction: <code>close_vault</code> (owner, same window; withdraw tokens first). Claims are pro-rata against a snapshot taken at the first claim of each asset, so claim order never changes a share.</p>
      </section>
      <section className="doc-sec" id="letters">
        <h2>Letters</h2>
        <p>Letters are encrypted in the browser (PBKDF2-SHA256, 310,000 iterations → AES-256-GCM). Only ciphertext is stored; the passphrase never leaves the device. Optional post-quantum key wrapping with ML-KEM through a reviewed library is planned.</p>
      </section>
      <section className="doc-sec" id="roadmap">
        <h2>Planned</h2>
        <ul>
          <li>Time-locked gifts and custom release schedules.</li>
          <li>Trusted guardians and emergency recovery.</li>
          <li>Public verification page for any vault&rsquo;s rules.</li>
          <li>Check-in reminders by email or push. These are notifications only, never custody.</li>
        </ul>
        <p><Link href="/app/create">Try the simulation →</Link></p>
      </section>
    </SiteShell>
  );
}
