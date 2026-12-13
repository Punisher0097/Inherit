"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Wordmark } from "@/components/ui/Wordmark";
import { WalletButton } from "./WalletButton";
import { Providers } from "./Providers";

const NAV = [
  { href: "/app", label: "Overview" },
  { href: "/app/vaults", label: "Vaults" },
  { href: "/app/beneficiaries", label: "Beneficiaries" },
  { href: "/app/letters", label: "Letters" },
  { href: "/app/activity", label: "Activity" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const active = (h: string) => (h === "/app" ? path === "/app" : path.startsWith(h) || (h === "/app/vaults" && path.startsWith("/app/vault/")));
  return (
    <Providers>
      <div className="app">
        <div className="sim-bar mono">
          <span>Devnet</span> On-chain vaults run on Solana devnet with test tokens. Simulated vaults stay in this browser. Mainnet opens only after an independent audit.
        </div>
        <header className="app-top">
          <Link href="/" aria-label="INHERIT home"><Wordmark /></Link>
          <nav className="app-nav" aria-label="App">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className={active(n.href) ? "on" : ""} aria-current={active(n.href) ? "page" : undefined}>
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="app-top-r">
            <Link href="/app/create" className="btn-ghost new-vault">New vault</Link>
            <WalletButton />
          </div>
        </header>
        <main className="app-main">{children}</main>
        <footer className="app-foot">
          <Link href="/security">Security</Link>
          <Link href="/docs">Documentation</Link>
          <span>INHERIT acts on missed check-ins only. It cannot know why a check-in was missed.</span>
        </footer>
      </div>
    </Providers>
  );
}
