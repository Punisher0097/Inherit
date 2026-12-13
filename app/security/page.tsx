import type { Metadata } from "next";
import { SiteShell } from "@/components/ui/SiteShell";

export const metadata: Metadata = { title: "Security — INHERIT" };

export default function Security() {
  return (
    <SiteShell eyebrow="Security" title={<>Trust is <em>a design constraint.</em></>}>
      <section className="doc-sec">
        <h2>Current status</h2>
        <p>
          INHERIT is pre-release. The program is deployed on <b>Solana devnet</b> only, at <code>FL2zCJfao9QuCxXutgbgyJAdT3FgrUvHN3EsBe4rKHk7</code>, and has <b>not been audited</b>. Devnet uses test tokens with no value. The source is public at <a href="https://github.com/Punisher0097/Inherit">github.com/Punisher0097/Inherit</a>. Mainnet stays closed until an independent review is complete; every report will be published here.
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
