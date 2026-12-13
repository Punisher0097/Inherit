import * as THREE from "three";

// All dimensions in scene units. The neck sits at y = 0.
export const H = 1.55; // height of one chamber
export const R = 0.9; // widest outer radius
export const NECK = 0.052; // outer radius at the neck
export const GLASS = 0.034; // glass wall thickness
export const CAP_Y = H + 0.035; // where the glass meets each cap
export const CAP_R = 1.12;
export const CAP_H = 0.17;
export const ROD_R = 1.0;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Outer glass radius as a function of |y|. */
export function outerRadius(yAbs: number) {
  const s = Math.min(1, Math.max(0, yAbs / H));
  const u = Math.min(1, s / 0.58);
  const rise = Math.pow(Math.sin((u * Math.PI) / 2), 1.18);
  const taper = 1 - 0.36 * Math.pow(smooth(0.66, 1, s), 1.4);
  return NECK + (R - NECK) * rise * taper;
}

/** Inner radius available to sand. */
export function innerRadius(yAbs: number, margin = 0) {
  return Math.max(0, outerRadius(yAbs) - GLASS - margin);
}

/** Continuous lathe profile for the glass body, from bottom cap to top cap. */
export function glassGeometry(radial = 160, steps = 220) {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= steps; i++) {
    const y = -CAP_Y + (2 * CAP_Y * i) / steps;
    // slightly denser near the neck so its curvature reads perfectly
    pts.push(new THREE.Vector2(outerRadius(Math.abs(y)), y));
  }
  const g = new THREE.LatheGeometry(pts, radial);
  g.computeVertexNormals();
  return g;
}

export function innerGlassGeometry(radial = 120, steps = 160) {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= steps; i++) {
    const y = -CAP_Y + (2 * CAP_Y * i) / steps;
    pts.push(new THREE.Vector2(Math.max(0.012, innerRadius(Math.abs(y))), y));
  }
  const g = new THREE.LatheGeometry(pts, radial);
  g.computeVertexNormals();
  return g;
}

/**
 * Machined cap: stepped plinth with chamfers and two engraved V-grooves.
 * Profile is drawn from the inner face (touching glass) outward.
 */
export function capGeometry(radial = 160) {
  const p: [number, number][] = [
    [0, 0],
    [0.74, 0],
    [0.745, 0.004],
    [0.9, 0.004],
    [0.905, 0.012],
    [1.06, 0.012],
    [1.075, 0.022],
    [CAP_R, 0.03],
    [CAP_R + 0.008, 0.04],
    [CAP_R + 0.008, 0.062],
    [CAP_R - 0.004, 0.066], // groove 1
    [CAP_R + 0.008, 0.07],
    [CAP_R + 0.008, 0.11],
    [CAP_R - 0.004, 0.114], // groove 2
    [CAP_R + 0.008, 0.118],
    [CAP_R + 0.008, 0.142],
    [CAP_R - 0.01, CAP_H - 0.006],
    [CAP_R - 0.03, CAP_H],
    [0.5, CAP_H],
    [0.49, CAP_H - 0.003],
    [0.44, CAP_H - 0.003],
    [0.43, CAP_H],
    [0, CAP_H],
  ];
  const g = new THREE.LatheGeometry(
    p.map(([r, y]) => new THREE.Vector2(r, y)),
    radial,
  );
  g.computeVertexNormals();
  return g;
}

/** Collar ring where the glass enters the cap. */
export function collarGeometry() {
  const pts = [
    [outerRadius(H) - 0.01, 0],
    [outerRadius(H) + 0.05, 0],
    [outerRadius(H) + 0.06, 0.012],
    [outerRadius(H) + 0.06, 0.05],
    [outerRadius(H) - 0.01, 0.05],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const g = new THREE.LatheGeometry(pts, 160);
  g.computeVertexNormals();
  return g;
}

/** Volume of sand-available space between y0 and y1 (both same sign). */
export function chamberVolume(y0: number, y1: number, margin: number) {
  const n = 400;
  let v = 0;
  for (let i = 0; i < n; i++) {
    const y = y0 + ((y1 - y0) * (i + 0.5)) / n;
    const r = innerRadius(Math.abs(y), margin);
    v += Math.PI * r * r * Math.abs(y1 - y0) / n;
  }
  return v;
}

/** Tiny procedural roughness noise to break up perfect reflections. */
export function imperfectionTexture(size = 256) {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const n = 14 + Math.random() * 10 + (Math.random() < 0.002 ? 60 : 0);
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = n;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  // a few long faint streaks, like polishing marks
  ctx.globalAlpha = 0.05;
  ctx.strokeStyle = "#fff";
  for (let i = 0; i < 24; i++) {
    ctx.beginPath();
    const y = Math.random() * size;
    ctx.moveTo(0, y);
    ctx.lineTo(size, y + (Math.random() - 0.5) * 30);
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 2);
  return t;
}
