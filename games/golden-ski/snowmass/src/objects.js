// Objects she can knock about or use, built from the catalog in data/objects.js: cones tumble, banners, poles and gates
// tip and spring back, and the button (play.js inReach) uses map boards and ski racks. Only what she has touched is
// simulated; it goes still once it settles, and a pushed object returns to its spot when she is away and can't see it.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { PLACED, TYPES } from '../data/objects.js';
import { state } from './state.js';
import { BODY, HIT, cellKey, clamp } from './config.js';
import { SOLIDS, groundY, normalFrom, sample } from './world.js';
import { camera, scene } from './scene.js';
import { casters, merge, modelMat, part } from './buildings.js';
import { KIND, atlas, treeMat } from './trees.js';
import { UP, sk } from './skier.js';
import { tumble } from './rigid.js';

const HER_KG = 75;
const TOUCH = {
  LIFT: 0.22,                   // share of a push that goes up: her skis scoop it
  SCOOP_V: 3,                   // m/s: slower pushes only slide it along
  SPIN: 14,                     // rad/s at most, off a hit
  TIP_AT: 0.7,                  // m up (or 60% of a shorter object) she meets one that tips...
  TIP_V: 16,                    // ...and rad/s at most it goes over
  FLAT: 1.45,                   // rad over when it lies on level snow
  USE_V: 5,                     // m/s: faster than this she can't use things
};
const DRAW = 400;               // m objects are drawn to
const SEEN = 200;               // m: past this, moving one back to its spot can't be noticed
const AWAKE_MAX = 15;           // s before anything still moving is stopped

// ---------- Objects ----------
// y and n: the snow under its spot, and its normal. Push: body once knocked, loose until it is put back. Tip: lean is
// how far its top leans over (rad, x and z), leanV its rate.
const CELL = 32, cells = new Map(), awake = new Set();
export const objects = PLACED.map(([type, x, z, face = 0], id) => {
  const T = TYPES[type], [w, r, h] = T.size, yaw = face * Math.PI / 180;
  const o = { id, type, T, x, z, yaw, c: Math.cos(yaw), s: Math.sin(yaw), w, r, h, y: groundY(x, z), n: new THREE.Vector3(0, 1, 0),
    lx: 0, lz: 0, vx: 0, vz: 0, touching: false, loose: false, t: 0, still: 0, dirty: true,
    body: T.reacts === 'push' ? { pos: new THREE.Vector3(), vel: new THREE.Vector3(), q: new THREE.Quaternion(), w: new THREE.Vector3() } : null };
  return o;
});
// where it is now, for finding it again after it has been knocked away
function file(o, x, z) {
  const k = cellKey(Math.floor(x / CELL), Math.floor(z / CELL));
  if (o.cell === k) return;
  if (o.cell !== undefined) cells.get(o.cell).delete(o);
  o.cell = k;
  if (!cells.has(k)) cells.set(k, new Set());
  cells.get(k).add(o);
}
// pushed objects stand on four corners and a point on top; their centre is low, so cones would rather stand up
const COM = 0.3;
const specs = {};
for (const [name, T] of Object.entries(TYPES)) if (T.reacts === 'push') {
  const [, r, h] = T.size, C = [new THREE.Vector3(0, h * (1 - COM), 0)];
  for (const a of [-1, 1]) for (const b of [-1, 1]) C.push(new THREE.Vector3(a * r * 0.85, -h * COM, b * r * 0.85));
  specs[name] = { C, I: new THREE.Vector3((3 * r * r + h * h) / 14, r * r / 2, (3 * r * r + h * h) / 14), SUB: 3, E: T.bounce, MU: T.slide,
    SPIN_DAMP: 0.5, CONTACT_DAMP: 3, WALL_R: r, WALL_E: T.bounce };
}
const g = { h: 0, gx: 0, gz: 0 };
// stand it on its spot: the snow there is finer once its run tiles have loaded
function stand(o) {
  sample(o.x, o.z, g);
  if (!o.dirty && Math.abs(g.h - o.y) < 0.005) return;
  o.y = g.h;
  normalFrom(g, o.n);
  o.loose = false; o.dirty = true;
  if (o.body) {
    o.body.q.setFromUnitVectors(UP, o.n);
    o.body.pos.set(o.x, o.y, o.z).addScaledVector(o.n, o.h * COM);
    o.body.vel.set(0, 0, 0); o.body.w.set(0, 0, 0);
  }
  file(o, o.x, o.z);
}

