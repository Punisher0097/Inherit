import * as THREE from "three";
import { H, chamberVolume, innerRadius } from "./geometry";

// Hybrid sand simulation.
// Every grain has a "rank". Grains with rank < fallen rest in the lower
// mound, the rest rest in the upper chamber. Slots are pre-sorted so the
// upper surface sinks as a funnel toward the neck and the lower mound grows
// as a cone. A separate set of stream grains falls under gravity through
// the neck. Position blending happens on the GPU.

export const FUNNEL = 0.55; // slope of both sand surfaces

export interface SandSlots {
  n: number;
  top: Float32Array; // sorted: index = rank (highest drains first)
  bot: Float32Array; // sorted: index = rank (lowest fills first)
  botKey: Float32Array; // surface height at the axis when `rank` grains have fallen
  print: Float32Array;
  scale: number;
  margin: number;
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleRegion(n: number, y0: number, y1: number, margin: number, rand: () => number) {
  const out: [number, number, number][] = [];
  const rMax = 0.95;
  while (out.length < n) {
    const y = y0 + (y1 - y0) * rand();
    const ri = innerRadius(Math.abs(y), margin);
    const x = (rand() * 2 - 1) * rMax;
    const z = (rand() * 2 - 1) * rMax;
    if (x * x + z * z < ri * ri) out.push([x, y, z]);
  }
  return out;
}

export function buildSlots(n: number): SandSlots {
  const rand = rng(7);
  const margin = 0.012;
  const topLo = 0.03;
  const topHi = H * 0.66;
  const vTop = chamberVolume(topLo, topHi, margin);
  // find the height of the lower region with the same volume
  const floor = -H * 0.965;
  let hi = floor + 0.05;
  while (chamberVolume(floor, hi, margin) < vTop && hi < -0.05) hi += 0.004;

  const grainVol = vTop / n;
  const scale = Math.cbrt(grainVol) * 0.42;

  const top = sampleRegion(n, topLo, topHi, margin + scale * 0.6, rand)
    .map((p) => ({ p, k: p[1] - FUNNEL * Math.hypot(p[0], p[2]) }))
    .sort((a, b) => b.k - a.k);
  const bot = sampleRegion(n, floor, hi, margin + scale * 0.6, rand)
    .map((p) => ({ p, k: p[1] + FUNNEL * Math.hypot(p[0], p[2]) }))
    .sort((a, b) => a.k - b.k);

  const T = new Float32Array(n * 3);
  const B = new Float32Array(n * 3);
  const K = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    T.set(top[i].p, i * 3);
    B.set(bot[i].p, i * 3);
    K[i] = bot[i].k;
  }

  // Fingerprint-like whorl for the legacy chapter: drawn in the z=0 plane,
  // centred inside the lower chamber.
  const P = new Float32Array(n * 3);
  const ridges = 15;
  for (let i = 0; i < n; i++) {
    const k = Math.floor(rand() * ridges);
    const th = rand() * Math.PI * 2;
    const base = 0.05 + k * 0.034;
    const wob = 0.012 * Math.sin(th * 3 + k * 0.9) + 0.008 * Math.sin(th * 7 - k);
    let r = base + wob;
    // arch distortion: ridges open up toward the top, like a loop pattern
    const arch = Math.max(0, Math.sin(th)) * k * 0.006;
    const x = r * Math.cos(th) * 0.82;
    const y = (r + arch) * Math.sin(th) * 1.08;
    // occasional ridge breaks
    if (rand() < 0.08) r += 0.017;
    const j = 0.0035;
    P[i * 3] = x + (rand() - 0.5) * j;
    P[i * 3 + 1] = -H * 0.5 + y + (rand() - 0.5) * j;
    P[i * 3 + 2] = 0.38 + (rand() - 0.5) * 0.02 - (x * x + y * y) * 0.4;
  }

  return { n, top: T, bot: B, botKey: K, print: P, scale, margin };
}

const common = /* glsl */ `
  varying vec3 vN;
  varying vec3 vW;
  varying vec2 vR;
  vec3 rot(vec3 p, vec2 a){
    float c=cos(a.x), s=sin(a.x);
    p = vec3(c*p.x + s*p.z, p.y, -s*p.x + c*p.z);
    c=cos(a.y); s=sin(a.y);
    return vec3(p.x, c*p.y - s*p.z, s*p.y + c*p.z);
  }
`;

