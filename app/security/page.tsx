import type { Metadata } from "next";
import { SiteShell } from "@/components/ui/SiteShell";

export const metadata: Metadata = { title: "Security — INHERIT" };

export default function Security() {
  return (
    <SiteShell eyebrow="Security" title={<>Trust is <em>a design constraint.</em></>}>
      <section className="doc-sec">
        <h2>Current status</h2>
        <p>
          INHERIT is pre-release. The on-chain program is <b>not deployed</b> and has <b>not been audited</b>. Everything in the app today is a local simulation that runs in your browser. It sends no transactions and holds no funds. We will publish the program address, source and every review report here before any real vault can be created.
        </p>
      </section>
      <section className="doc-sec">
        <h2>Custody</h2>
        <ul>
          <li>Assets will sit in accounts controlled by the INHERIT program (program-derived addresses), never in a company wallet.</li>
          <li>No server can move funds. Inheritance is not driven by a database timer.</li>
          <li>Every enforceable deadline uses the Solana on-chain clock.</li>
          <li>Only the owner can withdraw, change the policy or check in, and only until the grace period ends.</li>
          <li>Only a listed beneficiary can claim, only their own share and only once claims are open.</li>
        </ul>
      </section>
      <section className="doc-sec">
        <h2>What INHERIT does not do</h2>
        <ul>
          <li>It does not detect death. It detects that a configured check-in did not happen in time.</li>
          <li>It never asks for a seed phrase or private key. Anyone who does is not us.</li>
          <li>It does not make the Solana network post-quantum secure. Optional post-quantum protection is planned for encrypted letters only, using a reviewed library.</li>
          <li>It does not use cryptography we invented. Letters use AES-256-GCM with PBKDF2 key derivation from your browser&rsquo;s WebCrypto.</li>
        </ul>
      </section>
      <section className="doc-sec">
        <h2>Risks to understand</h2>
        <ul>
          <li>If you lose access to your wallet, you cannot check in. The vault will become claimable after the inactivity and grace periods.</li>
          <li>If a beneficiary loses access to their wallet, their share cannot be claimed by anyone else unless recovery is configured.</li>
          <li>Smart contracts can contain bugs, even after review.</li>
        </ul>
      </section>
      <section className="doc-sec">
        <h2>Report a vulnerability</h2>
        <p>A responsible-disclosure contact will be published together with the program. Until then, please do not send real assets to any address claiming to be INHERIT.</p>
      </section>
    </SiteShell>
  );
}
