// The controls: keyboard and touch events only record what was pressed; readInput() turns that into one snapshot,
// `input`, once per physics step.
// Keys: Left/Right or A/D steer, Up/W poles, Down/S brakes, Shift tucks, Space jumps (hold to load an ollie).
// In the air Left/Right spin her and Up/Down flip her (up a front flip, down a back flip); together they do both.
// Each press of Up (or swipe down) is one push; holding it keeps poling.
// Controller: see pad.js.
// Touch: drag to steer, rest to tuck, swipe down to pole, swipe up to brake, tap to jump. The newest finger steers;
// in the air, dragging it up or down flips her.
// E or the phone button uses what is in reach (a map board), and otherwise takes the skis off or puts them back on.
// On foot: arrows or WASD move her the way the camera
// looks, running; Shift sprints, Ctrl walks. Touch: drag on the left of the screen is the stick (a short drag walks,
// longer runs, full sprints), drag on the right turns the camera; a mouse drag turns the camera. Space or a quick tap jumps.
import { state } from './state.js';
import { clamp } from './config.js';
import { canvas } from './scene.js';
import { debugKey, free } from './debug.js';
import { sk } from './skier.js';
import { inReach, skipRide, wake } from './play.js';
import { FOOT } from './config.js';
import { PAD, readPad } from './pad.js';
import { USES } from './objects.js';

// This step's controls.
export const input = {
  steer: 0, flip: 0,            // -1..1: left/right, and back/front flip in the air
  tuck: false, brake: false,
  pull: 0,                      // 0..1: how hard she brakes (a key or swipe eases up to 1, a stick is as far as it's pulled)
  pole: false,                  // Up held...
  poleTap: false,               // ...or pressed (or swiped) since the last step: one push
  jumpHeld: false,              // Space held: loading an ollie
  jump: false,                  // Space let go (or a tap) since the last step: pop
  move: { x: 0, z: 0 },         // on foot: the way to go on the map (unit, or 0), from the stick and the camera's yaw
  gait: 'run',                  // ...and how fast: 'walk' | 'run' | 'sprint'
};
// On foot, drags that turn the camera: px since main.js last read them.
export const orbit = { dx: 0, dy: 0, t: 0 };
export const keys = new Set();
const pressed = { jump: false, poleTap: false };   // presses since the last step
let hockeyStop = false;                            // touch: a quick upward flick brakes until pulled back down
let keySteer = 0, keyPull = 0, flipReady = false;
let hold = null;                                   // test hooks: input held for scripted steps
const STEER_PX = 70;                               // px of drag for full steer (and full flip)
const KEY_STEER = 7;                               // per second the keyboard steer eases toward full
const KEY_PULL = 5;                                // ...and the brake, so a tap is a small check
const PAD_LOOK = { x: 325, y: 260 };               // on foot, px of drag per second the right stick at full counts as
const ptr = { id: null, x0: 0, x: 0, y: 0, y0: 0, t0: 0, travel: 0, lastMove: 0, steer: 0, woke: false, hist: [], passive: false, topY: 0 };
const touches = new Map();      // finger id -> [x, y]
const KEYMAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'pole', KeyW: 'pole', ArrowDown: 'brake', KeyS: 'brake', ShiftLeft: 'tuck', ShiftRight: 'tuck', Space: 'jump', ControlLeft: 'walk', ControlRight: 'walk', KeyE: 'use' };
// on foot: the stick finger (anchored where it landed) and the camera finger or mouse
const STICK_PX = 80;                               // px of drag for a full push
const stick = { id: null, x0: 0, y0: 0, x: 0, y: 0 };
const cam = { id: null, x: 0, y: 0 };
const tap = { id: null, t0: 0, travel: 0 };         // on foot: a quick tap with either finger jumps
const onFoot = () => sk.mode === 'foot' && state.phase === 'skiing';

