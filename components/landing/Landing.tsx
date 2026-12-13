"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { stage } from "./stage";
import { Wordmark } from "@/components/ui/Wordmark";
import { UtcClock } from "@/components/ui/UtcClock";
import { StaticHourglass } from "@/components/ui/StaticHourglass";
import { DAY, split } from "@/lib/vault";

const LandingScene = dynamic(() => import("./LandingScene"), { ssr: false });

function hasWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

const NAMES = ["Beneficiary A", "Beneficiary B", "Beneficiary C"];

export default function Landing() {
  const [gl, setGl] = useState<boolean | null>(null);
  const [phase, setPhase] = useState(0); // 0 dark · 1 headline · 2 rest
  const [chapter, setChapter] = useState(1);
  const [alloc, setAlloc] = useState<[number, number, number]>([40, 35, 25]);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [tick, setTick] = useState(0);
  const [flipping, setFlipping] = useState(false);
  const main = useRef<HTMLDivElement>(null);

  // ── setup: device, reduced motion, opening sequence ─────────────────
  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    gsap.ticker.lagSmoothing(0);
    stage.mobile = window.matchMedia("(max-width: 760px)").matches;
    stage.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setGl(hasWebGL());

    const seen = sessionStorage.getItem("inherit.intro") === "1";
    const quick = seen || stage.reduced;
    sessionStorage.setItem("inherit.intro", "1");
    stage.ctl.flow = 0;
    const tl = gsap.timeline();
    if (quick) {
      tl.to(stage.reveal, { current: 1, duration: stage.reduced ? 0.01 : 0.7, ease: "power2.out" });
      tl.call(() => setPhase(2), [], 0.05);
      tl.call(() => { stage.ctl.flow = 1; }, [], 0.3);
    } else {
      stage.reveal.current = 0;
      tl.to(stage.reveal, { current: 1, duration: 2.0, ease: "power1.inOut" }, 0);
      tl.call(() => setPhase(1), [], 1.2);
      tl.call(() => setPhase(2), [], 1.6);
      tl.call(() => { stage.ctl.flow = 1; }, [], 2.0);
    }
    setDeadline(Date.now() + 180 * DAY - 1000);
    return () => {
      tl.kill();
    };
  }, []);

  // ── scroll → chapter progress ───────────────────────────────────────
  useEffect(() => {
    if (!main.current) return;
    const st = ScrollTrigger.create({
      trigger: main.current,
      start: "top top",
      end: "bottom bottom",
      onUpdate: (self) => {
        const p = self.progress * 4;
        stage.progress = p;
        stage.ctl.split = p > 1.55 && p < 2.6 ? 1 : 0;
        stage.ctl.print = p > 3.55 ? 1 : 0;
        setChapter(Math.min(5, Math.round(p) + 1));
        document.documentElement.style.setProperty("--nav-shade", p > 0.35 ? "1" : "0");
      },
    });
    const items = gsap.utils.toArray<HTMLElement>(".reveal");
    const triggers = items.map((el) =>
      ScrollTrigger.create({ trigger: el, start: "top 82%", onEnter: () => el.classList.add("in"), onLeaveBack: () => el.classList.remove("in") }),
    );
    return () => {
      st.kill();
      triggers.forEach((t) => t.kill());
    };
  }, [gl]);

  // pointer → restrained parallax
  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      stage.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      stage.pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, []);

  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const setShare = useCallback((i: number, v: number) => {
    setAlloc((prev) => {
      const next = [...prev] as [number, number, number];
      v = Math.max(5, Math.min(90, Math.round(v)));
      const others = [0, 1, 2].filter((j) => j !== i);
      const rest = 100 - v;
      const sum = others.reduce((a, j) => a + prev[j], 0) || 1;
      let a = Math.max(5, Math.round((prev[others[0]] / sum) * rest));
      let b = rest - a;
      if (b < 5) ((b = 5), (a = rest - 5));
      next[i] = v;
      next[others[0]] = a;
      next[others[1]] = b;
      stage.ctl.alloc = [next[0] / 100, next[1] / 100, next[2] / 100];
      return next;
    });
  }, []);

  const confirm = () => {
    if (stage.ctl.busy || flipping) return;
    setFlipping(true);
    stage.ctl.onFlipped = () => {
      setFlipping(false);
      setDeadline(Date.now() + 180 * DAY - 1000);
    };
    if (!gl) {
      setTimeout(() => stage.ctl.onFlipped?.(), 600);
    }
    stage.ctl.flips += 1;
  };

  const left = deadline ? split(deadline - Date.now()) : { d: 179, h: 23, m: 59, s: 59 };
  void tick;
  const pad = (n: number) => String(n).padStart(2, "0");

  return (
    <div className={`landing phase-${phase}`}>
      <div className="stage" aria-hidden>
        {gl === true && <LandingScene />}
        {gl === false && <StaticHourglass />}
        <div className="vignette" />
        <div className="grain-overlay" />
      </div>

      <header className="topnav">
        <Link href="/" className="topnav-mark" aria-label="INHERIT home">
          <Wordmark />
        </Link>
        <nav className="topnav-links" aria-label="Primary">
          <a href="#protocol">Protocol</a>
          <Link href="/app/vaults">Vaults</Link>
          <Link href="/security">Security</Link>
          <Link href="/docs">Documentation</Link>
        </nav>
        <Link href="/app" className="topnav-cta">
          Open App <span aria-hidden>↗</span>
        </Link>
      </header>

      <main ref={main} className="chapters">
        {/* 01 — TIME */}
        <section className="chapter ch1" id="time">
          <div className="col">
            <p className="eyebrow intro-a">01 / Digital inheritance protocol</p>
            <h1 className="display hero-title">
              <span className="mask"><span className="line">What remains</span></span>
              <span className="mask"><span className="line it">after you?</span></span>
            </h1>
            <p className="lede intro-b">
              Create a programmable inheritance for your digital assets. Decide who receives them, when they become available and how your legacy continues.
            </p>
            <div className="actions intro-b">
              <Link href="/app/create" className="btn-primary">
                Create your vault <span aria-hidden>↗</span>
              </Link>
              <a href="#protocol" className="btn-text">
                Explore the protocol
              </a>
            </div>
          </div>
          <div className="hero-foot intro-b">
            <UtcClock />
            <div className="scrollcue">
              <span>Scroll to explore</span>
              <span className="mono">
                {pad(chapter)} — 05
              </span>
            </div>
          </div>
        </section>

        {/* 02 — THE VAULT */}
        <section className="chapter ch2" id="protocol">
          <div className="col">
            <p className="eyebrow reveal">02 / The vault</p>
            <h2 className="display reveal">
              Everything you&rsquo;ve built.
              <br />
              <em>In one place.</em>
            </h2>
            <p className="lede reveal">
              A vault is an account controlled by the INHERIT program, not by us. You deposit SOL, USDC or compatible SPL tokens and write the rules once: who receives what, and after how long without a check-in.
            </p>
            <dl className="spec reveal">
              <div><dt>Custody</dt><dd>Program-controlled account</dd></div>
              <div><dt>Assets</dt><dd>SOL · USDC · SPL tokens</dd></div>
              <div><dt>Changes</dt><dd>Owner only, while active</dd></div>
              <div><dt>Timing</dt><dd>On-chain clock</dd></div>
            </dl>
          </div>
        </section>

        {/* 03 — BENEFICIARIES */}
        <section className="chapter ch3" id="beneficiaries">
          <div className="col">
            <p className="eyebrow reveal">03 / Beneficiaries</p>
            <h2 className="display reveal">
              You decide
              <br />
              <em>what goes where.</em>
            </h2>
            <p className="lede reveal">Each stream is one allocation. Move a share and the others rebalance so the total always stays at 100%.</p>
            <div className="alloc reveal" role="group" aria-label="Example allocation">
              {alloc.map((v, i) => (
                <label key={i} className="alloc-row">
                  <span className="alloc-name">{NAMES[i]}</span>
                  <input type="range" min={5} max={90} value={v} onChange={(e) => setShare(i, +e.target.value)} aria-label={`${NAMES[i]} share`} />
                  <span className="alloc-pct mono">{v}%</span>
                </label>
              ))}
              <div className="alloc-total mono">
                <span>Total</span>
                <span>{alloc[0] + alloc[1] + alloc[2]}%</span>
              </div>
            </div>
          </div>
        </section>

        {/* 04 — PROOF OF LIFE */}
        <section className="chapter ch4" id="presence">
          <div className="col">
            <p className="eyebrow reveal">04 / Proof of life</p>
            <h2 className="display reveal">
              One signature
              <br />
              <em>turns the glass.</em>
            </h2>
            <p className="lede reveal">
              Confirm your presence with a signed wallet action and the countdown starts again. Miss it, and a grace period begins. INHERIT only knows whether a check-in happened — nothing more.
            </p>
            <div className="countdown reveal" aria-live="polite">
              <span className="sim-tag">Simulation · example vault</span>
              <div className="count">
                <div><b>{left.d}</b><small>Days</small></div>
                <div><b>{pad(left.h)}</b><small>Hours</small></div>
                <div><b>{pad(left.m)}</b><small>Minutes</small></div>
                <div className="sec"><b>{pad(left.s)}</b><small>Seconds</small></div>
              </div>
              <button className="btn-primary" onClick={confirm} disabled={flipping}>
                {flipping ? "Turning…" : "Confirm presence"}
              </button>
            </div>
          </div>
        </section>

        {/* 05 — LEGACY */}
        <section className="chapter ch5" id="legacy">
          <div className="col">
            <p className="eyebrow reveal">05 / Legacy</p>
            <h2 className="display reveal">
              Your legacy.
              <br />
              <em>On your terms.</em>
            </h2>
            <div className="actions reveal">
              <Link href="/app/create" className="btn-primary">
                Create your vault <span aria-hidden>↗</span>
              </Link>
              <Link href="/docs" className="btn-text">
                Read the documentation
              </Link>
            </div>
          </div>
          <div className="legacy-mark reveal" aria-hidden>
            <Wordmark />
          </div>
          <footer className="foot">
            <span>INHERIT</span>
            <span>Live on Solana devnet with test tokens. Not audited — mainnet opens only after an independent audit.</span>
            <nav>
              <Link href="/security">Security</Link>
              <Link href="/docs">Docs</Link>
              <Link href="/app">App</Link>
            </nav>
          </footer>
        </section>
      </main>
    </div>
  );
}
