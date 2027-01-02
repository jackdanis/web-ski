// The terrain park down Cabin (Jack's laser notes batch 4, 2026-10-28): boxes and rails in two lanes down Cabin, a jump
// line beside it (kickers in world.js KICK_AT), the snow updrift between the park and Lunchline (Upper), and the snow
// bridge that carries the park over Lunchline's culvert toward the large kicker. The fence is in runs.js.
// Snow shapes are KICKERS with their own lift; boxes, rails and the snow over the culvert are ground only from above.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { state } from './state.js';
import { GROUND_ADD, KICKERS, SOLIDS, sampleBase, samplePatch } from './world.js';
import { camera, scene } from './scene.js';
import { DARK, RING_FAR, SNOWCAP, STEEL, TILES, merge, modelMat, part } from './buildings.js';

const ease = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const bB = { h: 0, gx: 0, gz: 0 };
const base = (x, z) => sampleBase(x, z, bB).h;
// fall line averaged over 20 m
function fall(x, z) {
  let gx = 0, gz = 0;
  for (let a = -10; a <= 10; a += 5) for (let b = -10; b <= 10; b += 5) { sampleBase(x + a, z + b, bB); gx += bB.gx; gz += bB.gz; }
  const g = Math.hypot(gx, gz) || 1;
  return [-gx / g, -gz / g];
}

// ---------- layout ----------
// Makaha's spec (Jack picked 2026-10-28): a progressive line of three midsized jumps (KICK_AT), about 15 jibs of
// all shapes in two lanes down Cabin, and transition features. Jibs: start, length, half width the skis hold, shape
// of the top over a straight line between the snow at both ends, box or rail (tube: a fat rail)
const JIBS = [
  { at: [362.5, -3280.0], len: 8, hw: 0.6, shape: 'down', kind: 'box' },     // lane on Cabin's line
  { at: [378.8, -3299.0], len: 10, hw: 0.3, shape: 'down', kind: 'rail' },
  { at: [397.6, -3315.5], len: 10, hw: 0.3, shape: 'rainbow', kind: 'rail' },
  { at: [416.4, -3332.0], len: 12, hw: 0.6, shape: 'aframe', kind: 'box' },
  { at: [436.5, -3346.7], len: 12, hw: 0.3, shape: 'kink', kind: 'rail' },
  { at: [457.5, -3360.2], len: 10, hw: 0.9, shape: 'down', kind: 'box' },
  { at: [478.5, -3373.8], len: 10, hw: 0.4, shape: 'down', kind: 'tube' },
  { at: [499.5, -3387.3], len: 14, hw: 0.3, shape: 'flat', kind: 'rail' },
  { at: [361.1, -3298.4], len: 7, hw: 0.3, shape: 'down', kind: 'rail' },     // lane on the right
  { at: [380.0, -3317.4], len: 12, hw: 0.6, shape: 'flat', kind: 'box' },
  { at: [398.8, -3333.9], len: 12, hw: 0.6, shape: 'kink', kind: 'box' },
  { at: [419.4, -3351.1], len: 10, hw: 0.6, shape: 'rainbow', kind: 'box' },
  { at: [440.4, -3364.7], len: 10, hw: 0.3, shape: 'down', kind: 'rail' },
  { at: [461.4, -3378.2], len: 12, hw: 0.3, shape: 'aframe', kind: 'rail' },
  { at: [482.4, -3391.8], len: 10, hw: 0.4, shape: 'flat', kind: 'tube' },
];
// Rebuild (Jack 2026-11-11, from his four park photos): the start under Coney Express's top terminal with a red gate,
// the red wall ride beside it, and a red down box beside a wooden stair set under the lift
JIBS.push({ at: [325.0, -3296.0], len: 11, hw: 0.3, shape: 'down', kind: 'box', stairs: true });
const GATE = { at: [349.0, -3276.0], half: 11, h: 4.2 };     // drop-in centre, half width across the fall line, banner top
// wall ride: a red panel along the fall line, its low edge on the snow, rising 'tilt' m across its width toward +v
const WALL = { at: [372.0, -3318.0], len: 14, hw: 1.3, tilt: 2.4, shape: 'flat0', kind: 'wall' };
JIBS.push(WALL);
const RAIL_START = 0.15;                     // m over the snow where a jib starts, so skis ride on: the snow ramp's top
// m over the straight snow line at u (0..1 along)
const SHAPES = {
  down: (u) => 0.15 + 0.6 * u,                                       // rises off the slope, the top falling less steeply
  flat: (u) => 0.15 + 1.0 * u,                                       // nearly level
  rainbow: (u) => 0.2 + 0.1 * u + 0.8 * Math.sin(Math.PI * u),
  aframe: (u) => u < 0.35 ? 0.15 + 0.85 * u / 0.35 : u < 0.65 ? 1.0 + 0.3 * (u - 0.35) / 0.3 : 1.3 - 0.9 * (u - 0.65) / 0.35,
  flat0: (u) => 0.02 + 0.6 * u,                                     // the wall's low edge, on the snow
  kink: (u) => u < 0.45 ? 0.15 + 1.0 * u / 0.45 : 1.15 - 0.4 * (u - 0.45) / 0.55,
};
// transition features: three rollers before the jump line, a spine near the bottom of the lanes
const ROLLERS = { pts: [[372.8, -3258.2], [389.0, -3277.2]], n: 3, h: 1.2, w: 6 };
const SPINE = { at: [510.9, -3406.6], half: 7, h: 1.6, w: 4.5 };
// the updrift (pin 5) between the park and Lunchline: polyline, height, half width at the base, ends eased over
const BERM = { pts: [[550, -3385], [556, -3430], [545, -3470], [532, -3492]], h: 2.5, w: 7.5, ends: 12 };
// the bridge (pin 6): Lunchline (Upper) runs through a short arched tunnel under a stone bridge (Jack's Coney Express
// and Lunchline videos, 2026-12-28: grey stone headwalls, a light concrete arch, a dark railing along the deck), and the
// park rides over it on one bank of packed snow: up from below Cabin's medium kicker, keeping right, over the culvert,
// then down toward the large kicker. over: the bank point above the culvert; top: half width of the bank's flat top;
// side: m the bank's sides drop per m
const BANK = { pts: [[505, -3478], [504, -3510], [505.5, -3542], [505, -3592]], over: 2, top: 8, side: 0.5 };
// along Lunchline; m of snow over the crown; half: m along Lunchline from c to each portal at the tunnel's middle;
// beyond the portals the bank is cut back from the road in snow slopes of 'cut' m per m, so each portal shows a stone
// headwall. The park crosses Lunchline at a slant, so the portals are skewed to run along the bank (the headwalls and
// their railings follow the park's line, as on the real bridge): a portal's distance along Lunchline changes by skew
// m per m across it
const CULVERT = { c: [505.5, -3542], ax: [-0.625, -0.781], r: 4, half: 7, cover: 2.5, cut: 0.9, skew: 0 };
{
  const C = CULVERT, [p, q] = [BANK.pts[BANK.over - 1], BANK.pts[BANK.over + 1]], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const dx = (q[0] - p[0]) / l, dz = (q[1] - p[1]) / l, along = dx * C.ax[0] + dz * C.ax[1], across = dz * C.ax[0] - dx * C.ax[1];
  C.skew = along / across;
  C.a0 = -C.half - Math.abs(C.skew) * C.r; C.a1 = C.half + Math.abs(C.skew) * C.r;     // the tunnel's reach along its axis
}