export function pressJump() { pressed.jump = true; }
export function dropJump() { pressed.jump = false; }
export function setTestHold(h) { hold = h; }
export function endHockeyStop() { hockeyStop = false; }
// let go of everything (window lost focus, freecam took over)
export function releaseAll() {
  keys.clear(); touches.clear(); ptr.id = null; ptr.steer = 0; keySteer = keyPull = 0; hockeyStop = false; pressed.poleTap = false;
  stick.id = cam.id = null;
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
  if (k === 'jump' && onFoot()) pressed.jump = true;     // on foot she jumps on the press (on skis, on letting go)
  if (state.phase === 'ride') { if (k === 'jump') skipRide(); return; }
  if (state.phase === 'ready') wake();
  if (k === 'use') inReach().run();
});
window.addEventListener('keyup', (e) => {
  const k = KEYMAP[e.code]; if (k) keys.delete(k);
  if (k === 'jump' && state.phase === 'skiing' && sk.mode === 'ski') pressed.jump = true;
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
  if (onFoot()) {
    canvas.setPointerCapture?.(e.pointerId);
    Object.assign(tap, { id: e.pointerId, t0: performance.now(), travel: 0 });
    if (e.pointerType === 'mouse' || e.clientX > innerWidth * 0.55) Object.assign(cam, { id: e.pointerId, x: e.clientX, y: e.clientY });
    else Object.assign(stick, { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY });
    return;
  }
  touches.set(e.pointerId, [e.clientX, e.clientY]);
  anchor(e.pointerId, e.clientX, e.clientY, false);
  hockeyStop = false;
  ptr.woke = state.phase === 'ready';
  canvas.setPointerCapture?.(e.pointerId);
  if (state.phase === 'ride') skipRide();
  wake();
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId === tap.id) tap.travel += Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0);
  if (e.pointerId === cam.id) { orbit.dx += e.clientX - cam.x; orbit.dy += e.clientY - cam.y; orbit.t = performance.now(); cam.x = e.clientX; cam.y = e.clientY; return; }
  if (e.pointerId === stick.id) {
    stick.x = e.clientX; stick.y = e.clientY;
    // the anchor trails a full push behind the thumb, so turning round is instant
    const dx = stick.x - stick.x0, dy = stick.y - stick.y0, d = Math.hypot(dx, dy);
    if (d > STICK_PX) { stick.x0 = stick.x - dx * STICK_PX / d; stick.y0 = stick.y - dy * STICK_PX / d; }
    return;
  }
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
  if (e.pointerId === tap.id) {
    if (e.type === 'pointerup' && onFoot() && performance.now() - tap.t0 < 220 && tap.travel < 14) pressed.jump = true;
    tap.id = null;
  }
  if (e.pointerId === cam.id) cam.id = null;
  if (e.pointerId === stick.id) stick.id = null;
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
  const pad = readPad();
  padButtons(pad);
  input.jump = pressed.jump; pressed.jump = false;
  input.poleTap = pressed.poleTap; pressed.poleTap = false;
  input.jumpHeld = keys.has('jump') || loading;
  footInput(pad);
  if (hold) {
    if (hold.move) { input.move.x = hold.move.x; input.move.z = hold.move.z; }
    if (hold.gait) input.gait = hold.gait;
    input.steer = clamp(hold.steer || 0, -1, 1);
    input.tuck = !!hold.tuck && !hold.brake;
    input.brake = !!hold.brake || hold.pull > 0;
    input.pull = hold.pull ?? (hold.brake ? 1 : 0);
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
  input.steer = clamp(keySteer + (held ? ptr.steer : 0) + pad.x, -1, 1);
  // a stick still held from the snow (a tuck off a lip) doesn't flip her: it must pass the middle first
  flipReady = Math.abs(pad.y) < PAD.CENTRE || (flipReady && !sk.grounded);
  input.flip = clamp((keys.has('pole') ? 1 : 0) - (keys.has('brake') ? 1 : 0) + (held && !sk.grounded ? (ptr.y0 - ptr.y) / STEER_PX : 0) + (flipReady ? pad.y : 0), -1, 1);
  const stop = keys.has('brake') || hockeyStop, back = clamp((-pad.y - PAD.BACK) / (1 - PAD.BACK), 0, 1);
  keyPull = stop ? Math.min(1, keyPull + KEY_PULL * dt) : 0;
  input.pull = Math.max(keyPull, back);
  input.brake = stop || back > 0;
  input.pole = keys.has('pole') || pad.held.A;
  input.tuck = !input.brake && (keys.has('tuck') || still || (pad.y > PAD.TUCK && (sk.grounded || !flipReady)));
  return input;
}

// Controller buttons: they do what their keys do.
let loading = false;      // the trigger was pulled while skiing: the pull that woke her or skipped the lift doesn't jump
function padButtons(pad) {
  if (pad.down.VIEW) USES.map.run();
  const loaded = loading;
  loading = pad.held.RT && state.phase === 'skiing' && sk.mode === 'ski' && (loading || pad.down.RT);
  if (state.phase === 'ride') { if (pad.any) skipRide(); return; }
  if (state.phase === 'ready' && (pad.any || Math.hypot(pad.x, pad.y) > 0.5)) { wake(); return; }
  if (state.phase !== 'skiing') return;
  if (pad.down.Y) inReach().run();
  if (pad.down.A && sk.mode === 'ski') pressed.poleTap = true;
  if (sk.mode === 'foot' ? pad.down.RT : pad.up.RT && loaded) pressed.jump = true;
}

// On foot: the stick (keys or the stick finger) turned by the camera's yaw into a way to go on the map.
function footInput(pad) {
  let sx = (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0), sy = (keys.has('pole') ? 1 : 0) - (keys.has('brake') ? 1 : 0);
  let push = sx || sy ? 1 : 0;
  input.gait = keys.has('walk') ? 'walk' : keys.has('tuck') ? 'sprint' : 'run';
  if (onFoot() && (pad.lookX || pad.lookY)) { orbit.dx += pad.lookX * PAD_LOOK.x / 60; orbit.dy -= pad.lookY * PAD_LOOK.y / 60; orbit.t = performance.now(); }
  const padded = !!(pad.x || pad.y);
  if (!push && (padded || stick.id !== null)) {
    if (padded) { sx = pad.x; sy = pad.y; } else { sx = (stick.x - stick.x0) / STICK_PX; sy = (stick.y0 - stick.y) / STICK_PX; }
    push = Math.min(1, Math.hypot(sx, sy));
    if (push < 0.12) push = 0;
    input.gait = push < FOOT.STICK_RUN ? 'walk' : push < FOOT.STICK_SPRINT ? 'run' : 'sprint';
  }
  if (!push) { input.move.x = input.move.z = 0; return; }
  const d = Math.hypot(sx, sy), yaw = state.camYaw;
  sx /= d; sy /= d;
  // the camera looks along (sin yaw, -cos yaw); its right is (cos yaw, sin yaw)
  input.move.x = Math.cos(yaw) * sx + Math.sin(yaw) * sy;
  input.move.z = Math.sin(yaw) * sx - Math.cos(yaw) * sy;
}

// The phone button (touch screens only, while skiing): skis off / on, or whatever is in reach.
const skisBtn = document.createElement('button');
skisBtn.className = 'skis-btn';
skisBtn.hidden = true;
if (matchMedia('(pointer: coarse)').matches) document.body.append(skisBtn);
skisBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); inReach().run(); });
export function updateSkisButton() {
  skisBtn.hidden = state.phase !== 'skiing';
  const label = inReach().label();
  if (skisBtn.textContent !== label) skisBtn.textContent = label;
}
