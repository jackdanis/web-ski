// Replay check: drives Goldie through scripted runs and records every physics step, so a cleanup can prove her
// movement didn't change.
//   node tools/replay/replay.mjs record out.json     record the runs
//   node tools/replay/replay.mjs check  out.json     run them again and compare, step by step
// Needs Playwright. In the cloud, set THREE to a local three@0.160.0 build/three.module.js (jsDelivr is blocked).
import fs from 'node:fs';
import { openGame } from './serve.mjs';

const [mode, file] = process.argv.slice(2);
const SKIP = 22;   // sk.popT, a camera timer that moved out of the physics (recordings made before 2026-12-19)
if (!['record', 'check'].includes(mode) || !file) { console.log('usage: replay.mjs record|check file.json'); process.exit(1); }

// Runs in the page. Each run places her, then plays segments of [steps, input]; input is keys held (keyboard path,
// through readInput) or `hold` (the test-hook path). `release: true` lets go of Space at the segment's start.
async function runAll() {
  const g = window.__golden;
  const src = '/games/golden-ski/snowmass/src/';
  const { RAILS } = await import(src + 'park.js');
  const { mogulH } = await import(src + 'snow.js');
  const { treeCells, groundY } = await import(src + 'world.js');
  const s = g.sk;
  const headingTo = (fx, fz) => Math.atan2(fx, -fz);
  const fields = () => [s.pos.x, s.pos.y, s.pos.z, s.vel.x, s.vel.y, s.vel.z, s.heading, +s.grounded, +!!s.grind, +s.crashed,
    s.flip, s.spin, s.lean, s.edgeA, s.skid, s.knee, s.crouch, s.poleP, s.charge, s.landT, s.airTime, s.yawRate, s.popT,
    ['ready', 'skiing', 'back', 'ride', 'unload'].indexOf(g.phase)];
  async function run(name, at, segs, setup = {}) {
    g.physics.crashes = !!setup.crashes;
    await g.streamTo(at.x, at.z);
    g.keys.clear();
    g.place(at.x, at.z, at.heading, at.speed);
    window.__seed(12345);
    const trace = [], seen = { air: 0, grind: 0, crash: 0, pole: 0, knee: 0, flip: 0, hit: 0 };
    let h0 = 0;
    for (const [n, inp] of segs) {
      g.keys.clear();
      for (const k of inp.keys || []) g.keys.add(k);
      if (inp.release) { if (g.jump) g.jump(); else g.input.jump = true; }
      for (let i = 0; i < n; i++) {
        g.step(1, inp.hold || null);
        trace.push(fields());
        if (!s.grounded && !s.crashed) seen.air++;
        if (s.grind) seen.grind++;
        if (s.crashed) seen.crash++;
        if (s.poleP >= 0) seen.pole++;
        if (s.knee < -0.01) seen.knee++;
        if (Math.abs(s.flip) > 0.5) seen.flip++;
        const h = Math.hypot(s.vel.x, s.vel.z);
        if (h0 - h > 1 && !s.crashed) seen.hit++;   // knocked: lost over 1 m/s in a step
        h0 = h;
      }
    }
    g.keys.clear();
    g.physics.crashes = false;
    return { name, seen, trace };
  }
  const out = [];
  const st = g.META.start;
  // 1. the start: push off, carve both ways, tuck, hockey stop, then a skidded turn
  out.push(await run('carve', { ...st, speed: 3.5 }, [[180, {}], [90, { keys: ['right'] }], [90, { keys: ['left'] }],
    [200, { keys: ['tuck'] }], [60, { keys: ['brake'] }], [60, { keys: ['brake', 'right'] }], [120, {}]]));
  // 2. poling from a standstill, then tapping
  out.push(await run('pole', { ...st, speed: 0 }, [[240, { keys: ['pole'] }], [60, {}], [8, { keys: ['pole'] }], [60, {}], [8, { keys: ['pole'] }], [120, {}]]));
  // 3. a charged ollie with a spin and a front flip
  out.push(await run('ollie', { ...st, speed: 8 }, [[60, {}], [30, { keys: ['jump'] }], [1, { release: true }], [25, { keys: ['right', 'pole'] }], [120, {}]]));
  // 4. the big park kicker: back flip and spin in the air, with crashes on so a bad landing bails
  const k = g.kickers[1];
  const kAt = { x: k.x - k.fx * 40, z: k.z - k.fz * 40, heading: headingTo(k.fx, k.fz), speed: 16 };
  out.push(await run('kicker', kAt, [[150, {}], [40, { hold: { flip: -1, steer: 0.5 } }], [400, {}]], { crashes: true }));
  out.push(await run('kicker-clean', kAt, [[600, {}]]));
  // 5. rails: ski onto a rail and a box, spin on it, pop off
  for (const [i, t] of [[1, RAILS[1]], [3, RAILS[3]]]) {
    const at = { x: t.x - t.fx * 6, z: t.z - t.fz * 6, heading: headingTo(t.fx, t.fz), speed: 7 };
    out.push(await run('rail' + i, at, [[70, {}], [20, { keys: ['left'] }], [60, {}], [1, { release: true }], [120, {}]]));
  }
  // 6. moguls, straight down the fall line
  let mog = null;
  for (let d = 0; d < 3000 && !mog; d += 10) for (let a = 0; a < 6.28 && !mog; a += 0.3) { const x = st.x + d * Math.cos(a), z = st.z + d * Math.sin(a); if (mogulH(x, z) > 0) mog = { x, z }; }
  const e = 2, gx = (groundY(mog.x + e, mog.z) - groundY(mog.x - e, mog.z)), gz = (groundY(mog.x, mog.z + e) - groundY(mog.x, mog.z - e));
  out.push(await run('moguls', { x: mog.x + gx * 10, z: mog.z + gz * 10, heading: headingTo(-gx, -gz), speed: 9 }, [[500, {}]]));
  // 7. trees: aim at the nearest trunk to a forest spot, brushing it and then square on (crashes off, then on)
  await g.streamTo(st.x + 200, st.z - 150);
  g.place(st.x + 200, st.z - 150, 0, 0); g.step(1, {});
  let tree = null, best = 1e9;
  for (const list of treeCells.values()) for (const t of list) { const d = Math.hypot(t.x - st.x - 200, t.z - st.z + 150); if (d < best) { best = d; tree = t; } }
  for (const [name, off, crashes, speed] of [['tree-brush', 0.25, false, 12], ['tree-knock', 0, false, 6], ['tree-bail', 0, true, 12]]) {
    // from uphill, down the fall line
    const tx = groundY(tree.x + 2, tree.z) - groundY(tree.x - 2, tree.z), tz = groundY(tree.x, tree.z + 2) - groundY(tree.x, tree.z - 2);
    const ang = headingTo(-tx, -tz), dx = Math.sin(ang), dz = -Math.cos(ang);
    const at = { x: tree.x - dx * 12 - dz * off, z: tree.z - dz * 12 + dx * off, heading: ang, speed };
    out.push(await run(name, at, [[240, {}]], { crashes }));
  }
  // 8. a building wall, square on, slid along, and a bail
  const b = g.solids.find((q) => q.hx > 4 && q.hz > 4 && Math.hypot(q.x - st.x, q.z - st.z) < 4000) || g.solids[0];
  for (const [name, ang, crashes] of [['wall-square', 0, false], ['wall-glance', 0.9, false], ['wall-bail', 0, true]]) {
    const nx = b.s, nz = b.c;                          // a face normal of the box (its local v axis)
    const fx = -nx * Math.cos(ang) + nz * Math.sin(ang), fz = -nz * Math.cos(ang) - nx * Math.sin(ang);
    const at = { x: b.x + nx * (b.hz + 14) - fx * 0, z: b.z + nz * (b.hz + 14), heading: headingTo(fx, fz), speed: 13 };
    out.push(await run(name, at, [[300, {}]], { crashes }));
  }
  // 9. a lift ride, skipped partway, then the fade back to the top
  {
    const R = g.rides[0];
    await g.streamTo(R.top.x, R.top.z);
    g.place(R.ring.x, R.ring.z, 0, 0);
    g.startRide(R);
    const trace = [];
    for (let i = 0; i < 400; i++) { if (i === 300) g.skipRide(); g.step(1, {}); trace.push(fields()); }
    out.push({ name: 'lift', seen: { phase: g.phase }, trace });
  }
  return out;
}

