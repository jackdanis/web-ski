// The game's flow (ready at the top, skiing, the trip back up, lift rides) and the fixed physics step that runs it all.
// The skier's movement is in skier.js, collisions and bails in collide.js, the controls in input.js.
import { state } from './state.js';
import { FLAT, LEGS, PUSH, STEP, STOP_TIME, physics } from './config.js';
import { META, offMap, sample } from './world.js';
import { fadeEl } from './scene.js';
import { runStream } from './slopes.js';
import { RIDES, RING_R, carrierAt, ride } from './ride.js';
import { dropJump, endHockeyStop, readInput } from './input.js';
import { clearance, placeSkier, sk, skiStep } from './skier.js';
import { bail, bailStep, ensureTreesNear, solidCollide, treeCollide } from './collide.js';
import { footStep } from './foot.js';
import { USES, objectStep, usable } from './objects.js';

export let trips = 0;
let backT = 0;                 // s into a fade (the trip back up, or getting off a lift)
const FADE = 0.45;             // s for a fade
// How she moves, by sk.mode: each mode owns its step.
const MODES = { ski: skiStep, foot: footStep };

// Skis off or on, anywhere on the snow. A hard cut for now (Jack: the transition comes later).
export function toggleSkis() {
  if (state.phase !== 'skiing' || sk.crashed || !sk.grounded || sk.grind) return;
  const foot = sk.mode === 'ski';
  sk.mode = foot ? 'foot' : 'ski';
  Object.assign(sk, { steer: 0, flipIn: 0, charge: 0, poleP: -1, poleQ: false, skid: 0, tuck: false, brake: false, pole: false, edge: 0, edgeA: 0, lean: 0, spin: 0, gait: null, slideV: 0, pitch: 0, stopT: 0, light: false, ext: 0, tail: 0, swing: 0, pull: 0 });
  endHockeyStop();
}
USES.skis = { label: () => (sk.mode === 'ski' ? 'Skis off' : 'Skis on'), run: toggleSkis };
// E (or the phone button) uses whatever is in reach (a map board, a ski rack); with nothing there, skis off or on.
export const inReach = () => (USES.map.on() ? USES.map : USES[usable()] || USES.skis);

export function toSummit(at = META.start) {
  state.phase = 'ready';
  if (at === META.start) fadeEl.classList.remove('black');
  placeSkier(at.x, at.z, at.heading, 0);
  endHockeyStop();
  // a start whose run tiles aren't loaded waits behind the fade
  const loads = runStream ? runStream(at.x, at.z, true) : [];
  if (!loads.length) { fadeEl.classList.remove('on'); state.loaded = true; return; }
  fadeEl.classList.add('on');
  Promise.all(loads).then(() => {
    if (state.phase === 'ready' && sk.pos.x === at.x && sk.pos.z === at.z) placeSkier(at.x, at.z, sk.heading, 0);
    fadeEl.classList.remove('on');
    state.loaded = true;
  });
}
// Off the top: the first press pushes her off.
export function wake() {
  if (state.phase === 'ready') {
    state.phase = 'skiing';
    placeSkier(sk.pos.x, sk.pos.z, sk.heading, PUSH);
    dropJump();                // the press that woke her doesn't also jump
  }
}
// The trip back up: fade out, then stand at the summit again.
function sendBack() {
  if (state.phase !== 'skiing') return;
  state.phase = 'back';
  backT = 0;
  trips++;
  fadeEl.classList.add('on');
}

