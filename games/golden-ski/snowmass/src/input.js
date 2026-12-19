// The controls: keyboard and touch events only record what was pressed; readInput() turns that into one snapshot,
// `input`, once per physics step.
// Keys: Left/Right or A/D steer, Up/W poles, Down/S brakes, Shift tucks, Space jumps (hold to load an ollie).
// In the air Left/Right spin her and Up/Down flip her (up a front flip, down a back flip); together they do both.
// Each press of Up (or swipe down) is one push; holding it keeps poling.
// Touch: drag to steer, rest to tuck, swipe down to pole, swipe up to brake, tap to jump. The newest finger steers;
// in the air, dragging it up or down flips her.
import { state } from './state.js';
import { clamp } from './config.js';
import { canvas } from './scene.js';
import { debugKey, free } from './debug.js';
import { sk } from './skier.js';
import { skipRide, wake } from './play.js';

// This step's controls.
export const input = {
  steer: 0, flip: 0,            // -1..1: left/right, and back/front flip in the air
  tuck: false, brake: false,
  pole: false,                  // Up held...
  poleTap: false,               // ...or pressed (or swiped) since the last step: one push
  jumpHeld: false,              // Space held: loading an ollie
  jump: false,                  // Space let go (or a tap) since the last step: pop
};
export const keys = new Set();
const pressed = { jump: false, poleTap: false };   // presses since the last step
let hockeyStop = false;                            // touch: a quick upward flick brakes until pulled back down
let keySteer = 0;
let hold = null;                                   // test hooks: input held for scripted steps
const STEER_PX = 70;                               // px of drag for full steer (and full flip)
const KEY_STEER = 7;                               // per second the keyboard steer eases toward full
const ptr = { id: null, x0: 0, x: 0, y: 0, y0: 0, t0: 0, travel: 0, lastMove: 0, steer: 0, woke: false, hist: [], passive: false, topY: 0 };
const touches = new Map();      // finger id -> [x, y]
const KEYMAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'pole', KeyW: 'pole', ArrowDown: 'brake', KeyS: 'brake', ShiftLeft: 'tuck', ShiftRight: 'tuck', Space: 'jump' };

