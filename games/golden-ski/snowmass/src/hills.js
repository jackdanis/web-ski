// What grows on the hills beyond the ski runs, seen from afar: bare brown oak scrub on the low, sunny slopes, dark
// conifers on the shady and high ones, snow lying in the gullies and on the flat valley floors. Baked once into two
// textures (far: red scrub, green conifers; mountain: red scrub, green snow streaks)
// that the terrain shader (scene.js) tints with past the last drawn trees.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { CELL, FAR, FH, H, NX, NZ, RUNF } from './world.js';
import { terrainMat } from './scene.js';
import { clamp, ease } from './config.js';

const SCRUB_TOP = [2800, 3050];     // m: scrub thins out between these heights
const TREE_LINE = [3350, 3550];     // m: and the far conifers between these
const STREAK = 6;                   // 20 m steps each way down the fall line
const RUN_CLEAR = [150, 450];       // m from a groomed run: snow as it was, to full scrub
const ramp = (a, b, v) => ease(clamp((v - a) / (b - a), 0, 1));

// gx, gz: slope (north is -z); hollow: m the ground lies below its surroundings, over `span` m
const scrubAt = (h, gx, gz, hollow) => {
  const slope = Math.hypot(gx, gz), sunny = clamp((-gz - 0.4 * gx) / 0.35, -1, 1);
  return (1 - ramp(...SCRUB_TOP, h)) * ramp(0.03, 0.12, slope) * clamp(0.62 + 0.3 * sunny - hollow, 0, 1);
};

const upload = (px, nx, nz) => {
  const t = new THREE.DataTexture(px, nx, nz, THREE.RGFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
};

// the mountain, baked at 20 m: its conifers and aspens have their own tint, so red is
// scrub and green the snow streaks through it
{
  // distance to a run on a 50 m grid, two sweeps
  const Q = 5, nx = Math.ceil(NX / Q), nz = Math.ceil(NZ / Q), D = new Float32Array(nx * nz).fill(1e6), S = Q * CELL;
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) if (RUNF[j * NX + i] < 0) D[Math.floor(j / Q) * nx + Math.floor(i / Q)] = 0;
  const sweep = (from, to, st) => {
    for (let k = from; k !== to; k += st) {
      const i = k % nx, e = st > 0 ? i > 0 : i < nx - 1, r = k - st * nx, ok = r >= 0 && r < nx * nz;
      if (e) D[k] = Math.min(D[k], D[k - st] + S);
      if (ok) D[k] = Math.min(D[k], D[r] + S);
      if (e && ok) D[k] = Math.min(D[k], D[r - st] + S * 1.41);
    }
  };
  sweep(0, nx * nz, 1); sweep(nx * nz - 1, -1, -1);
  const mx = NX / 2, mz = NZ / 2, px = new Uint8Array(mx * mz * 2), W = 4;
  const scrub = new Float32Array(mx * mz), dx = new Float32Array(mx * mz), dz = new Float32Array(mx * mz), speck = new Float32Array(mx * mz);
  for (let b = 0; b < mz; b++) {
    const j = b * 2, jn = Math.max(j - W, 0) * NX, js = Math.min(j + W, NZ - 1) * NX;
    for (let a = 0; a < mx; a++) {
      const i = a * 2, k = j * NX + i, m = b * mx + a, r = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
      speck[m] = r - Math.floor(r) - 0.5;
      if (H[k] > SCRUB_TOP[1]) continue;
      const iw = Math.max(i - W, 0), ie = Math.min(i + W, NX - 1), n = H[jn + i], s = H[js + i], w = H[j * NX + iw], e = H[j * NX + ie];
      const gx = (e - w) / (2 * W * CELL), gz = (s - n) / (2 * W * CELL), l = Math.hypot(gx, gz) || 1;
      dx[m] = -gx / l; dz[m] = -gz / l;
      const clear = ramp(...RUN_CLEAR, D[Math.floor(j / Q) * nx + Math.floor(i / Q)]);
      if (clear) scrub[m] = clear * scrubAt(H[k], gx, gz, ((n + s + w + e) / 4 - H[k]) / 6);
    }
  }
  // snow lies in streaks down the fall line: random specks smeared along it, STREAK cells each way
  for (let b = 0; b < mz; b++) for (let a = 0; a < mx; a++) {
    const m = b * mx + a;
    if (!scrub[m]) continue;
    let sum = speck[m], n = 1;
    for (const way of [1, -1]) {
      let x = a, z = b, q = m;
      for (let t = 0; t < STREAK; t++) {
        x += dx[q] * way; z += dz[q] * way;
        const u = Math.round(x), v = Math.round(z);
        if (u < 0 || v < 0 || u >= mx || v >= mz) break;
        q = v * mx + u; sum += speck[q]; n++;
      }
    }
    const snow = ramp(0.01, 0.13, sum / n);
    px[m * 2] = 255 * scrub[m] * (1 - snow);
    px[m * 2 + 1] = 255 * snow;
  }
  terrainMat.uniforms.uHillN.value = upload(px, mx, mz);
}
// the 100 m peaks around it
{
  const { nx, nz, cell } = FAR, px = new Uint8Array(nx * nz * 2);
  for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const k = j * nx + i, h = FH[k], n = FH[k - nx], s = FH[k + nx], w = FH[k - 1], e = FH[k + 1];
    const gx = (e - w) / (2 * cell), gz = (s - n) / (2 * cell), hollow = ((n + s + w + e) / 4 - h) / 25;
    const shady = clamp((gz + 0.4 * gx) / 0.35, -1, 1);
    px[k * 2] = 255 * scrubAt(h, gx, gz, hollow);
    px[k * 2 + 1] = 255 * ramp(2450, 2850, h) * (1 - ramp(...TREE_LINE, h)) * clamp(0.5 + 0.35 * shady - hollow * 0.5, 0, 1);
  }
  terrainMat.uniforms.uHillF.value = upload(px, nx, nz);
}