// ---------- Touching ----------
const at = new THREE.Vector3(), push = new THREE.Vector3(), side = new THREE.Vector3();
// from the nearest point of it to (x, z): distance, direction in push
function gap(o, x, z) {
  let dx = (o.loose ? o.body.pos.x : o.x) - x, dz = (o.loose ? o.body.pos.z : o.z) - z;
  if (o.w) { const u = clamp(-(o.c * dx - o.s * dz), -o.w, o.w); dx += o.c * u; dz -= o.s * u; }
  const d = Math.hypot(dx, dz);
  if (d > 1e-4) push.set(dx / d, 0, dz / d);
  else push.set(Math.sin(sk.heading), 0, -Math.cos(sk.heading));
  return d;
}
// Her body swept along the step against one object.
function touch(o) {
  const R = BODY.R + o.r, n = Math.max(1, Math.ceil(sk.prev.distanceTo(sk.pos) / HIT.SWEEP));
  let d = R;
  for (let k = 1; k <= n; k++) {
    at.lerpVectors(sk.prev, sk.pos, k / n);
    // over the top of it, or under it
    const low = o.loose ? o.body.pos.y - Math.max(o.r, o.h * COM) : o.y;
    const top = o.loose ? o.body.pos.y + Math.max(o.r, o.h * (1 - COM) * o.body.up) : o.y + o.h * Math.cos(Math.hypot(o.lx, o.lz));
    const feet = at.y - (sk.crashed ? 0.3 : 0);
    if (feet > Math.max(top, low + 0.15) || feet + BODY.H < low) continue;
    d = gap(o, at.x, at.z);
    if (d < R) break;
  }
  if (d >= R) { o.touching = false; return; }
  if (o.body) knock(o, R - gap(o, sk.pos.x, sk.pos.z));
  else tip(o);
  o.touching = true;
  if (!awake.has(o)) { awake.add(o); o.t = 0; }
  o.still = 0;
}
// what an object of this weight takes from her speed along push, hit at v m/s
function slow(o, v, bounce) {
  if (!sk.crashed) sk.vel.addScaledVector(push, -(1 + bounce) * v * o.T.weight / (HER_KG + o.T.weight));
}
function knock(o, deep) {
  const b = o.body;
  o.loose = true;
  const v = sk.vel.dot(push) - b.vel.dot(push);
  if (v > 0) {
    const scoop = v > TOUCH.SCOOP_V, e = scoop ? o.T.bounce : 0, dv = (1 + e) * v * HER_KG / (HER_KG + o.T.weight);
    slow(o, v, e);
    b.vel.addScaledVector(push, dv);
    if (scoop) {
      b.vel.y += dv * TOUCH.LIFT;
      // over the front, with a twist toward the side she clipped
      side.crossVectors(UP, push);
      b.w.addScaledVector(side, Math.min(TOUCH.SPIN, dv * 1.5));
      b.w.y += clamp(sk.vel.dot(side), -TOUCH.SPIN, TOUCH.SPIN) * 0.5;
    }
  }
  if (deep > 0) b.pos.addScaledVector(push, deep);   // never inside her
}
function tip(o) {
  // poles go the way she is going; a banner only tips square to its face
  const vx = sk.vel.x, vz = sk.vel.z;
  let v = Math.hypot(vx, vz);
  if (v < 0.1) return;
  if (o.w) { v = vx * o.s + vz * o.c; push.set(o.s, 0, o.c).multiplyScalar(Math.sign(v) || 1); v = Math.abs(v); }
  else push.set(vx / v, 0, vz / v);
  if (!o.touching) slow(o, v, 0);
  // her legs carry it over at least as fast as she moves
  const want = Math.min(TOUCH.TIP_V, v / Math.min(TOUCH.TIP_AT, o.h * 0.6)), is = o.vx * push.x + o.vz * push.z;
  if (is < want) { o.vx += push.x * (want - is); o.vz += push.z * (want - is); }
}

// ---------- One physics step ----------
export function objectStep(dt) {
  const i = Math.floor(sk.pos.x / CELL), j = Math.floor(sk.pos.z / CELL);
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    const list = cells.get(cellKey(i + a, j + b));
    if (list) for (const o of list) touch(o);
  }
  for (const o of awake) {
    o.t += dt;
    if (o.body ? pushStep(o, dt) : tipStep(o, dt)) awake.delete(o);
    o.dirty = true;
  }
}
// true once it has settled
function pushStep(o, dt) {
  const b = o.body, touchesSnow = tumble(b, specs[o.type], dt);
  b.up = Math.abs(side.set(0, 1, 0).applyQuaternion(b.q).y);
  file(o, b.pos.x, b.pos.z);
  o.still = touchesSnow && b.vel.length() < 0.15 && b.w.length() < 0.8 ? o.still + dt : 0;
  if (o.still < 0.4 && o.t < AWAKE_MAX) return false;
  b.vel.set(0, 0, 0); b.w.set(0, 0, 0);
  return true;
}
function tipStep(o, dt) {
  const k = 2 * Math.PI * o.T.spring, spring = o.touching ? 0 : k * k, damp = 2 * o.T.settle * k;
  o.vx += (-spring * o.lx - damp * o.vx) * dt;
  o.vz += (-spring * o.lz - damp * o.vz) * dt;
  o.lx += o.vx * dt; o.lz += o.vz * dt;
  const l = Math.hypot(o.lx, o.lz);
  if (l > 1e-5) {
    // down on the snow, which rises or falls the way it leans
    const dx = o.lx / l, dz = o.lz / l, flat = TOUCH.FLAT + Math.atan((o.n.x * dx + o.n.z * dz) / o.n.y);
    if (l > flat) {
      o.lx = dx * flat; o.lz = dz * flat;
      const out = o.vx * dx + o.vz * dz;
      if (out > 0) { o.vx -= dx * out; o.vz -= dz * out; }
    }
  }
  if (o.touching || l > 0.01 || Math.hypot(o.vx, o.vz) > 0.08) return false;
  o.lx = o.lz = o.vx = o.vz = 0;
  return true;
}