const { page, close } = await openGame();
// SWITCH=feel:0,brake:1 sets Tab-menu physics switches first, to compare against recordings made with them that way
await page.evaluate((sw) => { for (const q of sw.split(',').filter(Boolean)) { const [k, v] = q.split(':'); window.__golden.physics[k] = v === '1'; } }, process.env.SWITCH || '');
const runs = await page.evaluate(runAll);
await close();
for (const r of runs) console.log(r.name.padEnd(14), JSON.stringify(r.seen));
if (mode === 'record') {
  fs.writeFileSync(file, JSON.stringify(runs));
  console.log('recorded', runs.length, 'runs to', file);
} else {
  const ref = JSON.parse(fs.readFileSync(file, 'utf8'));
  let bad = 0;
  for (const r of runs) {
    const o = ref.find((q) => q.name === r.name);
    let worst = 0, at = -1;
    for (let i = 0; i < Math.max(r.trace.length, o.trace.length); i++) {
      const a = r.trace[i], b = o.trace[i];
      if (!a || !b) { worst = Infinity; at = i; break; }
      for (let j = 0; j < a.length; j++) { if (j === SKIP) continue; const d = Math.abs(a[j] - b[j]); if (!(d <= worst)) { worst = d; at = i; } }
    }
    const ok = worst < 1e-6;
    if (!ok) bad++;
    console.log(ok ? 'same' : 'DIFF', r.name.padEnd(14), `largest difference ${worst.toExponential(2)}${ok ? '' : ` first worst at step ${at}`}`);
  }
  console.log(bad ? `${bad} runs differ` : 'all runs identical');
  process.exit(bad ? 1 : 0);
}
