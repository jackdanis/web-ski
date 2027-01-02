// Goldie's body and how she moves on skis: carving on the snow, poling, jumping, the air, landing and rails.
// Units are metres and seconds; every function here runs inside one fixed physics step (play.js step()).
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { state } from './state.js';
import { BAIL, BUMP, EDGE, FINISH, G, GRIND, KNEE, LEGS, SKI, SNOW, clamp, ease, physics, wrapAngle } from './config.js';
import { groundY, normalFrom, sample } from './world.js';
import { bumpH, mogulH, snowUnder } from './snow.js';
import { RAILS, railY } from './park.js';
import { startBail } from './collide.js';

export const sk = {
  mode: 'ski',                        // how she moves: 'ski' or 'foot' (foot.js); a bail tumbles in any mode
  pos: new THREE.Vector3(), prev: new THREE.Vector3(), vel: new THREE.Vector3(),
  heading: 0, prevHeading: 0,         // the way her skis point (rad, 0 = north, + clockwise), and at the last step
  grounded: true, airTime: 0, airMax: 0, popCD: 0,
  crashed: false, crashT: 0, landT: 0, landQ: '', skid: 0, tuck: false, brake: false, steer: 0,
  stopT: 0,
  edge: 0, spin: 0, yawRate: 0, charge: 0, pole: false,
  pops: 0,                            // ollies so far (the camera zooms on each)
  grind: null, grindCD: 0,            // the rail she is sliding (see grindStep), and s before she can lock on again
  poleP: -1, poleQ: false,            // where she is in a double-pole push (0..1, -1 not poling), and the next push queued
  flip: 0, flipRate: 0, flipIn: 0,    // rad turned forward in the air (front flip +), its rate, and the stick on it
  edgeA: 0, latA: 0, kappa: 0, lean: 0,
  knee: 0, crouch: 0, bodyY: 0,       // moguls: m the legs have stretched to keep the skis down, m her legs are bent
                                      // (+) or stretched (-), and her body's smoothed bump height
  kick: 0,                            // physics.moguls: m/s this bump is rising faster than her legs can fold
  light: false, ext: 0,               // physics.feel: no weight on her skis, her legs stretched ext m to keep them on the snow
  press: 1, tail: 0, saved: false,    // ...the snow's push on her skis (x her weight), rad her tails have slid out (+ right
                                      // turn), and a jump let go within her legs' reach of landing
  turned: 0, turnDir: 0,              // degrees turned since she last changed steering direction, and that direction
  pull: 0, swing: 0, side: 1,         // physics.brake: how hard she brakes (0..1), rad her skis are thrown from her way (+ right),
  slid: 0, bites: 0,                  // and to which side; how far through a bite the edges are (0..1), and bites so far
  lump: 0,                            // physics.chop: how hard the lumps in chopped snow shake her right now (-1..1)
  gait: null, stride: 0, slideV: 0,   // on foot: 'walk' | 'run' | 'sprint' (null standing), where her legs are in a
                                      // stride (0..1), and m/s sliding down snow too steep to stand on
  pitch: 0,                           // on foot: her drawn lean forward (rad), as she speeds up (+) or slows (-)
  hop: 'hop', hopLead: 'r',           // on foot, in the air: 'hop' | 'leap' | 'dash' | 'drop', and the leading leg
};
// what placing her resets
const FRESH = {
  grounded: true, airTime: 0, airMax: 0, popCD: 0, crashed: false, crashT: 0, landT: 0, skid: 0, stopT: 0,
  edge: 0, spin: 0, yawRate: 0, charge: 0, poleP: -1, poleQ: false, grind: null, grindCD: 0, flip: 0, flipRate: 0,
  edgeA: 0, latA: 0, kappa: 0, lean: 0, knee: 0, crouch: 0, bodyY: 0,
  kick: 0, light: false, ext: 0, press: 1, tail: 0, turned: 0, turnDir: 0, saved: false,
  pull: 0, swing: 0, slid: 0, lump: 0,
  mode: 'ski', gait: null, stride: 0, slideV: 0, pitch: 0,   // placed anywhere (summit, lift top), she has her skis on
};
export const UP = new THREE.Vector3(0, 1, 0);
const tmpN = new THREE.Vector3(), tmpF = new THREE.Vector3(), tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();
const nPrev = new THREE.Vector3();

