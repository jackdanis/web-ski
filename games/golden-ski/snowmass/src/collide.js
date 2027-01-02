// Goldie against the world: tree trunks, walls and boxes, and the bail (a tumbling box) when a hit is too hard.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { BAIL, BODY, HIT, PUSH, cellKey, clamp, physics } from './config.js';
import { CELL, NX, NZ, PAGE, SOLIDS, X0, Z0, groundY, sample, treeCells } from './world.js';
import { makePage } from './trees.js';
import { UP, placeSkier, sk } from './skier.js';
import { ballVsSolids, tumble } from './rigid.js';

// ---------- The pill, the plate and the bail box ----------
export const bail = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), q: new THREE.Quaternion(), w: new THREE.Vector3(), still: 0 };
const BAIL_I = new THREE.Vector3((BAIL.T ** 2 + BAIL.L ** 2) / 12, (BAIL.W ** 2 + BAIL.L ** 2) / 12, (BAIL.W ** 2 + BAIL.T ** 2) / 12);
const BOX_C = [];
for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-1, 1]) BOX_C.push(new THREE.Vector3(a * BAIL.W / 2, b * BAIL.T / 2, c * BAIL.L / 2));
const bodyAxis = new THREE.Vector3(), bodyHit = new THREE.Vector3(), bodyP = new THREE.Vector3(), bodyN = new THREE.Vector3();
const bN = new THREE.Vector3(), bA = new THREE.Vector3(), bJ = new THREE.Vector3(), bM = new THREE.Vector3(), bMat = new THREE.Matrix4();
// the pill's up axis, tipped by her lean
export function leanAxis(out, heading = sk.heading) {
  const L = sk.grounded ? sk.lean : 0;
  return out.set(Math.cos(heading) * Math.sin(L), Math.cos(L), Math.sin(heading) * Math.sin(L));
}
// Stopped dead against something (outward normal nx, nz) on a slope: ease round its downhill side.
function slideOff(nx, nz, feet) {
  const s = sample(sk.pos.x, sk.pos.z, undefined, feet);
  const side = (-nz * -s.gx + nx * -s.gz) >= 0 ? 1 : -1;
  sk.vel.x = -nz * side * HIT.SLIDE_OFF;
  sk.vel.z = nx * side * HIT.SLIDE_OFF;
}
// The pill against walls and boxes, swept along the step so fast skiers can't tunnel. Glancing hits slide; square fast
// hits bail. feet: her height, for the ground under her.
export function solidCollide(feet) {
  if (!SOLIDS.length || sk.crashed) return;
  leanAxis(bodyAxis);
  const n = Math.max(1, Math.ceil(sk.prev.distanceTo(sk.pos) / HIT.SWEEP));
  for (let k = 1; k <= n; k++) {
    bodyP.lerpVectors(sk.prev, sk.pos, k / n);
    let depth = 0;
    // three balls up the pill: feet, middle, head
    for (let t = 0; t <= 1; t += 0.5) {
      const h = BODY.R + t * (BODY.H - 2 * BODY.R);
      const d = ballVsSolids(bodyP.x + bodyAxis.x * h, bodyP.y + bodyAxis.y * h, bodyP.z + bodyAxis.z * h, BODY.R, bodyN);
      if (d > depth && Math.abs(bodyN.y) < HIT.WALL) { depth = d; bodyHit.copy(bodyN); }
    }
    if (!depth) continue;
    bodyHit.y = 0;
    if (bodyHit.lengthSq() < 0.09) return;
    bodyHit.normalize();
    sk.pos.copy(bodyP).addScaledVector(bodyHit, depth);
    if (sk.grounded) sk.pos.y = groundY(sk.pos.x, sk.pos.z, feet);
    const into = sk.vel.dot(bodyHit);
    if (into >= 0) return;
    if (physics.crashes && -into > BAIL.HIT) { startBail(bodyHit, -into); return; }
    sk.vel.addScaledVector(bodyHit, -into);
    const along = sk.vel.length();
    sk.vel.multiplyScalar(1 - HIT.SCRUB * (-into / (along - into)));   // square hits scrub more
    if (sk.grounded && Math.hypot(sk.vel.x, sk.vel.z) < HIT.PINNED_V) slideOff(bodyHit.x, bodyHit.z, feet);
    return;
  }
}
// Bail: the pill and plate become one flat box, keeping her speed. A wall hit (n = outward face normal) bounces
// and flips her backward; a bad landing pitches her forward and rolls her toward her slide.
export function startBail(n, hit) {
  leanAxis(bodyAxis);
  bA.set(Math.cos(sk.heading), 0, Math.sin(sk.heading));
  bA.addScaledVector(bodyAxis, -bA.dot(bodyAxis)).normalize();
  bJ.crossVectors(bodyAxis, bA);
  bail.q.setFromRotationMatrix(bMat.makeBasis(bA, bJ, bodyAxis));
  bail.pos.copy(sk.pos).addScaledVector(bodyAxis, BAIL.L / 2 + 0.05);
  bail.vel.copy(sk.vel);
  const speed = Math.hypot(sk.vel.x, sk.vel.z);
  if (n) {
    bail.vel.addScaledVector(n, -(1 + BAIL.WALL_BOUNCE) * bail.vel.dot(n)).multiplyScalar(BAIL.WALL_KEEP);
    bail.w.crossVectors(UP, n).multiplyScalar(clamp(hit * BAIL.WALL_FLIP, BAIL.WALL_FLIP_MIN, BAIL.WALL_FLIP_MAX));
  } else {
    bM.set(sk.vel.x, 0, sk.vel.z).normalize();
    bail.w.crossVectors(UP, bM).multiplyScalar(clamp(speed * BAIL.PITCH, BAIL.PITCH_MIN, BAIL.PITCH_MAX));
    const side = Math.sign(bM.x * Math.cos(sk.heading) + bM.z * Math.sin(sk.heading)) || 1;
    bail.w.addScaledVector(bM, -side * clamp(speed * BAIL.ROLL, BAIL.ROLL_MIN, BAIL.ROLL_MAX));
  }
  bail.w.y += (Math.random() - 0.5) * BAIL.WOBBLE;
  bail.still = 0;
  sk.crashed = true; sk.crashT = 0; sk.landT = 0; sk.grounded = false; sk.grind = null; sk.light = false; sk.ext = sk.tail = sk.swing = 0;
  sk.pos.copy(bail.pos); sk.vel.copy(bail.vel);
}
// The bail box tumbling on its eight corners (rigid.js), until it comes to rest and she gets up.
const BAIL_BODY = { ...BAIL, C: BOX_C, I: BAIL_I };
export function bailStep(dt) {
  sk.crashT += dt;
  const contact = tumble(bail, BAIL_BODY, dt);
  sk.pos.copy(bail.pos); sk.vel.copy(bail.vel);
  bail.still = contact && bail.vel.length() < BAIL.SETTLE_V && bail.w.length() < BAIL.SETTLE_W ? bail.still + dt : 0;
  if ((bail.still > BAIL.SETTLE_T && sk.crashT > BAIL.MIN_T) || sk.crashT > BAIL.MAX) {
    // up again, facing down the fall line
    const s = sample(bail.pos.x, bail.pos.z, undefined, bail.pos.y);
    placeSkier(bail.pos.x, bail.pos.z, Math.atan2(-s.gx, s.gz), PUSH, bail.pos.y);
  }
}

