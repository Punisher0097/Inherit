"use client";

import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  CAP_Y,
  H,
  ROD_R,
  capGeometry,
  collarGeometry,
  glassGeometry,
  imperfectionTexture,
  innerGlassGeometry,
} from "./geometry";
import { buildSlots, grainFragment, grainVertex, streamVertex } from "./sand";

/** Mutable control object shared with the page (no React re-renders). */
export interface HGControl {
  /** grains per second while flowing */
  rate: number;
  /** if set, fallen eases toward this fraction (0..1) instead of draining at `rate` */
  target: number | null;
  flow: number;
  split: number;
  alloc: [number, number, number];
  print: number;
  flips: number;
  light: number;
  /** called once a flip has fully settled */
  onFlipped?: () => void;
  /** read-only: 0 idle, 1 flipping */
  busy?: boolean;
}

export function makeControl(p: Partial<HGControl> = {}): HGControl {
  return { rate: 14, target: null, flow: 1, split: 0, alloc: [0.4, 0.35, 0.25], print: 0, flips: 0, light: 1, ...p };
}

const CHAMPAGNE = new THREE.Color("#c4b79d");

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export function Hourglass({
  ctl,
  grains = 9000,
  stream = 520,
  startFraction = 0.42,
  quality = "high",
}: {
  ctl: HGControl;
  grains?: number;
  stream?: number;
  startFraction?: number;
  quality?: "high" | "low";
}) {
  const group = useRef<THREE.Group>(null!);
  const slots = useMemo(() => buildSlots(grains), [grains]);

  // ── geometry & materials ────────────────────────────────────────────
  const geo = useMemo(
    () => ({
      glass: glassGeometry(quality === "high" ? 180 : 96, quality === "high" ? 240 : 140),
      inner: innerGlassGeometry(96, 140),
      cap: capGeometry(),
      collar: collarGeometry(),
      rod: new THREE.CylinderGeometry(0.021, 0.021, 2 * CAP_Y, 24, 1),
      rodRing: new THREE.TorusGeometry(0.03, 0.006, 8, 24),
      grain: new THREE.IcosahedronGeometry(1, 0),
    }),
    [quality],
  );

  const mats = useMemo(() => {
    const rough = imperfectionTexture();
    const glass = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color("#ffffff"),
      transmission: 1,
      thickness: 0.22,
      roughness: 0.035,
      roughnessMap: rough ?? undefined,
      ior: 1.5,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      specularIntensity: 1,
      specularColor: new THREE.Color("#ffffff"),
      attenuationColor: new THREE.Color("#efe9dc"),
      attenuationDistance: 2.5,
      envMapIntensity: 1.25,
      dispersion: quality === "high" ? 0.6 : 0,
      transparent: false,
    });
    const innerGlass = new THREE.MeshPhysicalMaterial({
      color: "#ffffff",
      metalness: 1,
      roughness: 0.02,
      transparent: true,
      opacity: 0.07,
      side: THREE.BackSide,
      envMapIntensity: 1.6,
      depthWrite: false,
    });
    const cap = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color("#b7aa8e"),
      metalness: 1,
      roughness: 0.3,
      anisotropy: 0.75,
      anisotropyRotation: Math.PI / 2,
      clearcoat: 0.3,
      clearcoatRoughness: 0.2,
      envMapIntensity: 1.1,
    });
    const silver = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color("#c3c7c9"),
      metalness: 1,
      roughness: 0.22,
      anisotropy: 0.6,
      envMapIntensity: 1.2,
    });
    const grain = new THREE.ShaderMaterial({
      vertexShader: grainVertex,
      fragmentShader: grainFragment,
      uniforms: {
        uFallen: { value: startFraction * grains },
        uW: { value: Math.max(6, grains * 0.004) },
        uSettle: { value: 1 },
        uPrint: { value: 0 },
        uScale: { value: slots.scale },
        uColor: { value: CHAMPAGNE.clone().multiplyScalar(1.05) },
        uLight: { value: 1 },
      },
    });
    const streamMat = new THREE.ShaderMaterial({
      vertexShader: streamVertex,
      fragmentShader: grainFragment,
      uniforms: {
        uTime: { value: 0 },
        uFlow: { value: 0 },
        uMound: { value: -1 },
        uSplit: { value: 0 },
        uAlloc: { value: new THREE.Vector3(0.4, 0.75, 1) },
        uScale: { value: slots.scale * 0.7 },
        uTopLevel: { value: 1 },
        uColor: { value: CHAMPAGNE.clone().multiplyScalar(1.15) },
        uLight: { value: 1 },
      },
    });
    return { glass, innerGlass, cap, silver, grain, stream: streamMat };
  }, [grains, quality, slots.scale, startFraction]);

  // ── instanced sand ──────────────────────────────────────────────────
  const sand = useMemo(() => {
    const n = slots.n;
    const g = new THREE.InstancedBufferGeometry();
    g.index = geo.grain.index;
    g.setAttribute("position", geo.grain.getAttribute("position"));
    g.setAttribute("normal", geo.grain.getAttribute("normal"));
    const rank = new Float32Array(n);
    const rnd = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      rank[i] = i;
      rnd[i * 4] = Math.random();
      rnd[i * 4 + 1] = Math.random();
      rnd[i * 4 + 2] = Math.random();
      rnd[i * 4 + 3] = Math.random();
    }
    const top = new THREE.InstancedBufferAttribute(slots.top.slice(), 3);
    const bot = new THREE.InstancedBufferAttribute(slots.bot.slice(), 3);
    const from = new THREE.InstancedBufferAttribute(slots.top.slice(), 3);
    g.setAttribute("aTop", top);
    g.setAttribute("aBot", bot);
    g.setAttribute("aFrom", from);
    g.setAttribute("aPrint", new THREE.InstancedBufferAttribute(slots.print, 3));
    g.setAttribute("aRank", new THREE.InstancedBufferAttribute(rank, 1));
    g.setAttribute("aRand", new THREE.InstancedBufferAttribute(rnd, 4));
    g.instanceCount = n;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 3);
    return { g, rank, top, bot, from };
  }, [slots, geo.grain]);

  const streamGeo = useMemo(() => {
    const g = new THREE.InstancedBufferGeometry();
    g.index = geo.grain.index;
    g.setAttribute("position", geo.grain.getAttribute("position"));
    g.setAttribute("normal", geo.grain.getAttribute("normal"));
    const rnd = new Float32Array(stream * 4);
    for (let i = 0; i < rnd.length; i++) rnd[i] = Math.random();
    g.setAttribute("aRand", new THREE.InstancedBufferAttribute(rnd, 4));
    g.instanceCount = stream;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 3);
    return g;
  }, [stream, geo.grain]);

  // ── dispose on unmount ──────────────────────────────────────────────
  useEffect(
    () => () => {
      Object.values(geo).forEach((g) => g.dispose());
      sand.g.dispose();
      streamGeo.dispose();
      Object.values(mats).forEach((m) => {
        m.dispose();
      });
      mats.glass.roughnessMap?.dispose();
    },
    [geo, sand, streamGeo, mats],
  );

  // ── simulation state ────────────────────────────────────────────────
  const sim = useRef({
    fallen: startFraction * grains,
    flow: 0,
    split: 0,
    print: 0,
    flips: ctl.flips,
    phase: "idle" as "idle" | "pause" | "turn" | "settle",
    t: 0,
    rotZ: 0,
  });

  const completeTurn = () => {
    // The group has turned 180°. Re-express every grain in the upright frame
    // (mirror x and y), then hand the grains new ranks so they settle into
    // the chamber that is now on top.
    const n = slots.n;
    const s = sim.current;
    const f = Math.round(Math.min(n, Math.max(0, s.fallen)));
    const rank = sand.rank;
    const from = sand.from.array as Float32Array;
    const cur = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const r = rank[i];
      const src = r < f ? slots.bot : slots.top;
      cur[i * 3] = -src[r * 3];
      cur[i * 3 + 1] = -src[r * 3 + 1];
      cur[i * 3 + 2] = src[r * 3 + 2];
    }
    const f2 = n - f;
    const nowBottom: number[] = []; // previously in the upper chamber
    const nowTop: number[] = [];
    for (let i = 0; i < n; i++) (rank[i] < f ? nowTop : nowBottom).push(i);
    nowBottom.sort((a, b) => cur[a * 3 + 1] - cur[b * 3 + 1]);
    nowTop.sort((a, b) => cur[b * 3 + 1] - cur[a * 3 + 1]);
    nowBottom.forEach((i, k) => (rank[i] = k));
    nowTop.forEach((i, k) => (rank[i] = f2 + k));
    const top = sand.top.array as Float32Array;
    const bot = sand.bot.array as Float32Array;
    for (let i = 0; i < n; i++) {
      const r = rank[i];
      top[i * 3] = slots.top[r * 3];
      top[i * 3 + 1] = slots.top[r * 3 + 1];
      top[i * 3 + 2] = slots.top[r * 3 + 2];
      bot[i * 3] = slots.bot[r * 3];
      bot[i * 3 + 1] = slots.bot[r * 3 + 1];
      bot[i * 3 + 2] = slots.bot[r * 3 + 2];
    }
    from.set(cur);
    (sand.g.getAttribute("aRank") as THREE.InstancedBufferAttribute).needsUpdate = true;
    sand.top.needsUpdate = true;
    sand.bot.needsUpdate = true;
    sand.from.needsUpdate = true;
    s.fallen = f2;
    mats.grain.uniforms.uSettle.value = 0;
  };

  useFrame((state, dt) => {
    const s = sim.current;
    const d = Math.min(dt, 1 / 20);
    const n = slots.n;
    const uni = mats.grain.uniforms;
    const su = mats.stream.uniforms;

    // flip request
    if (ctl.flips !== s.flips && s.phase === "idle") {
      s.flips = ctl.flips;
      s.phase = "pause";
      s.t = 0;
    }

    if (s.phase === "pause") {
      s.t += d;
      if (s.t > 0.45) ((s.phase = "turn"), (s.t = 0));
    } else if (s.phase === "turn") {
      s.t += d / 1.7;
      const k = ease(Math.min(1, s.t));
      s.rotZ = Math.PI * k;
      if (s.t >= 1) {
        s.rotZ = 0;
        completeTurn();
        s.phase = "settle";
        s.t = 0;
      }
    } else if (s.phase === "settle") {
      s.t += d / 1.15;
      uni.uSettle.value = Math.min(1, s.t);
      if (s.t >= 1) {
        s.phase = "idle";
        ctl.onFlipped?.();
      }
    }
    ctl.busy = s.phase !== "idle";
    group.current.rotation.z = s.rotZ;

    // drain
    const flowing = s.phase === "idle" && ctl.flow > 0.5;
    if (s.phase === "idle") {
      if (ctl.target !== null) {
        s.fallen += (ctl.target * n - s.fallen) * Math.min(1, d * 2.5);
      } else if (flowing) {
        s.fallen = Math.min(n, s.fallen + ctl.rate * d);
      }
    }
    const empty = s.fallen >= n - 1;
    const wantFlow = flowing && !empty && (ctl.target === null || ctl.target < 0.999) ? 1 : 0;
    s.flow += (wantFlow - s.flow) * Math.min(1, d * 6);
    s.split += (ctl.split - s.split) * Math.min(1, d * 3);
    s.print += (ctl.print - s.print) * Math.min(1, d * 2.2);

    uni.uFallen.value = s.fallen;
    uni.uPrint.value = s.print;
    uni.uLight.value = ctl.light;
    su.uLight.value = ctl.light;
    su.uTime.value = state.clock.elapsedTime;
    su.uFlow.value = s.flow * (1 - s.print);
    su.uSplit.value = s.split;
    const a = ctl.alloc;
    const tot = a[0] + a[1] + a[2] || 1;
    su.uAlloc.value.set(a[0] / tot, (a[0] + a[1]) / tot, 1);
    const fi = Math.min(n - 1, Math.max(0, Math.floor(s.fallen)));
    su.uMound.value = slots.botKey[fi] + 0.01;
    su.uTopLevel.value = 1 - s.fallen / n;
  });

  return (
    <group ref={group}>
      <mesh geometry={geo.glass} material={mats.glass} renderOrder={2} />
      <mesh geometry={geo.inner} material={mats.innerGlass} renderOrder={3} />
      <mesh geometry={sand.g} material={mats.grain} frustumCulled={false} />
      <mesh geometry={streamGeo} material={mats.stream} frustumCulled={false} />
      {/* caps */}
      <mesh geometry={geo.cap} material={mats.cap} position={[0, CAP_Y, 0]} />
      <mesh geometry={geo.cap} material={mats.cap} position={[0, -CAP_Y, 0]} rotation={[Math.PI, 0, 0]} />
      <mesh geometry={geo.collar} material={mats.silver} position={[0, CAP_Y - 0.05, 0]} />
      <mesh geometry={geo.collar} material={mats.silver} position={[0, -CAP_Y + 0.05, 0]} rotation={[Math.PI, 0, 0]} />
      {/* rods */}
      {[0, 1, 2].map((i) => {
        const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
        const x = Math.cos(a) * ROD_R;
        const z = Math.sin(a) * ROD_R;
        return (
          <group key={i} position={[x, 0, z]}>
            <mesh geometry={geo.rod} material={mats.silver} />
            {[-1, 1].map((sgn) => (
              <mesh key={sgn} geometry={geo.rodRing} material={mats.cap} position={[0, sgn * (CAP_Y - 0.01), 0]} rotation={[Math.PI / 2, 0, 0]} />
            ))}
          </group>
        );
      })}
    </group>
  );
}

export const HOURGLASS_HEIGHT = 2 * (CAP_Y + 0.17);
export { H };