// nearest point on a polyline: s along it, d away
function polyline(pts) {
  const segs = [];
  let len = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], l = Math.hypot(bx - ax, bz - az);
    segs.push({ ax, az, dx: (bx - ax) / l, dz: (bz - az) / l, len: l, s0: len });
    len += l;
  }
  const at = [0];
  for (const g of segs) at.push(g.s0 + g.len);
  const near = (x, z, out) => {
    let best = 1e9, s = 0;
    for (const g of segs) {
      const t = Math.min(g.len, Math.max(0, (x - g.ax) * g.dx + (z - g.az) * g.dz)), d = Math.hypot(x - g.ax - g.dx * t, z - g.az - g.dz * t);
      if (d < best) { best = d; s = g.s0 + t; }
    }
    out[0] = s; out[1] = best;
    return out;
  };
  return { len, at, near };
}
const bankLine = polyline(BANK.pts), sOver = bankLine.at[BANK.over];
const bank = { y0: 0, yC: 0, yE: 0 };
function bankHeights() {
  const [p, c, e] = [BANK.pts[0], CULVERT.c, BANK.pts[BANK.pts.length - 1]];
  bank.y0 = base(p[0], p[1]); bank.yC = base(c[0], c[1]) + CULVERT.r + CULVERT.cover; bank.yE = base(e[0], e[1]);
}
bankHeights();
const bankTop = (s) => s <= sOver ? bank.y0 + (bank.yC - bank.y0) * s / sOver : bank.yC + (bank.yE - bank.yC) * (s - sOver) / (bankLine.len - sOver);
const sd = [0, 0];
// the bank's snow surface at a point, culvert or not
function bankY(x, z) {
  bankLine.near(x, z, sd);
  return bankTop(sd[0]) - Math.max(0, sd[1] - BANK.top) * BANK.side;
}
// the snow over the culvert: the bank's surface, never below the metal
function capY(x, z) {
  const C = CULVERT, dx = x - C.c[0], dz = z - C.c[1], a = dx * C.ax[0] + dz * C.ax[1], t = dz * C.ax[0] - dx * C.ax[1];
  const arch = base(C.c[0] + C.ax[0] * a, C.c[1] + C.ax[1] * a) - 0.3 + Math.sqrt(Math.max(0, C.r * C.r - t * t));
  return Math.max(bankY(x, z), arch + 0.2);
}
// a point in the bridge's frame: a along Lunchline from c, less the portals' skew, so the portals sit at a = ±half; t
// across it
const culvAT = (x, z) => {
  const dx = x - CULVERT.c[0], dz = z - CULVERT.c[1], t = dz * CULVERT.ax[0] - dx * CULVERT.ax[1];
  return [dx * CULVERT.ax[0] + dz * CULVERT.ax[1] - t * CULVERT.skew, t];
};
// world x, z of a point in that frame
const culvXZ = (a, t) => { const C = CULVERT, A = a + t * C.skew; return [C.c[0] + C.ax[0] * A - C.ax[1] * t, C.c[1] + C.ax[1] * A + C.ax[0] * t]; };
// the natural ground on the tunnel's axis, level with a point at t across
const axisY = (a, t) => { const C = CULVERT, A = a + t * C.skew; return base(C.c[0] + C.ax[0] * A, C.c[1] + C.ax[1] * A); };
// the most snow the bank may hold over the natural ground beyond the portals: Lunchline's road stays open, with snow
// slopes rising from its edges
function cutH(x, z) {
  const [a, t] = culvAT(x, z);
  return Math.abs(a) <= CULVERT.half ? 1e9 : Math.max(0, Math.abs(t) - (CULVERT.r + 0.5)) * CULVERT.cut;
}
// under the arch
function inCulvert(x, z) {
  const [a, t] = culvAT(x, z);
  return Math.abs(a) <= CULVERT.half && Math.abs(t) < CULVERT.r;
}

