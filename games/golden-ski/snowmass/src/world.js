// The mountain as data: heights, cover, runs on the 10 m grid, the 2 m run grid, solids, bridges, kickers.
// Physics samples the ground here.
import { MAP } from '../data/mountain.js';
import { RUN_DATA } from '../data/runs.js';
import { RED } from '../data/redrock.js';
import { SITE_ULLRHOF } from '../data/site_ullrhof.js';
import { SITE_ELK_CAMP } from '../data/site_elk_camp.js';
import { SITE_ELK_TOP } from '../data/site_elk_top.js';
import { state } from './state.js';
import { EDGE_MARGIN, SNOW, cellKey, clamp, ease } from './config.js';

// ---------- Map data ----------
export async function inflate(b64) {
  const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const stream = new Blob([bin]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
// Heights in decimeters: each row's first value, then deltas along the row.
function decodeHeights(bytes, nx, nz) {
  const first = new Uint16Array(bytes.buffer, bytes.byteOffset, nz);
  const diff = new Int16Array(bytes.buffer, bytes.byteOffset + nz * 2, nx * nz);
  const out = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    let v = first[j];
    out[j * nx] = v / 10;
    for (let i = 1; i < nx; i++) { v += diff[j * nx + i]; out[j * nx + i] = v / 10; }
  }
  return out;
}
export const META = MAP.meta;
export const [nearBytes, farBytes, COVER, runBytes] = await Promise.all([inflate(MAP.near), inflate(MAP.far), inflate(MAP.cover), inflate(MAP.runField)]);
// red sandstone share per cell, 0-255, on the 10 m grid and the 100 m far grid (tools/runs/redrock.py, redrock.js)
export const [RED_N, RED_F] = await Promise.all([inflate(RED.near), inflate(RED.far)]);
// Distance to the nearest groomed run (half meters, 10 m grid), negative on the run.
export const RUNF = new Int8Array(runBytes.buffer, runBytes.byteOffset, runBytes.length);
export const runDist = (k) => RUNF[k] / 2;
export const CELL = META.near.cell, NX = META.near.nx, NZ = META.near.nz, X0 = META.near.x0, Z0 = META.near.z0;
export const H = decodeHeights(nearBytes, NX, NZ);
export const FAR = META.far;
export const FH = decodeHeights(farBytes, FAR.nx, FAR.nz);
export const X1 = X0 + (NX - 1) * CELL, Z1 = Z0 + (NZ - 1) * CELL;

// Cover byte: conifer 0-15, aspen 0-7, rock bit.
export const conifer = (k) => (COVER[k] & 15) / 15;
export const aspen = (k) => ((COVER[k] >> 4) & 7) / 7;
export const isRock = (k) => COVER[k] >> 7;
export const gridH = (i, j) => H[clamp(j, 0, NZ - 1) * NX + clamp(i, 0, NX - 1)];
export const cellAt = (x, z) => clamp(Math.round((z - Z0) / CELL), 0, NZ - 1) * NX + clamp(Math.round((x - X0) / CELL), 0, NX - 1);
export const EDGE_TREES = 25;          // m: near a run, trees come from the 1 m canopy map
export const POWDER = new Uint8Array(NX * NZ);
for (let k = 0; k < NX * NZ; k++) POWDER[k] = RUNF[k] < 0 ? 0 : 1;
// Run shaping on the 10 m grid (cm), used where no 2 m tiles are loaded so lifts and stations sit on shaped snow.
const RUN_DH = RUN_DATA && RUN_DATA.dh ? await inflate(RUN_DATA.dh).then((b) => new Int16Array(b.buffer, b.byteOffset, b.length / 2)) : null;

const cr = (p0, p1, p2, p3, t) => 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
const crd = (p0, p1, p2, p3, t) => 0.5 * ((p2 - p0) + 2 * (2 * p0 - 5 * p1 + 4 * p2 - p3) * t + 3 * (3 * p1 - p0 - 3 * p2 + p3) * t * t);
const samp = { h: 0, gx: 0, gz: 0 };
const rowV = [0, 0, 0, 0], rowD = [0, 0, 0, 0];
export function sampleGrid(g, nx, nz, x0, z0, cell, x, z, out) {
  const fx = clamp((x - x0) / cell, 0, nx - 1.001), fz = clamp((z - z0) / cell, 0, nz - 1.001);
  const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
  const at = (a, b) => g[clamp(b, 0, nz - 1) * nx + clamp(a, 0, nx - 1)];
  for (let m = 0; m < 4; m++) {
    const r = j - 1 + m;
    const p0 = at(i - 1, r), p1 = at(i, r), p2 = at(i + 1, r), p3 = at(i + 2, r);
    rowV[m] = cr(p0, p1, p2, p3, tx);
    rowD[m] = crd(p0, p1, p2, p3, tx) / cell;
  }
  out.h = cr(rowV[0], rowV[1], rowV[2], rowV[3], tz);
  out.gz = crd(rowV[0], rowV[1], rowV[2], rowV[3], tz) / cell;
  out.gx = cr(rowD[0], rowD[1], rowD[2], rowD[3], tz);
  return out;
}
// Same surface over the 2 m tiles; null where any of the 4 x 4 points is missing.
export function samplePatch(P, x, z, out) {
  const fx = (x - P.x0) / P.cell, fz = (z - P.z0) / P.cell, i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
  if (P.at(i - 1, j - 1) < 0 || P.at(i + 2, j - 1) < 0 || P.at(i - 1, j + 2) < 0 || P.at(i + 2, j + 2) < 0) return null;
  const g = P.hp;
  for (let m = 0; m < 4; m++) {
    const r = j - 1 + m;
    const p0 = g[P.at(i - 1, r)], p1 = g[P.at(i, r)], p2 = g[P.at(i + 1, r)], p3 = g[P.at(i + 2, r)];
    rowV[m] = cr(p0, p1, p2, p3, tx);
    rowD[m] = crd(p0, p1, p2, p3, tx) / P.cell;
  }
  out.h = cr(rowV[0], rowV[1], rowV[2], rowV[3], tz);
  out.gz = crd(rowV[0], rowV[1], rowV[2], rowV[3], tz) / P.cell;
  out.gx = cr(rowD[0], rowD[1], rowD[2], rowD[3], tz);
  return out;
}
export function sampleBase(x, z, out) {
  if (state.patchOn && state.PATCH && samplePatch(state.PATCH, x, z, out)) return out;
  sampleGrid(H, NX, NZ, X0, Z0, CELL, x, z, out);
  if (state.patchOn && RUN_DH) {
    const fx = clamp((x - X0) / CELL, 0, NX - 1.001), fz = clamp((z - Z0) / CELL, 0, NZ - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j, k = j * NX + i;
    const a = RUN_DH[k], b = RUN_DH[k + 1], c = RUN_DH[k + NX], d = RUN_DH[k + NX + 1];
    out.h += ((a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz) / 100;
    out.gx += ((b - a) * (1 - tz) + (d - c) * tz) / (100 * CELL);
    out.gz += ((c - a) * (1 - tx) + (d - b) * tx) / (100 * CELL);
  }
  if (PADS.length) out.h = grade(x, z, out.h);
  return out;
}
// Shaped building sites: inside a site's rectangle (its own frame: u across, v along, turned by yaw) the snow takes
// the real ground's shape from a laser scan (data/site_*.js, cm relative to the site's origin) around the height y,
// and eases back to the game's ground across A metres. down < 1 softens the fall below the origin, where the real
// site was filled for the building. Applied to the 2 m tiles as they load and to the 10 m fallback, so the mesh, the
// physics and everything placed on the ground agree.
export const PADS = [];
export function addPad(x, z, yaw, u0, u1, v0, v1, A, site, down = 1) {
  const c = Math.cos(yaw), s = Math.sin(yaw), r = Math.hypot(Math.max(-u0, u1), Math.max(-v0, v1)) + A;
  const pad = { x, z, c, s, u0, u1, v0, v1, A, r, site, down, y: sampleGrid(H, NX, NZ, X0, Z0, CELL, x, z, { h: 0, gx: 0, gz: 0 }).h };
  PADS.push(pad);
  return pad;
}
// the site's own ground height at u, v (its frame)
export function padH(p, u, v) {
  const S = p.site, fu = clamp((u - S.u0) / S.step, 0, S.nu - 1.001), fv = clamp((v - S.v0) / S.step, 0, S.nv - 1.001);
  const i = Math.floor(fu), j = Math.floor(fv), tu = fu - i, tv = fv - j, k = j * S.nu + i, m = S.cm;
  const rel = ((m[k] * (1 - tu) + m[k + 1] * tu) * (1 - tv) + (m[k + S.nu] * (1 - tu) + m[k + S.nu + 1] * tu) * tv) / 100;
  return p.y + (rel < 0 ? rel * p.down : rel);
}
export function grade(x, z, h) {
  for (const p of PADS) {
    const dx = x - p.x, dz = z - p.z;
    if (Math.abs(dx) > p.r || Math.abs(dz) > p.r) continue;
    const u = p.c * dx - p.s * dz, v = p.s * dx + p.c * dz, d = Math.hypot(Math.max(p.u0 - u, 0, u - p.u1), Math.max(p.v0 - v, 0, v - p.v1));
    if (d >= p.A) continue;
    const t = d / p.A, e = t * t * (3 - 2 * t);
    h = padH(p, u, v) * (1 - e) + h * e;
  }
  return h;
}
// Ullrhof (see addUllrhof in buildings.js): a gentle bench round the entrance and east side, rising to the upper
// floor's level at the west entrance
export const ULLRHOF_PAD = addPad(450.3, -3131.0, -15 * Math.PI / 180, -34, 20, -46, 14, 18, SITE_ULLRHOF, 0.6);
// Elk Camp gondola top (see gondolaStation in buildings.js): the real level bench the terminal and its two buildings
// stand on, with the drop behind them to the north and east. Origin at the gondola's top point, v along the line.
export const ELK_CAMP_PAD = addPad(2850.1, -2885.1, 20.403 * Math.PI / 180, -44, 52, -46, 42, 20, SITE_ELK_CAMP);
// Top of Elk Camp lodge (addElkTopLodge in buildings.js): the real forecourt, level across the lodge's front, and the
// drop under its east deck. Origin at the lodge's mapped block, v toward its front.
addPad(3581.2, -853.5, 17.8 * Math.PI / 180, -12, 18, -14, 22, 10, SITE_ELK_TOP);
// Stations sit on a flat deck that eases back to the natural ground across an apron, so you can ski on and off.
export const STATIONS = [];
export const stB = { h: 0, gx: 0, gz: 0 };
export function stationAt(x, z) {
  for (const st of STATIONS) if (x > st.bx0 && x < st.bx1 && z > st.bz0 && z < st.bz1) return st;
  return null;
}
// m outside a station's deck, in the station's frame
export function deckDist(st, x, z) {
  const dx = x - st.x, dz = z - st.z, u = st.c * dx - st.s * dz, v = st.s * dx + st.c * dz;
  return Math.hypot(Math.max(st.u0 - u, 0, u - st.u1), Math.max(st.v0 - v, 0, v - st.v1));
}
export function stationH(st, x, z) {
  const t = Math.min(1, deckDist(st, x, z) / st.A), e = st.follow + (1 - st.follow) * t * t * (3 - 2 * t);   // the deck keeps part of the natural roll, so it is never dead flat
  return st.y * (1 - e) + sampleBase(x, z, stB).h * e;
}
// Solid boxes: centre x, y, z, half sizes hx, hy, hz, yaw as c, s.
export const SOLIDS = [];
export function nearSolid(x, z, pad) {
  return SOLIDS.some((b) => { if (b.what === 'rope' || b.what === 'fence') return false;   // ropes and fences don't keep buildings and signs away
    const dx = x - b.x, dz = z - b.z; return Math.abs(b.c * dx - b.s * dz) < b.hx + pad && Math.abs(b.s * dx + b.c * dz) < b.hz + pad; });
}
// inside a building or station box, padded (ropes, fences and bridge walls aside): keeps trees off walls
export function inBuilding(x, z, pad) {
  return solidsAt(x, z).some((b) => { if (b.what === 'rope' || b.what === 'fence' || b.what === 'bridge wall') return false;
    const dx = x - b.x, dz = z - b.z; return Math.abs(b.c * dx - b.s * dz) < b.hx + pad && Math.abs(b.s * dx + b.c * dz) < b.hz + pad; });
}
// SOLIDS bucketed in 32 m cells, each box in every cell its reach (plus 1 m for the body) touches, in SOLIDS order;
// rebuilt whenever boxes are added
const SOLID_CELL = 32, solidGrid = new Map(), NO_SOLIDS = [];
let solidGridN = -1;
export function solidsAt(x, z) {
  if (solidGridN !== SOLIDS.length) {
    solidGrid.clear();
    SOLIDS.forEach((b) => {
      const R = b.hx + b.hz + 1;
      for (let j = Math.floor((b.z - R) / SOLID_CELL); j <= Math.floor((b.z + R) / SOLID_CELL); j++)
        for (let i = Math.floor((b.x - R) / SOLID_CELL); i <= Math.floor((b.x + R) / SOLID_CELL); i++) {
          const k = cellKey(i, j);
          if (!solidGrid.has(k)) solidGrid.set(k, []);
          solidGrid.get(k).push(b);
        }
    });
    solidGridN = SOLIDS.length;
  }
  return solidGrid.get(cellKey(Math.floor(x / SOLID_CELL), Math.floor(z / SOLID_CELL))) || NO_SOLIDS;
}
function solidTop(x, z, out, feet) {
  for (const b of solidsAt(x, z)) {
    const dx = x - b.x, dz = z - b.z;
    if (Math.abs(dx) > b.hx + b.hz || Math.abs(dz) > b.hx + b.hz) continue;
    const u = b.c * dx - b.s * dz, v = b.s * dx + b.c * dz;
    if (Math.abs(u) > b.hx || Math.abs(v) > b.hz) continue;
    const top = b.y + b.hy;
    if (top > out.h && feet >= top - 0.4) { out.h = top; out.gx = 0; out.gz = 0; }
  }
  return out;
}
// ---------- Wood Rd bridge ----------
// Ski bridges from runs.js (tools/runs/woodrd.py): a deck centreline every 1 m as [x, z, top y, snow y under it], its
// half width and thickness, the point over the road and half the arch's span. The road is cut into the snow below,
// so the deck is ground only from above, like box tops.
export const BRIDGES = ((RUN_DATA && RUN_DATA.bridges) || []).map(([q, hw, t, kx, arch]) => {
  const n = q.length / 4, P = [];
  for (let k = 0; k < n; k++) P.push({ x: q[4 * k], z: q[4 * k + 1], y: q[4 * k + 2], g: q[4 * k + 3] });
  const xs = P.map((p) => p.x), zs = P.map((p) => p.z);
  return { P, hw, t, kx, arch, bx0: Math.min(...xs) - hw, bx1: Math.max(...xs) + hw, bz0: Math.min(...zs) - hw, bz1: Math.max(...zs) + hw };
});
function bridgeTop(x, z, out, feet) {
  for (const b of BRIDGES) {
    if (x < b.bx0 || x > b.bx1 || z < b.bz0 || z > b.bz1) continue;
    let best = 1e9, y = 0, gx = 0, gz = 0;
    for (let k = 0; k < b.P.length - 1; k++) {
      const p = b.P[k], q = b.P[k + 1], dx = q.x - p.x, dz = q.z - p.z, L2 = dx * dx + dz * dz;
      const t = clamp(((x - p.x) * dx + (z - p.z) * dz) / L2, 0, 1), ex = x - p.x - t * dx, ez = z - p.z - t * dz, d = ex * ex + ez * ez;
      if (d < best) { best = d; y = p.y + t * (q.y - p.y); const s = (q.y - p.y) / L2; gx = dx * s; gz = dz * s; }
    }
    if (best > b.hw * b.hw || y < out.h || feet < y - 0.5) continue;
    out.h = y; out.gx = gx; out.gz = gz;
  }
  return out;
}
// ---------- Kickers, snow lips and moguls ----------
// Kickers: three sizes on Cabin's freestyle strip, part of the snow so physics launches off the lip.
// Snow lips: the same shape built up on a natural roll-over, plain snow with no mats (Jack's laser notes).
// Moguls: a field of bumps across a run (Jack's laser notes).
// Feature frame: u down the fall line from its foot, v across, w up; each feature's hAt(u, v) is its lift.
const KICK_SIZES = {
  small: { h: 1.0, a: 22, w: 4 },                              // about 11 m of air at 25 mph
  medium: { h: 2.0, a: 27, w: 6 },                             // about 14 m
  large: { h: 3.5, a: 32, w: 8, table: 8, land: 20 },          // table + landing: clears from about 31 mph
  xl: { h: 4.5, a: 32, w: 10, table: 12, land: 22 },           // the park's biggest tabletop
  lip: { h: 1.5, a: 20, w: 10, back: 35, plain: true },        // a natural lip raised 1.5 m, back into the slope it rolls onto
  lipS: { h: 1.0, a: 20, w: 10, back: 35, plain: true },       // the same, 1 m
};
const KICK_AT = [                                              // m down the run from its top, or the lip's edge at a spot
  { run: 'Cabin', d: 330, size: 'medium', face: [0.332, -0.943] },   // face: the course from the jump line to the bridge
  { run: 'Cabin', d: 720, size: 'large' },
  { run: 'Cabin', d: 1290, size: 'small' },
  // the park's jump zones from the trail map (Jack 2026-11-11): M/L top, M/L mid, M/L lower, S/M bottom, each pair side by
  // side; the Cabin kickers above make one of each pair
  { at: [517.0, -3412.0], size: 'large', face: [0.332, -0.943] },     // top, beside Cabin's medium
  // mid, below the bridge: beside Coney Express and bigger (Jack's Coney video, 2027-01-02: the big jump sits right beside
  // the lift line), on the roll 40 m below the bridge, where the scan ground's run-in is steep enough to fly them
  { at: [526.0, -3694.0], size: 'large', along: 'Cabin' },
  { at: [543.0, -3686.0], size: 'xl', along: 'Cabin' },
  { at: [591.0, -3786.0], size: 'medium', along: 'Cabin' },    // lower, beside Cabin's large
  { at: [896.0, -4265.0], size: 'medium', along: 'Cabin' },    // bottom, beside Cabin's small
  { at: [2417.7, -3868.7], size: 'lip' },                      // laser note 8 (2026-10-27): "can we make it a bit larger?"
  { at: [3288.9, -4782.7], size: 'lipS' },                     // laser note 17: the roll-over Jack liked, smoothed away
                                                               // when the snow past it became a run, built back
  { at: [400.8, -3289.1], size: 'small', toward: [465.2, -3339.0] },   // terrain park jump line beside the jibs (batch 4,
  { at: [465.2, -3339.0], size: 'medium', toward: [533, -3422] },      // park.js), then on to Cabin's medium kicker
];
const MOGUL_AT = [                                             // centre, length down the fall line, width across
  { at: [-30.5, -2186.9], len: 60, wide: 32 },                 // Mick's Gully, laser note 24 (2026-10-27)
];
const MOGUL = { h: 0.8, wave: 5, fade: 6 };                    // m: bump height, spacing along a row, edge fade
export const KICK_LIP = 1.2;                                          // m of mat up to the lip
export const KICKERS = [];
export const GROUND_ADD = [];                                         // more shaped snow added in sample(): fn(x, z, out, feet)
{
  const kB = { h: 0, gx: 0, gz: 0 };
  // fall line averaged over 20 m
  const fall = (x, z) => {
    let gx = 0, gz = 0;
    for (let a = -10; a <= 10; a += 5) for (let b = -10; b <= 10; b += 5) { sampleBase(x + a, z + b, kB); gx += kB.gx; gz += kB.gz; }
    const g = Math.hypot(gx, gz) || 1;
    return [-gx / g, -gz / g];
  };
  const bounds = (k, r) => Object.assign(k, { bx0: k.x - r, bx1: k.x + r, bz0: k.z - r, bz1: k.z + r });
  // Park kickers face along the course, not straight down the fall line (Jack's laser notes batch 6, pin 3): a kicker on
  // a run (run, or along) faces along its nearest stretch; toward: faces a point; face: a given direction
  const runDir = (name, x, z) => {
    const run = (MAP.runs || []).find((r) => r.name === name);
    if (!run) return null;
    let best = 1e9, d = null;
    for (let i = 0; i < run.points.length - 1; i++) {
      const [ax, az] = run.points[i], [bx, bz] = run.points[i + 1], l = Math.hypot(bx - ax, bz - az);
      if (l < 1e-6) continue;
      const t = Math.max(0, Math.min(l, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l)), e = Math.hypot(x - ax - (bx - ax) * t / l, z - az - (bz - az) * t / l);
      if (e < best) { best = e; d = [(bx - ax) / l, (bz - az) / l]; }
    }
    return d;
  };
  const faceOf = (at, x, z) => at.face ? at.face : at.toward ? (([dx, dz]) => { const l = Math.hypot(dx, dz); return [dx / l, dz / l]; })([at.toward[0] - x, at.toward[1] - z])
    : (at.run || at.along) ? runDir(at.run || at.along, x, z) || fall(x, z) : fall(x, z);
  for (const at of KICK_AT) {
    let x, z;
    const S = KICK_SIZES[at.size], A = S.a * Math.PI / 180;
    const R = S.h / (1 - Math.cos(A)), L = R * Math.sin(A);
    if (at.run) {
      const run = (MAP.runs || []).find((r) => r.name === at.run);
      if (!run) continue;
      let left = at.d; x = run.points[0][0]; z = run.points[0][1];
      for (let i = 0; i < run.points.length - 1 && left > 0; i++) {
        const [ax, az] = run.points[i], [bx, bz] = run.points[i + 1], len = Math.hypot(bx - ax, bz - az), f = Math.min(1, left / len);
        x = ax + (bx - ax) * f; z = az + (bz - az) * f; left -= len;
      }
    } else {
      // the foot sits L back from the given edge
      const [fx, fz] = faceOf(at, at.at[0], at.at[1]);
      x = at.at[0] - fx * L; z = at.at[1] - fz * L;
    }
    const [fx, fz] = faceOf(at, x, z);
    const back = S.table ? Math.tan(S.land * Math.PI / 180) : Math.tan((S.back || 50) * Math.PI / 180);
    const top = L + (S.table || 0), end = top + S.h / back;
    const prof = (u) => u <= 0 ? 0 : u <= L ? R - Math.sqrt(R * R - u * u) : u <= top ? S.h : Math.max(0, S.h - (u - top) * back);
    const hw = S.w / 2;
    const hAt = (u, v) => u <= 0 || u >= end ? 0 : Math.max(0, prof(u) - Math.max(0, Math.abs(v) - hw));
    const k = { x, z, fx, fz, hw, h: S.h, L, end, prof, hAt, size: at.size, plain: !!S.plain, mode: -1, mesh: null };
    KICKERS.push(bounds(k, Math.hypot(end, hw + S.h)));
  }
  for (const at of MOGUL_AT) {
    const [fx, fz] = fall(at.at[0], at.at[1]), hw = at.wide / 2, end = at.len, w = 2 * Math.PI / MOGUL.wave;
    const x = at.at[0] - fx * end / 2, z = at.at[1] - fz * end / 2;
    // staggered rows: bumps where both waves crest together, troughs between; faded in over the edges
    const hAt = (u, v) => {
      if (u <= 0 || u >= end || Math.abs(v) >= hw) return 0;
      const f = ease(Math.min(u, end - u) / MOGUL.fade) * ease((hw - Math.abs(v)) / MOGUL.fade);
      return MOGUL.h * f * (0.5 + 0.5 * Math.cos(w * u) * Math.cos(w * v));
    };
    const k = { x, z, fx, fz, hw: hw - MOGUL.h, h: MOGUL.h, L: 0, end, prof: () => 0, hAt, size: 'moguls', plain: true, mode: -1, mesh: null };
    KICKERS.push(bounds(k, Math.hypot(end, hw)));
  }
}
export function kickH(k, x, z) {
  const dx = x - k.x, dz = z - k.z;
  return k.hAt(dx * k.fx + dz * k.fz, dz * k.fx - dx * k.fz);
}
function addKick(x, z, out) {
  for (const k of KICKERS) {
    if (x < k.bx0 || x > k.bx1 || z < k.bz0 || z > k.bz1) continue;
    const h = kickH(k, x, z), E = 0.05;
    if (h <= 0 && kickH(k, x + E, z) <= 0 && kickH(k, x, z + E) <= 0) continue;
    out.h += h; out.gx += (kickH(k, x + E, z) - h) / E; out.gz += (kickH(k, x, z + E) - h) / E;
  }
  return out;
}
// The ground at x, z: height and slope. Box tops, bridge decks and rail tops count only for a body whose feet are at
// height `feet` (from above); without it, only the snow.
export function sample(x, z, out = samp, feet = null) {
  const st = STATIONS.length ? stationAt(x, z) : null;
  if (!st) sampleBase(x, z, out);
  else {
    const h = stationH(st, x, z), E = 0.3;
    out.h = h; out.gx = (stationH(st, x + E, z) - h) / E; out.gz = (stationH(st, x, z + E) - h) / E;
  }
  if (KICKERS.length) addKick(x, z, out);
  for (const f of GROUND_ADD) f(x, z, out, feet);
  if (BRIDGES.length && feet !== null) bridgeTop(x, z, out, feet);
  return feet !== null && SOLIDS.length ? solidTop(x, z, out, feet) : out;
}
export const groundY = (x, z, feet = null) => sample(x, z, { h: 0, gx: 0, gz: 0 }, feet).h;
export function normalFrom(s, out) {
  return out.set(-s.gx, 1, -s.gz).normalize();
}
export function surfaceAt(x, z) {
  const e = patchEdge(x, z);
  return (e === undefined ? POWDER[cellAt(x, z)] : e > 0) ? SNOW.powder : SNOW.groomed;
}
export const offMap = (x, z) => x < X0 + EDGE_MARGIN || x > X1 - EDGE_MARGIN || z < Z0 + EDGE_MARGIN || z > Z1 - EDGE_MARGIN;
export const PAGE = 32;
export const treeCells = new Map();                  // 8 m cells -> trees, for collisions
export function addObstacle(t) {
  const ck = cellKey(Math.floor(t.x / 8), Math.floor(t.z / 8));
  if (!treeCells.has(ck)) treeCells.set(ck, []);
  treeCells.get(ck).push(t);
}
export const LIFT_CUT = new Uint8Array(NX * NZ);
// no trees on the walk up to Ullrhof's two entrances (site frame: the uphill west door, the plaza in front)
for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
  const p = ULLRHOF_PAD, dx = X0 + i * CELL - p.x, dz = Z0 + j * CELL - p.z;
  if (Math.abs(dx) > p.r || Math.abs(dz) > p.r) continue;
  const u = p.c * dx - p.s * dz, v = p.s * dx + p.c * dz;
  if ((u > -48 && u < -22 && v > -30 && v < -2) || (u > -36 && u < 22 && v > -2 && v < 18)) LIFT_CUT[j * NX + i] = 1;
}
export const PCELL = 2, BLEND = 18, BERM_W = 1.6;
// signed m to the nearest groomed edge on the 2 m tiles, undefined elsewhere
export function patchEdge(x, z) {
  const P = state.PATCH;
  if (!state.patchOn || !P) return undefined;
  const fx = (x - P.x0) / PCELL, fz = (z - P.z0) / PCELL, i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
  const c00 = P.at(i, j), c10 = P.at(i + 1, j), c01 = P.at(i, j + 1), c11 = P.at(i + 1, j + 1), E = P.edge;
  if (c00 < 0 || c10 < 0 || c01 < 0 || c11 < 0) return undefined;
  return (E[c00] * (1 - tx) + E[c10] * tx) * (1 - tz) + (E[c01] * (1 - tx) + E[c11] * tx) * tz;
}
