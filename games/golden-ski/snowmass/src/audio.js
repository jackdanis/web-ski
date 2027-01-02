// Sound effects, all synthesized with Web Audio (no recorded files): ski hiss on the snow, wind that rises with speed,
// pole plants and the landing thump. Music: Jack's own tracks, played one after another with a crossfade, through a
// small-speaker filter (the We Ski sound). Phones only allow sound after a touch, so it starts on the first tap or key.
// Music is off by default; the Tab menu's Music row turns it on.
import { state } from './state.js';
import { SKI, clamp } from './config.js';
import { surfaceAt } from './world.js';
import { sk } from './skier.js';
import { WIND } from './wind.js';

const V_TOP = 30;                     // m/s (67 mph): the hiss and wind are at full here
const PLANT = SKI.POLE_PHASES[0];         // where in a double-pole push the poles hit the snow
const VOLUME = 0.7;                   // master level: pole plants and thumps play at this
const SNOW_VOL = 0.15;                // skid scrape, kept quiet under it (Jack: snow was deafening)
const HISS_VOL = 0.04;                // ski hiss: a faint bed under everything (Jack: it drowned out everything)
const MUSIC_VOL = 0.35;               // music under the effects
const XFADE = 4;                      // s of crossfade between songs
const SONGS = ['jack-jazz.mp3'].map((f) => `assets/music/${f}`);

let ctx = null, master, noise, windTone = 0, windT = 0;
let hiss, scrape, wind;
let was = { bites: 0, grounded: true, crashed: false, poleP: -1, air: 0 };
const music = { decks: [], cur: 0, song: 0, fails: 0, on: false };

function noiseBuffer() {
  // 10 s long, so no loop is short enough to hear it repeat (a 2 s one was audible)
  const b = ctx.createBuffer(1, ctx.sampleRate * 10, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
// A looping noise source through one filter into a gain that starts silent.
function loop(type, freq, q, offset) {
  const src = ctx.createBufferSource();
  src.buffer = noise; src.loop = true;
  const filter = Object.assign(ctx.createBiquadFilter(), { type });
  filter.frequency.value = freq; filter.Q.value = q;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  src.connect(filter).connect(gain).connect(master);
  src.start(0, offset);
  return { filter, gain };
}
function start() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = VOLUME;
  master.connect(ctx.destination);
  noise = noiseBuffer();
  hiss = loop('bandpass', 2500, 0.6, 0);
  scrape = loop('bandpass', 700, 1.4, 3.3);
  wind = loop('lowpass', 400, 0.9, 6.7);
  startMusic();
}

// Two decks so one song can fade into the next. The speaker: no lows or highs, a little squash.
function startMusic() {
  const hp = Object.assign(ctx.createBiquadFilter(), { type: 'highpass' }); hp.frequency.value = 320;
  const lp = Object.assign(ctx.createBiquadFilter(), { type: 'lowpass' }); lp.frequency.value = 3200;
  const squash = ctx.createDynamicsCompressor(); squash.threshold.value = -20; squash.ratio.value = 3;
  const bus = ctx.createGain(); bus.gain.value = MUSIC_VOL;
  hp.connect(lp).connect(squash).connect(bus).connect(master);
  for (let k = 0; k < 2; k++) {
    const el = new Audio();
    el.preload = 'auto';
    const gain = ctx.createGain(); gain.gain.value = 0;
    ctx.createMediaElementSource(el).connect(gain).connect(hp);
    // a song that won't load is skipped; if none load, the music just stays off
    el.addEventListener('error', () => { if (music.decks[music.cur].el === el && ++music.fails < SONGS.length) nextSong(); });
    el.addEventListener('playing', () => { music.fails = 0; });
    music.decks.push({ el, gain });
  }
  // Phones only let an audio element play if it was first started from a touch: wake both decks now, silent.
  for (const { el } of music.decks) { el.src = SONGS[0]; el.play().then(() => el.pause(), () => {}); }
}
// Music is off until the Tab menu turns it on; turning it off fades it out and pauses it.
function setMusic(on) {
  music.on = on;
  if (on) { playSong(music.song, 1.5); return; }
  for (const d of music.decks) {
    d.gain.gain.cancelScheduledValues(ctx.currentTime);
    d.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
    setTimeout(() => { if (!music.on) d.el.pause(); }, 500);
  }
}
function playSong(i, fade) {
  const d = music.decks[music.cur];
  music.song = i;
  d.el.src = SONGS[i];
  d.el.currentTime = 0;
  d.el.play().catch(() => {});
  d.gain.gain.cancelScheduledValues(ctx.currentTime);
  d.gain.gain.setValueAtTime(0, ctx.currentTime);
  d.gain.gain.linearRampToValueAtTime(1, ctx.currentTime + fade);
}
function nextSong() {
  const old = music.decks[music.cur];
  old.gain.gain.cancelScheduledValues(ctx.currentTime);
  old.gain.gain.setValueAtTime(old.gain.gain.value, ctx.currentTime);
  old.gain.gain.linearRampToValueAtTime(0, ctx.currentTime + XFADE);
  setTimeout(() => old.el.pause(), XFADE * 1000 + 100);
  music.cur = 1 - music.cur;
  playSong((music.song + 1) % SONGS.length, XFADE);
}
for (const ev of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(ev, start, { capture: true });
document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) ctx.suspend(); else ctx.resume();
  const el = music.decks[music.cur]?.el;
  if (el && music.on) { if (document.hidden) el.pause(); else el.play().catch(() => {}); }
});

