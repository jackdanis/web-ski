// The Tab menu, freecam and the speed readout.
// Freecam: WASD flies where you look, mouse looks, Shift is faster; Goldie holds still.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { state } from './state.js';
import { clamp, physics, wrapAngle } from './config.js';
import { META } from './world.js';
import { TIMES, camera, canvas } from './scene.js';
import { STARTS, setPatch } from './slopes.js';
import { applyTime, pixelLook, setPixelLook, timeOfDay } from './atmosphere.js';
import { releaseAll } from './input.js';
import { toSummit } from './play.js';

export const debugEl = document.getElementById('debug');
export const free = { on: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, pitch: 0, keys: new Set(), drag: false };
export const FREE_SPEED = 30;          // m/s
export const FREE_FAST = 10;           // Shift multiplier
const FREE_LOOK = 0.0022;       // rad per pixel
const FREE_KEYS = { KeyW: 'fwd', KeyS: 'back', KeyA: 'left', KeyD: 'right', ShiftLeft: 'fast', ShiftRight: 'fast' };
export const perf = { on: false, tris: 0, calls: 0, ms: 0 };   // Tab: Perf stats; ms is the game's own work per frame, smoothed
// on for testing; Tab turns it off
export const speedEl = Object.assign(document.createElement('div'), { hidden: false });
speedEl.style.cssText = 'position:fixed;top:12px;right:14px;font:600 15px ui-monospace,Menlo,monospace;color:#fff;text-shadow:0 1px 2px #13244d;pointer-events:none';
document.body.append(speedEl);
const DEBUG_ITEMS = [
  { name: 'Freecam', get: () => free.on, set: (on) => setFreecam(on) },
  { name: 'Crashes: Steep-style bails', get: () => physics.crashes, set: (on) => { physics.crashes = on; } },
  { name: 'New braking', get: () => physics.brake, set: (on) => { physics.brake = on; } },
  { name: 'Chopped snow', get: () => physics.chop, set: (on) => { physics.chop = on; } },
  { name: 'New moguls (test)', get: () => physics.moguls, set: (on) => { physics.moguls = on; } },
  { name: 'New carving and jumps', get: () => physics.feel, set: (on) => { physics.feel = on; } },
  { name: 'Show collision shapes', get: () => physics.shapes, set: (on) => { physics.shapes = on; } },
  { name: 'Show world collision', get: () => physics.world, set: (on) => { physics.world = on; } },
  { name: 'Sound', get: () => state.sound, set: (on) => { state.sound = on; } },
  { name: 'Music', get: () => state.music, set: (on) => { state.music = on; } },
  { name: 'Speed readout', get: () => !speedEl.hidden, set: (on) => { speedEl.hidden = !on; } },
  { name: 'Perf stats (triangles, draws, frame ms)', get: () => perf.on, set: (on) => { perf.on = on; } },
  { name: 'Pixel look (320x180)', get: () => pixelLook, set: (on) => setPixelLook(on) },
  { name: 'Detailed runs (2 m)', get: () => state.patchOn, set: (on) => setPatch(on) },
  ...Object.keys(TIMES).filter((k) => TIMES[k].menu !== false).map((k) => ({ name: TIMES[k].name, radio: true, get: () => timeOfDay === k, set: (on) => { if (on) applyTime(k); } })),
  ...STARTS.map((st) => ({ name: st.label, radio: true, get: () => META.start.x === st.x && META.start.z === st.z,
    set: (on) => { if (on) { Object.assign(META.start, st); if (free.on) setFreecam(false); toSummit(); } } })),
];
let menuSel = 0;
const menuRows = DEBUG_ITEMS.map((item, k) => {
  const li = document.createElement('li');
  li.setAttribute('role', item.radio ? 'menuitemradio' : 'menuitemcheckbox');
  li.innerHTML = `<span class="box${item.radio ? ' dot' : ''}"></span>${item.name}`;
  li.addEventListener('click', () => { menuSel = k; toggleItem(k); });
  debugEl.firstElementChild.append(li);
  return li;
});
function drawMenu() {
  menuRows.forEach((li, k) => {
    li.setAttribute('aria-checked', String(DEBUG_ITEMS[k].get()));
    li.classList.toggle('sel', k === menuSel);
  });
}
function openMenu(open) {
  debugEl.hidden = !open;
  if (open && document.pointerLockElement) document.exitPointerLock();
  drawMenu();
}
// Toggling a setting closes the menu, so freecam starts flying at once.
function toggleItem(k) {
  DEBUG_ITEMS[k].set(!DEBUG_ITEMS[k].get());
  openMenu(false);
}
// Keys the menu and freecam claim before the skier (called from input.js's keydown).
export function debugKey(e) {
  if (e.code === 'Tab') {
    e.preventDefault();
    if (!e.repeat) openMenu(debugEl.hidden);
    return true;
  }
  // With the menu open, Enter toggles the highlighted row.
  if (!debugEl.hidden && e.code === 'Enter') {
    e.preventDefault();
    if (!e.repeat) toggleItem(menuSel);
    return true;
  }
  if (!free.on) return false;
  const f = FREE_KEYS[e.code];
  if (f) { e.preventDefault(); free.keys.add(f); }
  return true;
}
window.addEventListener('keyup', (e) => { if (FREE_KEYS[e.code]) free.keys.delete(FREE_KEYS[e.code]); });
window.addEventListener('blur', () => { free.keys.clear(); free.drag = false; });
canvas.addEventListener('pointerdown', (e) => { if (free.on && e.button === 0) { free.drag = true; lockPointer(); } });
window.addEventListener('pointerup', () => { free.drag = false; });
// Phones: a three-finger tap toggles the menu.
canvas.addEventListener('touchstart', (e) => { if (e.touches.length === 3) openMenu(debugEl.hidden); }, { passive: true });
export function lockPointer() {
  // Without pointer lock, drag with the button held to look.
  try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (err) { /* drag to look */ }
}
export function setFreecam(on) {
  if (on === free.on) return;
  free.on = on;
  free.keys.clear(); free.vel.set(0, 0, 0); free.drag = false;
  if (on) {
    if (state.phase === 'back') toSummit();
    releaseAll();
    free.pos.copy(camera.position);
    const d = camera.getWorldDirection(new THREE.Vector3());
    free.yaw = Math.atan2(d.x, -d.z);
    free.pitch = Math.asin(clamp(d.y, -1, 1));
    lockPointer();
  } else {
    if (document.pointerLockElement) document.exitPointerLock();
    camera.near = 0.5; camera.updateProjectionMatrix();
    state.cameraSnap = true;
  }
}
document.addEventListener('mousemove', (e) => {
  if (!free.on || !debugEl.hidden) return;
  if (document.pointerLockElement !== canvas && !free.drag) return;
  free.yaw = wrapAngle(free.yaw + e.movementX * FREE_LOOK);
  free.pitch = clamp(free.pitch - e.movementY * FREE_LOOK, -1.55, 1.55);
});