// Stand her at x, z facing `heading`, sliding `speed` m/s along her skis. `feet` lets box tops count as ground.
export function placeSkier(x, z, heading, speed, feet = null) {
  sk.pos.set(x, groundY(x, z, feet), z);
  sk.prev.copy(sk.pos);
  sk.heading = sk.prevHeading = heading;
  const n = normalFrom(sample(x, z, undefined, feet), tmpN);
  sk.vel.copy(skiDir(n, tmpA)).multiplyScalar(speed);
  Object.assign(sk, FRESH);
  state.cameraSnap = true;
}
// The way her skis point, laid on a surface with normal n.
export function skiDir(n, out, heading = sk.heading) {
  out.set(Math.sin(heading), 0, -Math.cos(heading));
  out.addScaledVector(n, -out.dot(n));
  return out.normalize();
}
const travelYaw = () => Math.atan2(sk.vel.x, -sk.vel.z);
// drag per (m/s)^2, thinner up high (on the snow, in the air and on rails alike)
const dragK = (tuck) => (tuck ? SKI.TUCK_DRAG : SKI.DRAG) * Math.exp(-sk.pos.y / SKI.AIR_SCALE);
// an ollie's pop: a tap's worth, up to the full load
const popSpeed = () => SKI.OLLIE_MIN + (SKI.OLLIE_MAX - SKI.OLLIE_MIN) * clamp(sk.charge / SKI.OLLIE_CHARGE, 0, 1);
function popped() {
  sk.popCD = SKI.POP_COOLDOWN; sk.charge = 0; sk.pops++;
}
// Off the snow (or a rail) into the air.
function takeOff(airMax, spin) {
  sk.grounded = false; sk.airTime = 0; sk.airMax = airMax;
  sk.light = false; sk.ext = 0; sk.saved = false;          // (skis still out sideways ease back in the air)
  sk.spin = spin; sk.flip = 0; sk.flipRate = 0;
}
// Steering torques the spin; let go and it carries on, a slow one settling. `mul` speeds the turn (tucked).
function spinStep(dt, mul) {
  if (sk.steer) sk.spin += sk.steer * SKI.SPIN_IN * dt;
  else {
    sk.spin *= Math.max(0, 1 - SKI.SPIN_DAMP * dt);
    // her heading stays wherever you leave it
    if (Math.abs(sk.spin) < SKI.SPIN_SETTLE) sk.spin *= Math.max(0, 1 - SKI.SPIN_SETTLE_DAMP * dt);
  }
  sk.heading = wrapAngle(sk.heading + sk.spin * mul * dt);
}

// ---------- On skis: one step ----------
// ctl is this step's controls (input.js). feet is her height at the start of the step: box tops below it are ground.
export function skiStep(dt, ctl, feet) {
  sk.grindCD = Math.max(0, sk.grindCD - dt);
  if (!sk.grind) grindLock();
  if (sk.grind) grindStep(dt, ctl);
  else if (sk.grounded) groundStep(dt, ctl, feet);
  else airStep(dt, feet);
}

// Double-poling: reach, plant, crunch, follow-through, timed by her arms rather than a clock. A press starts a push
// at once if her arms are free, or queues the next one; holding Up keeps them coming. One push takes longer the faster
// she goes, and the shove (while the poles are planted) weakens to nothing at 40 mph; from there on she doesn't pole.
const PH = SKI.POLE_PHASES, SHOVE = [PH[0], PH[0] + PH[1] + PH[2]];
function poleStep(dt, f, speed, tap) {
  const go = sk.pole || tap;
  if (sk.tuck || sk.brake || speed >= SKI.POLE_MAX) { sk.poleP = -1; sk.poleQ = false; return; }
  if (sk.poleP < 0) { if (!go) return; sk.poleP = 0; }
  else if (go) sk.poleQ = true;
  const p0 = sk.poleP, p1 = p0 + dt / (SKI.POLE_T + SKI.POLE_T_V * speed);
  const shove = Math.max(0, Math.min(p1, SHOVE[1]) - Math.max(p0, SHOVE[0])) / (SHOVE[1] - SHOVE[0]);
  if (shove > 0) sk.vel.addScaledVector(f, SKI.POLE * shove * Math.max(0, 1 - speed / SKI.POLE_MAX));
  if (p1 < 1) sk.poleP = p1;
  else if (sk.poleQ || sk.pole) { sk.poleP = p1 - 1; sk.poleQ = false; }
  else sk.poleP = -1;
}