// Trunks: circles BODY.R wider than the trunk, up to HIT.TRUNK_TOP of the tree's height, swept along the step like
// the walls so a fast skier can't pass through a thin one.
const trunkP = new THREE.Vector3();
function trunkAt(p) {
  const ix = Math.floor(p.x / 8), iz = Math.floor(p.z / 8);
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    const list = treeCells.get(cellKey(ix + a, iz + b));
    if (list) for (const t of list) {
      const dx = p.x - t.x, dz = p.z - t.z, r = t.r + BODY.R;
      if (dx * dx + dz * dz < r * r && p.y <= t.y + t.height * HIT.TRUNK_TOP) return true;
    }
  }
  return false;
}
export function treeCollide(feet) {
  // the first point along the step that touches a trunk is where she meets it
  const n = Math.max(1, Math.ceil(sk.prev.distanceTo(sk.pos) / HIT.SWEEP));
  for (let k = 1; k < n; k++) {
    trunkP.lerpVectors(sk.prev, sk.pos, k / n);
    if (trunkAt(trunkP)) { sk.pos.copy(trunkP); break; }
  }
  const ix = Math.floor(sk.pos.x / 8), iz = Math.floor(sk.pos.z / 8);
  for (let a = -1; a <= 1; a++) {
    for (let b = -1; b <= 1; b++) {
      const list = treeCells.get(cellKey(ix + a, iz + b));
      if (!list) continue;
      for (const t of list) {
        const dx = sk.pos.x - t.x, dz = sk.pos.z - t.z;
        const r = t.r + BODY.R;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r || sk.pos.y > t.y + t.height * HIT.TRUNK_TOP) continue;
        const dist = Math.sqrt(d2) || 0.001;
        const nx = dx / dist, nz = dz / dist;
        sk.pos.x = t.x + nx * r;
        sk.pos.z = t.z + nz * r;
        if (sk.grounded) sk.pos.y = groundY(sk.pos.x, sk.pos.z, feet);
        const into = sk.vel.x * nx + sk.vel.z * nz;
        if (into >= 0) continue;
        if (!sk.crashed && physics.crashes && -into > BAIL.HIT) {
          startBail(bN.set(nx, 0, nz), -into);
        } else {
          // Brushing a trunk: lose the speed into it and slide round; a real knock is a hard stop.
          sk.vel.x -= into * nx;
          sk.vel.z -= into * nz;
          if (-into > HIT.KNOCK) sk.vel.multiplyScalar(HIT.KNOCK_KEEP);
          if (!sk.crashed && sk.grounded && Math.hypot(sk.vel.x, sk.vel.z) < HIT.PINNED_V) slideOff(nx, nz, feet);
        }
      }
    }
  }
}
// Collisions need the trees around the skier before the camera draws them.
export function ensureTreesNear(x, z) {
  const P = PAGE * CELL;
  const pi = Math.floor((x - X0) / P), pj = Math.floor((z - Z0) / P);
  for (let b = pj - 1; b <= pj + 1; b++) for (let a = pi - 1; a <= pi + 1; a++) {
    if (a >= 0 && b >= 0 && a * PAGE < NX && b * PAGE < NZ) makePage(a, b);
  }
}
