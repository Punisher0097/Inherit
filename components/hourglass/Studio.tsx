"use client";

import { ContactShadows, Environment, Lightformer } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import { CAP_Y } from "./geometry";

/**
 * Studio lighting. Everything the glass and metal reflect comes from these
 * light-formers: a large softbox from the upper left, a narrow rim strip on
 * the right and a warm bounce from below. `reveal` (0..1) drives the
 * opening sequence: a thin silver line first, then the softbox.
 */
export function Studio({ reveal, shadows = true, background = true }: { reveal: { current: number }; shadows?: boolean; background?: boolean }) {
  const scene = useThree((s) => s.scene);
  const rim = useRef<THREE.Mesh>(null!);
  const soft = useRef<THREE.Mesh>(null!);

  useFrame(() => {
    const r = reveal.current;
    const env = scene as THREE.Scene & { environmentIntensity?: number };
    env.environmentIntensity = 0.05 + 0.95 * THREE.MathUtils.smoothstep(r, 0.15, 0.7);
    if (rim.current) rim.current.position.x = THREE.MathUtils.lerp(-4, 5, THREE.MathUtils.smoothstep(r, 0, 0.45));
    if (soft.current) (soft.current.material as THREE.MeshBasicMaterial).color.setScalar(3.2 * THREE.MathUtils.smoothstep(r, 0.2, 0.75));
  });

  return (
    <>
      {background && <color attach="background" args={["#080808"]} />}
      <Environment resolution={512} frames={Infinity}>
        {/* main softbox, upper left */}
        <Lightformer ref={soft} form="rect" intensity={3.2} color="#f4f1ea" position={[-5, 4.5, 3]} scale={[5, 3.2, 1]} target={[0, 0, 0]} />
        {/* narrow metallic rim strip, right */}
        <Lightformer ref={rim} form="rect" intensity={6} color="#dfe5ea" position={[5, 0.4, -1.5]} scale={[0.16, 7, 1]} target={[0, 0, 0]} />
        {/* faint cold fill behind */}
        <Lightformer form="rect" intensity={0.5} color="#bfc3c5" position={[0, 2, -6]} scale={[8, 1.2, 1]} target={[0, 0, 0]} />
        {/* warm bounce from below */}
        <Lightformer form="circle" intensity={0.9} color="#c4b79d" position={[0.5, -5, 2]} scale={[4, 4, 1]} target={[0, 0, 0]} />
        {/* thin top strip for the caps */}
        <Lightformer form="rect" intensity={1.4} color="#ffffff" position={[-1.5, 2.5, 5]} scale={[0.5, 5, 1]} target={[0, 0, 0]} />
      </Environment>
      {shadows && (
        <ContactShadows position={[0, -CAP_Y - 0.19, 0]} opacity={0.75} scale={6} blur={2.6} far={1.6} resolution={512} color="#000000" frames={1} />
      )}
    </>
  );
}
