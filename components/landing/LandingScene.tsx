"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { AdaptiveDpr, Html, PerformanceMonitor } from "@react-three/drei";
import { Suspense, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { Hourglass } from "@/components/hourglass/Hourglass";
import { Studio } from "@/components/hourglass/Studio";
import { stage } from "./stage";

type Key = { pos: [number, number, number]; look: [number, number, number]; fov: number };

// Camera choreography, one key per chapter.
const DESKTOP: Key[] = [
  { pos: [0, 0.15, 9.6], look: [-1.75, 0.05, 0], fov: 28 },
  { pos: [1.1, 1.25, 3.4], look: [-0.55, 0.62, 0], fov: 30 },
  { pos: [0.5, -0.35, 3.7], look: [-0.7, -0.45, 0], fov: 30 },
  { pos: [0, 0.05, 6.6], look: [-1.2, 0, 0], fov: 30 },
  { pos: [0.2, -0.7, 4.3], look: [-0.75, -0.75, 0], fov: 32 },
];
const MOBILE: Key[] = [
  { pos: [0, -1.0, 14.5], look: [0, -2.35, 0], fov: 34 },
  { pos: [0.6, 0.35, 5.8], look: [0, -0.75, 0], fov: 36 },
  { pos: [0.3, -0.8, 5.8], look: [0, -1.6, 0], fov: 36 },
  { pos: [0, -0.6, 10.5], look: [0, -2.0, 0], fov: 36 },
  { pos: [0.1, -1.0, 5.6], look: [0, -1.9, 0], fov: 38 },
];

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const smooth = (t: number) => t * t * (3 - 2 * t);

function key(keys: Key[], p: number) {
  const i = Math.min(keys.length - 2, Math.max(0, Math.floor(p)));
  const t = smooth(Math.min(1, Math.max(0, p - i)));
  const a = keys[i];
  const b = keys[i + 1];
  return {
    pos: v1.set(...a.pos).lerp(v2.set(...b.pos), t).clone(),
    look: new THREE.Vector3(...a.look).lerp(new THREE.Vector3(...b.look), t),
    fov: a.fov + (b.fov - a.fov) * t,
  };
}

function Rig() {
  const { camera } = useThree();
  const look = useRef(new THREE.Vector3(-1.75, 0, 0));
  const holder = useRef<THREE.Group>(null!);
  useFrame((state, dt) => {
    const d = Math.min(dt, 1 / 20);
    const keys = stage.mobile ? MOBILE : DESKTOP;
    const k = key(keys, stage.progress);
    // opening dolly: start close on the glass, pull back
    const r = stage.reveal.current;
    const dolly = 1 - smooth(Math.min(1, Math.max(0, (r - 0.3) / 0.5)));
    k.pos.z -= dolly * (stage.mobile ? 4.5 : 5.2);
    k.pos.y += dolly * 0.6;
    const cam = camera as THREE.PerspectiveCamera;
    const lam = 1 - Math.exp(-d * (stage.reduced ? 20 : 4.5));
    cam.position.lerp(k.pos, lam);
    look.current.lerp(k.look, lam);
    cam.fov += (k.fov - cam.fov) * lam;
    cam.updateProjectionMatrix();
    cam.lookAt(look.current);
    // restrained response to the pointer (max ≈ 4°) plus a slow idle sway
    const t = state.clock.elapsedTime;
    const idle = stage.reduced ? 0 : 1;
    const ty = stage.pointer.x * 0.07 + Math.sin(t * 0.21) * 0.012 * idle;
    const tx = -stage.pointer.y * 0.045 + Math.sin(t * 0.17 + 1) * 0.008 * idle;
    holder.current.rotation.y += (ty - holder.current.rotation.y) * lam;
    holder.current.rotation.x += (tx - holder.current.rotation.x) * lam;
    holder.current.position.y = Math.sin(t * 0.35) * 0.015 * idle;
  });
  return <group ref={holder}><Scene /></group>;
}

function Chip({ label, value, pos, show }: { label: string; value: string; pos: [number, number, number]; show: (p: number) => number }) {
  const ref = useRef<HTMLDivElement>(null);
  useFrame(() => {
    if (!ref.current) return;
    const o = show(stage.progress);
    ref.current.style.opacity = String(o);
    ref.current.style.transform = `translate3d(0, ${(1 - o) * 6}px, 0)`;
  });
  return (
    <Html position={pos} zIndexRange={[5, 0]} style={{ pointerEvents: "none" }}>
      <div ref={ref} className="chip" style={{ opacity: 0 }}>
        <span className="chip-dot" />
        <span className="chip-line" />
        <span className="chip-text">
          <b>{label}</b>
          <i>{value}</i>
        </span>
      </div>
    </Html>
  );
}

const near = (c: number, w = 0.45) => (p: number) => Math.max(0, 1 - Math.abs(p - c) / w);

function Scene() {
  const mobile = stage.mobile;
  return (
    <>
      <Hourglass ctl={stage.ctl} grains={mobile ? 12000 : 30000} stream={mobile ? 320 : 640} quality={mobile ? "low" : "high"} />
      <Chip label="SOL" value="native" pos={[-0.42, 0.42, 0.42]} show={near(1)} />
      <Chip label="USDC" value="SPL token" pos={[0.32, 0.72, 0.3]} show={near(1)} />
      <Chip label="DIGITAL ASSETS" value="compatible SPL" pos={[-0.05, 0.22, 0.5]} show={near(1)} />
    </>
  );
}

export default function LandingScene() {
  const [dpr, setDpr] = useState(1.5);
  const [active, setActive] = useState(true);
  useEffect(() => {
    const on = () => setActive(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);
  const max = stage.mobile ? 1.5 : 1.75;
  return (
    <Canvas
      className="stage-canvas"
      frameloop={active ? "always" : "never"}
      dpr={[1, Math.min(max, dpr)]}
      gl={{ antialias: true, powerPreference: "high-performance", toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
      camera={{ position: [0, 0.6, 4.2], fov: 28, near: 0.1, far: 60 }}
      onCreated={({ gl }) => gl.setClearColor("#080808")}
    >
      <PerformanceMonitor onDecline={() => setDpr((d) => Math.max(1, d - 0.25))} onIncline={() => setDpr((d) => Math.min(max, d + 0.25))} />
      <AdaptiveDpr pixelated={false} />
      <Suspense fallback={null}>
        <Studio reveal={stage.reveal} />
        <Rig />
      </Suspense>
    </Canvas>
  );
}
