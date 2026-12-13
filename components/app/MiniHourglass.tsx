"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Hourglass, makeControl } from "@/components/hourglass/Hourglass";
import { Studio } from "@/components/hourglass/Studio";
import { StaticHourglass } from "@/components/ui/StaticHourglass";

function Sway() {
  const g = useRef<THREE.Group>(null!);
  useFrame((s) => {
    g.current.rotation.y = Math.sin(s.clock.elapsedTime * 0.25) * 0.05;
  });
  return <group ref={g} />;
}

/**
 * Small live hourglass representing a vault. `fraction` is how much of the
 * inactivity period has passed; `flips` increments on each check-in.
 */
export function MiniHourglass({ fraction, flips, flowing, onFlipped }: { fraction: number; flips: number; flowing: boolean; onFlipped?: () => void }) {
  const ctl = useMemo(() => makeControl({ target: fraction }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const reveal = useMemo(() => ({ current: 1 }), []);
  const [gl, setGl] = useState<boolean | null>(null);
  const [visible, setVisible] = useState(true);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const c = document.createElement("canvas");
      setGl(!!(c.getContext("webgl2") || c.getContext("webgl")));
    } catch {
      setGl(false);
    }
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting));
    if (box.current) io.observe(box.current);
    const vis = () => document.visibilityState !== "visible" && setVisible(false);
    document.addEventListener("visibilitychange", vis);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", vis);
    };
  }, []);

  useEffect(() => {
    ctl.flow = flowing ? 1 : 0;
  }, [flowing, ctl]);
  useEffect(() => {
    // keep the sand where the clock says, except while turning
    if (!ctl.busy) ctl.target = fraction;
  }, [fraction, ctl]);
  useEffect(() => {
    if (flips === ctl.flips) return;
    // after the turn, the sand that has fallen sits on top again — then the
    // target moves to the new, near-empty fraction
    ctl.target = null;
    ctl.flow = 0;
    ctl.onFlipped = () => {
      ctl.target = 0;
      ctl.flow = 1;
      onFlipped?.();
    };
    ctl.flips = flips;
  }, [flips, ctl, onFlipped]);

  return (
    <div className="mini-hg" ref={box}>
      {gl === false && <StaticHourglass />}
      {gl && (
        <Canvas
          frameloop={visible ? "always" : "never"}
          dpr={[1, 1.5]}
          gl={{ antialias: true, alpha: true, toneMapping: THREE.ACESFilmicToneMapping }}
          camera={{ position: [0, 0, 9.2], fov: 26 }}
        >
          <Suspense fallback={null}>
            <Studio reveal={reveal} background={false} />
            <Hourglass ctl={ctl} grains={9000} stream={260} quality="low" startFraction={fraction} />
            <Sway />
          </Suspense>
        </Canvas>
      )}
    </div>
  );
}