// Lift ride: fade, ride (the camera follows her chair), fade, stand at the top.
// ride.t counts up from -FADE while the screen goes black, then through the ride.
export function startRide(R) {
  state.phase = 'ride';
  Object.assign(ride, { lp: null, chair: null, R, t: -FADE, d: R.d0 });
  sk.vel.set(0, 0, 0);
  sk.edgeA = sk.lean = 0;
  endHockeyStop();
  fadeEl.classList.add('black', 'on');
}
export function skipRide() {
  if (state.phase !== 'ride' || ride.t < 0) return;
  state.phase = 'unload';
  backT = 0;
  fadeEl.classList.add('on');
}
const rideAt = { x: 0, y: 0, z: 0, dx: 0, dz: 0, fx: 0, fz: 0 };
function rideStep(dt) {
  const R = ride.R;
  if (state.phase === 'unload') {
    if ((backT += dt) <= FADE) return;
    ride.lp = ride.chair = null;
    toSummit(R.top);
    return;
  }
  const was = ride.t;
  ride.t += dt;
  if (was < 0 && ride.t >= 0) {
    // black: seat her at the loading spot and fade in
    ride.lp = R.lp; ride.chair = R.chair;
    fadeEl.classList.remove('on');
    state.cameraSnap = true;
  }
  if (ride.t < 0) return;
  ride.d = Math.min(R.d1, R.d0 + ride.t * R.lp.speed);
  carrierAt(R.lp, ride.d, rideAt);
  sk.prev.copy(sk.pos);
  sk.prevHeading = sk.heading;
  sk.pos.set(rideAt.x, rideAt.y, rideAt.z);
  sk.heading = Math.atan2(rideAt.fx, -rideAt.fz);
  if (ride.d >= R.d1 - R.lp.speed * FADE) skipRide();
}

// One physics step (STEP s), 60 a second whatever the frame rate: main.js runs as many as the time that passed.
export function step() {
  const dt = STEP;
  const ctl = readInput(dt);
  if (state.phase === 'back') {
    if ((backT += dt) > FADE) toSummit();
    return;
  }
  if (state.phase === 'ride' || state.phase === 'unload') { rideStep(dt); return; }
  sk.prev.copy(sk.pos);
  sk.prevHeading = sk.heading;
  if (state.phase === 'ready') return;
  if (sk.mode === 'ski') {
    sk.steer = ctl.steer;
    sk.flipIn = ctl.flip;
    sk.tuck = ctl.tuck;
    sk.brake = ctl.brake;
    sk.pull = ctl.pull;
    sk.pole = ctl.pole && !sk.brake;
    // holding Space loads an ollie (she sinks, tucked); letting go pops it, on the ground or a rail
    if (ctl.jumpHeld && sk.grounded && !sk.crashed) { sk.charge += dt; sk.tuck = true; }
    else if (!ctl.jump) sk.charge = 0;
    // let go a moment early, within her legs' reach of landing, the jump is kept for the touchdown
    if (physics.feel && ctl.jump && !sk.grounded && !sk.crashed && sk.vel.y < 0 && clearance() < LEGS.REACH) sk.saved = true;
    ctl.jump = ctl.jump && sk.grounded && !sk.crashed;
  }

  let feet = sk.pos.y;         // box tops below her feet are ground
  if (sk.crashed) bailStep(dt);
  else MODES[sk.mode](dt, ctl, feet);
  if (sk.crashed || !sk.grounded) { sk.poleP = -1; sk.poleQ = false; }
  if (sk.vel.length() < 1 || sk.crashed || !sk.grounded) endHockeyStop();
  sk.landT = Math.max(0, sk.landT - dt);
  ensureTreesNear(sk.pos.x, sk.pos.z);
  feet = sk.pos.y;
  treeCollide(feet);
  if (sk.crashed) { bail.pos.x = sk.pos.x; bail.pos.z = sk.pos.z; bail.vel.copy(sk.vel); }
  solidCollide(feet);
  objectStep(dt);
  // FreePlay never dead-ends: stalled on flat ground or off the map edge, you go back to the summit.
  // Stopped on a slope never counts: you can point downhill and go.
  const under = sample(sk.pos.x, sk.pos.z, undefined, feet);
  if (sk.mode === 'ski' && !sk.crashed && sk.grounded && sk.vel.length() < 1.5 && Math.hypot(under.gx, under.gz) < FLAT && !sk.pole && sk.poleP < 0) sk.stopT += dt;
  else sk.stopT = 0;
  if (sk.stopT > STOP_TIME || offMap(sk.pos.x, sk.pos.z)) sendBack();
  // into a lift's ring: ride it up
  if (state.phase === 'skiing' && !sk.crashed) for (const R of RIDES) {
    if (Math.hypot(sk.pos.x - R.ring.x, sk.pos.z - R.ring.z) < RING_R - 0.3 && Math.abs(sk.pos.y - R.ring.y) < 2) { startRide(R); break; }
  }
}
