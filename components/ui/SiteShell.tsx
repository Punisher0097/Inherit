import Link from "next/link";
import { Wordmark } from "./Wordmark";

export function SiteShell({ children, eyebrow, title }: { children: React.ReactNode; eyebrow: string; title: React.ReactNode }) {
  return (
    <div className="site">
      <header className="site-top">
        <Link href="/" aria-label="INHERIT home"><Wordmark /></Link>
        <nav>
          <Link href="/#protocol">Protocol</Link>
          <Link href="/app/vaults">Vaults</Link>
          <Link href="/security">Security</Link>
          <Link href="/docs">Documentation</Link>
        </nav>
        <Link href="/app" className="topnav-cta">Open App <span aria-hidden>↗</span></Link>
      </header>
      <article className="doc">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="display">{title}</h1>
        {children}
      </article>
      <footer className="app-foot">
        <Link href="/">Home</Link>
        <Link href="/app">App</Link>
        <span>Pre-release · live on Solana devnet · not audited.</span>
      </footer>
    </div>
  );
}
