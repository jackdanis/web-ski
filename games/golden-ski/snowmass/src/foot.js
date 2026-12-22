// Goldie on foot (sk.mode 'foot'): skis off, moving like BOTW. The stick is camera-relative (input.js turns it into a
// world direction with the camera's yaw); its push picks walk, run or sprint. One physics step at a time, like skiStep.
import { FOOT, G, clamp, wrapAngle } from './config.js';
import { groundY, sample } from './world.js';
import { sk } from './skier.js';

const DEG = Math.PI / 180;
const SPRINT_FROM = (FOOT.GAITS.run.V + FOOT.GAITS.sprint.V) / 2, RUN_FROM = (FOOT.GAITS.walk.V + FOOT.GAITS.run.V) / 2;
export const JUMP_V = Math.sqrt(2 * G * FOOT.JUMP_H);
// The gait her legs show, from how fast she's going (so a slow climb walks even with the stick full).
export function gaitAt(speed) {
  return speed < 0.2 ? null : speed < RUN_FROM ? 'walk' : speed < SPRINT_FROM ? 'run' : 'sprint';
}

// Speed and heading toward the stick. `k` scales her control: 1 on the snow, FOOT.AIR_CONTROL in the air.
function steer(dt, ctl, s, speed, k) {
  const mx = ctl.move.x, mz = ctl.move.z;
  if (!(mx || mz)) { sk.skid = 0; return Math.max(0, speed - FOOT.STOP * k * dt); }
  const want = Math.atan2(mx, -mz), diff = wrapAngle(want - sk.heading);
  // reversing hard at speed on the snow: skid to a stop facing the old way, then turn round
  if (k === 1 && (sk.skid || (speed > FOOT.SKID_V && Math.abs(diff) > FOOT.SKID_ANGLE * DEG))) {
    sk.skid = 1;
    speed = Math.max(0, speed - FOOT.SKID_DECEL * dt);
    if (speed < 0.5) { sk.skid = 0; sk.heading = want; }
    return speed;
  }
  sk.heading = wrapAngle(sk.heading + clamp(diff, -FOOT.TURN * k * dt, FOOT.TURN * k * dt));
  // climbing costs speed; going down doesn't add any
  const rise = s ? s.gx * Math.sin(sk.heading) - s.gz * Math.cos(sk.heading) : 0;
  const target = FOOT.GAITS[ctl.gait].V * clamp(1 - FOOT.UPHILL * Math.max(0, rise / Math.hypot(1, rise)), 0.25, 1);
  return speed + clamp(target - speed, -FOOT.DECEL * k * dt, FOOT.ACCEL * k * dt);
}

// ctl.move: { x, z } world direction (unit, or 0 for no stick), ctl.gait: 'walk' | 'run' | 'sprint', ctl.jump: pressed.
export function footStep(dt, ctl, feet) {
  const was = Math.hypot(sk.vel.x, sk.vel.z), heading0 = sk.heading;
  let speed = was;
  if (sk.grounded) {
    const s = sample(sk.pos.x, sk.pos.z, undefined, feet);
    speed = steer(dt, ctl, s, speed, 1);
    sk.vel.set(Math.sin(sk.heading) * speed, 0, -Math.cos(sk.heading) * speed);
    // snow too steep to stand on: she slides down it
    const grade = Math.hypot(s.gx, s.gz);
    sk.slideV = Math.atan(grade) > FOOT.CLIMB_MAX * DEG ? sk.slideV + FOOT.SLIDE * dt : Math.max(0, sk.slideV - FOOT.DECEL * dt);
    if (sk.slideV && grade) { sk.vel.x -= s.gx / grade * sk.slideV; sk.vel.z -= s.gz / grade * sk.slideV; }
    if (ctl.jump && !sk.skid) {
      // the jump she does: by her speed now, leading with the leg that is swinging forward
      sk.hop = speed < FOOT.HOP_V ? 'hop' : speed < SPRINT_FROM ? 'leap' : 'dash';
      sk.hopLead = sk.stride < 0.5 ? 'r' : 'l';
      sk.vel.y = JUMP_V;
      sk.grounded = false; sk.airTime = 0; sk.airMax = 0;
      sk.pos.addScaledVector(sk.vel, dt);
    } else {
      sk.pos.x += sk.vel.x * dt;
      sk.pos.z += sk.vel.z * dt;
      const y = groundY(sk.pos.x, sk.pos.z, feet);
      if (sk.pos.y - y > FOOT.STEP_DOWN) { sk.grounded = false; sk.airTime = 0; sk.airMax = 0; sk.hop = 'drop'; }   // walked off an edge
      else sk.pos.y = y;
    }
  } else {
    // in the air: a little control, her speed carried; she lands on her feet
    speed = steer(dt, ctl, null, speed, FOOT.AIR_CONTROL);
    sk.vel.x = Math.sin(sk.heading) * speed; sk.vel.z = -Math.cos(sk.heading) * speed;
    sk.airTime += dt;
    sk.vel.y -= G * dt;
    sk.pos.addScaledVector(sk.vel, dt);
    const y = groundY(sk.pos.x, sk.pos.z, feet);
    if (sk.pos.y <= y) {
      const down = -sk.vel.y;
      sk.pos.y = y; sk.vel.y = 0; sk.grounded = true;
      if (sk.airTime > FOOT.LAND_AIR) {
        sk.landQ = down > FOOT.FALL_V ? 'hard' : speed > RUN_FROM ? 'run' : 'soft';
        sk.landT = sk.landQ === 'hard' ? FOOT.LAND_HARD_T : sk.landQ === 'run' ? FOOT.LAND_RUN_T : FOOT.LAND_T;
      }
    }
  }
  // her lean (drawn only): into the turn, and forward speeding up / back slowing down; upright in the air
  const now = Math.hypot(sk.vel.x, sk.vel.z), turn = wrapAngle(sk.heading - heading0) / dt;
  const side = sk.grounded ? clamp(Math.atan(now * turn / G), -FOOT.TURN_LEAN * DEG, FOOT.TURN_LEAN * DEG) : 0;
  const fwd = sk.grounded && !sk.skid ? clamp((now - was) / dt * FOOT.PITCH_LEAN, -FOOT.PITCH_MAX, FOOT.PITCH_MAX) : 0;
  const e = Math.min(1, FOOT.LEAN_EASE * dt);
  sk.lean += (side - sk.lean) * e;
  sk.pitch += (fwd - sk.pitch) * e;
  // her legs: a full stride per FOOT.GAITS[gait].STRIDE m covered (held still through a skid and in the air)
  sk.gait = gaitAt(now);
  if (sk.gait && !sk.skid && sk.grounded) sk.stride = (sk.stride + now * dt / FOOT.GAITS[sk.gait].STRIDE) % 1;
}