// Is this a jump? Plays her flight forward from here (see LEGS in config.js).
const legS = { h: 0, gx: 0, gz: 0 };
export const legFall = (v) => v * v / (2 * G * SKI.AIR_G);     // m of fall that lands at v m/s
function isJump(feet) {
  const dt = 1 / 30, g = G * SKI.AIR_G, v = sk.vel;
  let x = sk.pos.x, y = sk.pos.y, z = sk.pos.z, vy = v.y;
  for (let i = 0; i < 90; i++) {
    vy -= g * dt; x += v.x * dt; y += vy * dt; z += v.z * dt;
    sample(x, z, legS, feet);
    const up = 1 / Math.hypot(legS.gx, 1, legS.gz), clear = (y - legS.h) * up;
    if (clear > LEGS.REACH) return true;
    if (clear <= 0) return legFall(Math.max(0, (v.x * legS.gx + v.z * legS.gz - vy) * up)) > LEGS.REACH;
  }
  return false;
}
// How far off the snow she is, straight out from the slope (m).
export function clearance() {
  sample(sk.pos.x, sk.pos.z, legS, sk.pos.y);
  return (sk.pos.y - legS.h) / Math.hypot(legS.gx, 1, legS.gz);
}
// Held on across the hill, her tails slide out and scrub speed; straightening up, they bite again.
function finishTurn(dt, n, yaw, turned) {
  const dir = Math.sign(sk.steer);
  if (dir !== sk.turnDir) { sk.turnDir = dir; sk.turned = 0; }
  sk.turned += Math.max(0, turned * dir) * 180 / Math.PI;
  const slope = Math.hypot(n.x, n.z) / n.y;
  let want = 0;
  if (slope > FINISH.SLOPE[0] && sk.steer && !(physics.brake && sk.pull)) {
    const off = wrapAngle(yaw - Math.atan2(n.x, -n.z));          // + travelling right of straight downhill
    // only while the turn takes her farther across
    if (off * sk.steer > 0) want = sk.steer * ease((Math.abs(off) * 180 / Math.PI - FINISH.FROM) / (FINISH.TO - FINISH.FROM)) * ease((slope - FINISH.SLOPE[0]) / (FINISH.SLOPE[1] - FINISH.SLOPE[0])) * ease(sk.turned / FINISH.TURN);
  }
  sk.tail += (want * FINISH.SLIDE * Math.PI / 180 - sk.tail) * (1 - Math.exp(-dt / FINISH.T));
}

// The brake: swings her skis out and returns how hard the edges hold now (share of the snow's push), biting and slipping.
function brakeStep(dt, speed, grip) {
  const on = physics.brake && sk.pull > 0;
  if (Math.abs(sk.steer) > 0.25) sk.side = Math.sign(sk.steer);       // pulled straight back: the side she last turned
  const most = (EDGE.SWING[0] + (EDGE.SWING[1] - EDGE.SWING[0]) * ease((speed - EDGE.SWING_V[0]) / (EDGE.SWING_V[1] - EDGE.SWING_V[0]))) * Math.PI / 180;
  const want = on ? sk.side * sk.pull * most : 0;
  sk.swing += (want - sk.swing) * (1 - Math.exp(-dt / (on ? EDGE.COME[0] + EDGE.COME[1] * speed : EDGE.BACK)));
  const out = Math.min(1, Math.abs(sk.swing) / most);
  if (!on || sk.light) { if (out < 0.02) sk.slid = 0; return 0; }
  sk.slid += speed * dt / (EDGE.BITE[0] + EDGE.BITE[1] * speed);
  if (sk.slid >= 1) { sk.slid -= 1; sk.bites++; }
  const chop = EDGE.CHOP[0] + (EDGE.CHOP[1] - EDGE.CHOP[0]) * (speed < 1 ? 1 : sk.slid);       // nearly stopped, they hold
  return out * chop * (EDGE.HOLD[0] + (EDGE.HOLD[1] - EDGE.HOLD[0]) * Math.min(1, speed / EDGE.HOLD_V)) * grip / SNOW.groomed.grip;
}

