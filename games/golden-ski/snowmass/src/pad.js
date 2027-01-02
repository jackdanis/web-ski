// The controller. readPad() looks at it once per physics step and hands input.js what the sticks and buttons ask for.
// Left stick: left/right carve, forward tucks, back skids, any angle blends them; in the air it spins and flips her; on
// foot it walks, runs and sprints. Right trigger loads and jumps, A poles, Y uses what is in reach, View opens the map,
// the right stick looks around. Buttons are numbered by the browsers' standard layout, so PlayStation pads match too.
import { clamp } from './config.js';

export const PAD = {
  DEAD: 0.15, FULL: 0.95,       // share of the stick's travel that does nothing, and that counts as all the way
  BACK: 0.15,                   // the stick's first bit of back is ignored, so a hard carve isn't also a small skid
  TUCK: 0.55,                   // forward past this tucks
  CENTRE: 0.35,                 // in the air the stick flips her only after it has been this near the middle since the lip
  PULL: 0.3,                    // trigger pulled this far is down
};
const B = { A: 0, Y: 3, RT: 7, VIEW: 8 };
// this step's controller: sticks -1..1 (x right, y forward), buttons held, and the ones pressed or let go since the last
export const pad = { on: false, x: 0, y: 0, lookX: 0, lookY: 0, held: {}, down: {}, up: {}, any: false };
let actuator = null, anyHeld = false;

// a stick with its dead middle and edge taken out, keeping its angle
function stick(x, y) {
  const d = Math.hypot(x, y), k = d < PAD.DEAD ? 0 : clamp((d - PAD.DEAD) / (PAD.FULL - PAD.DEAD), 0, 1) / d;
  return [x * k, y * k];
}
export function readPad() {
  let gp = null;
  for (const g of navigator.getGamepads?.() || []) if (g && g.connected && g.mapping === 'standard' && (!gp || g.timestamp > gp.timestamp)) gp = g;
  pad.on = !!gp;
  actuator = gp?.vibrationActuator || null;
  [pad.x, pad.y] = gp ? stick(gp.axes[0], -gp.axes[1]) : [0, 0];
  [pad.lookX, pad.lookY] = gp ? stick(gp.axes[2], -gp.axes[3]) : [0, 0];
  const some = !!gp && gp.buttons.some((b) => b.pressed);
  pad.any = some && !anyHeld;
  anyHeld = some;
  for (const k in B) {
    const b = gp?.buttons[B[k]], on = !!b && (b.pressed || b.value > PAD.PULL);
    pad.down[k] = on && !pad.held[k];
    pad.up[k] = !on && !!pad.held[k];
    pad.held[k] = on;
  }
  // the title screen and the sound wait for a key: a button counts as one
  const title = pad.any && document.getElementById('title');
  if (title && !title.classList.contains('out')) {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Gamepad' }));
    for (const k in B) pad.down[k] = false;
    pad.any = false;
  }
  return pad;
}
// A short buzz, 0..1 deep and 0..1 fine, for ms. Firefox and iPhones have no rumble; nothing happens there.
export function rumble(deep, fine, ms) {
  actuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: clamp(deep, 0, 1), weakMagnitude: clamp(fine, 0, 1) })?.catch?.(() => {});
}