// ---------- The button ----------
// What each `use` does: { label(), run() }, filled in by the files that do it (hudmap.js, play.js).
export const USES = {};
let fixed = null;               // things to use that stand in the collision list
// the use of the nearest thing in reach, or null
export function usable() {
  if (sk.crashed || !sk.grounded || sk.vel.length() > TOUCH.USE_V) return null;
  fixed ||= SOLIDS.flatMap((b) => Object.values(TYPES).filter((T) => T.solid && T.solid === b.what).map((T) => ({ b, T })));
  let best = 1e9, use = null;
  for (const { b, T } of fixed) {
    const dx = sk.pos.x - b.x, dz = sk.pos.z - b.z;
    const d = Math.hypot(Math.max(0, Math.abs(b.c * dx - b.s * dz) - b.hx), Math.max(0, Math.abs(b.s * dx + b.c * dz) - b.hz));
    if (d < T.reach && d < best && Math.abs(sk.pos.y - b.y) < b.hy + 1) { best = d; use = T.use; }
  }
  return use;
}

// ---------- Looks ----------
const BOX = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);
const ORANGE = [1.0, 0.27, 0.05], RED = [0.8, 0.1, 0.08], INK = [0.1, 0.11, 0.14], MESH = [0.17, 0.18, 0.22], CHALK = [0.93, 0.95, 1.0];
const FONT = { S: ['111', '100', '111', '001', '111'], L: ['100', '100', '100', '100', '111'], O: ['111', '101', '101', '101', '111'], W: ['10001', '10001', '10101', '10101', '01110'] };
// SLOW in square letters on both faces of a panel, each readable from its own side
function slowText(wide, mid, off, col) {
  const P = [], word = [...'SLOW'], cols = word.reduce((n, c) => n + FONT[c][0].length + 1, -1), px = wide / cols, py = px * 1.35;
  for (const face of [0, Math.PI]) {
    let x0 = -wide / 2;
    for (const c of word) {
      FONT[c].forEach((row, r) => {
        for (const m of row.matchAll(/1+/g)) {
          const w = m[0].length * px;
          P.push(part(new THREE.PlaneGeometry(w, py).translate(x0 + m.index * px + w / 2, mid + (2 - r) * py, off).rotateY(face), col));
        }
      });
      x0 += (FONT[c][0].length + 1) * px;
    }
  }
  return P;
}
function banner(w, h, cloth, ink) {
  const P = [part(BOX(2 * w, h * 0.66, 0.02, 0, h * 0.26), cloth), ...slowText(w * 1.5, h * 0.59, 0.016, ink)];
  for (const s of [-1, 1]) P.push(part(BOX(0.05, h + 0.15, 0.05, s * w, -0.15), RED));
  return P;
}
const MODELS = {
  cone: ([, r, h]) => [part(BOX(2 * r, 0.04, 2 * r), INK), part(new THREE.CylinderGeometry(r * 0.16, r * 0.78, h - 0.04, 10).translate(0, h / 2 + 0.02, 0), ORANGE)],
  bamboo: ([, , h]) => [part(new THREE.CylinderGeometry(0.02, 0.028, h + 0.3, 6).translate(0, h / 2 - 0.15, 0), INK),
    part(BOX(0.065, 0.16, 0.065, 0, h - 0.18), ORANGE)],
  banner_dark: ([w, , h]) => banner(w, h, MESH, CHALK),
  banner_orange: ([w, , h]) => banner(w, h, ORANGE, INK),
};
// One instanced mesh per look (one draw each), shown while any of its objects is within DRAW.
const looks = new Map();
for (const o of objects) {
  const key = o.T.look;
  if (!looks.has(key)) looks.set(key, { list: [], mesh: null });
  o.slot = looks.get(key).list.push(o) - 1;
}
for (const [key, L] of looks) {
  if (key === 'sprite') {
    // the same camera-facing card as the trees, with a second row of points so its foot stays in the snow
    const geo = new THREE.InstancedBufferGeometry(), card = new THREE.PlaneGeometry(1, 1, 1, 2).translate(0, 0.5, 0);
    for (let k = 2; k < 4; k++) card.attributes.position.setY(k, 0.12);
    geo.index = card.index;
    geo.setAttribute('position', card.attributes.position);
    for (const [name, size] of [['iPos', 4], ['iTex', 4], ['iTip', 3]]) geo.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(L.list.length * size), size));
    L.list.forEach((o) => {
      const r = atlas.rects[KIND[o.type]];
      geo.attributes.iTex.setXYZW(o.slot, r.u0, r.u1, r.aspect, r.v1);
    });
    geo.instanceCount = L.list.length;
    const mat = treeMat.clone();
    mat.uniforms = treeMat.uniforms;
    mat.defines = { TIP: 1 };
    L.mesh = new THREE.Mesh(geo, mat);
  } else L.mesh = new THREE.InstancedMesh(merge(MODELS[key](L.list[0].T.size)), modelMat, L.list.length);
  L.mesh.frustumCulled = false;
  scene.add(L.mesh);
}
// a soft dark spot on the snow under each pushed object
const loose = objects.filter((o) => o.body);
const spots = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 12).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1b2c5c, transparent: true, opacity: 0.35, depthWrite: false }), loose.length);
spots.frustumCulled = false;
scene.add(spots);
loose.forEach((o, k) => { o.spot = k; });