// Carve turns on one momentum.
function groundStep(dt, ctl, feet) {
  const s0 = sample(sk.pos.x, sk.pos.z, undefined, feet);
  const n = normalFrom(s0, tmpN);
  const surf = snowUnder(sk.pos.x, sk.pos.z, sk.vel.length());
  sk.lump = surf.lump;
  const nAcc = G * n.y;
  const feel = physics.feel;
  // weight on her skis: none once the snow falls away, her legs keeping some edge until they are fully stretched
  const hold = !feel ? 1 : sk.light ? Math.max(0, 1 - sk.ext * n.y / LEGS.REACH) * LEGS.PRESS[0] : clamp(sk.press, ...LEGS.PRESS);
  let speed = sk.vel.length();
  const yaw0 = travelYaw();

  // Steering asks for a share of the tightest clean turn at this speed: 7 m slow, wider with v^2.
  const latMax = surf.grip * SKI.LAT_GRIP * SKI.GRIP_ASSIST * (sk.tuck ? SKI.TUCK_GRIP : 1) * nAcc;
  const kMax = Math.min(1 / SKI.R_MIN, (SKI.CLEAN * latMax) / Math.max(speed * speed, 1)) * (sk.tuck ? SKI.TUCK_TURN : 1);
  // Edge changes take a moment.
  // The stick sets the wanted lean; the body follows with a lag. The lean bends the ski: radius = v^2 / (g tan lean),
  // so a held lean tightens as the turn climbs and slows: the turn finishes itself.
  const leanMax = Math.atan2(kMax * speed * speed, nAcc);
  sk.lean += (clamp(sk.steer, -1, 1) * leanMax - sk.lean) * (1 - Math.exp(-dt / (feel ? SKI.LEAN_T * (1 - LEGS.QUICK * clamp(1 - hold, 0, 1)) : SKI.LEAN_T)));
  const kHold = Math.tan(sk.lean) * nAcc / Math.max(speed * speed, 1);
  sk.kappa = clamp(kHold, -SKI.BITE / SKI.R_MIN, SKI.BITE / SKI.R_MIN);
  if (sk.light) sk.kappa *= hold;
  const bite = brakeStep(dt, speed, surf.grip);
  if (physics.brake) sk.kappa *= 1 - (1 - EDGE.CARVE) * sk.pull;
  let skiRate = sk.kappa * speed;
  // Slow, the skis pivot instead; brake + steer throws them sideways.
  skiRate += sk.steer * SKI.PIVOT / (1 + speed / SKI.PIVOT_V);
  // moguls: the bump under her, how steep its side is, and how much she is on its top
  const mog = physics.moguls ? bumpH(sk.pos.x, sk.pos.z) : 0;
  let side = 0;
  if (mog > 0) {
    const E = 0.1, gx = (bumpH(sk.pos.x + E, sk.pos.z) - mog) / E, gz = (bumpH(sk.pos.x, sk.pos.z + E) - mog) / E;
    side = Math.min(1, Math.hypot(gx, gz) / BUMP.STEEP);
    skiRate += sk.steer * BUMP.TOP * (1 - side) * Math.min(1, mog / 0.4);
  }
  const skidTurn = !physics.brake && sk.brake && Math.abs(sk.steer) > 0.2;
  if (skidTurn) skiRate += sk.steer * SKI.SKID_TURN;
  sk.heading = wrapAngle(sk.heading + skiRate * dt);
  // Lean that balances the turn (sprite, camera and the carve sound).
  sk.edgeA = Math.atan2(sk.kappa * speed * speed, nAcc);
  sk.edge = Math.min(1, Math.abs(sk.edgeA) / SKI.EDGE_FULL);
  const f = skiDir(n, tmpF);

  if (feel) finishTurn(dt, n, yaw0, skiRate * dt);
  if (sk.light) { lightStep(dt, ctl, feet, latMax * hold); return; }
  sk.vel.x += nAcc * n.x * dt;
  sk.vel.y += (-G + nAcc * n.y) * dt;
  sk.vel.z += nAcc * n.z * dt;
  sk.vel.addScaledVector(n, -sk.vel.dot(n));

  speed = sk.vel.length();
  sk.skid = 0;
  if (speed < SKI.STALL_V) {
    const along = sk.vel.dot(f);
    sk.vel.copy(f).multiplyScalar(Math.max(0, along));
    speed = sk.vel.length();
  } else {
    // The edge pushes sideways up to the snow's grip; past it the rest is a skid.
    tmpA.copy(sk.vel).divideScalar(speed);
    const alpha = Math.atan2(tmpB.crossVectors(tmpA, f).dot(n), tmpA.dot(f));
    const omega = latMax * hold / Math.max(speed, 1.5);
    const turn = clamp(alpha, -omega * dt, omega * dt);
    tmpB.crossVectors(n, sk.vel);
    sk.vel.multiplyScalar(Math.cos(turn)).addScaledVector(tmpB, Math.sin(turn));
    const rest = Math.abs(alpha - turn) + Math.abs(sk.tail);
    sk.skid = rest > Math.PI / 2 ? 1 : Math.sin(rest);
  }

  if (speed > 0) {
    const drag = dragK(sk.tuck) * speed * speed + (speed > SKI.CAP ? SKI.CAP_DRAG * (speed - SKI.CAP) ** 2 : 0);
    let fric = surf.friction * (SKI.FRIC_FAST + (SKI.FRIC_REST - SKI.FRIC_FAST) / (1 + speed / SKI.GLIDE)) * nAcc;
    if (speed < SKI.CREEP_V) fric = Math.min(fric, SKI.CREEP * G * Math.hypot(n.x, n.z));
    const brake = physics.brake ? bite * nAcc : sk.brake ? (skidTurn ? SKI.SKID_BRAKE : SKI.BRAKE) : 0;
    // A clean carve costs only the extra friction from the load (1.5 g sideways presses 1.8x harder). Skids scrub the real speed.
    const lat = Math.abs(sk.kappa) * speed * speed;
    const carveCost = (fric / nAcc) * (Math.hypot(nAcc, lat) - nAcc);
    const scrub = FINISH.SCRUB * Math.min(1, speed / FINISH.FULL_V) * Math.abs(sk.tail) / (FINISH.SLIDE * Math.PI / 180);
    const set = BUMP.SET * side * sk.edge * sk.edge * Math.min(1, speed / BUMP.FULL_V);
    const decel = fric + drag + SKI.SKID * sk.skid * nAcc + brake + carveCost + scrub + set;
    const next = Math.max(0, speed - decel * dt);
    sk.vel.multiplyScalar(next / speed);
    speed = next;
    if (bite) sk.skid = Math.max(sk.skid, Math.min(1, bite));      // what you hear and see follows each bite
  }

  poleStep(dt, f, speed, ctl.poleTap);

  // Path turn rate and sideways g: spin for jumps, bank for the camera.
  sk.yawRate += (wrapAngle(travelYaw() - yaw0) / dt - sk.yawRate) * SKI.PATH_EASE;
  sk.latA = sk.yawRate * speed;

  sk.popCD = Math.max(0, sk.popCD - dt);
  let pop = false;
  if ((ctl.jump || sk.saved) && sk.popCD === 0) {
    const v = popSpeed();
    sk.vel.addScaledVector(n, v * (1 - SKI.OLLIE_UP)).addScaledVector(UP, v * SKI.OLLIE_UP);
    popped();
    pop = true;
  }

  sk.pos.addScaledVector(sk.vel, dt);
  const s1 = sample(sk.pos.x, sk.pos.z, undefined, feet);
  let gap = sk.pos.y - s1.h;
  const keep = 0.5 * nAcc * dt * dt + SKI.TAKEOFF_MARGIN;        // drop that gravity alone keeps up with
  // Knee absorb on moguls: the legs stretch into the trough past a crest, so the skis stay on the snow until the drop
  // is more than the legs can reach (then she still gets air), and each bump's turn of the snow under her costs speed,
  // as the legs soak it up. Elsewhere crests launch as before. sk.crouch is how far her body sits below its smoothed path.
  nPrev.copy(n);
  const bumpAt = physics.moguls ? bumpH : mogulH, m0 = bumpAt(sk.prev.x, sk.prev.z), m = bumpAt(sk.pos.x, sk.pos.z);
  const bumps = !pop && (m > 0 || m0 > 0);
  let thrown = 0;
  sk.knee *= Math.exp(-dt / KNEE.T);
  if (bumps && physics.moguls) {
    const rate = (m - m0) / dt, over = rate - BUMP.LEGS;
    if (over > sk.kick) {
      const sp = sk.vel.length();
      sk.vel.multiplyScalar(Math.max(0, 1 - BUMP.KNOCK * (over - sk.kick) / Math.max(sp, 1)));
      sk.kick = over;
    }
    if (rate <= 0) { if (sk.kick > BUMP.THROW[0]) thrown = sk.kick * BUMP.THROW[1]; sk.kick = 0; }
    gap = 0;                                                    // thrown or not, her legs follow the snow over the top
  } else if (bumps) {
    const over = gap - keep;
    if (over > 0 && sk.knee - over >= -KNEE.REACH) { sk.knee -= over; gap = 0; }
  }
  sk.bodyY += (m - sk.bodyY) * (1 - Math.exp(-dt / KNEE.T));    // her body rides a smoothed copy of the bumps
  sk.crouch = clamp(m - sk.bodyY, -KNEE.REACH, KNEE.BEND);
  if (feel && !pop && gap > keep && !isJump(feet)) {
    sk.light = true; sk.ext = gap; sk.pos.y = s1.h; sk.press = 0;
    return;
  }
  if (pop || gap > keep) {
    takeOff(Math.max(0, gap), sk.yawRate);
    sk.latA = 0;
    return;
  }
  sk.pos.y = s1.h;
  const n1 = normalFrom(s1, tmpN);
  const sp = sk.vel.length();
  if (feel) {
    const push = clamp(1 - sk.vel.dot(n1) / dt / nAcc, 0, 3);       // the snow turning up under her presses harder, falling away less
    sk.press += (push - sk.press) * (1 - Math.exp(-dt / LEGS.PRESS_T));
  }
  const turned = bumps && !physics.moguls ? Math.acos(clamp(nPrev.dot(n1), -1, 1)) : 0;
  sk.vel.addScaledVector(n1, -sk.vel.dot(n1));
  const sp1 = sk.vel.length();
  const soak = 1 - KNEE.SOAK * turned;
  if (sp1 > 1e-6) sk.vel.multiplyScalar(sp * soak / sp1);
  if (thrown) { sk.vel.y += thrown; takeOff(0, 0); sk.latA = 0; }
}