export function pressJump() { pressed.jump = true; }
export function dropJump() { pressed.jump = false; }
export function setTestHold(h) { hold = h; }
export function endHockeyStop() { hockeyStop = false; }
// let go of everything (window lost focus, freecam took over)
export function releaseAll() {
  keys.clear(); touches.clear(); ptr.id = null; ptr.steer = 0; keySteer = 0; hockeyStop = false; pressed.poleTap = false;
}

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;   // typing a note
  if (debugKey(e)) return;
  const k = KEYMAP[e.code];
  if (!k) return;
  e.preventDefault();
  if (e.repeat) return;
  keys.add(k);
  if (k === 'pole') pressed.poleTap = true;
  if (state.phase === 'ride') { if (k === 'jump') skipRide(); return; }
  if (state.phase === 'ready') wake();
});
window.addEventListener('keyup', (e) => {
  const k = KEYMAP[e.code]; if (k) keys.delete(k);
  if (k === 'jump' && state.phase === 'skiing') pressed.jump = true;
});
window.addEventListener('blur', releaseAll);
function anchor(id, x, y, handedOver) {
  ptr.id = id;
  ptr.x0 = ptr.x = x; ptr.y = ptr.y0 = y;
  ptr.t0 = ptr.lastMove = performance.now();
  ptr.travel = handedOver ? Infinity : 0;  // a finger already down can't tap
  ptr.passive = handedOver;                // ...or tuck until it moves
  ptr.steer = 0;
  ptr.hist = [[ptr.t0, x, y]];
  ptr.topY = y;
}
canvas.addEventListener('pointerdown', (e) => {
  if (free.on) return;
  touches.set(e.pointerId, [e.clientX, e.clientY]);
  anchor(e.pointerId, e.clientX, e.clientY, false);
  hockeyStop = false;
  ptr.woke = state.phase === 'ready';
  canvas.setPointerCapture?.(e.pointerId);
  if (state.phase === 'ride') skipRide();
  wake();
});
canvas.addEventListener('pointermove', (e) => {
  if (touches.has(e.pointerId)) touches.set(e.pointerId, [e.clientX, e.clientY]);
  if (e.pointerId !== ptr.id) return;
  const now = performance.now();
  const dx = e.clientX - ptr.x, dy = e.clientY - ptr.y;
  ptr.travel += Math.hypot(dx, dy);
  if (Math.hypot(dx, dy) > 1.5) { ptr.lastMove = now; ptr.passive = false; }
  ptr.x = e.clientX; ptr.y = e.clientY;
  // Hockey stop: a quick upward flick (40 px within 0.25 s); pulling back down cancels it.
  ptr.hist.push([now, ptr.x, ptr.y]);
  while (now - ptr.hist[0][0] > 250) ptr.hist.shift();
  const up = ptr.hist[0][2] - ptr.y, side = Math.abs(ptr.x - ptr.hist[0][1]);
  if (dy < 0 && up > 40 && up > 1.5 * side) { hockeyStop = true; ptr.topY = ptr.y; }
  ptr.topY = Math.min(ptr.topY, ptr.y);
  if (hockeyStop && ptr.y - ptr.topY > 20) hockeyStop = false;
  // Poles: a quick downward flick, one push each.
  const down = ptr.y - ptr.hist[0][2];
  if (dy > 0 && down > 40 && down > 1.5 * side) { pressed.poleTap = true; ptr.hist = [[now, ptr.x, ptr.y]]; }
  // In the air the vertical drag flips her instead, measured from where the finger was at takeoff.
  if (sk.grounded) ptr.y0 = ptr.y;
  else { hockeyStop = false; pressed.poleTap = false; }
  // keep the anchor within one full steer of the thumb so reversing is instant
  if (ptr.x - ptr.x0 > STEER_PX) ptr.x0 = ptr.x - STEER_PX;
  if (ptr.x0 - ptr.x > STEER_PX) ptr.x0 = ptr.x + STEER_PX;
  ptr.steer = clamp((ptr.x - ptr.x0) / STEER_PX, -1, 1);
});
function endPointer(e) {
  touches.delete(e.pointerId);
  if (e.pointerId !== ptr.id) return;
  const quick = performance.now() - ptr.t0 < 220 && ptr.travel < 14;
  if (quick && e.type === 'pointerup' && !ptr.woke) pressed.jump = true;
  const rest = [...touches];
  if (rest.length) {
    // Another finger still down takes over steering.
    const [id, [x, y]] = rest[rest.length - 1];
    anchor(id, x, y, true);
  } else {
    ptr.id = null; ptr.steer = 0;
  }
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// Once per physics step: this step's controls, using up the presses since the last one.
export function readInput(dt) {
  input.jump = pressed.jump; pressed.jump = false;
  input.poleTap = pressed.poleTap; pressed.poleTap = false;
  input.jumpHeld = keys.has('jump');
  if (hold) {
    input.steer = clamp(hold.steer || 0, -1, 1);
    input.tuck = !!hold.tuck && !hold.brake;
    input.brake = !!hold.brake;
    input.pole = !!hold.pole;
    input.flip = clamp(hold.flip || 0, -1, 1);
    return input;
  }
  const target = (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0);
  keySteer += clamp(target - keySteer, -KEY_STEER * dt, KEY_STEER * dt);
  if (!target && Math.abs(keySteer) < 0.02) keySteer = 0;
  const now = performance.now();
  const held = ptr.id !== null;
  // a thumb resting still (not steering) tucks
  const still = held && !ptr.passive && now - ptr.lastMove > 200 && now - ptr.t0 > 200 && Math.abs(ptr.steer) < 0.25;
  input.steer = clamp(keySteer + (held ? ptr.steer : 0), -1, 1);
  input.flip = clamp((keys.has('pole') ? 1 : 0) - (keys.has('brake') ? 1 : 0) + (held && !sk.grounded ? (ptr.y0 - ptr.y) / STEER_PX : 0), -1, 1);
  input.brake = keys.has('brake') || hockeyStop;
  input.pole = keys.has('pole');
  input.tuck = !input.brake && (keys.has('tuck') || still);
  return input;
}