const M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), size = new THREE.Vector3(), axis = new THREE.Vector3();
function draw(o) {
  const { mesh } = looks.get(o.T.look), l = Math.hypot(o.lx, o.lz);
  if (o.T.look === 'sprite') {
    const a = mesh.geometry.attributes, k = l > 1e-5 ? Math.sin(l) / l : 0;
    a.iPos.setXYZW(o.slot, o.x, o.y - 0.1, o.z, o.h);
    a.iTip.setXYZ(o.slot, o.lx * k, Math.cos(l), o.lz * k);
    a.iPos.needsUpdate = a.iTip.needsUpdate = true;
    return;
  }
  if (o.body) {
    p.set(0, -o.h * COM, 0).applyQuaternion(o.body.q).add(o.body.pos);
    M.compose(p, o.body.q, one);
    sample(o.body.pos.x, o.body.pos.z, g, o.body.pos.y);
    spots.setMatrixAt(o.spot, M2.compose(p.set(o.body.pos.x, g.h + 0.03, o.body.pos.z), q.setFromUnitVectors(UP, normalFrom(g, axis)), size.setScalar(o.r * 1.5)));
    spots.instanceMatrix.needsUpdate = true;
  } else {
    q.setFromAxisAngle(UP, o.yaw);
    if (l > 1e-5) q.premultiply(tilt.setFromAxisAngle(axis.set(o.lz / l, 0, -o.lx / l), l));
    M.compose(p.set(o.x, o.y, o.z), q, one);
  }
  mesh.setMatrixAt(o.slot, M);
  mesh.instanceMatrix.needsUpdate = true;
}
const tilt = new THREE.Quaternion(), ahead = new THREE.Vector3();
let tick = 0;
// Once per frame: moves the drawn copies of what moved, and twice a second looks after the rest near her.
export function updateObjects() {
  const slowTick = tick++ % 30 === 0 || state.workAll;   // and at once when the camera jumps
  if (slowTick) {
    camera.getWorldDirection(ahead);
    for (const L of looks.values()) L.mesh.visible = false;
    spots.visible = false;
  }
  for (const o of objects) {
    if (slowTick) {
      const x = o.loose ? o.body.pos.x : o.x, z = o.loose ? o.body.pos.z : o.z, dx = x - camera.position.x, dz = z - camera.position.z, d = Math.hypot(dx, dz);
      if (o.loose && !awake.has(o) && Math.hypot(x - sk.pos.x, z - sk.pos.z) > o.T.reset) {
        const hidden = (px, pz) => { const ex = px - camera.position.x, ez = pz - camera.position.z; return ex * ahead.x + ez * ahead.z < 0 || Math.hypot(ex, ez) > SEEN; };
        if (hidden(x, z) && hidden(o.x, o.z)) { o.dirty = true; stand(o); }
      }
      if (d < DRAW) {
        if (!o.loose && !awake.has(o)) stand(o);
        looks.get(o.T.look).mesh.visible = true;
        if (o.body) spots.visible = true;
      }
    }
    if (o.dirty) { draw(o); o.dirty = false; }
  }
}
for (const o of objects) {
  stand(o);
  if (o.body) o.body.up = 1;                                                        // how upright it is, 0..1
  else casters.push({ x: o.x, z: o.z, h: o.h, w: Math.max(o.w, o.r) });             // what tips has a long shadow on the snow
}