// Light: her body flies on while her legs stretch to keep the skis on the snow, turning with what edge they have left.
function lightStep(dt, ctl, feet, grip) {
  const speed = sk.vel.length(), flat = Math.hypot(sk.vel.x, sk.vel.z);
  sk.skid = 0; sk.popCD = Math.max(0, sk.popCD - dt); sk.poleP = -1; sk.poleQ = false;
  if (flat > SKI.STALL_V) {
    const a = wrapAngle(sk.heading - travelYaw()), w = grip / Math.max(flat, 1.5) * dt, t = clamp(a, -w, w), c = Math.cos(t), s = Math.sin(t);
    const vx = sk.vel.x;
    sk.vel.x = vx * c - sk.vel.z * s; sk.vel.z = vx * s + sk.vel.z * c;
    sk.yawRate += (t / dt - sk.yawRate) * SKI.PATH_EASE;
    sk.latA = sk.yawRate * speed;
  }
  sk.vel.y -= G * SKI.AIR_G * dt;
  sk.vel.multiplyScalar(Math.max(0, 1 - dragK(sk.tuck) * speed * dt));
  let y = sk.pos.y + sk.ext;
  if (ctl.jump && sk.popCD === 0) {
    const s = sample(sk.pos.x, sk.pos.z, undefined, feet), v = popSpeed();
    sk.vel.addScaledVector(normalFrom(s, tmpN), v * (1 - SKI.OLLIE_UP)).addScaledVector(UP, v * SKI.OLLIE_UP);
    sk.pos.y = y; sk.pos.addScaledVector(sk.vel, dt);
    popped();
    takeOff(sk.ext, sk.yawRate);
    sk.latA = 0;
    return;
  }
  y += sk.vel.y * dt; sk.pos.x += sk.vel.x * dt; sk.pos.z += sk.vel.z * dt;
  const s1 = sample(sk.pos.x, sk.pos.z, undefined, feet), n1 = normalFrom(s1, tmpN);
  sk.ext = y - s1.h; sk.crouch = 0;
  if (sk.ext * n1.y > LEGS.REACH) {                   // steered somewhere deeper than the flight ahead looked
    sk.pos.y = y;
    takeOff(sk.ext, sk.yawRate);
    sk.latA = 0;
    return;
  }
  sk.pos.y = s1.h;
  if (sk.ext > 0) return;
  // her weight comes back on: her legs soak up what is into the snow
  sk.light = false; sk.ext = 0; sk.press = 1;
  sk.vel.addScaledVector(n1, -sk.vel.dot(n1));
}