// ---------- snow shapes ----------
// a lift that follows a polyline: f(s along, d to the line, x, z) m of snow
function pathFeature(pts, reach, f) {
  const segs = [];
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], len = Math.hypot(bx - ax, bz - az);
    segs.push({ ax, az, dx: (bx - ax) / len, dz: (bz - az) / len, len, s0: total });
    total += len;
  }
  const [px, pz] = pts[0], [qx, qz] = pts[pts.length - 1], L = Math.hypot(qx - px, qz - pz), fx = (qx - px) / L, fz = (qz - pz) / L;
  // the snow grid is drawn across the chord, so it has to reach past the line's widest bend
  const bend = Math.max(...pts.map(([x, z]) => Math.abs((z - pz) * fx - (x - px) * fz)));
  const k = { x: px - fx * reach, z: pz - fz * reach, fx, fz, hw: reach + bend, h: 0, L: 0, end: L + 2 * reach, prof: () => 0, size: 'park', plain: true, mode: -1, mesh: null, len: total };
  k.hAt = (u, v) => {
    const x = k.x + fx * u - fz * v, z = k.z + fz * u + fx * v;
    let best = 1e9, s = 0;
    for (const g of segs) {
      const t = Math.min(g.len, Math.max(0, (x - g.ax) * g.dx + (z - g.az) * g.dz)), ex = x - g.ax - g.dx * t, ez = z - g.az - g.dz * t, d = Math.hypot(ex, ez);
      if (d < best) { best = d; s = g.s0 + t; }
    }
    return best >= reach ? 0 : Math.max(0, f(s, best, x, z));
  };
  const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
  Object.assign(k, { bx0: Math.min(...xs) - reach, bx1: Math.max(...xs) + reach, bz0: Math.min(...zs) - reach, bz1: Math.max(...zs) + reach });
  KICKERS.push(k);
  return k;
}
// updrift: a rounded snow ridge
const bermK = pathFeature(BERM.pts, BERM.w + 1, (s, d) => {
  if (d >= BERM.w) return 0;
  const c = Math.cos(d / BERM.w * Math.PI / 2);
  return BERM.h * ease(Math.min(s, bermK.len - s) / BERM.ends) * c * c;
});
// rollers: smooth humps one after another down the line, eased in at the sides
const rollK = pathFeature(ROLLERS.pts, ROLLERS.w + 1, (s, d) => {
  if (d >= ROLLERS.w) return 0;
  const p = Math.sin(Math.PI * ROLLERS.n * s / rollK.len);
  return ROLLERS.h * p * p * ease((ROLLERS.w - d) / 3);
});
// spine: a rounded snow ridge across the fall line
const spineK = (() => {
  const [fx, fz] = fall(SPINE.at[0], SPINE.at[1]), [x, z] = SPINE.at;
  return pathFeature([[x + fz * SPINE.half, z - fx * SPINE.half], [x - fz * SPINE.half, z + fx * SPINE.half]], SPINE.w + 1, (s, d) => {
    if (d >= SPINE.w) return 0;
    const c = Math.cos(d / SPINE.w * Math.PI / 2);
    return SPINE.h * c * c * ease(Math.min(s, 2 * SPINE.half - s) / 2.5);
  });
})();
// the bank: open where the culvert runs through it, so Lunchline skiers ride the snow inside
const bankK = pathFeature(BANK.pts, BANK.top + 28, (s, d, x, z) => inCulvert(x, z) ? 0 : Math.min(cutH(x, z), bankTop(s) - Math.max(0, d - BANK.top) * BANK.side - base(x, z)));
// Every jib faces along its lane (Jack's laser notes batch 6, pin 3: point them along the course, not down the fall
// line): toward the next jib's start in its lane, the last one as the one before it. The stair box, the wall ride and
// the gate face along the right lane's start.
const unit = (dx, dz) => { const l = Math.hypot(dx, dz); return [dx / l, dz / l]; };
for (const lane of [JIBS.slice(0, 8), JIBS.slice(8, 15)]) lane.forEach((r, i) => {
  const a = lane[Math.min(i, lane.length - 2)], b = lane[Math.min(i, lane.length - 2) + 1];
  r.dir = unit(b.at[0] - a.at[0], b.at[1] - a.at[1]);
});
const LANE_DIR = JIBS[8].dir;
for (const r of JIBS) if (!r.dir) r.dir = LANE_DIR;
// a short snow ramp up to each jib's start (not the wall, whose low edge is on the snow)
for (const r of JIBS) {
  if (r.kind === 'wall') continue;
  const [fx, fz] = r.dir, [x, z] = r.at, w = r.hw + 0.6, RL = 3;
  const k = pathFeature([[x - fx * RL, z - fz * RL], [x, z]], w + 0.5, (s, d) => d >= w ? 0 : RAIL_START * Math.min(1, s / RL) * ease((w - d) / 0.4));
  r.ramp = k;
}
// ---------- boxes, rails and the snow over the culvert: ground only from above ----------
// each: start x z, unit dir, length, half width, top y at both ends (set when the snow under them is known)
const tops = [];
for (const r of JIBS) {
  const [fx, fz] = r.dir;
  r.top = { x: r.at[0], z: r.at[1], fx, fz, len: r.len, hw: r.hw, y0: 0, y1: 0, rise: SHAPES[r.shape], tilt: r.tilt || 0, jib: r };
  tops.push(r.top);
}
function setTops() {
  for (const r of JIBS) {
    const t = r.top;
    t.y0 = base(t.x, t.z); t.y1 = base(t.x + t.fx * t.len, t.z + t.fz * t.len);
  }
}
setTops();
// v: m across, toward the fall line's left; a wall rises tilt m across its width
// every jib but the wall ride can be ground (Jack C1): skier.js locks her onto these
export const RAILS = tops.filter((t) => t.jib.kind !== 'wall');
export const railY = (t, u) => topY(t, u);
const topY = (t, u, v = 0) => t.y0 + (t.y1 - t.y0) * u / t.len + t.rise(u / t.len) + (t.tilt ? t.tilt * (v + t.hw) / (2 * t.hw) : 0);
const tB = { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 };
const cR = Math.max(-CULVERT.a0, CULVERT.a1) + CULVERT.r;
for (const p of [[CULVERT.c[0] - cR, CULVERT.c[1] - cR], [CULVERT.c[0] + cR, CULVERT.c[1] + cR]]) {
  tB.x0 = Math.min(tB.x0, p[0]); tB.x1 = Math.max(tB.x1, p[0]); tB.z0 = Math.min(tB.z0, p[1]); tB.z1 = Math.max(tB.z1, p[1]);
}
for (const t of tops) for (const [x, z] of [[t.x, t.z], [t.x + t.fx * t.len, t.z + t.fz * t.len]]) {
  tB.x0 = Math.min(tB.x0, x - 5); tB.x1 = Math.max(tB.x1, x + 5); tB.z0 = Math.min(tB.z0, z - 5); tB.z1 = Math.max(tB.z1, z + 5);
}
GROUND_ADD.push((x, z, out, feet) => {
  if (feet === null || x < tB.x0 || x > tB.x1 || z < tB.z0 || z > tB.z1) return;
  for (const t of tops) {
    const dx = x - t.x, dz = z - t.z, u = dx * t.fx + dz * t.fz, v = dz * t.fx - dx * t.fz;
    if (u < 0 || u > t.len || Math.abs(v) > t.hw) continue;
    const y = topY(t, u, v), g = (topY(t, Math.min(t.len, u + 0.2), v) - topY(t, Math.max(0, u - 0.2), v)) / 0.4, gv = t.tilt / (2 * t.hw);
    if (y <= out.h || feet < y - 0.5) continue;
    out.h = y; out.gx = t.fx * g - t.fz * gv; out.gz = t.fz * g + t.fx * gv;
  }
  if (inCulvert(x, z)) {
    const y = capY(x, z), E = 0.3;
    if (y <= out.h || feet < y - 0.5) return;
    out.h = y; out.gx = (capY(x + E, z) - y) / E; out.gz = (capY(x, z + E) - y) / E;
  }
});

