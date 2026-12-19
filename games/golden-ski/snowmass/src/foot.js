// Goldie on foot (sk.mode 'foot'): skis off, moving like BOTW. The stick is camera-relative (input.js turns it into a
// world direction with the camera's yaw); its push picks walk, run or sprint. One physics step at a time, like skiStep.
import { FOOT, G, clamp, wrapAngle } from './config.js';
import { groundY, sample } from './world.js';
import { sk } from './skier.js';

const DEG = Math.PI / 180;
const SPRINT_FROM = (FOOT.GAITS.run.V + FOOT.GAITS.sprint.V) / 2, RUN_FROM = (FOOT.GAITS.walk.V + FOOT.GAITS.run.V) / 2;
// The gait her legs show, from how fast she's going (so a slow climb walks even with the stick full).
export function gaitAt(speed) {
  return speed < 0.2 ? null : speed < RUN_FROM ? 'walk' : speed < SPRINT_FROM ? 'run' : 'sprint';
}

// ctl.move: { x, z } world direction (unit, or 0 for no stick), ctl.gait: 'walk' | 'run' | 'sprint'.
export function footStep(dt, ctl, feet) {
  const s = sample(sk.pos.x, sk.pos.z, undefined, feet);
  let speed = Math.hypot(sk.vel.x, sk.vel.z);
  if (sk.grounded) {
    const mx = ctl.move.x, mz = ctl.move.z, push = mx || mz;
    if (push) {
      const want = Math.atan2(mx, -mz), diff = wrapAngle(want - sk.heading);
      // reversing hard at speed: skid to a stop facing the old way, then turn round
      if (sk.skid || (speed > FOOT.SKID_V && Math.abs(diff) > FOOT.SKID_ANGLE * DEG)) sk.skid = 1;
      if (sk.skid) {
        speed = Math.max(0, speed - FOOT.SKID_DECEL * dt);
        if (speed < 0.5) { sk.skid = 0; sk.heading = want; }
      } else {
        sk.heading = wrapAngle(sk.heading + clamp(diff, -FOOT.TURN * dt, FOOT.TURN * dt));
        // climbing costs speed; going down doesn't add any
        const rise = (s.gx * Math.sin(sk.heading) - s.gz * Math.cos(sk.heading));
        const target = FOOT.GAITS[ctl.gait].V * clamp(1 - FOOT.UPHILL * Math.max(0, rise / Math.hypot(1, rise)), 0.25, 1);
        speed += clamp(target - speed, -FOOT.DECEL * dt, FOOT.ACCEL * dt);
      }
    } else {
      sk.skid = 0;
      speed = Math.max(0, speed - FOOT.DECEL * dt);
    }
    sk.vel.set(Math.sin(sk.heading) * speed, 0, -Math.cos(sk.heading) * speed);
    // snow too steep to stand on: she slides down it
    const grade = Math.hypot(s.gx, s.gz);
    sk.slideV = Math.atan(grade) > FOOT.CLIMB_MAX * DEG ? sk.slideV + FOOT.SLIDE * dt : Math.max(0, sk.slideV - FOOT.DECEL * dt);
    if (sk.slideV && grade) { sk.vel.x -= s.gx / grade * sk.slideV; sk.vel.z -= s.gz / grade * sk.slideV; }
    sk.pos.x += sk.vel.x * dt;
    sk.pos.z += sk.vel.z * dt;
    const y = groundY(sk.pos.x, sk.pos.z, feet);
    if (sk.pos.y - y > FOOT.STEP_DOWN) { sk.grounded = false; sk.airTime = 0; sk.airMax = 0; }
    else sk.pos.y = y;
  } else {
    // off a drop: she falls, keeping her way along, and lands on her feet
    sk.airTime += dt;
    sk.vel.y -= G * dt;
    sk.pos.addScaledVector(sk.vel, dt);
    const y = groundY(sk.pos.x, sk.pos.z, feet);
    if (sk.pos.y <= y) { sk.pos.y = y; sk.vel.y = 0; sk.grounded = true; }
  }
  // her legs: a full stride per FOOT.GAITS[gait].STRIDE m covered (held still through a skid)
  sk.gait = gaitAt(Math.hypot(sk.vel.x, sk.vel.z));
  if (sk.gait && !sk.skid) sk.stride = (sk.stride + Math.hypot(sk.vel.x, sk.vel.z) * dt / FOOT.GAITS[sk.gait].STRIDE) % 1;
}