function airStep(dt, feet) {
  sk.popCD = Math.max(0, sk.popCD - dt);
  spinStep(dt, sk.tuck ? SKI.SPIN_TUCK : 1);
  sk.tail *= Math.exp(-dt / EDGE.BACK); sk.swing *= Math.exp(-dt / EDGE.BACK);
  // Up/down torques the flip the same way; let go and it carries on.
  if (sk.flipIn) sk.flipRate += sk.flipIn * SKI.FLIP_IN * dt;
  else sk.flipRate *= Math.max(0, 1 - SKI.FLIP_DAMP * dt);
  sk.flip += sk.flipRate * dt;
  const speed = sk.vel.length();
  sk.vel.y -= G * SKI.AIR_G * dt;
  if (speed > 0) sk.vel.multiplyScalar(Math.max(0, 1 - dragK(sk.tuck) * speed * dt));
  sk.pos.addScaledVector(sk.vel, dt);
  sk.airTime += dt;
  const s = sample(sk.pos.x, sk.pos.z, undefined, feet);
  sk.airMax = Math.max(sk.airMax, sk.pos.y - s.h);
  if (sk.pos.y <= s.h) land(s);
}

// Landing keeps the momentum along the slope and absorbs only the part into the snow:
// steep landings keep speed, flat ones from high up hurt.
function land(s) {
  const n = normalFrom(s, tmpN);
  sk.pos.y = s.h;
  const vn = sk.vel.dot(n);
  const impact = Math.max(0, -vn);
  sk.vel.addScaledVector(n, -vn);
  const off = Math.abs(wrapAngle(sk.flip));
  const real = physics.feel || sk.airTime > SKI.REAL_AIR || sk.airMax > SKI.REAL_DROP;
  sk.grounded = true; sk.airTime = 0; sk.airMax = 0;
  sk.spin = 0; sk.flip = 0; sk.flipRate = 0;
  if (!real) return;
  const f = skiDir(n, tmpF);
  const speed = sk.vel.length();
  const miss = speed > SKI.MISS_MIN_V ? Math.acos(clamp(sk.vel.dot(f) / speed, -1, 1)) : 0;
  const flipped = off > BAIL.FLIP * Math.PI / 180;
  if (physics.crashes && (miss > BAIL.MISS * Math.PI / 180 || impact > BAIL.IMPACT || flipped)) {
    startBail(null, impact);
  } else if (miss > SKI.CLEAN_MISS * Math.PI / 180 || impact > SKI.HARD_IMPACT || flipped) {
    // The skis scrub off speed that isn't along them (or all of it that a mid-flip landing can't hold).
    const keep = SKI.SLOPPY_KEEP;
    sk.vel.multiplyScalar(Math.max(keep, Math.cos(miss)) * (flipped ? Math.max(keep, Math.cos(off)) : 1));
    sk.landT = SKI.LAND_SLOPPY_T; sk.landQ = 'sloppy';
  } else {
    sk.landT = SKI.LAND_CLEAN_T; sk.landQ = 'clean';
  }
}