// ---------- meshes ----------
const ARCH = [0.84, 0.84, 0.82], ARCH_IN = [0.7, 0.7, 0.68], STONE = [1.45, 1.43, 1.4], RAILING = [0.17, 0.13, 0.11], BOX_TOP = [0.78, 0.8, 0.84], TUBE = [0.25, 0.42, 0.62];
// Jack's photos: gold rails on gold posts, red-sided boxes, a grey rainbow box, red wall ride and gate, wooden stairs
const GOLD = [0.86, 0.64, 0.22], RED = [0.72, 0.12, 0.1], GREY = [0.58, 0.6, 0.64], WOOD = [0.5, 0.36, 0.24], WOOD_D = [0.3, 0.22, 0.16], WHITE = [0.95, 0.95, 0.97];
// a smooth surface between two edge lines sampled along u: a(u), b(u) give [x,y,z] in world; both windings
function sheet(n, a, b, col, o, tile = -1) {
  const pos = [];
  for (let i = 0; i < n; i++) {
    const p = a(i / n), q = a((i + 1) / n), r = b((i + 1) / n), t = b(i / n);
    for (const v of [p, q, r, p, r, t, p, r, q, p, t, r]) pos.push(v[0] - o[0], v[1] - o[1], v[2] - o[2]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return part(g, col, undefined, tile);
}
const ex = new THREE.Vector3(), ey = new THREE.Vector3(), ez = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), M = new THREE.Matrix4();
// a box from a to b (its centre line), w wide, h tall, local origin o
function beam(a, b, w, h, col, o) {
  ex.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = ex.length();
  ex.normalize(); ez.crossVectors(ex, UP);
  if (ez.lengthSq() < 1e-6) ez.set(0, 0, 1);         // straight up (posts): any level side will do
  ez.normalize(); ey.crossVectors(ez, ex);
  M.makeBasis(ex, ey, ez).setPosition((a[0] + b[0]) / 2 - o[0], (a[1] + b[1]) / 2 - o[1], (a[2] + b[2]) / 2 - o[2]);
  return part(new THREE.BoxGeometry(len, h, w), col, M);
}
const along = (t, u, v, dy = 0) => [t.x + t.fx * u - t.fz * v, topY(t, u, v) + dy, t.z + t.fz * u + t.fx * v];
// unit normal of a portal's line in plan, pointing out of the deck
function portalNormal(sg) {
  const [x0, z0] = culvXZ(sg * CULVERT.half, -1), [x1, z1] = culvXZ(sg * CULVERT.half, 1), l = Math.hypot(x1 - x0, z1 - z0);
  let nx = -(z1 - z0) / l, nz = (x1 - x0) / l;
  if (nx * CULVERT.ax[0] * sg + nz * CULVERT.ax[1] * sg < 0) { nx = -nx; nz = -nz; }
  return [nx, nz];
}
// the railings as bridge walls, in pieces along each portal's line, rebuilt with the mesh
const RAIL_H = 1.1, railBoxes = [];
function railSolids(sg, TW, top, pt) {
  for (let i = railBoxes.length - 1; i >= 0; i--) if (railBoxes[i].sg === sg) { SOLIDS.splice(SOLIDS.indexOf(railBoxes[i]), 1); railBoxes.splice(i, 1); }
  const n = Math.max(2, Math.round(TW)), dt = 2 * TW / n;
  for (let i = 0; i < n; i++) {
    const t0 = -TW + i * dt, t1 = t0 + dt, p = pt(t0, top(t0), -0.25), q = pt(t1, top(t1), -0.25);
    const lo = Math.min(p[1], q[1]), hi = Math.max(p[1], q[1]) + RAIL_H, yaw = Math.atan2(q[0] - p[0], q[2] - p[2]);
    const w = { x: (p[0] + q[0]) / 2, z: (p[2] + q[2]) / 2, y: (lo + hi) / 2, hx: 0.1, hy: (hi - lo) / 2, hz: Math.hypot(q[0] - p[0], q[2] - p[2]) / 2 + 0.05, c: Math.cos(yaw), s: Math.sin(yaw), what: 'bridge wall', sg };
    railBoxes.push(w); SOLIDS.push(w);
  }
}
function buildMesh() {
  const o = [CULVERT.c[0], bank.yC, CULVERT.c[1]], P = [], C = CULVERT, SEG = 16, STEP = 0.5;
  // the tunnel: a smooth concrete half circle on the snow along its axis, seen from both sides
  for (let a = -C.half; a < C.half - 1e-6; a += STEP) {
    const pos = [];
    const ring = (aa) => {
      const R = [];
      for (let k = 0; k <= SEG; k++) {
        const th = Math.PI * k / SEG, t = C.r * Math.cos(th), [x, z] = culvXZ(aa, t);
        R.push([x - o[0], axisY(aa, t) - 0.3 + C.r * Math.sin(th) - o[1], z - o[2]]);
      }
      return R;
    };
    const r0 = ring(a), r1 = ring(a + STEP);
    for (let k = 0; k < SEG; k++) {
      const p = r0[k], q = r0[k + 1], r = r1[k + 1], t = r1[k];
      pos.push(...p, ...q, ...r, ...p, ...r, ...t, ...p, ...r, ...q, ...p, ...t, ...r);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    P.push(part(g, ARCH_IN));
  }
  // the snow packed over it: the bank's surface, never below the arch
  const at = (a, t) => {
    const [x, z] = culvXZ(a, t), arch = axisY(a, t) - 0.3 + Math.sqrt(Math.max(0, C.r * C.r - t * t));
    return [x - o[0], capY(x, z) + 0.05 - o[1], z - o[2], arch - o[1]];
  };
  // a little wider than the arch so it laps over the stepped edge of the bank's snow grid
  const W = C.r + 0.75, cap = [], N = Math.round(2 * W / STEP);
  for (let a = -C.half; a < C.half - 1e-6; a += STEP) for (let k = 0; k < N; k++) {
    const t0 = -W + k * STEP, p = at(a, t0), q = at(a + STEP, t0), r = at(a + STEP, t0 + STEP), t = at(a, t0 + STEP);
    cap.push(...p.slice(0, 3), ...r.slice(0, 3), ...q.slice(0, 3), ...p.slice(0, 3), ...t.slice(0, 3), ...r.slice(0, 3));
    cap.push(...p.slice(0, 3), ...q.slice(0, 3), ...r.slice(0, 3), ...p.slice(0, 3), ...r.slice(0, 3), ...t.slice(0, 3));
  }
  const cg = new THREE.BufferGeometry();
  cg.setAttribute('position', new THREE.Float32BufferAttribute(cap, 3));
  P.push(part(cg, SNOWCAP));
  // each portal: a grey stone headwall up to the snow on the deck and the bank beside it, a light concrete ring round
  // the arch, a dark railing along the deck's edge
  for (const sg of [-1, 1]) {
    const a = sg * C.half, nrm = portalNormal(sg);
    const pt = (t, y, out = 0) => { const [x, z] = culvXZ(a, t); return [x + nrm[0] * out, y, z + nrm[1] * out]; };
    const gy = (t) => { const [x, z] = culvXZ(a, t); return base(x, z); };
    const arch = (t) => axisY(a, t) - 0.3 + Math.sqrt(Math.max(0, C.r * C.r - t * t));
    // the wall's top: the snow just inside the portal, plus a low parapet; it runs out where the bank is down to the cut
    const snowAt = (t) => { const [x, z] = culvXZ(a, t); return Math.abs(t) < C.r + 0.75 ? capY(x, z) : bankY(x, z); };
    const over = (t) => snowAt(t) - gy(t) - Math.max(0, Math.abs(t) - (C.r + 0.5)) * C.cut;
    let TW = C.r + 0.5;
    while (TW < 30 && Math.max(over(TW + 0.5), over(-TW - 0.5)) > 0.2) TW += 0.5;
    const top = (t) => Math.max(gy(t) + 0.3, snowAt(t) + 0.35), TH = 0.7;
    const n = Math.round(2 * TW / 0.5);
    // face: from the top down to the arch under it, or into the snow beside it; back face and top cap make it solid-looking
    const bot = (t) => Math.abs(t) < C.r ? arch(t) : gy(t) - 0.5;
    for (let i = 0; i < n; i++) {
      const t0 = -TW + i * 0.5, t1 = t0 + 0.5;
      // split strips that straddle the arch's springing line so the arch edge stays round
      P.push(sheet(4, (u) => pt(t0 + 0.5 * u, top(t0 + 0.5 * u), 0.02), (u) => pt(t0 + 0.5 * u, bot(t0 + 0.5 * u), 0.02), STONE, o, TILES.stone));
      P.push(sheet(1, (u) => pt(t0 + 0.5 * u, top(t0 + 0.5 * u), 0.02), (u) => pt(t0 + 0.5 * u, top(t0 + 0.5 * u), -TH), STONE, o, TILES.stone));
    }
    // the ring round the arch, a little proud of the stone
    const RING = 0.45, ringPt = (th, rr) => pt(rr * Math.cos(th), axisY(a, rr * Math.cos(th)) - 0.3 + rr * Math.sin(th), 0.1);
    P.push(sheet(SEG * 2, (u) => ringPt(Math.PI * u, C.r), (u) => ringPt(Math.PI * u, C.r + RING), ARCH, o));
    // railing along the deck's edge, the headwall's whole length: posts about every 1.6 m, a top rail and a mid rail; solid
    // (railSolids), so a skier on the deck can't go over the edge
    const RT = TW, PS = 1.6 / Math.hypot(1, C.skew);
    for (let t = -RT; t <= RT + 1e-6; t += PS) {
      const y = top(t), b = pt(t, y, -0.25);
      P.push(beam(b, [b[0], y + 1.1, b[2]], 0.08, 0.08, RAILING, o));
    }
    for (const h of [1.05, 0.55]) for (let t = -RT; t < RT - 1e-6; t += PS / 2) {
      P.push(beam(pt(t, top(t) + h, -0.25), pt(t + PS / 2, top(t + PS / 2) + h, -0.25), 0.06, 0.06, RAILING, o));
    }
    railSolids(sg, TW, top, pt);
  }
  // boxes and the wall: one smooth top, sides down into the snow (no steps); rails and tubes: a gold bar on gold posts
  for (const r of JIBS) {
    const q = r.top, sink = 0.6, n = Math.max(8, Math.round(q.len / 0.5));
    const ground = (p) => [p[0], base(p[0], p[2]) - sink, p[2]];
    if (r.kind === 'box' || r.kind === 'wall') {
      const side = r.kind === 'wall' ? RED : r.shape === 'rainbow' ? GREY : RED, L = (u) => along(q, u * q.len, -q.hw), R = (u) => along(q, u * q.len, q.hw);
      P.push(sheet(n, L, R, r.kind === 'wall' ? RED : BOX_TOP, o));
      P.push(sheet(n, L, (u) => ground(L(u)), side, o));
      P.push(sheet(n, R, (u) => ground(R(u)), side, o));
      for (const u of [0, 1]) P.push(sheet(1, (k) => along(q, u * q.len, -q.hw + 2 * q.hw * k), (k) => ground(along(q, u * q.len, -q.hw + 2 * q.hw * k)), side, o));
      if (r.kind === 'wall') {         // white stripe along the top edge
        P.push(sheet(n, (u) => along(q, u * q.len, q.hw - 0.12, 0.01), (u) => along(q, u * q.len, q.hw, 0.01), WHITE, o));
      }
    } else {
      const t = r.kind === 'tube' ? 0.45 : 0.1;
      for (let i = 0; i < n; i++) P.push(beam(along(q, i * q.len / n, 0, -t / 2), along(q, (i + 1) * q.len / n, 0, -t / 2), t, t, r.kind === 'tube' ? TUBE : GOLD, o));
      for (let u = 0.4; u < q.len; u += Math.max(2.5, (q.len - 0.8) / 3)) {
        const top = along(q, u, 0, -0.1), g = base(top[0], top[2]) - sink;
        P.push(beam([top[0], g, top[2]], top, 0.12, 0.12, GOLD, o));
      }
    }
    // the stair set beside the down box: flat wooden treads stepping down the snow, a dark riser under each
    if (r.stairs) {
      const N = 12, W = 2.6, off = -(q.hw + 0.4 + W / 2);
      for (let i = 0; i < N; i++) {
        const u0 = i * q.len / N, u1 = (i + 1) * q.len / N, c0 = along(q, u0, off), y = base(c0[0], c0[2]) + 0.02;
        const m0 = along(q, (u0 + u1) / 2, off), lo = base(along(q, u1, off)[0], along(q, u1, off)[2]) - 0.3;
        P.push(beam([c0[0], y - 0.05, c0[2]], [along(q, u1, off)[0], y - 0.05, along(q, u1, off)[2]], W, 0.1, WOOD, o));
        P.push(beam([m0[0], (y - 0.1 + lo) / 2, m0[2]], [m0[0] + q.fx * 0.01, (y - 0.1 + lo) / 2, m0[2] + q.fz * 0.01], W, y - 0.1 - lo, WOOD_D, o));
      }
    }
  }
  // the start gate: two red posts and a red banner with a white edge across the drop-in
  {
    const [fx, fz] = LANE_DIR, G = GATE, at = (v, y) => [G.at[0] - fz * v, base(G.at[0] - fz * v, G.at[1] + fx * v) + y, G.at[1] + fx * v];
    for (const sg of [-1, 1]) { const p = at(G.half * sg, 0); P.push(beam([p[0], p[1] - 0.5, p[2]], [p[0], p[1] + G.h, p[2]], 0.4, 0.4, RED, o)); }
    const yl = Math.max(at(-G.half, 0)[1], at(G.half, 0)[1]);
    const a = at(-G.half, 0), b = at(G.half, 0);
    P.push(beam([a[0], yl + G.h - 0.6, a[2]], [b[0], yl + G.h - 0.6, b[2]], 0.15, 1.2, RED, o));
    P.push(beam([a[0], yl + G.h - 1.25, a[2]], [b[0], yl + G.h - 1.25, b[2]], 0.17, 0.12, WHITE, o));
  }
  const mesh = new THREE.Mesh(merge(P), modelMat);
  mesh.position.set(o[0], o[1], o[2]);
  return mesh;
}
// the culvert's sides keep Lunchline skiers inside it, in short pieces along the axis
const culvertWalls = [];
{
  // hz runs along the box's yaw (atan2 of x over z), hx across it
  const C = CULVERT, yaw = Math.atan2(C.ax[0], C.ax[1]), n = Math.round(C.half), hz = C.half / n;
  for (const sg of [-1, 1]) for (let i = 0; i < n; i++) {
    const t = sg * (C.r - 0.3), [x, z] = culvXZ(-C.half + (2 * i + 1) * hz, t);
    const w = { x, z, y: 0, hx: 0.15, hy: 1.2, hz, c: Math.cos(yaw), s: Math.sin(yaw), what: 'culvert' };
    culvertWalls.push(w);
    SOLIDS.push(w);
  }
}
// the headwalls beside each arch
{
  const C = CULVERT;
  for (const sg of [-1, 1]) for (const side of [-1, 1]) {
    const [x0, z0] = culvXZ(sg * C.half, side * C.r), [x1, z1] = culvXZ(sg * C.half, side * (C.r + 5)), yaw = Math.atan2(x1 - x0, z1 - z0);
    const nrm = portalNormal(sg), x = (x0 + x1) / 2 + nrm[0] * 0.35, z = (z0 + z1) / 2 + nrm[1] * 0.35;
    const w = { x, z, y: 0, hx: 0.35, hy: 2, hz: Math.hypot(x1 - x0, z1 - z0) / 2, c: Math.cos(yaw), s: Math.sin(yaw), what: 'bridge', yOff: 1.5 };
    culvertWalls.push(w); SOLIDS.push(w);
  }
}
// gate posts and the wall's high side
{
  const [fx, fz] = LANE_DIR;
  for (const sg of [-1, 1]) {
    const w = { x: GATE.at[0] - fz * GATE.half * sg, z: GATE.at[1] + fx * GATE.half * sg, y: 0, hx: 0.25, hy: GATE.h / 2, hz: 0.25, c: fx, s: -fz, what: 'park gate', yOff: GATE.h / 2 };
    culvertWalls.push(w); SOLIDS.push(w);
  }
  const t = WALL.top, a = { x: t.x + t.fx * t.len / 2 - t.fz * (t.hw + 0.1), z: t.z + t.fz * t.len / 2 + t.fx * (t.hw + 0.1) };
  const w = { ...a, y: 0, hx: t.len / 2, hy: 1.4, hz: 0.12, c: t.fx, s: -t.fz, what: 'wall ride', yOff: 1.2 };
  culvertWalls.push(w); SOLIDS.push(w);
}
const placeWalls = () => { for (const w of culvertWalls) w.y = base(w.x, w.z) + (w.yOff ?? 1.0); };
placeWalls();

// rebuild when the 2 m tiles under the park load or drop, so everything sits on the snow the skier rides
let mode = -1, mesh = null;
const pT = { h: 0, gx: 0, gz: 0 };
function parkGround() {
  if (!state.PATCH || !state.patchOn) return 0;
  for (const p of [...BANK.pts, ...JIBS.map((r) => r.at)]) if (!samplePatch(state.PATCH, p[0], p[1], pT)) return 0;
  return 1;
}
export function updatePark() {
  const m = parkGround();
  if (m !== mode) {
    mode = m;
    bankHeights(); setTops(); placeWalls();
    for (const k of [bermK, rollK, spineK, bankK, ...JIBS.map((r) => r.ramp).filter(Boolean)]) k.mode = -1;     // lifts.js remeshes the snow
    if (mesh) { scene.remove(mesh); mesh.geometry.dispose(); }
    mesh = buildMesh();
    scene.add(mesh);
  }
  mesh.visible = Math.hypot(CULVERT.c[0] - camera.position.x, CULVERT.c[1] - camera.position.z) < RING_FAR;
}