const set = (param, v, tc = 0.06) => param.setTargetAtTime(v, ctx.currentTime, tc);

// One short burst of filtered noise, for crunches and thuds.
function burst(type, freq, q, vol, len, at = 0) {
  const t = ctx.currentTime + at;
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const filter = Object.assign(ctx.createBiquadFilter(), { type });
  filter.frequency.value = freq; filter.Q.value = q;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + len);
  src.connect(filter).connect(gain).connect(master);
  src.start(t, Math.random() * 1.5, len + 0.05);
}
// Both poles bite the snow a few ms apart: two dry crunches.
function polePlant() {
  burst('bandpass', 3200, 1.2, 0.35, 0.05);
  burst('bandpass', 2600, 1.2, 0.28, 0.06, 0.018);
}
// Skis slapping down: a low drop in pitch under a puff of snow. k is 0..1 from how hard she came down.
function thump(k, sloppy) {
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  osc.frequency.setValueAtTime(110, t);
  osc.frequency.exponentialRampToValueAtTime(38, t + 0.16);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.25 + 0.55 * k, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
  osc.connect(gain).connect(master);
  osc.start(t); osc.stop(t + 0.25);
  burst('lowpass', 900, 0.7, 0.2 + 0.4 * k, 0.25);
  if (sloppy) burst('bandpass', 800, 1.0, 0.3 + 0.3 * k, 0.4, 0.03);
}

// Called once per rendered frame.
export function updateAudio() {
  if (!ctx) return;
  set(master.gain, state.sound ? VOLUME : 0, 0.03);
  if (state.music !== music.on) setMusic(state.music);
  const el = music.decks[music.cur].el;
  if (music.on && el.duration && el.duration - el.currentTime < XFADE) nextSong();
  const skiing = state.phase === 'skiing';
  const speed = skiing ? sk.vel.length() : 0;
  const v = clamp(speed / V_TOP, 0, 1.3);
  const onSnow = skiing && sk.mode === 'ski' && sk.grounded && !sk.crashed;   // skis on the snow
  const powder = onSnow && surfaceAt(sk.pos.x, sk.pos.z).friction > 0.1;

  // Ski hiss: louder and brighter with speed, sharper on a hard edge, muffled in powder.
  const hv = onSnow ? HISS_VOL * Math.min(1, speed / 3) * (0.12 + 0.3 * v) * (powder ? 0.7 : 1) : 0;
  set(hiss.gain.gain, hv);
  set(hiss.filter.frequency, (powder ? 700 : 1000) + 900 * v + 500 * sk.edge);
  // Skid: a rougher, lower scrape while the skis slide sideways or brake.
  // Chopped snow rattles under them, lump by lump.
  set(scrape.gain.gain, onSnow ? clamp(Math.max(sk.skid, 0.6 * Math.abs(sk.lump)), 0, 1) * Math.min(1, speed / 4) * 0.45 * SNOW_VOL : 0);
  // Wind: grows with speed squared, and the mountain's own wind (wind.js) gusts on top of it, heard even standing still.
  const gust = 0.7 + 0.45 * WIND.gust, air = clamp(WIND.speed / 12, 0, 1);
  set(wind.gain.gain, skiing ? 0.65 * v * v * gust + 0.18 * air * air : 0, 0.15);
  // Its tone: a slow copy of the gust moves it only a little, so gusts swell the volume without a siren wobble.
  const dt = Math.min(0.1, ctx.currentTime - windT); windT = ctx.currentTime;
  windTone += (WIND.gust - windTone) * (1 - Math.exp(-dt / 1.5));
  set(wind.filter.frequency, 250 + 900 * v + 120 * windTone);

  if (skiing) {
    const p = sk.poleP;
    if (p >= PLANT && (was.poleP < PLANT || p < was.poleP)) polePlant();
    // braking: each time the snow gives way under her edges, a short rough crunch
    if (sk.bites !== was.bites && onSnow && speed > 1) burst('bandpass', 620 + 25 * speed, 1.1, 0.2 * sk.pull * SNOW_VOL, 0.06);
    if (!sk.grounded && !sk.crashed) was.air = Math.max(was.air, sk.airMax);
    if (sk.grounded && !was.grounded && !sk.crashed && sk.landT > 0) thump(clamp(was.air / 4, 0, 1), sk.landQ === 'sloppy');
    if (sk.crashed && !was.crashed) thump(1, true);
    if (sk.grounded || sk.crashed) was.air = 0;
  }
  was.grounded = sk.grounded; was.crashed = sk.crashed; was.poleP = sk.poleP; was.bites = sk.bites;
}