// ---------- Rails and boxes: the grind (tuning in config.js GRIND) ----------
// She keeps whatever way she faced coming on and slides its line with little friction. Left/Right spin her as in the
// air, and any spin she brought from the air is reset on lock. She leaves at either end or with Space.
const gP = new THREE.Vector3(), gD = new THREE.Vector3();
// the rail's line at u: position and unit direction (with its slope)
function railAt(t, u, pos, dir) {
  pos.set(t.x + t.fx * u, railY(t, u), t.z + t.fz * u);
  const a = Math.max(0, u - 0.2), b = Math.min(t.len, u + 0.2);
  dir.set(t.fx * (b - a), railY(t, b) - railY(t, a), t.fz * (b - a)).normalize();
}
function grindLock() {
  if (sk.grindCD > 0 || (!sk.grounded && sk.vel.y > GRIND.RISE_V)) return;
  for (const t of RAILS) {
    const dx = sk.pos.x - t.x, dz = sk.pos.z - t.z, u = dx * t.fx + dz * t.fz;
    if (u < 0 || u > t.len) continue;
    const v = dz * t.fx - dx * t.fz, reach = (t.jib.kind === 'box' ? t.hw : 0) + GRIND.LOCK;
    if (Math.abs(v) > reach) continue;
    const y = railY(t, u);
    if (sk.pos.y > y + GRIND.LOCK || sk.pos.y < y - GRIND.BELOW || sk.prev.y < y - GRIND.BELOW) continue;
    railAt(t, u, gP, gD);
    const along = sk.vel.dot(gD);
    if (Math.abs(along) < GRIND.MIN_V) continue;
    const dir = Math.sign(along);
    // she keeps the way she was facing as she locks on (Jack 2026-11-11), free to spin from there
    sk.grind = { t, u, v: Math.min(Math.abs(v), t.jib.kind === 'box' ? t.hw : 0) * Math.sign(v), dir, speed: Math.abs(along), bal: 0 };
    sk.spin = 0; sk.flip = 0; sk.flipRate = 0; sk.yawRate = 0;
    sk.light = false; sk.ext = 0; sk.tail = 0; sk.swing = 0; sk.press = 1;
    sk.grounded = true; sk.airTime = 0; sk.airMax = 0;
    sk.edgeA = sk.lean = sk.kappa = 0; sk.poleP = -1;
    return;
  }
}
function grindLeave(side) {
  const g = sk.grind;
  railAt(g.t, clamp(g.u, 0, g.t.len), gP, gD);
  sk.vel.copy(gD).multiplyScalar(g.dir * g.speed);
  if (side) sk.vel.x += -g.t.fz * side * GRIND.SLIP, sk.vel.z += g.t.fx * side * GRIND.SLIP;
  sk.grind = null; sk.grindCD = GRIND.CD;
  takeOff(0, 0);
}
function grindStep(dt, ctl) {
  const g = sk.grind, t = g.t;
  sk.popCD = Math.max(0, sk.popCD - dt);
  spinStep(dt, 1);
  // slide: gravity along the rail less a little friction
  railAt(t, g.u, gP, gD);
  const slope = gD.y * g.dir;                    // + when the way she's going climbs
  g.speed = Math.max(0, g.speed - (G * slope + GRIND.MU * G) * dt - dragK(false) * g.speed * g.speed * dt);
  g.u += g.dir * g.speed * dt * Math.hypot(gD.x, gD.z);       // u is metres along the ground
  // balance: her angle off the nearest steady line (across or along)
  const ry = Math.atan2(t.fx, -t.fz), rel = Math.abs(wrapAngle(sk.heading - ry)) * 180 / Math.PI % 90;
  const off = Math.min(rel, 90 - rel);
  if (off > GRIND.STEADY) g.bal += GRIND.TIP * (off - GRIND.STEADY) / (45 - GRIND.STEADY) * dt;
  else g.bal = Math.max(0, g.bal - GRIND.RECOVER * dt);
  if (g.speed < GRIND.STOP_V || g.u < 0 || g.u > t.len) { grindLeave(0); return; }
  if (g.bal >= 1) { grindLeave(sk.spin >= 0 ? 1 : -1); return; }
  railAt(t, g.u, gP, gD);
  sk.pos.set(gP.x - t.fz * g.v, gP.y, gP.z + t.fx * g.v);
  sk.vel.copy(gD).multiplyScalar(g.dir * g.speed);
  // Space pops her off it like an ollie
  if (ctl.jump && sk.popCD === 0) {
    const v = popSpeed();
    grindLeave(0);
    sk.vel.addScaledVector(UP, v);
    popped();
  }
}