export const grainFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uLight;
  varying vec3 vN;
  varying vec3 vW;
  varying vec2 vR;
  void main(){
    vec3 n = normalize(vN);
    vec3 v = normalize(cameraPosition - vW);
    vec3 key = normalize(vec3(-0.65, 0.75, 0.45));
    vec3 rim = normalize(vec3(1.0, 0.15, -0.35));
    vec3 warm = normalize(vec3(0.1, -1.0, 0.25));
    vec3 base = uColor * mix(0.78, 1.08, vR.x);
    float d = max(dot(n, key), 0.0);
    float b = max(dot(n, warm), 0.0);
    float shininess = mix(18.0, 70.0, vR.y);
    float sk = pow(max(dot(n, normalize(key + v)), 0.0), shininess);
    float sr = pow(max(dot(n, normalize(rim + v)), 0.0), shininess * 1.4);
    vec3 col = base * (0.10 + 0.62 * d)
             + vec3(0.95, 0.80, 0.58) * 0.10 * b
             + vec3(1.0, 0.97, 0.9) * sk * mix(0.18, 0.55, vR.y)
             + vec3(0.78, 0.82, 0.86) * sr * 0.35;
    gl_FragColor = vec4(col * uLight, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export const grainVertex = /* glsl */ `
  attribute vec3 aTop;
  attribute vec3 aBot;
  attribute vec3 aFrom;
  attribute vec3 aPrint;
  attribute float aRank;
  attribute vec4 aRand;
  uniform float uFallen;
  uniform float uW;
  uniform float uSettle;
  uniform float uPrint;
  uniform float uScale;
  ${common}
  void main(){
    vec3 slot;
    float vis;
    if (aRank < uFallen) {
      slot = aBot;
      vis = clamp((uFallen - aRank) / uW, 0.0, 1.0);
    } else {
      slot = aTop;
      float d = clamp((aRank - uFallen) / uW, 0.0, 1.0);
      vis = d;
      slot.xz *= mix(0.55, 1.0, d);
      slot.y -= (1.0 - d) * 0.04;
    }
    // settling after a flip: each grain falls with a small random delay
    float k = clamp((uSettle - aRand.y * 0.4) / 0.6, 0.0, 1.0);
    k = k * k * (3.0 - 2.0 * k);
    vec3 p = mix(aFrom, slot, k);
    vis = mix(1.0, vis, k);
    // legacy pattern
    float pk = clamp(uPrint * 1.4 - aRand.w * 0.4, 0.0, 1.0);
    pk = pk * pk * (3.0 - 2.0 * pk);
    p = mix(p, aPrint, pk);
    vis = mix(vis, 1.0, pk);

    vec2 ang = aRand.zw * 6.2831;
    vec3 lp = rot(position * vec3(1.0, 0.82, 1.0), ang);
    vec3 ln = rot(normal, ang);
    float s = uScale * mix(0.7, 1.15, aRand.x) * vis * mix(1.0, 0.6, pk);
    vec4 wp = modelMatrix * vec4(p + lp * s, 1.0);
    vW = wp.xyz;
    vN = normalize(mat3(modelMatrix) * ln);
    vR = aRand.xy;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const streamVertex = /* glsl */ `
  attribute vec4 aRand;
  uniform float uTime;
  uniform float uFlow;
  uniform float uMound;
  uniform float uSplit;
  uniform vec3 uAlloc; // cumulative thresholds (a, a+b, 1)
  uniform float uScale;
  uniform float uTopLevel;
  ${common}
  void main(){
    float g = 6.0;
    float drop = max(0.05, -uMound);
    float T = sqrt(2.0 * drop / g);
    float rate = 1.0 / T;
    float t = fract(uTime * rate * 0.55 + aRand.x);
    float tt = t * T;
    float y = -0.01 - 0.5 * g * tt * tt;
    // a few grains feed into the neck from above
    if (aRand.y < 0.12) { y = mix(0.18, 0.0, t); }
    float lane = aRand.w < uAlloc.x ? -1.0 : (aRand.w < uAlloc.y ? 0.0 : 1.0);
    float fp = clamp(-y / drop, 0.0, 1.0);
    float spread = lane * 0.24 * uSplit * smoothstep(0.0, 0.7, fp);
    float jitter = 0.006 + 0.010 * fp;
    vec3 p = vec3(spread + (aRand.z - 0.5) * jitter, y, (aRand.y - 0.5) * jitter);
    float vis = uFlow * step(-drop, y) * (aRand.y < 0.12 ? step(0.02, uTopLevel) : 1.0);
    vec2 ang = aRand.zw * 6.2831 + uTime * 3.0;
    vec3 lp = rot(position, ang);
    vec3 ln = rot(normal, ang);
    float s = uScale * mix(0.6, 1.0, aRand.x) * vis;
    vec4 wp = modelMatrix * vec4(p + lp * s, 1.0);
    vW = wp.xyz;
    vN = normalize(mat3(modelMatrix) * ln);
    vR = aRand.xy;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;
