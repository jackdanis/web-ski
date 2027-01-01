// A tumbling rigid body: corners that hit the snow and box tops with bounce and friction, and a ball against walls.
// Goldie's bail (collide.js) and every object she knocks loose (objects.js) run on it.
//   body: { pos, vel, q, w }   centre, velocity, turn (quaternion), spin (rad/s)
//   spec: C corners from the centre, I spin inertia per kg (m^2), SUB steps per physics step, E bounce, MU friction,
//         SPIN_DAMP and CONTACT_DAMP spin lost per second (always, and touching snow), WALL_R ball radius, WALL_E bounce
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { G, clamp } from './config.js';
import { normalFrom, sample, solidsAt } from './world.js';

const bqi = new THREE.Quaternion(), bQ = new THREE.Quaternion(), bR = new THREE.Vector3(), bP = new THREE.Vector3(), bV = new THREE.Vector3();
const bN = new THREE.Vector3(), bT = new THREE.Vector3(), bA = new THREE.Vector3(), bJ = new THREE.Vector3(), bM = new THREE.Vector3();
const bS = { h: 0, gx: 0, gz: 0 };
// deepest ball overlap with any solid box: depth (0 for none), push-out direction in n
export function ballVsSolids(px, py, pz, r, n) {
  let best = 0;
  for (const b of solidsAt(px, pz)) {
    // quick reject: hx + hz reaches past any corner
    if (Math.abs(px - b.x) > b.hx + b.hz + r || Math.abs(pz - b.z) > b.hx + b.hz + r) continue;
    const dx = px - b.x, dz = pz - b.z, u = b.c * dx - b.s * dz, v = b.s * dx + b.c * dz, y = py - b.y;
    let eu = u - clamp(u, -b.hx, b.hx), ey = y - clamp(y, -b.hy, b.hy), ev = v - clamp(v, -b.hz, b.hz), depth;
    const d = Math.hypot(eu, ey, ev);
    if (d > 1e-6) {
      if (d >= r) continue;
      depth = r - d; eu /= d; ey /= d; ev /= d;
    } else {                    // centre inside: out through the nearest face
      const fu = b.hx - Math.abs(u), fy = b.hy - Math.abs(y), fv = b.hz - Math.abs(v);
      eu = ey = ev = 0;
      if (fu <= fy && fu <= fv) { eu = Math.sign(u) || 1; depth = fu + r; }
      else if (fy <= fv) { ey = Math.sign(y) || 1; depth = fy + r; }
      else { ev = Math.sign(v) || 1; depth = fv + r; }
    }
    if (depth > best) { best = depth; n.set(b.c * eu + b.s * ev, ey, -b.s * eu + b.c * ev); }
  }
  return best;
}
function invInertia(b, I, v, out) {
  out.copy(v).applyQuaternion(bqi);
  out.set(out.x / I.x, out.y / I.y, out.z / I.z);
  return out.applyQuaternion(b.q);
}
// speed change along d at r (from the centre) per unit impulse along d
function pointMass(b, I, r, d) {
  invInertia(b, I, bA.crossVectors(r, d), bA);
  return 1 + d.dot(bA.cross(r));
}
function push(b, I, r, J) {
  b.vel.add(J);
  b.w.add(invInertia(b, I, bA.crossVectors(r, J), bA));
}
// One physics step. Returns whether it touched the snow.
export function tumble(b, S, dt) {
  const h = dt / S.SUB;
  let contact = false;
  for (let k = 0; k < S.SUB; k++) {
    b.vel.y -= G * h;
    b.pos.addScaledVector(b.vel, h);
    const wl = b.w.length();
    if (wl > 1e-6) b.q.premultiply(bQ.setFromAxisAngle(bA.copy(b.w).divideScalar(wl), wl * h)).normalize();
    b.w.multiplyScalar(1 - S.SPIN_DAMP * h);
    bqi.copy(b.q).invert();
    let deep = 0;
    for (let it = 0; it < 2; it++) {
      for (const c of S.C) {
        bR.copy(c).applyQuaternion(b.q);
        bP.copy(b.pos).add(bR);
        sample(bP.x, bP.z, bS, bP.y + 0.3);
        const pen = bS.h - bP.y;
        if (pen <= 0) continue;
        contact = true;
        normalFrom(bS, bN);
        if (it === 0 && pen > deep) { deep = pen; bM.copy(bN); }
        bV.crossVectors(b.w, bR).add(b.vel);
        const vn = bV.dot(bN);
        if (vn >= 0) continue;
        const jn = -(1 + (it === 0 ? S.E : 0)) * vn / pointMass(b, S.I, bR, bN);
        push(b, S.I, bR, bJ.copy(bN).multiplyScalar(jn));
        bV.crossVectors(b.w, bR).add(b.vel);
        bT.copy(bV).addScaledVector(bN, -bV.dot(bN));
        const vt = bT.length();
        if (vt > 1e-4) {
          bT.divideScalar(vt);
          push(b, S.I, bR, bJ.copy(bT).multiplyScalar(-Math.min(vt / pointMass(b, S.I, bR, bT), S.MU * jn)));
        }
      }
    }
    if (deep > 0) b.pos.addScaledVector(bM, deep * 0.8);
    // walls and box sides
    const d = ballVsSolids(b.pos.x, b.pos.y, b.pos.z, S.WALL_R, bN);
    if (d) {
      b.pos.addScaledVector(bN, d);
      const vn = b.vel.dot(bN);
      if (vn < 0) b.vel.addScaledVector(bN, -(1 + S.WALL_E) * vn);
    }
  }
  if (contact) b.w.multiplyScalar(1 - S.CONTACT_DAMP * dt);
  return contact;
}
