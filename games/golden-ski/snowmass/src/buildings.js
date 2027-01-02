// Low-poly kit models, detail rings, rocks, chairlift and gondola terminals, the Elk Camp restaurant.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { UP_Y, clamp, hash2 } from './config.js';
import { CELL, LIFT_CUT, NX, NZ, PAGE, SOLIDS, STATIONS, ULLRHOF_PAD, X0, Z0, addObstacle, deckDist, groundY, sampleBase, solidsAt, stB, stationH } from './world.js';
import { LIGHT, LIGHT_GLSL, camera, loadTex, scene, stationN, stationT } from './scene.js';

// ---------- Kit models: low poly, flat shaded, vertex colored, lit by Snowlight ----------
// aH: height above the model's base, so ground shadows only darken the bottom. aT: atlas tile (u, v in tiles, tile + 1;
// 0 = plain color); the tile's color and normal map apply up close and fade to the tile's average past ~300 m.
export const TILES = { hood: 0, deck: 1, siding: 2, window: 3, roofSnow: 4, concrete: 5, cabin: 6, steel: 7, pad: 8, metalRoof: 9,
  darkPanel: 10, cedar: 11, stone: 12, curtain: 13, posterA: 14, posterB: 15, posterC: 16, podGlass: 17, podSkirt: 18, boards: 19, pane: 20 };
const TILE_AVG = [[0.14, 0.276, 0.588], [0.448, 0.352, 0.271], [0.469, 0.337, 0.225], [0.288, 0.298, 0.349], [0.943, 0.962, 1.0], [0.594, 0.575, 0.536],
  [0.135, 0.152, 0.181], [0.638, 0.658, 0.686], [0.745, 0.115, 0.096], [0.271, 0.281, 0.301], [0.148, 0.153, 0.167], [0.591, 0.387, 0.219],
  [0.399, 0.378, 0.352], [0.247, 0.307, 0.38], [0.541, 0.573, 0.616], [0.389, 0.325, 0.326], [0.614, 0.505, 0.493],
  [0.146, 0.17, 0.231], [0.882, 0.882, 0.882], [0.141, 0.148, 0.172], [0.222, 0.248, 0.284]];
while (TILE_AVG.length < 32) TILE_AVG.push([1, 1, 1]);
export const modelMat = new THREE.ShaderMaterial({
  vertexColors: true,
  uniforms: Object.assign({ uAtlas: { value: stationT }, uAtlasN: { value: stationN },
    uAvg: { value: TILE_AVG.map((c) => new THREE.Vector3(...c)) }, uGlow: { value: 0 } }, LIGHT),
  vertexShader: /* glsl */ `
    attribute float aH;
    attribute vec3 aT;
    varying vec3 vC; varying vec3 vP; varying vec3 vR; varying float vD; varying float vH; varying vec3 vT;
    void main() {
      vC = color; vH = aH; vT = aT;
      vec4 w = vec4(position, 1.0);
      #ifdef USE_INSTANCING
        w = instanceMatrix * w;
      #endif
      w = modelMatrix * w;
      vP = w.xyz; vR = w.xyz - cameraPosition;      // near the camera, so face normals don't speckle far from the origin
      vec4 mv = viewMatrix * w;
      vD = -mv.z;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */ `
    ${LIGHT_GLSL}
    uniform sampler2D uAtlas, uAtlasN; uniform vec3 uAvg[32]; uniform float uGlow;
    varying vec3 vC; varying vec3 vP; varying vec3 vR; varying float vD; varying float vH; varying vec3 vT;
    void main() {
      vec3 n = normalize(cross(dFdx(vR), dFdy(vR)));
      vec3 alb = vC;
      if (vT.z > 0.5) {
        int t = int(vT.z - 0.5);
        float tf = float(t);
        vec2 cell = vec2(mod(tf, 8.0), 3.0 - floor(tf / 8.0));   // atlas rows run top down
        vec2 auv = (cell + (fract(vT.xy) * 62.0 + 1.0) / 64.0) / vec2(8.0, 4.0);
        vec3 tc = texture2D(uAtlas, auv).rgb, tn = texture2D(uAtlasN, auv).rgb * 2.0 - 1.0;
        // bend the normal along the tile's axes, from screen-space derivatives
        vec3 q0 = dFdx(vR), q1 = dFdy(vR); vec2 s0 = dFdx(vT.xy), s1 = dFdy(vT.xy);
        vec3 q1p = cross(q1, n), q0p = cross(n, q0);
        vec3 T = q1p * s0.x + q0p * s1.x, B = q1p * s0.y + q0p * s1.y;
        float det = max(dot(T, T), dot(B, B)), sc = det == 0.0 ? 0.0 : inversesqrt(det);
        vec3 pn = normalize(T * (tn.x * sc) + B * (tn.y * sc) + n * tn.z);
        float near = 1.0 - smoothstep(120.0, 320.0, vD);
        vec3 avg = uAvg[0];
        for (int k = 1; k < 32; k++) if (k == t) avg = uAvg[k];
        alb = vC * mix(avg, tc, near);
        n = normalize(mix(n, pn, near));
      }
      vec2 sunXZ = normalize(uSun.xz + vec2(1e-4));
      float lit = 1.0 - shade(vP + vec3(sunXZ.x, 0.0, sunXZ.y) * 1.5) * (1.0 - smoothstep(0.0, 4.0, vH));
      vec3 l = uSunC * band(max(0.0, dot(n, uSun))) * lit + uSky * (0.35 + 0.35 * n.y)
             + uBounce * band0(max(0.0, -n.y * 0.8 + 0.15)) * 0.5 + lamps(vP, n) * 1.2 + 0.05;
      if (vT.z < -0.5) l = mix(l, vec3(1.25), uGlow);
      gl_FragColor = vec4(finish(alb, l, vD, 1.25), 1.0);
    }`,
});
export const STEEL = [0.46, 0.48, 0.52], DARK = [0.2, 0.21, 0.25], CONC = [0.62, 0.6, 0.56],
  WALL = [0.5, 0.36, 0.24], SNOWCAP = [0.92, 0.95, 1.0], GLASS = [0.15, 0.2, 0.3];
// A one-color part with an optional matrix. With a tile, each face gets atlas coords projected on its main axis, 4 m a tile.
export function part(g, col, m, tile = -1) {
  g = g.index ? g.toNonIndexed() : g;
  const n = g.attributes.position.count, c = new Float32Array(n * 3), h = new Float32Array(n), t = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c.set(col, i * 3); h[i] = g.attributes.position.getY(i); }
  if (tile >= 0) {
    const P = g.attributes.position.array;
    for (let f = 0; f < n; f += 3) {
      const ax = P[f * 3 + 3] - P[f * 3], ay = P[f * 3 + 4] - P[f * 3 + 1], az = P[f * 3 + 5] - P[f * 3 + 2];
      const bx = P[f * 3 + 6] - P[f * 3], by = P[f * 3 + 7] - P[f * 3 + 1], bz = P[f * 3 + 8] - P[f * 3 + 2];
      const nx = Math.abs(ay * bz - az * by), ny = Math.abs(az * bx - ax * bz), nz = Math.abs(ax * by - ay * bx);
      for (let k = f; k < f + 3; k++) {
        const x = P[k * 3], y = P[k * 3 + 1], z = P[k * 3 + 2];
        const [u, v] = ny >= nx && ny >= nz ? [x, z] : nx >= nz ? [z, y] : [x, y];
        t.set([u / 4, v / 4, tile + 1], k * 3);
      }
    }
  }
  g.setAttribute('aT', new THREE.BufferAttribute(t, 3));
  if (m) g.applyMatrix4(m);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.setAttribute('aH', new THREE.BufferAttribute(h, 1));
  return g;
}
// mark a part as lit from inside: it shows its own colour, unshaded, at dusk and night (uGlow, set by applyTime)
export function glow(g) {
  const t = g.attributes.aT.array;
  for (let i = 2; i < t.length; i += 3) t[i] = -1;
  return g;
}
function partUV(g, col, tile, u0 = 0, u1 = 1, v0 = 0, v1 = 1) {
  g = g.index ? g.toNonIndexed() : g;
  const n = g.attributes.position.count, uv = g.attributes.uv, c = new Float32Array(n * 3), h = new Float32Array(n), t = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    c.set(col, i * 3); h[i] = g.attributes.position.getY(i);
    t.set([clamp(u0 + uv.getX(i) * (u1 - u0), 0.002, 0.998), clamp(v0 + uv.getY(i) * (v1 - v0), 0.002, 0.998), tile + 1], i * 3);
  }
  g.setAttribute('aT', new THREE.BufferAttribute(t, 3));
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.setAttribute('aH', new THREE.BufferAttribute(h, 1));
  return g;
}
export function merge(parts) {
  const n = parts.reduce((a, g) => a + g.attributes.position.count, 0);
  const p = new Float32Array(n * 3), c = new Float32Array(n * 3), h = new Float32Array(n), t = new Float32Array(n * 3);
  let o = 0;
  for (const g of parts) {
    p.set(g.attributes.position.array, o * 3); c.set(g.attributes.color.array, o * 3); h.set(g.attributes.aH.array, o);
    if (g.attributes.aT) t.set(g.attributes.aT.array, o * 3);
    o += g.attributes.position.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.setAttribute('aH', new THREE.BufferAttribute(h, 1));
  g.setAttribute('aT', new THREE.BufferAttribute(t, 3));
  g.computeBoundingSphere();
  return g;
}
// place model-local parts: base at (x, y, z), local z along yaw
export const placeM = (x, y, z, yaw) => new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
export function placed(parts, m) {
  return parts.map((g) => {
    const h = g.attributes.aH.array.slice();
    g.applyMatrix4(m);
    g.attributes.aH.array.set(h);
    return g;
  });
}

// ---------- Detail rings: props and buildings drawn by distance ----------
// Each entry shows while the camera's ground distance to its box is in [min, max). Near models are built on first use.
export const RING_NEAR = 250, RING_FAR = 800;
export const ringed = [];
export function addRinged(obj, min = 0, max = RING_FAR, box = null) {
  if (!box) {
    const b = obj.geometry.boundingBox || (obj.geometry.computeBoundingBox(), obj.geometry.boundingBox);
    box = [b.min.x, b.max.x, b.min.z, b.max.z];
  }
  const e = { obj, min, max, box };
  if (obj.isObject3D) { obj.visible = false; scene.add(obj); }
  ringed.push(e);
  return e;
}
export function updateRings() {
  const cx = camera.position.x, cz = camera.position.z;
  for (const e of ringed) {
    const [x0, x1, z0, z1] = e.box, d = Math.hypot(Math.max(x0 - cx, 0, cx - x1), Math.max(z0 - cz, 0, cz - z1));
    const on = d >= e.min && d < e.max;
    if (on && !e.obj.isObject3D) { e.obj = e.obj(); scene.add(e.obj); }
    if (e.obj.isObject3D) e.obj.visible = on;
  }
}
// geometries with the same attributes in one
export function mergeAny(geos) {
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(geos[0].attributes)) {
    const out = new Float32Array(geos.reduce((n, q) => n + q.attributes[name].array.length, 0));
    let o = 0;
    for (const q of geos) { out.set(q.attributes[name].array, o); o += q.attributes[name].array.length; }
    g.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize));
  }
  g.computeBoundingSphere();
  return g;
}
// Static parts bucketed by tree page: one mesh per page, drawn out to RING_FAR.
const pageKeyAt = (x, z) => Math.floor((x - X0) / (PAGE * CELL)) * 1000 + Math.floor((z - Z0) / (PAGE * CELL));
export function bucket(map, x, z, ...geos) {
  const k = pageKeyAt(x, z);
  if (!map.has(k)) map.set(k, []);
  map.get(k).push(...geos);
}
export function addByPage(map, mat, join = merge) {
  for (const geos of map.values()) addRinged(new THREE.Mesh(join(geos), mat));
  map.clear();
}
// Buildings: a box (walls, optional snowy roof) from RING_NEAR to RING_FAR and the near model inside RING_NEAR.
// Without a near model the box draws from 0, batched by page until flushBuildings(). near is a geometry, a mesh,
// or a function returning either, called when the camera first comes within RING_NEAR.
const STAND_INS = new Map();
export const propBatch = STAND_INS;               // props.js batches its props with the stand-ins
export function addBuilding({ x, z, yaw = 0, w, l, bot, top, color = CONC, roof = null, near = null, mat = modelMat, solid = true, what = 'building' }) {
  const roofH = roof ? Math.min(0.5, (top - bot) * 0.1) : 0, m = placeM(x, bot, z, yaw);
  const box = [part(new THREE.BoxGeometry(w, top - bot - roofH, l).translate(0, (top - bot - roofH) / 2, 0), color, m)];
  if (roof) box.push(part(new THREE.BoxGeometry(w, roofH, l).translate(0, top - bot - roofH / 2, 0), roof, m));
  if (solid) SOLIDS.push({ x, z, y: (bot + top) / 2, hx: w / 2, hy: (top - bot) / 2, hz: l / 2, c: Math.cos(yaw), s: Math.sin(yaw), what });
  if (!near) { bucket(STAND_INS, x, z, ...box); return; }
  const r = Math.hypot(w, l) / 2, foot = [x - r, x + r, z - r, z + r];
  addRinged(new THREE.Mesh(merge(box), modelMat), RING_NEAR, RING_FAR, foot);
  const make = () => {
    const n = typeof near === 'function' ? near() : near;
    return n.isObject3D ? n : new THREE.Mesh(n, mat);
  };
  return addRinged(make, 0, RING_NEAR, foot);
}
export function flushBuildings() {
  for (const [k, geos] of STAND_INS) STAND_INS.set(k, geos.filter(shows));
  addByPage(STAND_INS, modelMat);
}
// Industrial building (Jack's reference: a small electrical building): dark brown lap siding, a flat roof behind a
// grey band, framed double doors on the side that faces the run (front = +1 for local +z, -1 for -z). One storey
// on small footprints, taller on big ones; batched with the stand-ins.
const IND_SIDING = [0.6, 0.66, 0.84], IND_DOOR = [0.21, 0.18, 0.16], IND_TRIM = [0.15, 0.13, 0.12], IND_BAND = [0.6, 0.6, 0.58];
export function addIndustrial({ x, z, yaw = 0, w, l, bot, ground, front = 1 }) {
  const H = ground - bot + (w * l < 80 ? 3.4 : 4.6), m = placeM(x, bot, z, yaw), band = 0.7;
  // doors go on a long side: swap so the long side runs along local x
  const long = w >= l, W = long ? w : l, L = long ? l : w, mm = long ? m : m.clone().multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2));
  const P = [
    part(new THREE.BoxGeometry(W, H - band, L).translate(0, (H - band) / 2, 0), IND_SIDING, mm, TILES.siding),
    part(new THREE.BoxGeometry(W + 0.16, band, L + 0.16).translate(0, H - band / 2, 0), IND_BAND, mm),
    part(new THREE.BoxGeometry(W - 0.3, 0.12, L - 0.3).translate(0, H + 0.06, 0), SNOWCAP, mm),   // snow inside the band
  ];
  // pairs of doors 2.6 m wide, 2.5 m tall, about one per 4 m of wall
  const pairs = Math.max(1, Math.min(4, Math.floor(W / 4))), dy = ground - bot, zf = front * (L / 2 + 0.04);
  for (let k = 0; k < pairs; k++) {
    const cx = (k - (pairs - 1) / 2) * (W / pairs);
    P.push(part(new THREE.BoxGeometry(2.9, 2.75, 0.06).translate(cx, dy + 1.375, zf), IND_TRIM, mm));         // frame
    for (const s of [-1, 1]) P.push(part(new THREE.BoxGeometry(1.24, 2.5, 0.1).translate(cx + s * 0.65, dy + 1.25, zf), IND_DOOR, mm, TILES.siding));
  }
  bucket(STAND_INS, x, z, ...P);
  SOLIDS.push({ x, z, y: bot + H / 2, hx: w / 2, hy: H / 2, hz: l / 2, c: Math.cos(yaw), s: Math.sin(yaw), what: 'industrial building' });
}

// ---------- Named buildings from Jack's laser notes (batch 2), built on their stand-in blocks ----------
// Each takes the block (centre, yaw, width w along local x, length l along local z, ground low and high) and
// front: +1 or -1, the local axis side that faces the run (local z if w >= l, else local x).
const WIN = [1.1, 1.1, 1.15];
export const BOX = (w, h, l, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, l).translate(x, y + h / 2, z);
// One window rule for every building: a window (a thin pane, local x or z its thin side) is drawn only if one of
// its two sides is open air: not under the snow outside and not inside a building. So no window sits below the
// ground on a slope, in a stone base dug into the hill, or between two parts of one building. Checked when the
// buildings are flushed, once every building's solid box exists.
const PROBE = 0.45;
function win(g, M, col = WIN, tile = TILES.window) {
  g.computeBoundingBox();
  const b = g.boundingBox, c = b.getCenter(new THREE.Vector3()), thinX = b.max.x - b.min.x < b.max.z - b.min.z;
  const probes = [-1, 1].map((s) => {
    const p = c.clone(); if (thinX) p.x += s * PROBE; else p.z += s * PROBE;
    const sill = p.clone(); sill.y = b.min.y;
    return [p.applyMatrix4(M), sill.applyMatrix4(M).y];
  });
  // TILES.pane maps once onto each pane by its own UVs (a whole window per tile); other tiles repeat every 4 m
  const out = tile === TILES.pane ? partUV(g, col, tile).applyMatrix4(M) : part(g, col, M, tile);
  out.userData.probes = probes;
  return out;
}
const blocked = ([p, sill]) => groundY(p.x, p.z) > sill - 0.15 || solidsAt(p.x, p.z).some((s) => {
  if (s.what === 'rope' || s.what === 'fence') return false;
  const dx = p.x - s.x, dz = p.z - s.z;
  return Math.abs(s.c * dx - s.s * dz) < s.hx && Math.abs(s.s * dx + s.c * dz) < s.hz && Math.abs(p.y - s.y) < s.hy;
});
// a row of n panes pw wide and h tall from y, spread over span (centred at c) along one face of the box w x l at
// (cx, cz): 'f' its +z face, 'b' -z, 'r' +x, 'l' -x; d: how far out of the wall
function paneRow(P, M, { cx = 0, cz = 0, w, l }, face, y, h, pw, n, span, c = 0, d = 0.05) {
  const fz = face === 'f' || face === 'b', sg = face === 'f' || face === 'r' ? 1 : -1;
  for (let k = 0; k < n; k++) {
    const u = c - span / 2 + (k + 0.5) * span / n;
    P.push(win(fz ? BOX(pw, h, 0.12, cx + u, y, cz + sg * (l / 2 + d)) : BOX(0.12, h, pw, cx + sg * (w / 2 + d), y, cz + u), M));
  }
}
const FACES = ['f', 'b', 'l', 'r'];
const shows = (g) => !g.userData.probes || !g.userData.probes.every(blocked);
// turn the block so its long side runs along local x and its run side is +z
function frameOf({ x, z, yaw, w, l, front }) {
  const long = w >= l, W = long ? w : l, L = long ? l : w;
  let m = placeM(0, 0, 0, yaw);
  if (!long) m = m.multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2));
  if (front < 0) m = m.multiply(new THREE.Matrix4().makeRotationY(Math.PI));
  return { W, L, m: (y) => new THREE.Matrix4().makeTranslation(x, y, z).multiply(m) };
}
const solidBox = (x, z, yaw, w, l, y0, h, what) =>
  SOLIDS.push({ x, z, y: y0 + h / 2, hx: w / 2, hy: h / 2, hz: l / 2, c: Math.cos(yaw), s: Math.sin(yaw), what });

// Sam's Knob restaurant (pin 21, refs in references/buildings/sams-knob/): dark green board-and-batten under a low
// snowy roof, a tall timber-framed glass gable at the entrance (run side), and the back one flat wall of windows in
// wood cabin frames ("very Scandinavian").
const SK_GREEN = [0.78, 1.18, 1.35], SK_TIMBER = [1.25, 1.2, 1.15], SK_ROOF = [0.45, 0.45, 0.47];
export function addSamsKnob(b) {
  const { x, z, yaw, w, l, bot, ground } = b, { W, L, m } = frameOf(b), M = m(bot), dy = ground - bot, H = dy + 6.5;
  const P = [
    part(BOX(W, H, L), SK_GREEN, M, TILES.siding),
    part(gable(L + 1.2, W + 1.2, 2.2).applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI / 2)).translate(0, H, 0), SK_ROOF, M, TILES.metalRoof),
    part(gable(L - 0.6, W - 0.6, 2.0).applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI / 2)).translate(0, H + 0.12, 0), SNOWCAP, M),
  ];
  // the back: glass from the ground floor to the eaves, a cedar frame grid 3 m across and 2.6 m up
  const zb = -L / 2 - 0.05, gh = H - dy - 0.6, gy = dy + 0.3;
  P.push(win(BOX(W - 1.2, gh, 0.08, 0, gy, zb), M));
  const cols = Math.round((W - 1.2) / 3);
  for (let k = 0; k <= cols; k++) P.push(part(BOX(0.3, gh + 0.3, 0.3, -(W - 1.2) / 2 + k * (W - 1.2) / cols, gy - 0.15, zb - 0.1), SK_TIMBER, M, TILES.cedar));
  for (let y = gy; y <= gy + gh + 0.01; y += gh / Math.round(gh / 2.6)) P.push(part(BOX(W - 0.9, 0.3, 0.32, 0, y - 0.15, zb - 0.1), SK_TIMBER, M, TILES.cedar));
  // the entrance: a steep gable on four timber posts, glass in the gable end, a door below
  const ew = 11, ed = 6, eh = dy + 6.0, ez = L / 2 + ed / 2 - 1;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.push(part(BOX(0.55, eh, 0.55, sx * (ew / 2 - 0.4), 0, ez + sz * (ed / 2 - 0.4)), SK_TIMBER, M, TILES.cedar));
  P.push(part(gable(ew + 1.4, ed + 1.0, 5.0).translate(0, eh, ez), SK_ROOF, M, TILES.metalRoof));
  P.push(part(gable(ew + 0.6, ed + 0.4, 4.6).translate(0, eh + 0.15, ez), SNOWCAP, M));
  const tri = gable(ew - 1.2, 0.08, 4.3).translate(0, eh, ez + ed / 2 - 0.3);
  P.push(win(tri, M));
  P.push(part(BOX(ew - 0.6, 0.5, 0.5, 0, eh - 0.5, ez + ed / 2 - 0.4), SK_TIMBER, M, TILES.cedar));                 // tie beam
  for (const s of [-1, 1]) {                                                                                       // braces
    const g = BOX(0.35, 3.6, 0.35).translate(0, -1.8, 0).applyMatrix4(new THREE.Matrix4().makeRotationZ(s * 0.95)).translate(s * (ew / 2 - 0.6), eh - 0.4, ez + ed / 2 - 0.4);
    P.push(part(g, SK_TIMBER, M, TILES.cedar));
  }
  P.push(win(BOX(ew - 2.0, eh - dy - 1.0, 0.08, 0, dy, L / 2 + 0.06), M));
  bucket(STAND_INS, x, z, ...P);
  solidBox(x, z, yaw, w, l, bot, H + 2, "Sam's Knob");
}

// UP4Pizza (pin 22; refs in references/buildings/up4pizza/ and Jack's trip photos, 2026-12): a rust-red board-and-batten
// lodge whose gable end faces up the slope, toward the run. The ridge sits right of centre, so the left slope is long
// and the right one short with a deep overhang. A lower wing on the left under a low snowy roof, grey lap siding along
// the bottom, two rows of windows under grey awnings, the UP4 PIZZA sign high on the gable, a small snow-roofed entry
// on the deck. On the deck: black Adirondack chairs along its edge, red picnic tables; more tables and the ski racks
// out on the snow in front.
const UP_RED = [1.25, 0.82, 0.78], UP_GREY = [1.05, 1.05, 1.08], UP_ROOF = [0.32, 0.33, 0.36], UP_TABLE = [0.78, 0.2, 0.2],
  UP_CHAIR = [0.16, 0.16, 0.18], UP_GLASS = [1, 1, 1], UP_AWN = [0.62, 0.63, 0.66], UP_DECK = [0.55, 0.55, 0.56];
function profileBlock(pts, l) {              // a wall block from its 2D end profile (x, y), l long along local z
  const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ExtrudeGeometry(s, { depth: l, bevelEnabled: false }).translate(0, 0, -l / 2);
}
function up4Sign() {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 64;
  const g = cv.getContext('2d');
  g.fillStyle = '#8e3b2c'; g.fillRect(0, 0, 256, 64);
  g.fillStyle = '#f4f1ea'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = 'bold 34px sans-serif'; g.fillText('UP4 PIZZA', 128, 26);
  g.font = 'bold 11px sans-serif'; g.fillText('SNOWMASS', 128, 52);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
export function addUp4Pizza(b, uphill) {
  const { x, z, yaw, w, l, bot, ground } = b;
  // turn the frame so local +z (the gable end) points up the slope
  let k = 0, best = -2;
  for (let q = 0; q < 4; q++) { const a = yaw + q * Math.PI / 2, d = Math.sin(a) * uphill[0] + Math.cos(a) * uphill[1]; if (d > best) { best = d; k = q; } }
  const ry = yaw + k * Math.PI / 2, F = k % 2 ? l : w, D = k % 2 ? w : l, M = placeM(x, bot, z, ry);
  const at = (u, v) => new THREE.Vector3(u, 0, v).applyMatrix4(M);
  const gy = (u, v) => { const p = at(u, v); return groundY(p.x, p.z) - bot; };
  const dy = Math.max(gy(-F / 2, D / 2), gy(F / 2, D / 2), gy(0, D / 2)) + 0.05;   // deck level: the snow at the front
  const pane = (g, m) => win(g, m, UP_GLASS, TILES.pane);
  const P = [], rotY = new THREE.Matrix4().makeRotationY(Math.PI / 2);
  // the main block: wing on the left a third of the face, main block the rest
  const WW = Math.max(4.5, F * 0.34), MW = F - WW, mx = -F / 2 + WW + MW / 2, base = dy + 1.3;
  const ex0 = -MW / 2, ex1 = MW / 2, rx = MW * 0.18, eL = base + 4.0, eR = base + 4.8, rH = base + 8.6;
  P.push(part(BOX(MW + 0.08, base, D + 0.08, mx, 0, 0), UP_GREY, M, TILES.concrete));                          // grey lap base
  P.push(part(profileBlock([[ex0, base], [ex1, base], [ex1, eR], [rx, rH], [ex0, eL]], D).translate(mx, 0, 0), UP_RED, M, TILES.siding));
  // roof: one slab per slope, running past the walls, snow on top; the short right slope overhangs deep
  const slope = (x0, y0, x1, y1, over, t, col, lift) => {
    const len = Math.hypot(x1 - x0, y1 - y0) + over, a = Math.atan2(y1 - y0, x1 - x0);
    const g = BOX(len, t, D + 1.4, 0, -t / 2, 0).applyMatrix4(new THREE.Matrix4().makeRotationZ(a)).translate(mx + (x0 + x1) / 2, (y0 + y1) / 2 + lift, 0);
    return part(g, col, M, col === UP_ROOF ? TILES.metalRoof : -1);
  };
  const ovL = 0.9, ovR = 1.8;
  const lx0 = ex0 - ovL, ly0 = eL - (rH - eL) / (rx - ex0) * ovL, rx1 = ex1 + ovR, ry1 = eR - (rH - eR) / (ex1 - rx) * ovR;
  for (const [t, col, lift] of [[0.3, UP_ROOF, 0.18], [0.14, SNOWCAP, 0.42]]) {
    P.push(slope(lx0, ly0, rx, rH, 0.2, t, col, lift), slope(rx, rH, rx1, ry1, 0.2, t, col, lift));
  }
  P.push(part(new THREE.CylinderGeometry(0.18, 0.18, 1.6, 8).translate(mx + rx - 1.2, rH, -D / 4), UP_CHAIR, M));  // stovepipe
  // the wing: set back a metre, low roof sloping to the front and back, snow on it
  const wx = -F / 2 + WW / 2, wD = D - 1.2, wz = -0.6, wH = base + 2.6;
  P.push(part(BOX(WW + 0.08, base, wD + 0.08, wx, 0, wz), UP_GREY, M, TILES.concrete), part(BOX(WW, wH - base, wD, wx, base, wz), UP_RED, M, TILES.siding));
  P.push(part(gable(wD + 1.0, WW + 0.8, 1.3).applyMatrix4(rotY).translate(wx - 0.4, wH, wz), UP_ROOF, M, TILES.metalRoof));
  P.push(part(gable(wD + 0.6, WW + 0.4, 1.2).applyMatrix4(rotY).translate(wx - 0.4, wH + 0.18, wz), SNOWCAP, M));
  // gable end windows: lower row across the main block, upper row on its right, a grey awning over each
  const zf = D / 2 + 0.05, awn = (x0, x1, y) => part(BOX(x1 - x0 + 0.8, 0.16, 1.9, 0, -0.08, 0.95).applyMatrix4(new THREE.Matrix4().makeRotationX(0.22)).translate((x0 + x1) / 2, y + 0.1, zf), UP_AWN, M);
  const row = (x0, x1, n, y, h) => { const s = (x1 - x0) / n; for (let q = 0; q < n; q++) P.push(pane(BOX(s - 0.45, h, 0.08, x0 + (q + 0.5) * s, y, zf), M)); };
  const lx = mx + ex0 + 1.0, hx = mx + ex1 - 0.8;
  row(lx + 2.2, hx, 3, base + 0.3, 2.2); P.push(awn(lx + 2.2, hx, base + 2.75));
  row(mx - 0.6, hx, 2, base + 3.4, 1.6); P.push(awn(mx - 0.6, hx, base + 5.15));
  // the entry: a small box on the deck at the left of the main block, a thick snow cap, a dark door
  const en = [lx + 1.0, 2.4, 1.8];
  P.push(part(BOX(en[1], 2.9, en[2], en[0], dy, zf + en[2] / 2), UP_RED, M, TILES.siding));
  P.push(part(BOX(en[1] + 0.5, 0.45, en[2] + 0.5, en[0], dy + 2.9, zf + en[2] / 2), SNOWCAP, M));
  P.push(part(BOX(1.1, 2.2, 0.08, en[0], dy, zf + en[2] + 0.04), DARK, M));
  // wing front: a pair of windows; back wall: a row on each floor (the valley view)
  row(wx - WW / 2 + 0.6, wx + WW / 2 - 0.6, 2, base + 0.3, 1.5);
  for (const [y, h] of [[base + 0.3, 2.0], [base + 3.4, 1.4]]) {
    const n = Math.max(2, Math.floor(MW / 3)), s = (MW - 2) / n;
    for (let q = 0; q < n; q++) P.push(pane(BOX(s - 0.5, h, 0.08, mx - (MW - 2) / 2 + (q + 0.5) * s, y, -D / 2 - 0.05), M));
  }
  // the deck: grey boards in front of both blocks, its skirt down to the snow
  const dD = 4.2, dz = D / 2 + dD / 2;
  P.push(part(BOX(F, 0.3, dD, 0, dy - 0.3, dz), UP_DECK, M, TILES.deck));
  P.push(part(BOX(F, dy, 0.1, 0, 0, D / 2 + dD), UP_GREY, M, TILES.concrete));
  // Adirondack chairs along the deck edge, facing out; picnic tables on the deck and on the snow below it
  const chair = (cx, cz, yy) => {
    const cm = new THREE.Matrix4().makeTranslation(cx, yy, cz);
    P.push(part(BOX(0.7, 0.08, 0.75).applyMatrix4(new THREE.Matrix4().makeRotationX(-0.15)).translate(0, 0.38, 0), UP_CHAIR, M.clone().multiply(cm)));
    P.push(part(BOX(0.7, 0.9, 0.08).applyMatrix4(new THREE.Matrix4().makeRotationX(-0.35)).translate(0, 0.35, -0.38), UP_CHAIR, M.clone().multiply(cm)));
    for (const s of [-1, 1]) P.push(part(BOX(0.08, 0.62, 0.8, s * 0.36, 0, 0), UP_CHAIR, M.clone().multiply(cm)));
  };
  for (let q = 0; q < 6; q++) chair(mx - MW / 2 + 1.8 + q * (MW - 2.6) / 5, D / 2 + dD - 0.6, dy);
  const table = (cx, cz, yy, solid) => {
    const tm = M.clone().multiply(new THREE.Matrix4().makeTranslation(cx, yy, cz));
    P.push(part(BOX(1.8, 0.07, 0.8, 0, 0.72, 0), UP_TABLE, tm));
    for (const s of [-1, 1]) P.push(part(BOX(1.8, 0.06, 0.28, 0, 0.42, s * 0.65), UP_TABLE, tm), part(BOX(0.08, 0.74, 1.5, s * 0.7, 0, 0), UP_TABLE, tm));
    if (solid) { const p = at(cx, cz); solidBox(p.x, p.z, ry, 1.8, 1.6, bot + yy, 0.8, 'picnic table'); }
  };
  table(wx, D / 2 + 1.6, dy, false); table(mx - MW / 4, D / 2 + 1.5, dy, false);
  for (const [u, v] of [[F / 2 - 4.5, D / 2 + dD + 2.6], [F / 2 - 1.0, D / 2 + dD + 4.2], [F / 2 + 1.8, D / 2 + dD + 1.8]]) table(u, v, gy(u, v) - 0.05, true);
  bucket(STAND_INS, x, z, ...P);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.1).translate(mx + rx * 0.3 - 0.9, base + 5.9, zf + 0.03).applyMatrix4(M),
    new THREE.MeshBasicMaterial({ map: up4Sign() }));
  addRinged(sign, 0, 400);
  { const c = at(mx, 0); solidBox(c.x, c.z, ry, MW, D, bot, rH, 'UP4Pizza'); }
  { const c = at(wx, wz); solidBox(c.x, c.z, ry, WW, wD, bot, wH + 1, 'UP4Pizza'); }
  // ski racks: two 6 m racks of steel rails on legs, end to end along the front, on the snow in front of the wing
  const R = [], rr = ry + Math.PI / 2;
  for (const off of [-3.3, 3.3]) {
    const u = -F / 4 + off, v = D / 2 + dD + 3.5, p = at(u, v), g2 = groundY(p.x, p.z) - 0.1, rm = placeM(p.x, g2, p.z, rr);
    for (const s of [-1, 1]) for (const hgt of [0.55, 0.95]) R.push(part(BOX(0.06, 0.06, 6, s * 0.25, hgt, 0), STEEL, rm));
    for (const t of [-2.8, 0, 2.8]) for (const s of [-1, 1]) R.push(part(BOX(0.06, 1.0, 0.06, s * 0.25, 0, t), STEEL, rm));
    solidBox(p.x, p.z, rr, 0.6, 6, g2, 1.0, 'ski rack');
  }
  bucket(STAND_INS, x, z, ...R);
}

// Ullrhof (bottom of Big Burn; rebuilt 2026, so satellite views still show the old flat lodge - shape and sizes here
// are measured off Jack's trip photos 2026-12-28, place and heading off the old outline). Local frame: origin at the
// middle of the south end at entrance level, +z out of the entrance gable (south), +x east, ridge 15 deg east of north.
//   main bar   16 x 38 m, ridge north-south; its south end is an open timber porch under the big truss
//   west wing  cross gable running west out of the bar (uphill), its own truss on the west end, stone chimney
//   podium     one storey of stone in the south-west corner with the seating deck on top, a stone tower at its west end
//   east side  dark boards, a two-storey timber-post deck under a flat timber roof, stone terrace round the south-east
//   north end  a low service block with the snowcat door
const UH_STONE = [1.12, 1.1, 1.08], UH_SIDING = [2.6, 2.65, 2.8], UH_ROOF = [0.3, 0.31, 0.34], UH_RAIL = [0.1, 0.1, 0.11],
  UH_CEDAR = [1.2, 1.02, 0.82], UH_TIMBER = [0.82, 0.55, 0.3], UH_DOOR = [0.16, 0.17, 0.19];
function ullrhofSign() {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 64;
  const g = cv.getContext('2d');
  g.fillStyle = '#3a3c40'; g.fillRect(0, 0, 128, 64);
  g.fillStyle = '#f2f2ee'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 30px sans-serif';
  g.fillText('Ullrhof', 64, 33);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
export function addUllrhof(b) {
  const ry = -15 * Math.PI / 180, ox = ULLRHOF_PAD.x, oz = ULLRHOF_PAD.z, y0 = ULLRHOF_PAD.y - 0.1, M = placeM(ox, y0, oz, ry);   // on its graded site
  const at = (u, v) => new THREE.Vector3(u, 0, v).applyMatrix4(M), P = [], DEEP = -9;          // walls run DEEP below the entrance level, into the slope
  const W = 16, L = 38, F2 = 3.4, EAVE = 7.6, RH = 5.2, PORCH = 5, OH = 1.2;
  const S = (g, tile = TILES.boards, col = UH_SIDING) => P.push(part(g, col, M, tile)), T = (g) => P.push(part(g, UH_TIMBER, M));
  const stone = (g) => S(g, TILES.stone, UH_STONE), black = (g) => P.push(part(g, UH_RAIL, M));
  const glass = (g) => { const p = win(g, M, [1, 1, 1], TILES.pane); if (p) P.push(p); };
  const wall = (w, top, l, x, z, bot = DEEP) => BOX(w, top - bot, l, x, bot, z);
  const rotY = (a) => new THREE.Matrix4().makeRotationY(a);
  // an open black rail along x or z: top bar, bottom bar and posts, so the seating shows through
  const rail = (len, x, y, z, alongZ) => {
    const B = (l, h, yy, o) => alongZ ? BOX(0.08, h, l, x, yy, z + o) : BOX(l, h, 0.08, x + o, yy, z);
    black(B(len, 0.08, y + 0.97, 0)); black(B(len, 0.06, y + 0.12, 0));
    for (let k = 0, n = Math.max(1, Math.round(len / 2)); k <= n; k++) black(B(0.07, 0.97, y, -len / 2 + k * len / n));
  };
  // a dining table with a chair each side
  const table = (x, y, z) => { T(BOX(1.4, 0.06, 0.9, x, y + 0.72, z)); black(BOX(0.12, 0.72, 0.12, x, y, z)); for (const s of [-1, 1]) black(BOX(0.5, 0.45, 0.5, x, y, z + s * 0.85)); };
  // a timber truss across a gable w wide: tie beam, king post, two struts and the two rafters, in the plane z = 0
  const truss = (w, h, place) => {
    const a = Math.atan2(h, w / 2), len = Math.hypot(w / 2, h), out = [BOX(w, 0.5, 0.4, 0, EAVE - 0.5, 0), BOX(0.45, h - 0.3, 0.4, 0, EAVE, 0)];
    for (const s of [-1, 1]) {
      out.push(BOX(len + 0.4, 0.5, 0.45, 0, -0.5, 0).applyMatrix4(new THREE.Matrix4().makeRotationZ(-s * a)).translate(s * w / 4, EAVE + h / 2, 0));
      out.push(BOX(0.35, Math.hypot(w / 4, h / 2) - 0.3, 0.35, 0, 0, 0).applyMatrix4(new THREE.Matrix4().makeRotationZ(-s * Math.atan2(w / 4, h / 2))).translate(s * 0.2, EAVE, 0));
    }
    for (const g of out) T(place(g));
  };
  const roof = (w, l, h, place) => {
    P.push(part(place(gable(w + 2 * OH, l, h * (w + 2 * OH) / w)), UH_ROOF, M, TILES.metalRoof));
    P.push(part(place(gable(w + 2 * OH - 0.5, l - 1.6, h * (w + 2 * OH - 0.5) / w).translate(0, 0.22, 0)), SNOWCAP, M));
  };

  // ---- main bar: closed from the back of the porch to the north end ----
  const zN = -L, zB = -PORCH, bl = zB - zN, bz = (zB + zN) / 2;
  S(wall(W, EAVE, bl, 0, bz));
  roof(W, L + 2 * OH, RH, (g) => g.translate(0, EAVE, -L / 2));
  // south porch: corner posts to the eave, the truss on the roof's end, glass wall set back, upper deck with its rail
  for (const s of [-1, 1]) T(wall(0.55, EAVE, 0.55, s * (W / 2 - 0.3), 0.3));
  truss(W, RH, (g) => g.translate(0, 0, OH + 0.25));
  T(BOX(W, 0.45, PORCH + 0.6, 0, F2 - 0.45, zB / 2 + 0.3));                                            // deck on its timber edge beam
  for (const x of [-2.7, 2.7]) T(BOX(0.4, F2 - 0.45, 0.4, x, 0, 0.3));
  rail(W - 1.2, 0, F2, 0.5, false);
  S(wall(0.3, EAVE, PORCH, -W / 2 + 0.15, zB / 2));                                                    // the porch's west wall (the podium side)
  for (const [y, h] of [[0.15, F2 - 0.8], [F2 + 0.2, EAVE - F2 - 0.6]]) for (let k = 0; k < 4; k++) glass(BOX(W / 4 - 0.5, h, 0.1, -W / 2 + (k + 0.5) * W / 4, y, zB + 0.08));
  for (const x of [-1.6, 1.6]) P.push(part(BOX(0.12, F2 - 0.6, 0.12, x, 0, zB + 0.16), UH_DOOR, M));   // entrance door frames
  // sign on a dark block at the podium's corner, left of the doors
  S(BOX(3.0, 3.0, 0.7, -W / 2 - 1.2, 0, 0.55));

  // ---- west wing: a cross gable running uphill out of the bar, its own truss on the west end ----
  const WL = 18, WW = 15, wz = -16, wx = -W / 2 - WL / 2, WEAVE = EAVE - 0.4, WRH = 4.7;
  S(wall(WL, WEAVE, WW, wx, wz));
  { const place = (g) => g.applyMatrix4(rotY(Math.PI / 2)).translate(wx - 0.5, WEAVE, wz);
    roof(WW, WL + 2 * OH + 3, WRH, place); }
  truss(WW, WRH, (g) => g.translate(0, WEAVE - EAVE, 0).applyMatrix4(rotY(-Math.PI / 2)).translate(-W / 2 - WL - OH - 2.25, 0, wz));
  for (const s of [-1, 1]) T(wall(0.5, WEAVE, 0.5, -W / 2 - WL - 0.3, wz + s * (WW / 2 - 0.25)));
  for (let k = 0; k < 3; k++) glass(BOX(0.1, k === 1 ? 2.9 : 2.3, WW / 3 - 1.2, -W / 2 - WL - 0.06, F2 + (k === 1 ? 0.3 : 0.9), wz - WW / 3 + k * WW / 3));   // west end: the uphill entrance, doors in the middle
  for (const s of [-1, 0, 1]) P.push(part(BOX(0.14, 3.0, 0.12, -W / 2 - WL - 0.1, F2 + 0.25, wz + s * (WW / 6 - 0.6)), UH_DOOR, M));
  for (let k = 0; k < 5; k++) glass(BOX(WL / 5 - 0.7, 2.2, 0.1, -W / 2 - (k + 0.5) * WL / 5, F2 + 0.9, wz + WW / 2 + 0.06));  // looks over the seating deck
  for (let k = 0; k < 5; k++) glass(BOX(WL / 5 - 1.0, 1.9, 0.1, -W / 2 - (k + 0.5) * WL / 5, F2 + 1.0, wz - WW / 2 - 0.06));  // north side
  stone(BOX(2.2, WEAVE + WRH + 1.6, 2.2, -W / 2 - 4.5, 0, wz + 2.2)); P.push(part(BOX(2.5, 0.25, 2.5, -W / 2 - 4.5, WEAVE + WRH + 1.6, wz + 2.2), UH_ROOF, M));   // chimney

  // ---- south-west podium: stone, the seating deck on top, a two-storey stone tower with a flat roof at its west end ----
  const PX1 = -W / 2, PX0 = PX1 - 23, PZ0 = wz + WW / 2, PZ1 = 0.2, TW = 6.5, pw = PX1 - PX0 - TW, pc = PX1 - pw / 2, pzc = (PZ0 + PZ1) / 2, pd = PZ1 - PZ0;
  stone(wall(pw, F2 - 0.25, pd, pc, pzc));
  P.push(part(BOX(pw, 0.25, pd, pc, F2 - 0.25, pzc), UH_CEDAR, M, TILES.deck));
  rail(pw, pc, F2, PZ1 - 0.1, false);
  for (let k = 0, n = Math.floor(pw / 3.6); k < n; k++) for (const z of [PZ0 + 2.2, PZ1 - 2.4]) table(PX1 - (k + 0.5) * pw / n, F2, z);
  stone(wall(TW, EAVE - 0.9, pd + 0.6, PX0 + TW / 2, pzc + 0.3));
  T(BOX(TW + 0.3, 0.45, pd + 0.9, PX0 + TW / 2, EAVE - 1.35, pzc + 0.3));
  P.push(part(BOX(TW + 1.4, 0.3, pd + 2.0, PX0 + TW / 2, EAVE - 0.9, pzc + 0.3), UH_ROOF, M));
  glass(BOX(TW - 2.4, 1.6, 0.1, PX0 + TW / 2, F2 + 0.7, PZ1 + 0.66));

  // ---- east side: terrace level F2 deck on big timber posts under a flat timber roof, stone terrace round the corner ----
  const EX = W / 2, DW = 4.4, D0 = -1, D1 = -27, dl = D0 - D1, dz = (D0 + D1) / 2, PR = 6.3;
  T(BOX(DW, 0.45, dl, EX + DW / 2, F2 - 0.45, dz)); rail(dl, EX + DW - 0.1, F2, dz, true);
  P.push(part(BOX(DW + 1.0, 0.35, dl + 1.2, EX + DW / 2 + 0.3, PR + 0.4, dz), UH_ROOF, M)); T(BOX(0.5, 0.4, dl + 0.8, EX + DW - 0.3, PR, dz));
  for (let k = 0, n = 5; k <= n; k++) {
    const z = D0 - 0.4 - k * (dl - 0.8) / n;
    T(wall(0.55, PR, 0.55, EX + DW - 0.3, z)); T(BOX(DW + 0.6, 0.3, 0.3, EX + DW / 2, PR + 0.08, z));   // post, rafter
    if (k < n) { const c = z - (dl - 0.8) / n / 2, bw = (dl - 0.8) / n - 1.0;
      glass(BOX(0.1, 2.3, bw, EX + 0.06, F2 + 0.25, c)); glass(BOX(0.1, 1.5, bw * 0.45, EX + 0.06, 0.9, c)); }
  }
  stone(BOX(W + 0.5, -DEEP, bl + 0.3, 0.1, DEEP, bz - 0.1));                                            // stone footing where the ground falls away east and north
  // north of the deck: tall windows upstairs, stone downstairs
  stone(BOX(0.5, F2 - DEEP, L + D1 - 0.5, EX + 0.1, DEEP, (D1 + zN) / 2));
  for (let k = 0; k < 3; k++) glass(BOX(0.1, 2.6, 2.2, EX + 0.06, F2 + 0.5, D1 - 2.2 - k * 3.1));
  // the stone terrace wrapping the south-east corner, tables on top
  { const x0 = EX + 0.2, x1 = EX + DW + 1.6, z0 = -7, z1 = 3.6, tw = x1 - x0, td = z1 - z0, tc = (x0 + x1) / 2, tz = (z0 + z1) / 2, th = F2 - 0.1;
    stone(wall(tw, th, td, tc, tz)); rail(tw, tc, th, z1 - 0.1, false); rail(td, x1 - 0.1, th, tz, true);
    for (const z of [z1 - 2.2, z1 - 5.6]) table(tc, th, z);
    const c = at(tc, tz); solidBox(c.x, c.z, ry, tw, td, y0 + DEEP, th - DEEP, 'Ullrhof terrace'); }

  // ---- the rest of the walls: west side north of the wing, and the north end with its low service block ----
  for (let k = 0; k < 3; k++) glass(BOX(0.1, 1.9, 2.4, -W / 2 - 0.06, F2 + 1.0, wz - WW / 2 - 3 - k * 4.2));
  for (let k = 0; k < 3; k++) glass(BOX(2.6, 1.9, 0.1, -4.6 + k * 4.6, F2 + 1.0, zN - 0.06));
  { const sw = 11, sl = 8, sx = 2.5, sz = zN - sl / 2, sh = 4.3;
    stone(wall(sw, 1.6, sl, sx, sz)); S(BOX(sw, sh - 1.6, sl, sx, 1.6, sz)); P.push(part(BOX(sw + 0.8, 0.45, sl + 0.8, sx, sh, sz), SNOWCAP, M));
    P.push(part(BOX(0.1, 3.0, 3.6, sx + sw / 2 + 0.06, 0.1, sz), UH_DOOR, M));                         // snowcat door
    const c = at(sx, sz); solidBox(c.x, c.z, ry, sw, sl, y0 + DEEP, sh - DEEP, 'Ullrhof'); }

  bucket(STAND_INS, ox, oz, ...P);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 1.25).translate(-W / 2 - 1.2, 2.1, 0.92).applyMatrix4(M), new THREE.MeshBasicMaterial({ map: ullrhofSign() }));
  addRinged(sign, 0, 400);
  const sb = (u, v, w, l, top) => { const c = at(u, v); solidBox(c.x, c.z, ry, w, l, y0 + DEEP, top - DEEP, 'Ullrhof'); };
  sb(0, bz, W, bl, EAVE + RH * 0.5); sb(wx, wz, WL, WW, WEAVE + WRH * 0.5); sb(pc, pzc, pw, pd, F2); sb(PX0 + TW / 2, pzc + 0.3, TW, pd + 0.6, EAVE - 0.6);
}

// Trail-map stand (pin 20): a large wooden board on two log posts, a big log across the top, the game's own map on
// its face (Jack picked 1, 2026-10-27). The face is its own mesh: hudmap.js paints the map onto it once it is drawn.
const LOG = [1.15, 1.0, 0.9];
export const mapBoards = [];
export function addMapStand(b) {
  const { x, z, yaw, w, l, bot, ground } = b, { W, m } = frameOf(b), M = m(bot), dy = ground - bot;
  const bw = Math.min(W, 8.5), bh = 7.0, by = dy + 1.1;                     // the map is about square
  const P = [part(BOX(bw, bh, 0.3, 0, by, 0), WALL, M, TILES.cedar)];
  for (const s of [-1, 1]) P.push(part(new THREE.CylinderGeometry(0.28, 0.32, by + bh + 0.6, 8).translate(s * (bw / 2 + 0.2), (by + bh + 0.6) / 2, 0), LOG, M, TILES.cedar));
  P.push(part(new THREE.CylinderGeometry(0.42, 0.42, bw + 2.2, 10).applyMatrix4(new THREE.Matrix4().makeRotationZ(Math.PI / 2)).translate(0, by + bh + 0.55, 0), LOG, M, TILES.cedar));
  P.push(part(BOX(bw + 1.6, 0.14, 0.7, 0, by + bh + 0.98, 0), SNOWCAP, M));
  bucket(STAND_INS, x, z, ...P);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(bw - 0.5, bh - 0.5).translate(0, by + bh / 2, 0.17).applyMatrix4(M),
    new THREE.MeshBasicMaterial({ color: 0xd9d6cc }));
  face.userData.aspect = (bw - 0.5) / (bh - 0.5);
  mapBoards.push(face);
  addRinged(face);
  solidBox(x, z, yaw, w >= l ? bw + 1 : 0.8, w >= l ? 0.8 : bw + 1, bot, by + bh + 1, 'trail map');
}

// Top of Elk Camp lodge (Jack's Dec 2026 photos, gps/20261228_1413xx; outline and heading from the satellite): one low
// storey of dark horizontal siding under a deep flat roof with a tan wood soffit. The south front is a porch on tan
// posts, tan wood on its west half and big glass on its east half; a covered, railed deck runs along the east side
// on posts, where the ground falls away. North and west sides are estimates (no photo).
const ET = { dark: [0.55, 0.55, 0.58], tan: [1.5, 1.6, 1.45], post: [0.78, 0.6, 0.38], black: [0.13, 0.13, 0.15], glass: [0.85, 0.95, 1.1], rail: [0.1, 0.1, 0.11] };
export function addElkTopLodge(b) {
  const { x, z, yaw, w: W, l: L, bot } = b, M = placeM(x, bot, z, yaw), P = [], add = (g, c, tile = -1) => P.push(part(g, c, M, tile));
  const at = (u, v) => new THREE.Vector3(u, 0, v).applyMatrix4(M), gy = (u, v) => { const p = at(u, v); return groundY(p.x, p.z) - bot; };
  const fy = Math.max(gy(-W / 4, L / 2 + 1), gy(W / 4, L / 2 + 1)) + 0.1, H = 3.4, PORCH = 2.6, DECK = 1.8;      // floor at the snow in front
  const x0 = -W / 2 + 0.2, x1 = W / 2 - DECK, z0 = -L / 2 + 0.2, z1 = L / 2 - PORCH, xc = (x0 + x1) / 2, zc = (z0 + z1) / 2;
  add(BOX(x1 - x0, fy + H, z1 - z0, xc, 0, zc), ET.dark, TILES.boards);
  // south front: tan wood on the west half with a door and two small windows, a wide window on the dark east half
  add(BOX(6.2, H - 0.1, 0.1, x0 + 3.1, fy, z1 + 0.05), ET.tan, TILES.siding);
  const pane = (g) => P.push(win(g, M, ET.glass, TILES.pane));
  pane(BOX(1.0, 2.1, 0.1, x0 + 1.2, fy, z1 + 0.14));
  for (const u of [2.8, 4.6]) pane(BOX(0.9, 1.1, 0.1, x0 + u, fy + 1.1, z1 + 0.14));
  pane(BOX(3.0, 2.0, 0.1, x1 - 2.3, fy + 0.5, z1 + 0.09));
  // east wall to the deck: a door at the corner and a row of tall windows; one window band on the west
  pane(BOX(0.1, 2.1, 1.1, x1 + 0.09, fy, z1 - 1.2));
  for (let k = 0; k < 4; k++) pane(BOX(0.1, 2.0, 2.2, x1 + 0.09, fy + 0.5, z1 - 4.2 - k * 2.9));
  for (const v of [-3, 2]) pane(BOX(0.1, 1.0, 2.4, x0 - 0.09, fy + 1.4, zc + v));
  // flat roof: tan soffit, black fascia, snow
  add(BOX(W + 0.6, 0.1, L + 0.6, 0, fy + H, 0), ET.tan, TILES.siding);
  add(BOX(W + 0.6, 0.4, L + 0.6, 0, fy + H + 0.1, 0), ET.black);
  add(BOX(W + 0.3, 0.4, L + 0.3, 0, fy + H + 0.5, 0), [1, 1, 1], TILES.roofSnow);
  // porch boards and the east deck on dark posts, tan posts under the roof edge, black rail along the deck
  add(BOX(W, 0.15, PORCH, 0, fy - 0.15, L / 2 - PORCH / 2), [1, 1, 1], TILES.deck);
  add(BOX(W - 0.4, fy - 0.15, PORCH - 0.2, 0, 0, L / 2 - PORCH / 2), ET.dark, TILES.boards);      // skirt under the porch where the snow falls away
  add(BOX(DECK, 0.15, L - PORCH, W / 2 - DECK / 2, fy - 0.15, -PORCH / 2), [1, 1, 1], TILES.deck);
  const ex = W / 2 - 0.15, sz = L / 2 - 0.15;
  for (let k = 0; k <= 4; k++) add(BOX(0.24, H, 0.24, -ex + 2 * ex * k / 4, fy, sz), ET.post);
  for (let k = 1; k <= 5; k++) {
    const v = sz - (2 * sz) * k / 5;
    add(BOX(0.24, H, 0.24, ex, fy, v), ET.post);
    add(BOX(0.22, fy, 0.22, ex, 0, v), ET.black);
  }
  add(BOX(0.08, 0.08, L - PORCH, ex, fy + 1.05, -PORCH / 2), ET.rail);
  add(BOX(DECK, 0.08, 0.08, W / 2 - DECK / 2, fy + 1.05, -sz), ET.rail);
  for (let k = 0; k <= 10; k++) add(BOX(0.05, 1.05, 0.05, ex, fy, z1 - (z1 + sz) * k / 10), ET.rail);
  bucket(STAND_INS, x, z, ...P);
  { const c = at(xc, zc); solidBox(c.x, c.z, yaw, x1 - x0, z1 - z0, bot, fy + H + 0.9, 'hut'); }
  { const c = at(W / 2 - DECK / 2, -PORCH / 2); solidBox(c.x, c.z, yaw, DECK, L - PORCH, bot, fy, 'hut'); }
}
// The black shed in front of that lodge: black horizontal siding, a snowy gable roof with its end
// facing south toward the lift's unload area (read from the photos; the mapped outline is too small to give a heading).
export function addElkTopShed(b) {
  const { x, z, bot } = b, ry = 10 * Math.PI / 180, M = placeM(x, bot, z, ry), dy = groundY(x, z) - bot, SW = 5.2, SL = 6.0, SH = 2.5;
  bucket(STAND_INS, x, z,
    part(BOX(SW, dy + SH, SL), ET.dark, M, TILES.boards),
    part(gable(SW + 0.5, SL + 0.5, 1.7).translate(0, dy + SH, 0), ET.black, M),
    part(gable(SW + 0.3, SL + 0.3, 1.7).translate(0, dy + SH + 0.28, 0), SNOWCAP, M));
  solidBox(x, z, ry, SW, SL, bot, dy + SH + 1.7, 'hut');
}

// Lizard Lodge (batch 5 pin 2, ref in references/buildings/scooper-base/lizard-lodge.png): the kids' cabin at the
// bottom of Scooper. Tan board-and-batten walls over a band of stacked logs, red-brown trim and roof, and on the run
// side a gabled porch on two peeled log posts with the blue LIZARD LODGE sign and a green door.
const LZ_TAN = [1.22, 1.3, 1.5], LZ_TRIM = [0.5, 0.24, 0.18], LZ_ROOF = [1.7, 0.85, 0.65], LZ_DOOR = [0.16, 0.3, 0.24];
function lizardSign() {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 32;
  const g = cv.getContext('2d');
  g.fillStyle = '#3d6fb6'; g.fillRect(0, 0, 256, 32);
  g.fillStyle = '#e07a4f'; g.font = 'bold 22px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('LIZARD  LODGE', 128, 17);
  g.fillStyle = '#b6e36a'; g.beginPath(); g.ellipse(128, 9, 14, 3, 0, 0, Math.PI * 2); g.fill();   // the lizard
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
export function addLizardLodge(b) {
  const { x, z, yaw, w, l, bot, ground } = b, { W, L, m } = frameOf(b), M = m(bot), dy = ground - bot, H = dy + 3.4;
  const P = [
    part(BOX(W, H - dy - 1.2, L, 0, dy + 1.2), LZ_TAN, M, TILES.siding),
    part(BOX(W, dy + 1.2, L), LOG, M, TILES.cedar),                                           // log footing to the snow
  ];
  for (let k = 0; k < 4; k++) P.push(part(new THREE.CylinderGeometry(0.16, 0.16, W + 0.3, 8).applyMatrix4(new THREE.Matrix4().makeRotationZ(Math.PI / 2))
    .translate(0, dy + 0.18 + k * 0.32, L / 2 + 0.05), LOG, M, TILES.cedar));                    // stacked logs on the run side
  // main roof: ridge along the long side, red-brown, trim boards under the eaves, snow on top
  P.push(part(gable(L + 1.4, W + 1.0, 3.0).applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI / 2)).translate(0, H, 0), LZ_ROOF, M, TILES.metalRoof));
  P.push(part(gable(L + 0.6, W + 0.2, 2.7).applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI / 2)).translate(0, H + 0.2, 0), SNOWCAP, M));
  P.push(part(BOX(W + 1.0, 0.3, 0.12, 0, H - 0.3, L / 2 + 0.7), LZ_TRIM, M), part(BOX(W + 1.0, 0.3, 0.12, 0, H - 0.3, -L / 2 - 0.7), LZ_TRIM, M));
  // the porch: a front gable 5 m wide and 2.6 m deep on two log posts, the sign across its front, the door behind
  const pw = 5, pd = 2.6, pz = L / 2 + pd / 2, ph = H - 0.2;
  for (const s of [-1, 1]) P.push(part(new THREE.CylinderGeometry(0.2, 0.24, ph - dy, 8).translate(s * (pw / 2 - 0.3), dy + (ph - dy) / 2, L / 2 + pd - 0.3), LOG, M, TILES.cedar));
  P.push(part(gable(pw + 0.8, pd + 0.6, 2.2).translate(0, ph, pz), LZ_ROOF, M, TILES.metalRoof));
  P.push(part(gable(pw + 0.2, pd + 0.2, 2.0).translate(0, ph + 0.15, pz), SNOWCAP, M));
  P.push(part(gable(pw - 0.2, 0.1, 1.9).translate(0, ph, L / 2 + pd + 0.2), LZ_TAN, M, TILES.siding));   // porch gable end
  P.push(part(BOX(pw, 0.15, pd, 0, dy - 0.02, pz), WALL, M, TILES.deck));                                        // porch floor
  P.push(part(BOX(1.0, 2.1, 0.08, 0, dy, L / 2 + 0.04), LZ_DOOR, M), win(BOX(0.5, 0.7, 0.1, 0, dy + 1.2, L / 2 + 0.07), M));
  for (const s of [-1, 1]) P.push(win(BOX(1.4, 1.1, 0.08, s * (W / 2 - 2.2), dy + 1.5, L / 2 + 0.04), M));
  bucket(STAND_INS, x, z, ...P);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(pw + 0.2, 0.62).translate(0, ph - 0.45, L / 2 + pd + 0.02).applyMatrix4(M),
    new THREE.MeshBasicMaterial({ map: lizardSign() }));
  addRinged(sign, 0, 400);
  solidBox(x, z, yaw, w, l, bot, H + 3, 'Lizard Lodge');
}

// The building under Village Express (batch 6 pin 1, Jack's description): one storey, light brown walls down to the
// snow, one plain American gable roof the whole length, sleek chocolate brown metal panels (no snow, they shed it),
// one door on the side that faces Base Village. toward: unit (x, z) toward Base Village.
const VX_WALL = [1.2, 0.92, 0.7], VX_ROOF = [0.62, 0.4, 0.28], VX_SEAM = [0.48, 0.31, 0.22], VX_DOOR = [0.3, 0.2, 0.14];
export function addVillageExpressHut(b, toward) {
  const F = frameOf(b), { W, L } = F, M = F.m(0), P = [];
  const at = (lx, lz) => new THREE.Vector3(lx, 0, lz).applyMatrix4(M);
  const gs = [[-W / 2, -L / 2], [W / 2, -L / 2], [-W / 2, L / 2], [W / 2, L / 2], [0, 0]].map(([u, v]) => { const q = at(u, v); return groundY(q.x, q.z); });
  const lo = Math.min(...gs) - 1, hi = Math.max(...gs) + 0.3, top = hi + 3.4, gh = L / 2 * 0.5, ov = 0.8;   // a 6 in 12 pitch
  const rotZ = new THREE.Matrix4().makeRotationY(Math.PI / 2);
  P.push(part(BOX(W, top - lo, L, 0, lo, 0), VX_WALL, M, TILES.siding));
  P.push(part(gable(L, 0.12, gh).applyMatrix4(rotZ).translate(W / 2 + 0.02, top, 0), VX_WALL, M, TILES.siding));   // gable ends
  P.push(part(gable(L, 0.12, gh).applyMatrix4(rotZ).translate(-W / 2 - 0.02, top, 0), VX_WALL, M, TILES.siding));
  // the roof: ridge along the long side, eaves past the walls, a raised seam every 2 m down both slopes
  P.push(part(gable(L + 2 * ov, W + 2 * ov, gh + ov * 0.5).applyMatrix4(rotZ).translate(0, top - ov * 0.5, 0), VX_ROOF, M, TILES.metalRoof));
  const run = Math.hypot(L / 2 + ov, gh + ov * 0.5), pitch = Math.atan2(gh + ov * 0.5, L / 2 + ov);
  for (let x = -W / 2 - ov + 1; x < W / 2 + ov; x += 2) for (const s of [-1, 1]) {
    const seam = new THREE.BoxGeometry(0.08, 0.07, run).applyMatrix4(new THREE.Matrix4().makeRotationX(s * pitch));
    P.push(part(seam.translate(x, top + gh - (gh + ov * 0.5) / 2 + 0.05, s * (L / 2 + ov) / 2), VX_SEAM, M));
  }
  // the door: on whichever wall faces Base Village most, at the snow outside it
  const faces = [[0, 1], [0, -1], [1, 0], [-1, 0]].map(([u, v]) => { const q = at(u, v), c = at(0, 0); return [u, v, (q.x - c.x) * toward[0] + (q.z - c.z) * toward[1]]; });
  const [u, v] = faces.sort((a, c) => c[2] - a[2])[0], half = u ? W / 2 : L / 2, d = at(u * (half + 1), v * (half + 1));
  const dy = Math.min(hi, groundY(d.x, d.z) + 0.05), door = u ? BOX(0.1, 2.2, 1.1, u * (W / 2 + 0.04), dy, 0) : BOX(1.1, 2.2, 0.1, 0, dy, v * (L / 2 + 0.04));
  P.push(part(door, VX_DOOR, M));
  const long = b.w >= b.l;
  solidBox(b.x, b.z, b.yaw, long ? W : L, long ? L : W, lo, top + gh - lo, 'Village Express building');
  bucket(STAND_INS, b.x, b.z, ...P);
}

// Scooper hut, the race hut at the foot of Scooper (Jack's Dec 2026 photos, gps/20261229_1158xx-1159xx; it replaces
// the announcer stand built from the batch 5 ref): tan-brown vertical boards, a low gable roof in red-brown with rafter
// tails and a deep snow load, a green door and a wide window on the eave side that faces north-west (local -z), and a
// deep overhang over the north-east gable end (local +x) sheltering a ski rack and the red START and FINISH banners.
const SC = { wall: [1.35, 1.5, 1.75], roof: [0.72, 0.3, 0.26], door: [0.16, 0.36, 0.28], step: [0.5, 0.5, 0.52], rack: [0.45, 0.4, 0.36] };
function scooperBanners() {
  const cv = document.createElement('canvas');
  cv.width = 64; cv.height = 96;
  const g = cv.getContext('2d');
  g.fillStyle = '#2f7a3c'; g.fillRect(0, 0, 64, 96);
  g.fillStyle = '#e0b62c'; g.fillRect(2, 2, 60, 92);
  g.fillStyle = '#c8202a'; g.fillRect(4, 4, 27, 88); g.fillRect(33, 4, 27, 88);
  g.fillStyle = '#f4f1ea'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 15px sans-serif';
  [...'START'].forEach((ch, k) => g.fillText(ch, 17.5, 16 + k * 16));
  [...'FINISH'].forEach((ch, k) => g.fillText(ch, 46.5, 13 + k * 14));
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
export function addAnnouncer(b) {
  const { x, z, yaw, w: W, l: L, bot } = b, M = placeM(x, bot, z, yaw), dy = groundY(x, z) - bot, H = 2.5, OH = 0.8, DEEP = 1.7;
  const pitch = 18 * Math.PI / 180, rise = L / 2 * Math.tan(pitch), top = dy + H, P = [], add = (g, c, tile = -1) => P.push(part(g, c, M, tile));
  const rotY = new THREE.Matrix4().makeRotationY(Math.PI / 2);
  add(BOX(W, top, L), SC.wall, TILES.siding);
  add(gable(L, W, rise).applyMatrix4(rotY).translate(0, top, 0), SC.wall, TILES.siding);        // gable ends up to the roof
  // roof: two slabs on the ridge along x, over the eaves by OH and over the north-east end by DEEP, snow on top
  const run = (L / 2 + OH) / Math.cos(pitch), rl = W + OH + DEEP, rx = (DEEP - OH) / 2;
  for (const s of [-1, 1]) {
    const tilt = new THREE.Matrix4().makeRotationX(s * pitch);
    const slab = (t, lift, inset, col, tile) => add(BOX(rl - inset, t, run - inset / 2, 0, lift, s * (run - inset / 2) / 2).applyMatrix4(tilt).translate(rx, top + rise, 0), col, tile);
    slab(0.16, 0, 0, SC.roof, -1); slab(0.5, 0.16, 0.3, SNOWCAP, -1);
    for (let k = 0; k <= 5; k++) add(BOX(0.1, 0.18, OH, -W / 2 - OH + 0.15 + (rl - 0.3) * k / 5, top - 0.22 - OH * Math.tan(pitch) / 2, s * (L / 2 + OH / 2)), SC.roof);   // rafter tails
  }
  // door with its step and the wide window on the north-west side
  const zf = -L / 2, dx = W / 2 - 1.4;
  add(BOX(0.95, 2.05, 0.08, dx, dy, zf - 0.04), SC.door);
  P.push(win(BOX(0.5, 0.7, 0.06, dx, dy + 1.15, zf - 0.1), M, WIN, TILES.pane));
  add(BOX(1.3, 0.16, 0.8, dx, dy - 0.02, zf - 0.4), SC.step);
  for (const u of [1.1, 2.3]) P.push(win(BOX(1.15, 1.0, 0.08, -W / 2 + u, dy + 1.15, zf - 0.05), M, WIN, TILES.pane));
  // ski rack under the deep overhang: two rails on posts
  const kx = W / 2 + 0.55, gAt = (u, v) => { const q = new THREE.Vector3(u, 0, v).applyMatrix4(M); return groundY(q.x, q.z) - bot; };
  const ry = gAt(kx, 1.3), by = gAt(kx, zf + 1.3);               // the snow under the rack and the banners
  for (const v of [0.2, 2.4]) add(BOX(0.1, 1.3, 0.1, kx, ry, v), SC.rack);
  for (const h of [0.6, 1.2]) add(BOX(0.5, 0.06, 2.5, kx, ry + h, 1.3), SC.rack);
  bucket(STAND_INS, x, z, ...P);
  // the START and FINISH banners leaning on that wall by the door's corner
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 2.4).rotateY(Math.PI / 2).applyMatrix4(new THREE.Matrix4().makeRotationZ(0.16))
    .translate(W / 2 + 0.55, by + 1.15, zf + 1.3).applyMatrix4(M), new THREE.MeshBasicMaterial({ map: scooperBanners() }));
  addRinged(sign, 0, 300);
  solidBox(x, z, yaw, W, L, bot, top + rise + 0.6, 'announcer stand');
}

// Lynn Britt Cabin at the Coney Express mid point (trip video IMG_4560, 2-4 s, seen from the chair to its west).
// Grey siding over a charcoal ground floor: a two-storey wing at the north end with its ridge along the building, a
// steep hall whose glazed gable and chimney face the lift, a porch roof on posts along that side with the red PIZZA
// sign, and the deck in front. Local -x is the lift side, -z the wing's end.
const LB = { wall: [2.7, 2.6, 2.5], low: [1.35, 1.35, 1.4], trim: [0.16, 0.16, 0.18], stack: [0.62, 0.6, 0.58], deck: [0.9, 0.72, 0.5], red: [0.8, 0.12, 0.1], metal: [0.95, 1.0, 1.05] };
function lynnSign() {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 64;
  const g = cv.getContext('2d');
  g.fillStyle = '#b3161b'; g.fillRect(0, 0, 128, 64);
  g.fillStyle = '#fff'; g.font = 'italic bold 34px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('PIZZA', 64, 38);
  g.fillRect(24, 10, 80, 5);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
export function addLynnBritt(b) {
  const { x, z, yaw, w: W, l: L, bot } = b, M = placeM(x, bot, z, yaw), P = [], add = (g, c, tile = -1) => P.push(part(g, c, M, tile));
  const at = (u, v) => new THREE.Vector3(u, 0, v).applyMatrix4(M), gy = (u, v) => { const q = at(u, v); return groundY(q.x, q.z) - bot; };
  const rotY = new THREE.Matrix4().makeRotationY(Math.PI / 2);
  const xf = -W / 2 + 2.6, fy = gy(xf - 2, 1) + 0.15;                       // hall front wall; floor at the snow on the lift side
  // north wing: two storeys, ridge along z
  const WW = 7.6, WL = 6.5, wx = xf - 1.2 + WW / 2, wz = -L / 2 + WL / 2, WH = 5.0, WR = 2.4;
  add(BOX(WW, fy + 2.5, WL, wx, 0, wz), LB.low, TILES.boards);
  add(BOX(WW, WH - 2.5, WL, wx, fy + 2.5, wz), LB.wall, TILES.boards);
  add(gable(WW, WL, WR).translate(wx, fy + WH, wz), LB.wall, TILES.boards);
  add(gable(WW + 0.9, WL + 0.8, WR + 0.25).translate(wx, fy + WH - 0.1, wz), LB.trim);
  add(gable(WW + 0.7, WL + 0.6, WR + 0.25).translate(wx, fy + WH + 0.25, wz), SNOWCAP);
  for (const v of [-1.4, 1.2]) P.push(win(BOX(0.08, 1.1, 0.8, wx - WW / 2 - 0.05, fy + 3.1, wz + v), M, WIN, TILES.pane));
  P.push(win(BOX(0.9, 1.4, 0.08, wx, fy + WH - 0.2, wz - WL / 2 - 0.05), M, WIN, TILES.pane));
  // hall: steep gable, ridge along x, glazed end and chimney to the lift
  const z0 = -L / 2 + WL, z1 = L / 2 - 0.4, ML = z1 - z0, zc = (z0 + z1) / 2, x1 = W / 2, MW = x1 - xf, xc = (xf + x1) / 2, MH = 2.9, MR = 4.5;
  add(BOX(MW, fy + MH, ML, xc, 0, zc), LB.low, TILES.boards);
  add(gable(ML, MW, MR).applyMatrix4(rotY).translate(xc, fy + MH, zc), LB.wall, TILES.boards);
  add(gable(ML + 1.4, MW + 0.9, MR + 0.45).applyMatrix4(rotY).translate(xc, fy + MH - 0.25, zc), LB.trim);
  add(gable(ML + 1.2, MW + 0.7, MR + 0.45).applyMatrix4(rotY).translate(xc, fy + MH + 0.1, zc), SNOWCAP);
  P.push(win(gable(ML - 3.4, 0.08, MR - 1.5).applyMatrix4(rotY).translate(xf - 0.5, fy + MH + 0.15, zc), M, WIN, TILES.curtain));
  add(BOX(0.9, MH + MR + 0.9, 1.0, xf - 0.55, fy, zc), LB.stack);
  add(BOX(0.8, 2.6, 0.8, xc + 1.5, fy + MH + 2.6, zc + 1.6), LB.stack);
  // porch roof along the lift side, on posts; door, windows and the sign under it
  const PW = 2.8, px = xf - PW / 2, pz0 = z0 + 0.2, pz1 = L / 2, PL = pz1 - pz0, pzc = (pz0 + pz1) / 2, tilt = new THREE.Matrix4().makeRotationZ(0.16);
  add(BOX(PW + 0.5, 0.16, PL + 0.4).applyMatrix4(tilt).translate(px - 0.1, fy + 2.55, pzc), LB.trim);
  add(BOX(PW + 0.3, 0.3, PL + 0.2).applyMatrix4(tilt).translate(px - 0.1, fy + 2.72, pzc), SNOWCAP);
  for (let k = 0; k < 4; k++) add(BOX(0.16, 2.35, 0.16, xf - PW + 0.15, fy, pz0 + 0.3 + (PL - 0.6) * k / 3), LB.trim);
  add(BOX(0.08, 2.05, 1.0, xf - 0.04, fy, zc - 2.2), LB.trim);
  for (const v of [-0.4, 1.6]) P.push(win(BOX(0.08, 1.2, 1.5, xf - 0.05, fy + 0.95, zc + v), M, WIN, TILES.pane));
  // deck with its rail, and the small roofed box at its north corner
  const DW = 4.6, dx = xf - PW - DW / 2 + 0.2, dz0 = z0 - 1.5, DL = pz1 - dz0, dzc = (dz0 + pz1) / 2;
  add(BOX(DW, 0.5, DL, dx, fy - 0.5, dzc), LB.deck, TILES.deck);
  add(BOX(PW, 0.5, PL, px, fy - 0.5, pzc), LB.deck, TILES.deck);
  add(BOX(0.08, 0.08, DL, dx - DW / 2, fy + 1.0, dzc), LB.deck); add(BOX(0.06, 0.06, DL, dx - DW / 2, fy + 0.55, dzc), LB.deck);
  for (let k = 0; k <= 5; k++) add(BOX(0.1, 1.05, 0.1, dx - DW / 2, fy, dz0 + DL * k / 5), LB.deck);
  const bx = xf - 2.6, bz = -L / 2 - 0.2, by = gy(bx, bz);
  add(BOX(1.6, 1.1, 2.0, bx, by, bz), LB.low, TILES.boards);
  add(gable(1.9, 2.3, 0.6).translate(bx, by + 1.1, bz), SNOWCAP);
  bucket(STAND_INS, x, z, ...P);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.05).rotateY(-Math.PI / 2).translate(xf - 0.08, fy + 1.45, z1 - 1.6).applyMatrix4(M), new THREE.MeshBasicMaterial({ map: lynnSign() }));
  addRinged(sign, 0, 300);
  const wc = at(wx, wz), hc = at(xc, zc);
  solidBox(wc.x, wc.z, yaw, WW, WL, bot, fy + WH + WR, 'cabin');
  solidBox(hc.x, hc.z, yaw, MW, ML, bot, fy + MH + MR, 'cabin');
}
// the grey metal shed behind it
export function addLynnShed(b) {
  const { x, z, yaw, w: W, l: L, bot } = b, M = placeM(x, bot, z, yaw), dy = groundY(x, z) - bot, H = 3.2;
  bucket(STAND_INS, x, z,
    part(BOX(W, dy + H, L), LB.metal, M, TILES.steel),
    part(gable(W + 0.4, L + 0.4, 1.1).translate(0, dy + H, 0), LB.metal, M, TILES.metalRoof),
    part(gable(W + 0.2, L + 0.2, 1.1).translate(0, dy + H + 0.22, 0), SNOWCAP, M));
  solidBox(x, z, yaw, W, L, bot, dy + H + 1.1, 'shed');
}

// Two Creeks base camp (batch 5 pin 13, refs in references/buildings/two-creeks/): two stand-ins drawn as one long
// low building. Tan lap siding over a stone wainscot, tall windows in blue-grey frames, a deep porch along the run side
// on brown timber posts with round rafter tails at the eave, one big low hip roof with a windowed clerestory on the
// ridge and two small gables over the doors, and a heavy timber entrance gable standing free at the east end.
const TC_TAN = [1.35, 1.5, 1.7], TC_BLUE = [0.42, 0.5, 0.6], TC_TIMBER = [0.72, 0.68, 0.7], TC_ROOF = [0.55, 0.55, 0.58];
// The check-in building (pin 12, Jack: "similar to 13") is the variant checkin: a taller storey, a longer clerestory, and
// the timber gable standing over the porch in the middle of the front as its entrance instead of past the east end.
export function addTwoCreeks(b, checkin = false) {
  const { x, z, yaw, w, l, bot, ground } = b, { W, L, m } = frameOf(b), M = m(bot), dy = ground - bot, H = dy + (checkin ? 5.6 : 4.4);
  const PD = 3.6, bz = -PD / 2, BL = L - PD;                     // the body sits back; the porch fills the front PD m
  const P = [
    part(BOX(W, H, BL, 0, 0, bz), TC_TAN, M, TILES.siding),
    part(BOX(W + 0.1, dy + 0.9, BL + 0.1, 0, 0, bz), [1, 1, 1], M, TILES.stone),
    part(BOX(W, 0.25, PD, 0, dy - 0.1, L / 2 - PD / 2), WALL, M, TILES.deck),                                      // porch deck
  ];
  // front windows in pairs, blue-grey frames; doors under the two small gables
  const zf = bz + BL / 2 + 0.05, doors = checkin ? [0] : [-W / 4, W / 4];
  for (let cx = -W / 2 + 3; cx <= W / 2 - 3; cx += 3.2) {
    if (doors.some((d) => Math.abs(cx - d) < 2)) continue;
    P.push(part(BOX(2.3, 2.9, 0.1, cx, dy + 1.0, zf), TC_BLUE, M), win(BOX(1.9, 2.5, 0.12, cx, dy + 1.2, zf + 0.02), M));
  }
  for (const d of doors) P.push(part(BOX(2.4, 2.6, 0.1, d, dy, zf), DARK, M));
  // porch posts and the beam they carry; the main roof covers the porch
  for (let k = 0; k <= Math.round(W / 4.5); k++) {
    const px = -W / 2 + 0.4 + k * (W - 0.8) / Math.round(W / 4.5);
    P.push(part(BOX(0.5, H - dy, 0.5, px, dy, L / 2 - 0.4), TC_TIMBER, M, TILES.cedar), part(BOX(0.7, 0.5, 0.7, px, dy, L / 2 - 0.4), [1, 1, 1], M, TILES.stone));
  }
  P.push(part(BOX(W + 0.4, 0.6, 0.5, 0, H - 0.6, L / 2 - 0.4), TC_TIMBER, M, TILES.cedar));
  const RH = 4.2, ov = 1.6;
  P.push(part(hip(W + 2 * ov, L + 2 * ov, RH).translate(0, H, 0), TC_ROOF, M, TILES.metalRoof));
  P.push(part(hip(W + 2 * ov - 0.8, L + 2 * ov - 0.8, RH - 0.2).translate(0, H + 0.25, 0), SNOWCAP, M));
  for (let rx = -W / 2 - ov + 0.6; rx <= W / 2 + ov - 0.6; rx += 1.4) {                                           // rafter tails
    P.push(part(new THREE.CylinderGeometry(0.17, 0.17, 1.0, 6).applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI / 2)).translate(rx, H - 0.15, L / 2 + ov - 0.2), TC_TIMBER, M, TILES.cedar));
  }
  // clerestory on the ridge: a band of windows under its own low hip
  const cw = W * (checkin ? 0.7 : 0.5), cl = checkin ? 4 : 5, cy = H + RH * 0.55;
  P.push(part(BOX(cw, 2.4, cl, 0, cy - 0.3), TC_TAN, M, TILES.siding));
  for (const s of [-1, 1]) P.push(win(BOX(cw - 1, 1.5, 0.1, 0, cy + 0.3, s * (cl / 2 + 0.05)), M));
  P.push(part(hip(cw + 1.6, cl + 1.6, 1.4).translate(0, cy + 2.1, 0), TC_ROOF, M, TILES.metalRoof), part(hip(cw + 1.0, cl + 1.0, 1.3).translate(0, cy + 2.3, 0), SNOWCAP, M));
  // small gables over the doors, standing out of the front roof slope
  for (const d of checkin ? [] : doors) {
    P.push(part(gable(6, 4, 2.6).translate(d, H, L / 2 + ov - 2), TC_ROOF, M, TILES.metalRoof), part(gable(5.4, 3.8, 2.3).translate(d, H + 0.2, L / 2 + ov - 2), SNOWCAP, M));
    P.push(part(gable(5.2, 0.1, 2.2).translate(d, H, L / 2 + ov), TC_TAN, M, TILES.siding));
  }
  // the timber entrance gable (gable ends to the front and back): past the east end, or over the check-in's porch
  const ex = checkin ? 0 : W / 2 + 5, ew = checkin ? 8 : 7, ed = 6, eh = dy + 4.2, ez = checkin ? L / 2 + 2 : L / 2 - ed / 2;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    P.push(part(BOX(0.6, eh - dy, 0.6, ex + sx * (ew / 2 - 0.4), dy, ez + sz * (ed / 2 - 0.4)), TC_TIMBER, M, TILES.cedar));
    P.push(part(BOX(0.8, 0.6, 0.8, ex + sx * (ew / 2 - 0.4), dy - 0.3, ez + sz * (ed / 2 - 0.4)), [1, 1, 1], M, TILES.stone));
  }
  P.push(part(gable(ew + 1.4, ed + 1.0, 4.6).translate(ex, eh, ez), TC_ROOF, M, TILES.metalRoof));
  P.push(part(gable(ew + 1.2, ed + 1.2, 4.45).translate(ex, eh + 0.35, ez), SNOWCAP, M));
  for (const sz of [-1, 1]) {
    const zz = ez + sz * (ed / 2 - 0.4);
    P.push(part(BOX(ew, 0.5, 0.5, ex, eh - 0.5, zz), TC_TIMBER, M, TILES.cedar));                                  // tie beams
    for (const s of [-1, 1]) {                                                                                     // rafters
      const g = BOX(0.4, 4.6, 0.4).translate(0, -2.3, 0).applyMatrix4(new THREE.Matrix4().makeRotationZ(s * 0.84)).translate(ex, eh + 4.1, zz);
      P.push(part(g, TC_TIMBER, M, TILES.cedar));
    }
  }
  bucket(STAND_INS, x, z, ...P);
  solidBox(x, z, yaw, w, l, bot, H + RH, checkin ? 'Two Creeks check-in' : 'Two Creeks base camp');
}

// The Base (pin 7, ref in references/buildings/base-7/): a large building on a distinctive grey rock base, with the
// brick architecture of Jack's reference above it: three floors of tall arched windows and a stone cornice.
// Enterable later; only the outside for now.
const BRICK = [0.62, 0.27, 0.19], TRIM = [0.86, 0.8, 0.68], ROCK = [1.05, 1.05, 1.08];
export function addBase(b) {
  const { x, z, yaw, w, l, bot, ground } = b, { W, L, m } = frameOf(b), M = m(bot), dy = ground - bot;
  const rockTop = dy + 3.5, FLOOR = 4.2, floors = 3, top = rockTop + FLOOR * floors;
  const P = [
    part(BOX(W + 0.8, rockTop, L + 0.8), ROCK, M, TILES.stone),
    part(BOX(W, top - rockTop, L, 0, rockTop), BRICK, M),
    part(BOX(W + 1.2, 0.9, L + 1.2, 0, top - 0.2), TRIM, M, TILES.concrete),
    part(BOX(W + 0.6, 0.35, L + 0.6, 0, rockTop - 0.1), TRIM, M, TILES.concrete),
    part(BOX(W - 0.4, 0.14, L - 0.4, 0, top + 0.7), SNOWCAP, M),
  ];
  // tall windows with round-topped heads (a lighter arch block over each), on all four sides
  const wins = (len, axisX, sgn) => {
    const n = Math.floor(len / 3.6), step = len / n;
    for (let f = 0; f < floors; f++) {
      const y = rockTop + f * FLOOR + 0.8;
      for (let k = 0; k < n; k++) {
        const c = -len / 2 + (k + 0.5) * step;
        const at = (gw, gh, gy, d) => axisX ? BOX(gw, gh, 0.1, c, gy, sgn * (L / 2 + d)) : BOX(0.1, gh, gw, sgn * (W / 2 + d), gy, c);
        P.push(win(at(1.3, 2.4, y, 0.04), M));
        P.push(part(at(1.7, 0.45, y + 2.4, 0.08), TRIM, M));
        P.push(part(at(1.6, 0.18, y - 0.18, 0.1), TRIM, M));
      }
    }
  };
  wins(W, true, 1); wins(W, true, -1); wins(L, false, 1); wins(L, false, -1);
  bucket(STAND_INS, x, z, ...P);
  solidBox(x, z, yaw, w + 0.8, l + 0.8, bot, top + 1, 'Base');
}

// ---------- Snowmass Mall (laser notes batch 3, refs in references/buildings/westin-snowmass/) ----------
// Big village buildings on steep ground: each is a grid of masses, and every mass stands on its own ground (a stone
// plinth takes up the slope under it), so the building steps down the hill like the real ones.
// m: frame matrix at y 0; spec: { x0, x1, z0, z1 } in frame metres, floors, and a style.
// style: { wall, plinth, FH (floor height), band (window band height), balcony (rail color) or null, cap (roof trim) }
function mass(P, b, frame, spec, st) {
  const { x0, x1, z0, z1, floors } = spec, M = frame.m(0), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, bw = x1 - x0, bl = z1 - z0;
  const at = (lx, lz) => new THREE.Vector3(lx, 0, lz).applyMatrix4(M);
  const g = [[x0, z0], [x1, z0], [x0, z1], [x1, z1], [cx, cz]].map(([u, v]) => { const q = at(u, v); return groundY(q.x, q.z); });
  const lo = Math.min(...g) - 1, hi = Math.max(...g) + 0.3, top = hi + floors * st.FH;
  P.push(part(BOX(bw + 0.4, hi - lo, bl + 0.4, cx, lo, cz), st.plinth, M, TILES.stone));
  P.push(part(BOX(bw, top - hi, bl, cx, hi, cz), st.wall, M));
  P.push(part(BOX(bw + 0.6, 0.7, bl + 0.6, cx, top - 0.1, cz), st.cap, M));
  P.push(part(BOX(bw - 0.4, 0.14, bl - 0.4, cx, top + 0.6, cz), SNOWCAP, M));
  // a window every 3.2 m on all four faces, balconies (slab and rail) on the run side and the two ends
  const faces = [[bw, true, 1], [bw, true, -1], [bl, false, 1], [bl, false, -1]], mb = { cx, cz, w: bw, l: bl };
  for (let f = 0; f < floors; f++) {
    const y = hi + f * st.FH;
    for (const [len, alongX, sg] of faces) {
      const box = (gw, gh, gy, d, dep = 0.1) => alongX ? BOX(gw, gh, dep, cx, gy, cz + sg * (bl / 2 + d)) : BOX(dep, gh, gw, cx + sg * (bw / 2 + d), gy, cz);
      const n = Math.max(1, Math.floor((len - 1.6) / 3.2));
      paneRow(P, M, mb, alongX ? (sg > 0 ? 'f' : 'b') : (sg > 0 ? 'r' : 'l'), y + (st.FH - st.band) / 2 + 0.1, st.band, 1.4, n, len - 1.6, 0, 0.03);
      if (st.balcony && f > 0 && !(alongX && sg < 0)) {
        P.push(part(box(len - 1.0, 0.22, y, 0.7, 1.4), st.cap, M));
        P.push(part(box(len - 1.0, 1.0, y + 0.22, 1.35, 0.08), st.balcony, M));
      }
    }
  }
  const c = at(cx, cz), long = b.w >= b.l;
  solidBox(c.x, c.z, b.yaw, long ? bw : bl, long ? bl : bw, lo, top - lo + 1, st.what);
  return { lo, hi, top };
}

// The Westin (pins 4 and 5, one complex), after the FLUX render Jack picked (art/buildings/westin/flux/westin-flux-58):
// one long lodge dug into the slope under one big snowy roof, eight floors above its mean ground. A two-floor sandstone
// base, warm brown wood above with dark-railed balconies, a gabled wing at the left end, a wing angled toward the run at
// the right end (it guides skiers to the walkway), four steep gabled bays along the front, a terrace with a snowy roof
// on timber posts over the ground floor, and two tall stone chimneys. Pin 5 is a lower wing in the same style.
const LODGE = { wall: [0.98, 0.84, 0.74], stone: [1.9, 1.6, 1.2], roof: [0.3, 0.31, 0.33], timber: [1.2, 1.05, 0.9],
  rail: [0.16, 0.14, 0.13], FH: 3.2 };
// one piece: walls from below its lowest ground to `top`, a stone base (two floors above its highest ground),
// tall windows and run-side balconies above, and a gable roof whose ridge runs along local x or z (gable ends at the
// other two sides). wall: the wall color (the stone tower passes the stone color).
function lodgePiece(P, b, F, { x0, x1, z0, z1 }, top, ridge, gh, what, wall = LODGE.wall) {
  const M = F.m(0), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, bw = x1 - x0, bl = z1 - z0;
  const at = (lx, lz) => new THREE.Vector3(lx, 0, lz).applyMatrix4(M);
  const g = [[x0, z0], [x1, z0], [x0, z1], [x1, z1], [cx, cz]].map(([u, v]) => { const q = at(u, v); return groundY(q.x, q.z); });
  const lo = Math.min(...g) - 1, stoneTop = Math.max(...g) + 7.4;
  P.push(part(BOX(bw + 0.5, stoneTop - lo, bl + 0.5, cx, lo, cz), LODGE.stone, M, TILES.stone));
  P.push(part(BOX(bw, top - stoneTop, bl, cx, stoneTop, cz), wall, M, wall === LODGE.wall ? TILES.siding : TILES.stone));
  P.push(part(BOX(bw + 0.8, 0.5, bl + 0.8, cx, top - 0.3, cz), LODGE.timber, M, TILES.cedar));                  // eave band
  const faces = [[bw, true, 1], [bw, true, -1], [bl, false, 1], [bl, false, -1]];
  for (let y = lo + 1 + 0.9; y < top - 2; y += LODGE.FH) for (const [len, alongX, sg] of faces) {
    const box = (gw, gh2, gy, d, dep = 0.1) => alongX ? BOX(gw, gh2, dep, cx, gy, cz + sg * (bl / 2 + d)) : BOX(dep, gh2, gw, cx + sg * (bw / 2 + d), gy, cz);
    // pairs of tall windows 4.2 m apart; in the stone base, half as many (the stone reads as a base, not a wall of glass)
    const face = alongX ? (sg > 0 ? 'f' : 'b') : (sg > 0 ? 'r' : 'l'), n = Math.max(1, Math.floor((len - 2) / 4.2));
    paneRow(P, M, { cx, cz, w: bw, l: bl }, face, y, 1.9, 2.6, y < stoneTop - 1 ? Math.max(1, Math.floor(n / 2)) : n, len - 2, 0, 0.3);
    if (y > stoneTop && alongX && sg > 0 && wall === LODGE.wall) {      // balconies on the run side: slab and dark rail
      P.push(part(box(len - 2, 0.25, y - 0.9, 0.8, 1.6), LODGE.wall, M));
      P.push(part(box(len - 2, 1.05, y - 0.65, 1.55, 0.08), LODGE.rail, M));
    }
  }
  // roof: dark metal gable with an overhang, snow on top; timber trim and glass in the gable ends
  const rw = (ridge === 'x' ? bl : bw) + 3, rl = (ridge === 'x' ? bw : bl) + 3;
  const rot = ridge === 'x' ? new THREE.Matrix4().makeRotationY(Math.PI / 2) : new THREE.Matrix4();
  P.push(part(gable(rw, rl, gh).applyMatrix4(rot).translate(cx, top, cz), LODGE.roof, M, TILES.metalRoof));
  P.push(part(gable(rw - 0.8, rl - 0.4, gh).applyMatrix4(rot).translate(cx, top + 0.3, cz), SNOWCAP, M));
  for (const s of [-1, 1]) {
    const endAt = (ridge === 'x' ? bw : bl) / 2 + 0.06;
    const tri = gable(rw - 5, 0.1, gh - 1.6).translate(0, 0.4, s * endAt).applyMatrix4(rot).translate(cx, top, cz);
    P.push(win(tri, M));
    const beam = BOX(rw - 3.5, 0.45, 0.45, 0, -0.1, s * (endAt + 0.2)).applyMatrix4(rot).translate(cx, top, cz);
    P.push(part(beam, LODGE.timber, M, TILES.cedar));
  }
  const c = at(cx, cz), long = b.w >= b.l;
  solidBox(c.x, c.z, b.yaw, long ? bw : bl, long ? bl : bw, lo, top + gh - lo, what);
  return { lo, top };
}
function lodgeTop(b, F, floors) {                                          // one roofline: floors above the mean ground
  const M = F.m(0); let hi = 0;
  for (let i = 0; i <= 6; i++) for (let j = 0; j <= 3; j++) {
    const q = new THREE.Vector3(-F.W / 2 + F.W * i / 6, 0, -F.L / 2 + F.L * j / 3).applyMatrix4(M);
    hi += groundY(q.x, q.z) / 28;
  }
  return hi + 0.5 + floors * LODGE.FH;
}
export function addWestin(b) {
  const F = frameOf(b), { W, L } = F, M = F.m(0), P = [], top = lodgeTop(b, F, 8), zf = L / 2 - 10;   // zf: main front wall
  const xr = W / 2 - 34;                                                                       // where the angled wing starts
  const bar = lodgePiece(P, b, F, { x0: -W / 2 + 2, x1: xr, z0: -L / 2, z1: zf }, top, 'x', 14, 'Westin');
  const piece = (xc, w, z0, z1, gh) => lodgePiece(P, b, F, { x0: xc - w / 2, x1: xc + w / 2, z0, z1 }, top, 'z', gh, 'Westin');
  piece(-W / 2 + 15, 26, zf - 22, zf + 4, 12);                                                // left end wing
  for (const [xc, w] of [[-0.24 * W, 15], [-0.1 * W, 13], [0.03 * W, 17], [0.16 * W, 13]]) piece(xc, w, zf - 4, zf + 2, 10);   // bays
  // the angled right wing: its own frame, turned 35 degrees so its far end comes forward toward the run
  const ang = -0.61, sub = { m: (y) => F.m(y).multiply(new THREE.Matrix4().makeTranslation(xr - 4, 0, (zf - L / 2) / 2 + 8)).multiply(new THREE.Matrix4().makeRotationY(ang)) };
  lodgePiece(P, { ...b, yaw: b.yaw + ang }, sub, { x0: 0, x1: 40, z0: -18, z1: 6 }, top, 'x', 12, 'Westin');
  const SM = sub.m(0);
  // terrace over the ground floor along the middle of the front: stone below, a snowy roof on timber posts
  const tx0 = -0.32 * W, tx1 = 0.24 * W, tz = zf + 2 + 4;
  const gAt = (lx, lz, m = M) => { const q = new THREE.Vector3(lx, 0, lz).applyMatrix4(m); return groundY(q.x, q.z); };
  const tg = Math.min(gAt(tx0, tz + 4), gAt(0, tz + 4), gAt(tx1, tz + 4)), ty = Math.max(gAt(tx0, zf), gAt(tx1, zf)) + 4.2;
  P.push(part(BOX(tx1 - tx0, ty - tg + 1, 8, (tx0 + tx1) / 2, tg - 1, tz), LODGE.stone, M, TILES.stone));
  for (let k = 0; k <= 8; k++) {
    const x = tx0 + 0.4 + k * (tx1 - tx0 - 0.8) / 8;
    P.push(win(BOX(2.6, 2.6, 0.12, x + (tx1 - tx0) / 16, ty - 3.4, tz + 4.06), M));     // ground-floor windows
    P.push(part(BOX(0.4, 3.0, 0.4, x, ty, tz + 3.6), LODGE.timber, M, TILES.cedar));
  }
  P.push(part(BOX(tx1 - tx0 + 1, 0.5, 8.6, (tx0 + tx1) / 2, ty + 3.0, tz), LODGE.timber, M, TILES.cedar));
  P.push(part(BOX(tx1 - tx0 + 0.6, 0.35, 8.2, (tx0 + tx1) / 2, ty + 3.5, tz), SNOWCAP, M));
  P.push(part(BOX(tx1 - tx0, 1.0, 0.08, (tx0 + tx1) / 2, ty, tz + 4.1), LODGE.rail, M));
  const tc = new THREE.Vector3((tx0 + tx1) / 2, 0, tz).applyMatrix4(M), long = b.w >= b.l;
  solidBox(tc.x, tc.z, b.yaw, long ? tx1 - tx0 : 8, long ? 8 : tx1 - tx0, tg - 1, ty + 4 - tg, 'Westin');
  // two tall stone chimneys: at the left wing's front corner, and at the far end of the angled wing
  for (const [cx, cz, m] of [[-W / 2 + 30, zf + 3, M], [36, -14, SM]]) {
    const lo = gAt(cx, cz, m) - 1;
    P.push(part(BOX(6, top + 20 - lo, 6, cx, lo, cz), LODGE.stone, m, TILES.stone));
    P.push(part(BOX(6.8, 0.6, 6.8, cx, top + 20, cz), LODGE.roof, m));
    P.push(part(BOX(6.4, 0.15, 6.4, cx, top + 20.6, cz), SNOWCAP, m));
    const q = new THREE.Vector3(cx, 0, cz).applyMatrix4(m);
    solidBox(q.x, q.z, b.yaw, 6, 6, lo, top + 21 - lo, 'chimney');
  }
  bucket(STAND_INS, b.x, b.z, ...P);
}
export function addWestinWing(b) {
  const F = frameOf(b), { W, L } = F, P = [];
  lodgePiece(P, b, F, { x0: -W / 2, x1: W / 2, z0: -L / 2, z1: L / 2 }, lodgeTop(b, F, 6), 'x', 6, 'Westin');
  bucket(STAND_INS, b.x, b.z, ...P);
}

// The other hotel (pin 6): the older tan building beside the Westin in Jack's photo, dark brown wood balconies.
const TAN_HOTEL = { wall: [0.74, 0.64, 0.5], plinth: [1.0, 0.98, 0.95], cap: [0.6, 0.52, 0.42], balcony: [0.3, 0.21, 0.15], FH: 3.0, band: 1.6, what: 'hotel' };
export function addTanHotel(b) {
  const F = frameOf(b), { W, L } = F, P = [];
  for (const [x0, x1] of [[-W / 2, 0], [0, W / 2]]) for (const [z0, z1, fl] of [[-L / 2, 0, 5], [0, L / 2, 4]]) mass(P, b, F, { x0, x1, z0, z1, floors: fl }, TAN_HOTEL);
  bucket(STAND_INS, b.x, b.z, ...P);
}

const RICH = { stone: [1.75, 1.5, 1.2], cedar: [1.25, 1.05, 0.88], dark: [0.62, 0.47, 0.36], copper: [0.74, 0.4, 0.26],
  rust: [0.5, 0.3, 0.24], slate: [0.36, 0.37, 0.4], shingle: [0.34, 0.34, 0.36], timber: [0.9, 0.72, 0.55], rail: [0.16, 0.14, 0.13], FH: 3.1 };
// hip roof over w (x) by l (z), ridge along x, height h
function hip(w, l, h) {
  const r = Math.max(0, (w - l) / 2), pos = [];
  const A = [-w / 2, 0, -l / 2], B = [w / 2, 0, -l / 2], C = [w / 2, 0, l / 2], D = [-w / 2, 0, l / 2], E = [-r, h, 0], F = [r, h, 0];
  pos.push(...D, ...C, ...F, ...D, ...F, ...E, ...B, ...A, ...E, ...B, ...E, ...F, ...C, ...B, ...F, ...A, ...D, ...E);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}
// Cabins (batch 6 pin 2, replacing batch 4's rich cabins): the section between Lower Banzai, Adams' Avenue and Green
// Cabin is small cabins set into the trees. One log storey and a loft under a steep roof, a stone plinth only about
// 0.6 m high above the uphill snow, drawn at 55 to 80% of the footprint (at most 13 x 10 m), turned a little off the
// block, its own log and roof colour. Three shapes, by position: 'gable' (loft windows in the gable end facing the
// run), 'aframe' (a steep roof down to low side walls) and 'saltbox' (the ridge set forward, the back roof long and low).
const CABIN = { logs: [[1.1, 0.86, 0.66], [0.86, 0.66, 0.5], [0.66, 0.5, 0.4]], roofs: [[0.5, 0.3, 0.24], [0.34, 0.34, 0.36], [0.32, 0.4, 0.34]],
  stone: [1.2, 1.1, 0.95], SHAPES: ['gable', 'aframe', 'saltbox'] };
// a roof prism over w (x) by l (z): eaves at y 0 on both sides, ridge h high at x = cx, along z
function prism(w, l, h, cx = 0) {
  const a = [-w / 2, 0], b = [w / 2, 0], c = [cx, h], pos = [];
  const v = (p, z) => [p[0], p[1], z];
  const quad = (p, q, r, t) => pos.push(...p, ...q, ...r, ...p, ...r, ...t);
  quad(v(a, l / 2), v(c, l / 2), v(c, -l / 2), v(a, -l / 2));
  quad(v(b, -l / 2), v(c, -l / 2), v(c, l / 2), v(b, l / 2));
  pos.push(...v(a, l / 2), ...v(b, l / 2), ...v(c, l / 2), ...v(b, -l / 2), ...v(a, -l / 2), ...v(c, -l / 2));
  quad(v(a, -l / 2), v(b, -l / 2), v(b, l / 2), v(a, l / 2));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}
export function addCabin(b) {
  const r = (k) => hash2(Math.round(b.x * 10) + k * 7919, Math.round(b.z * 10) - k * 104729);
  const F = frameOf(b), f = 0.55 + 0.25 * r(1), W = Math.min(13, F.W * f), L = Math.min(10, F.L * f, W * 0.95), turn = (r(2) - 0.5) * 0.4;
  const M = F.m(0).multiply(new THREE.Matrix4().makeRotationY(turn)), P = [];
  const shape = CABIN.SHAPES[Math.floor(r(3) * 3) % 3], log = CABIN.logs[Math.floor(r(4) * 3) % 3], roof = CABIN.roofs[Math.floor(r(5) * 3) % 3];
  const at = (lx, lz) => new THREE.Vector3(lx, 0, lz).applyMatrix4(M);
  const gs = [[-W / 2, -L / 2], [W / 2, -L / 2], [-W / 2, L / 2], [W / 2, L / 2], [0, 0]].map(([u, v]) => { const q = at(u, v); return groundY(q.x, q.z); });
  const lo = Math.min(...gs) - 1, hi = Math.max(...gs), fl = hi + 0.6;
  // the cabin's gable ends face the run (local z) and the back, the ridge runs front to back
  const wall = shape === 'aframe' ? 1.2 : 2.8, wt = fl + wall, ov = shape === 'aframe' ? 0.5 : 0.7;
  const gh = shape === 'aframe' ? W * 0.95 : shape === 'saltbox' ? W * 0.55 : W * 0.6, cx = shape === 'saltbox' ? W * 0.18 : 0;
  P.push(part(BOX(W, fl - lo, L, 0, lo, 0), CABIN.stone, M, TILES.stone));
  P.push(part(BOX(W, wall, L, 0, fl, 0), log, M, TILES.cedar));
  for (const s of [-1, 1]) P.push(part(prism(W, 0.12, gh, cx).translate(0, wt, s * (L / 2 + 0.02)), log, M, TILES.cedar));    // gable ends
  // the roof's eaves run ov past the walls at the roof's own pitch; on a saltbox the back eave reaches further down
  const kL = gh / (W / 2 + cx), kR = gh / (W / 2 - cx);
  const roofG = (o, lift) => {
    const dy = o * kL, left = W / 2 + cx + o, right = W / 2 - cx + dy / kR, w = left + right;
    return prism(w, L + 2 * o, gh + dy, -w / 2 + left).translate(cx - (-w / 2 + left), wt - dy + lift, 0);
  };
  P.push(part(roofG(ov, 0), roof, M, TILES.metalRoof));
  P.push(part(roofG(ov - 0.3, 0.22), SNOWCAP, M));
  // the front: a door at the snow, a window either side or one, and the loft window in the gable
  const dq = at(-W / 5, L / 2 + 1), dg = Math.min(fl, groundY(dq.x, dq.z) + 0.05);
  P.push(part(BOX(1.0, 2.1, 0.12, -W / 5, dg, L / 2 + 0.06), CABIN.logs[2], M, TILES.cedar));
  if (wall > 2) P.push(win(BOX(1.3, 1.1, 0.1, W / 5, fl + 1.0, L / 2 + 0.05), M));
  P.push(win(BOX(Math.min(1.6, W * 0.2), Math.min(1.4, gh * 0.35), 0.1, cx * 0.5, wt + gh * 0.2, L / 2 + 0.08), M));
  if (wall > 2) for (const s of ['l', 'r']) paneRow(P, M, { w: W, l: L }, s, fl + 1.0, 1.0, 1.1, 1, L - 3);
  const top = wt + gh;
  P.push(part(BOX(0.6, top + 0.8 - lo, 0.6, -W / 4, lo, -L / 4), CABIN.stone, M, TILES.stone));                      // chimney
  P.push(part(BOX(0.8, 0.1, 0.8, -W / 4, top + 0.8, -L / 4), SNOWCAP, M));
  solidBox(b.x, b.z, b.yaw + turn, ...(b.w >= b.l ? [W, L] : [L, W]), lo, top - lo, 'cabin');
  bucket(STAND_INS, b.x, b.z, ...P);
}

// Venga Venga (pin 3), v2: a low two-storey cantina. Stone base, a cedar-clad ground floor with big windows, a cream
// stucco upper floor, a low snowy gable roof on timber eaves, and a wooden deck on the run side with dark rails and a
// string of red and orange flags (Jack's photos).
const VENGA = { cream: [0.88, 0.82, 0.68], stone: [1.12, 1.0, 0.86], dark: [0.25, 0.2, 0.17], flags: [[0.8, 0.18, 0.12], [0.95, 0.5, 0.12]] };
export function addVenga(b) {
  const F = frameOf(b), { W, L } = F, M = F.m(0), P = [], D = 7, zf = L / 2 - D;
  const at = (lx, lz) => new THREE.Vector3(lx, 0, lz).applyMatrix4(M);
  let floor0 = -1e9;
  for (const [x0, x1] of [[-W / 2, 0], [0, W / 2]]) {
    const cx = (x0 + x1) / 2, cz = (-L / 2 + zf) / 2, bw = x1 - x0, bl = zf + L / 2;
    const g = [[x0, -L / 2], [x1, -L / 2], [x0, zf], [x1, zf], [cx, cz]].map(([u, v]) => { const q = at(u, v); return groundY(q.x, q.z); });
    const lo = Math.min(...g) - 1, hi = Math.max(...g) + 0.6, f1 = hi + 4.4, top = f1 + 4.0;
    floor0 = Math.max(floor0, hi);
    P.push(part(BOX(bw + 0.4, hi - lo, bl + 0.4, cx, lo, cz), VENGA.stone, M, TILES.stone));
    P.push(part(BOX(bw, f1 - hi, bl, cx, hi, cz), [1, 1, 1], M, TILES.cedar));
    P.push(part(BOX(bw + 0.3, top - f1, bl + 0.3, cx, f1, cz), VENGA.cream, M));
    P.push(part(BOX(bw + 0.6, 0.4, bl + 0.6, cx, f1 - 0.2, cz), VENGA.dark, M));                  // floor band
    for (const [len, alongX, sg] of [[bw, true, 1], [bw, true, -1], [bl, false, 1], [bl, false, -1]]) {
      const face = alongX ? (sg > 0 ? 'f' : 'b') : (sg > 0 ? 'r' : 'l'), n = Math.max(1, Math.floor((len - 2) / 4));
      for (const [y, h, d] of [[hi + 0.6, 2.9, 0.06], [f1 + 0.9, 1.9, 0.22]]) paneRow(P, M, { cx, cz, w: bw, l: bl }, face, y, h, 3.0, n, len - 2, 0, d);
    }
    P.push(part(BOX(bw + 1.6, 0.5, bl + 1.6, cx, top - 0.2, cz), VENGA.dark, M, TILES.cedar));     // timber eaves
    P.push(part(gable(bl + 2.4, bw + 2.4, 3.2).applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI / 2)).translate(cx, top + 0.3, cz), LODGE.roof, M, TILES.metalRoof));
    P.push(part(gable(bl + 1.8, bw + 2.0, 3.2).applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI / 2)).translate(cx, top + 0.55, cz), SNOWCAP, M));
    const c = at(cx, cz), long = b.w >= b.l;
    solidBox(c.x, c.z, b.yaw, long ? bw : bl, long ? bl : bw, lo, top + 3.5 - lo, 'Venga Venga');
  }
  // the deck: stone wall below, planks level with the ground floor, dark rails, posts with a string of flags
  const dg = Math.min(...[-W / 2, 0, W / 2].map((u) => { const q = at(u, L / 2); return groundY(q.x, q.z); }));
  const dy = Math.max(floor0, dg + 0.6), zc = zf + D / 2;
  P.push(part(BOX(W, dy - dg + 1, D, 0, dg - 1, zc), VENGA.stone, M, TILES.stone));
  P.push(part(BOX(W, 0.3, D, 0, dy - 0.3, zc), [1, 1, 1], M, TILES.deck));
  P.push(part(BOX(W, 1.0, 0.12, 0, dy, L / 2 - 0.1), VENGA.dark, M));
  for (const s of [-1, 1]) P.push(part(BOX(0.12, 1.0, D, s * (W / 2 - 0.1), dy, zc), VENGA.dark, M));
  const posts = Math.round(W / 8);
  for (let k = 0; k <= posts; k++) P.push(part(BOX(0.25, 3.2, 0.25, -W / 2 + 0.2 + k * (W - 0.4) / posts, dy, L / 2 - 0.2), VENGA.dark, M, TILES.cedar));
  for (let k = 0; k < posts * 6; k++) {                                                          // flags between the posts
    const x = -W / 2 + 0.6 + (k + 0.5) * (W - 1.2) / (posts * 6), sag = Math.sin(((k % 6) + 0.5) / 6 * Math.PI) * 0.6;
    P.push(part(BOX(0.45, 0.5, 0.04, x, dy + 2.6 - sag, L / 2 - 0.2), VENGA.flags[k % 2], M));
  }
  const c = at(0, zc), long = b.w >= b.l;
  solidBox(c.x, c.z, b.yaw, long ? W : D, long ? D : W, dg - 1, dy - dg + 2, 'Venga Venga deck');
  bucket(STAND_INS, b.x, b.z, ...P);
}

// ---------- Boilerplate kit (2026-11-02): every stand-in left gets one of four looks, picked from its size and place ----------
// 'condo' (slopeside condo): a stone ground floor, two to four wood floors with a balcony on each along the run side,
//   one long gable roof.
// 'chalet' (chalet house): a stone plinth, two dark wood floors, a steep gable whose end faces the run, a balcony and a
//   tall window in the gable, a stone chimney.
// 'village' (village block): Snowmass Mall, see the village branch below.
// 'hut' (on-mountain hut): one log storey (two on big footprints), a deep snowy gable, a door and a window to the run,
//   a stove pipe.
// Colours vary by position from a short palette per look, so neighbours differ.
const KIT = {
  condo: [{ wall: [1.15, 0.95, 0.8], trim: [0.9, 0.72, 0.55], roof: [0.34, 0.34, 0.36] }, { wall: [0.62, 0.72, 0.9], trim: [0.85, 0.85, 0.85], roof: [0.3, 0.32, 0.36] },
    { wall: [1.4, 1.35, 1.3], trim: [0.62, 0.47, 0.36], roof: [0.5, 0.3, 0.24] }],
  chalet: [{ wall: [0.62, 0.47, 0.36], roof: [0.34, 0.34, 0.36] }, { wall: [0.9, 0.7, 0.52], roof: [0.5, 0.3, 0.24] }, { wall: [0.5, 0.55, 0.5], roof: [0.3, 0.31, 0.33] }],
  village: [{ white: [1.42, 1.4, 1.36], trim: [1.2, 1.18, 1.15], wood: [0.62, 0.45, 0.32] }, { white: [1.3, 1.3, 1.32], trim: [0.95, 0.95, 0.97], wood: [0.5, 0.38, 0.29] },
    { white: [1.38, 1.32, 1.22], trim: [1.1, 1.05, 0.98], wood: [0.7, 0.52, 0.36] }],
  hut: [{ wall: [1.0, 0.82, 0.68], roof: [0.5, 0.3, 0.24] }, { wall: [0.85, 0.7, 0.58], roof: [0.34, 0.34, 0.36] }],
};
const KIT_RAIL = [0.16, 0.14, 0.13], KIT_SLAB = [0.9, 0.72, 0.55];
const MALL_WALK = 2.6, MALL_WOOD = [0.55, 0.4, 0.28], MALL_FASCIA = [0.32, 0.24, 0.18], MALL_EDGE = [0.5, 0.52, 0.56];
const MALL_SHOP = [1.55, 1.15, 0.6], MALL_SIGN = [[0.3, 0.2, 0.14], [0.55, 0.16, 0.12], [0.16, 0.26, 0.4], [0.2, 0.32, 0.22]];
export function addKitBuilding(b, kind) {
  const F = frameOf(b), { W, L } = F, P = [];
  let M = F.m(0);
  const at = (lx, lz) => new THREE.Vector3(lx, 0, lz).applyMatrix4(M);
  const gs = [[-W / 2, -L / 2], [W / 2, -L / 2], [-W / 2, L / 2], [W / 2, L / 2], [0, 0]].map(([u, v]) => { const q = at(u, v); return groundY(q.x, q.z); });
  // the Mall's walkway goes on the uphill long side, where it meets the snow at grade
  if (kind === 'village' && gs[0] + gs[1] > gs[2] + gs[3]) M = M.clone().multiply(new THREE.Matrix4().makeRotationY(Math.PI));
  const lo = Math.min(...gs) - 1, hi = Math.max(...gs) + 0.3, pal = KIT[kind][Math.abs(Math.round(b.x * 3 + b.z * 7)) % KIT[kind].length];
  const rotZ = new THREE.Matrix4().makeRotationY(Math.PI / 2), FH = 3.0;
  // a row of n windows across len on the front (+z) or back face, or along a side
  const row = (y, h, face, len, n, pw = 1.4) => paneRow(P, M, { w: W, l: L }, face, y, h, pw, n, len);
  // a hotel floor (Snowmass Mall photos): single windows about 3.5 m apart on the back and ends, and on the run side
  // tall balcony doors, one per room, behind the balconies
  const hotelFloor = (fy, box, front) => {
    const n = (len) => Math.max(1, Math.floor((len - 2) / 3.5));
    if (front) paneRow(P, M, box, 'f', fy + 0.25, 2.2, 1.6, n(box.w), box.w - 2);
    paneRow(P, M, box, 'b', fy + 0.9, 1.5, 1.3, n(box.w), box.w - 2);
    for (const s of ['l', 'r']) paneRow(P, M, box, s, fy + 0.9, 1.5, 1.3, n(box.l), box.l - 2);
  };
  const snowRoof = (geo, snowGeo, col, y) => {
    P.push(part(geo.translate(0, y, 0), col, M, TILES.metalRoof));
    P.push(part(snowGeo.translate(0, y + 0.22, 0), SNOWCAP, M));
  };
  let top;
  if (kind === 'condo') {
    const floors = Math.max(2, Math.min(4, Math.round((b.h || 10) / FH) - 1)), f1 = hi + FH, fT = f1 + floors * FH, gh = Math.min(5, L * 0.32);
    P.push(part(BOX(W, f1 - lo, L, 0, lo, 0), RICH.stone, M, TILES.stone));
    P.push(part(BOX(W, fT - f1, L, 0, f1, 0), pal.wall, M, TILES.siding));
    row(hi + 0.4, 2.0, 'f', W - 2, Math.max(2, Math.floor(W / 4)));
    for (let f = 0; f < floors; f++) {
      const y = f1 + f * FH;
      row(y + 0.5, 2.1, 'f', W - 2, Math.max(2, Math.floor(W / 3)));
      row(y + 0.6, 1.6, 'b', W - 2, Math.max(2, Math.floor(W / 4)), 1.2);
      P.push(part(BOX(W - 1, 0.22, 1.8, 0, y - 0.1, L / 2 + 0.9), KIT_SLAB, M, TILES.cedar));            // balcony slab
      P.push(part(BOX(W - 1, 1.0, 0.07, 0, y + 0.12, L / 2 + 1.78), KIT_RAIL, M));                       // rail
    }
    snowRoof(gable(L + 2.2, W + 1.6, gh).applyMatrix4(rotZ), gable(L + 1.6, W + 1.0, gh).applyMatrix4(rotZ), pal.roof, fT);
    for (const s of [-1, 1]) P.push(part(gable(L, 0.12, gh - 0.1).applyMatrix4(rotZ).translate(s * (W / 2 + 0.02), fT, 0), pal.trim, M, TILES.cedar));
    top = fT + gh;
  } else if (kind === 'chalet') {
    const f1 = hi + FH, f2 = f1 + FH, gh = Math.min(6, W * 0.45);
    P.push(part(BOX(W, hi + 0.6 - lo, L, 0, lo, 0), RICH.stone, M, TILES.stone));
    P.push(part(BOX(W, f2 - hi - 0.6, L, 0, hi + 0.6, 0), pal.wall, M, TILES.siding));
    // gable along z: its end, with a balcony and a tall window, faces the run
    snowRoof(gable(W + 2.2, L + 2.0, gh), gable(W + 1.6, L + 1.4, gh), pal.roof, f2);
    P.push(part(gable(W, 0.12, gh - 0.1).translate(0, f2, L / 2 + 0.02), pal.wall, M, TILES.siding));
    P.push(win(BOX(Math.min(2.4, W * 0.3), Math.min(3.0, gh - 0.6), 0.12, 0, f2 + 0.1, L / 2 + 0.08), M));
    row(hi + 0.7, 2.0, 'f', W - 2, Math.max(2, Math.floor(W / 3.5)));
    row(f1 + 0.5, 2.1, 'f', W - 2, Math.max(2, Math.floor(W / 3.5)));
    for (const s of ['l', 'r']) for (const y of [hi + 0.9, f1 + 0.6]) row(y, 1.6, s, L - 3, Math.max(1, Math.floor(L / 4)), 1.2);
    P.push(part(BOX(W - 0.6, 0.22, 1.6, 0, f1 - 0.1, L / 2 + 0.8), KIT_SLAB, M, TILES.cedar));
    P.push(part(BOX(W - 0.6, 1.0, 0.07, 0, f1 + 0.12, L / 2 + 1.58), KIT_RAIL, M));
    top = f2 + gh;
    P.push(part(BOX(1.3, top + 0.8 - lo, 1.3, W / 2 - 1.2, lo, -L / 4), RICH.stone, M, TILES.stone));
    P.push(part(BOX(1.6, 0.12, 1.6, W / 2 - 1.2, top + 0.8, -L / 4), SNOWCAP, M));
  } else if (kind === 'village') {
    // Snowmass Mall (Jack's photos 2026-11-02, references/buildings/snowmass-mall/): every block has the Mall's ground
    // floor, warm shop windows under a covered wood walkway with a deck and rail on top. Big blocks rise above it as
    // tiered white hotels: floors step back from the run, each tier a dark band of windows and balconies under a white
    // slab, flat snowy roofs. Small blocks are brown wood lodges with flat roofs and a balcony on each floor.
    const f1 = hi + 3.6, hotel = W * L >= 700;
    const floors = hotel ? Math.max(3, Math.min(6, Math.round((b.h || 14) / FH))) : Math.max(1, Math.min(3, Math.round((b.h || 10) / FH) - 1));
    // on a slope the building goes on down to the snow as walkout floors (windows on the back and sides) above a low
    // stone plinth, so the downhill side is not one tall stone wall
    const nb = Math.max(0, Math.floor((hi - lo - 1.2) / FH)), yb = hi - nb * FH;
    P.push(part(BOX(W, yb - lo, L, 0, lo, 0), RICH.stone, M, TILES.stone));
    if (nb) {
      P.push(hotel ? part(BOX(W, hi - yb, L, 0, yb, 0), pal.white, M) : part(BOX(W, hi - yb, L, 0, yb, 0), pal.wood, M, TILES.siding));
      for (let f = 0; f < nb; f++) {
        const fy = yb + f * FH;
        if (hotel) hotelFloor(fy, { w: W, l: L }, false);
        else {
          row(fy + 0.6, 1.7, 'b', W - 2, Math.max(2, Math.floor(W / 3.2)), 1.1);
          for (const s of ['l', 'r']) row(fy + 0.6, 1.6, s, L - 3, Math.max(1, Math.floor(L / 4)), 1.1);
        }
      }
    }
    // shop storey: stone on the walkway side only, the building's own wall (and a row of windows) round the rest
    P.push(hotel ? part(BOX(W, f1 - hi, L, 0, hi, 0), pal.white, M) : part(BOX(W, f1 - hi, L, 0, hi, 0), pal.wood, M, TILES.siding));
    P.push(part(BOX(W + 0.1, f1 - hi, 0.3, 0, hi, L / 2 - 0.1), RICH.stone, M, TILES.stone));
    if (nb && hotel) hotelFloor(hi + 0.2, { w: W, l: L }, false);
    else if (nb) row(hi + 0.8, 1.7, 'b', W - 2, Math.max(2, Math.floor(W / 3.2)), 1.1);
    const shops = Math.max(1, Math.min(6, Math.floor(W / 6)));
    for (let k = 0; k < shops; k++) {
      const cx = -W / 2 + (k + 0.5) * W / shops, sw = W / shops - 1.4;
      P.push(glow(part(BOX(sw, 2.7, 0.12, cx, hi + 0.15, L / 2 + 0.05), MALL_SHOP, M)));                       // lit at dusk and night
      const bars = Math.max(1, Math.round(sw / 1.5));                                                        // mullions
      for (let m = 0; m <= bars; m++) P.push(part(BOX(0.12, 2.7, 0.08, cx - sw / 2 + m * sw / bars, hi + 0.15, L / 2 + 0.13), MALL_FASCIA, M));
      P.push(part(BOX(sw, 0.12, 0.08, cx, hi + 2.0, L / 2 + 0.13), MALL_FASCIA, M));
      P.push(part(BOX(sw + 0.4, 0.5, 0.16, cx, hi + 2.95, L / 2 + 0.08), MALL_SIGN[(k + Math.round(b.x)) % MALL_SIGN.length], M));   // sign board
    }
    const posts = Math.max(2, Math.round(W / 4) + 1), dz = L / 2 + MALL_WALK;
    for (let k = 0; k < posts; k++) P.push(part(BOX(0.3, f1 - hi, 0.3, -W / 2 + 0.3 + k * (W - 0.6) / (posts - 1), hi, dz - 0.2), MALL_WOOD, M, TILES.cedar));
    P.push(part(BOX(W, 0.35, MALL_WALK, 0, f1 - 0.35, L / 2 + MALL_WALK / 2), MALL_WOOD, M, TILES.cedar));                  // deck
    P.push(part(BOX(W - 0.2, 0.1, MALL_WALK - 0.2, 0, f1, L / 2 + MALL_WALK / 2), SNOWCAP, M));
    P.push(part(BOX(W, 1.0, 0.08, 0, f1, dz - 0.05), KIT_RAIL, M));                                                         // rail
    if (hotel) {
      // tiers: floors share out over 2-3 steps, each set back 8 m from the walkway and 3 m from the sides. Each tier is
      // its own solid, so the stepped roofs are ground and the upper floors' run-side windows face open air.
      const long = b.w >= b.l, tierSolid = (cz, w, d, y0, h) => {
        const c = new THREE.Vector3(0, 0, cz).applyMatrix4(M);
        solidBox(c.x, c.z, b.yaw, long ? w : d, long ? d : w, y0, h, 'village building');
      };
      tierSolid(0, W, L, lo, f1 - lo);
      const tiers = Math.min(3, Math.max(2, Math.floor(floors / 2))), per = Math.ceil(floors / tiers);
      let y = f1, w = W, back = 0;
      for (let t = 0, left = floors; t < tiers && left > 0 && w > 8 && L - back > 8; t++) {
        const n = Math.min(per, left), d = L - back, cz = -L / 2 + d / 2;
        P.push(part(BOX(w, n * FH, d, 0, y, cz), pal.white, M));
        for (let f = 0; f < n; f++) {
          const fy = y + f * FH;
          hotelFloor(fy, { cz, w, l: d }, true);
          P.push(part(BOX(w - 0.8, 0.9, 0.08, 0, fy + 0.15, cz + d / 2 + 1.1), pal.trim, M));                           // balcony rail
          P.push(part(BOX(w - 0.8, 0.18, 1.2, 0, fy - 0.03, cz + d / 2 + 0.6), pal.white, M));                         // balcony slab
        }
        tierSolid(cz, w, d, y - n * FH, n * FH + 0.6);
        y += n * FH; left -= n;
        P.push(part(BOX(w + 0.4, 0.6, d + 0.4, 0, y, cz), MALL_EDGE, M));                                              // grey roof edge
        P.push(part(BOX(w - 0.2, 0.14, d - 0.2, 0, y + 0.42, cz), SNOWCAP, M));                                        // snow on the roof
        w -= 6; back += 8;
      }
      top = y + 0.6;
    } else {
      const fT = f1 + floors * FH;
      P.push(part(BOX(W, fT - f1, L, 0, f1, 0), pal.wood, M, TILES.siding));
      for (let f = 0; f < floors; f++) {
        const fy = f1 + f * FH;
        row(fy + 0.6, 1.8, 'f', W - 2, Math.max(2, Math.floor(W / 3)), 1.6);
        row(fy + 0.6, 1.7, 'b', W - 2, Math.max(2, Math.floor(W / 3.2)), 1.1);
        if (f > 0) {
          P.push(part(BOX(W - 1, 0.22, 1.6, 0, fy - 0.1, L / 2 + 0.8), MALL_WOOD, M, TILES.cedar));
          P.push(part(BOX(W - 1, 1.0, 0.07, 0, fy + 0.12, L / 2 + 1.58), KIT_RAIL, M));
        }
      }
      P.push(part(BOX(W + 1.2, 0.55, L + 1.2, 0, fT, 0), MALL_FASCIA, M, TILES.cedar));                               // flat roof, deep fascia
      P.push(part(BOX(W + 0.9, 0.16, L + 0.9, 0, fT + 0.52, 0), SNOWCAP, M));
      top = fT + 0.7;
    }
  } else {
    const floors = W * L > 500 ? 2 : 1, wt = hi + floors * FH, gh = Math.min(5, L * 0.42);
    P.push(part(BOX(W, hi + 0.4 - lo, L, 0, lo, 0), RICH.stone, M, TILES.stone));
    P.push(part(BOX(W, wt - hi - 0.4, L, 0, hi + 0.4, 0), pal.wall, M, TILES.cedar));
    snowRoof(gable(L + 2.4, W + 2.0, gh).applyMatrix4(rotZ), gable(L + 1.8, W + 1.4, gh).applyMatrix4(rotZ), pal.roof, wt);
    for (const s of [-1, 1]) P.push(part(gable(L, 0.12, gh - 0.1).applyMatrix4(rotZ).translate(s * (W / 2 + 0.02), wt, 0), pal.wall, M, TILES.cedar));
    const dq = at(-W / 4, L / 2 + 0.6), dg = Math.min(hi + 0.4, groundY(dq.x, dq.z) + 0.05);                 // door at the snow outside it
    P.push(part(BOX(1.1, 2.2, 0.12, -W / 4, dg, L / 2 + 0.06), RICH.dark, M, TILES.cedar));
    row(hi + 1.2, 1.2, 'f', W / 2, Math.max(1, Math.floor(W / 6)), 1.4);
    if (floors > 1) row(hi + FH + 0.8, 1.6, 'f', W - 2, Math.max(2, Math.floor(W / 3.5)));
    top = wt + gh;
    P.push(part(BOX(0.3, 1.6, 0.3, W / 4, top - gh * 0.45, -L / 6), DARK, M));                         // stove pipe
  }
  const long = b.w >= b.l, tiered = kind === 'village' && W * L >= 700;
  if (!tiered) solidBox(b.x, b.z, b.yaw, long ? W : L, long ? L : W, lo, top - lo, kind === 'hut' ? 'hut' : kind === 'village' ? 'village building' : kind);
  bucket(STAND_INS, b.x, b.z, ...P);
}

// ---------- Rocks: displaced icosahedra under a snow pillow ----------
export const ROCK_VARIANTS = 6, ROCK_MAX = 2500;
export function rockGeo(k) {
  const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, v = new THREE.Vector3();
  const sx = 0.8 + hash2(k, 1) * 0.6, sy = 0.6 + hash2(k, 2) * 0.6, sz = 0.7 + hash2(k, 3) * 0.6;
  // displace shared corners alike so faces stay closed
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const d = 0.75 + hash2(Math.round(v.x * 50) + k * 977, Math.round(v.y * 50) + Math.round(v.z * 50) * 7) * 0.5;
    v.multiplyScalar(d); v.y = Math.max(v.y, -0.25);
    p.setXYZ(i, v.x * sx, (v.y + 0.25) * sy, v.z * sz);
  }
  // the snow pillow (2027-01-02, Jack's trip photos): a rounded cap sitting on the top that hangs past the rock's
  // shoulders, in three shapes: a dome, a pillow slumped to one side, a thin wide overhang
  const cap = snowCap(g, k % 3, k);
  const rn = p.count, all = new Float32Array((rn + cap.length / 3) * 3);
  all.set(p.array.slice(0, rn * 3)); all.set(cap, rn * 3);
  const rock = new THREE.BufferGeometry();
  rock.setAttribute('position', new THREE.BufferAttribute(all, 3));
  const P = rock.attributes.position, n3 = P.count;
  const c = new Float32Array(n3 * 3), h = new Float32Array(n3), a = new THREE.Vector3(), b = new THREE.Vector3(), e = new THREE.Vector3();
  for (let i = 0; i < n3; i += 3) {
    a.fromBufferAttribute(P, i); b.fromBufferAttribute(P, i + 1); e.fromBufferAttribute(P, i + 2);
    const n = b.clone().sub(a).cross(e.clone().sub(a)).normalize();
    const t = hash2(i + k, k * 3);
    const col = i >= rn ? (n.y > 0.35 ? SNOWCAP : CAP_SHADE) : [0.5 + t * 0.08, 0.46 + t * 0.06, 0.41 + t * 0.05];   // grey rock under its cap
    for (let j = 0; j < 3; j++) { c.set(col, (i + j) * 3); h[i + j] = P.getY(i + j); }
  }
  rock.setAttribute('color', new THREE.BufferAttribute(c, 3));
  rock.setAttribute('aH', new THREE.BufferAttribute(h, 1));
  return rock;
}
const CAP_SHADE = [0.74, 0.8, 0.92];
// A snow cap for a rock-like geometry (non-indexed, y up, foot at y = 0): fitted to the part of the shape above
// 70% of its height, its underside flat there so it overhangs the shoulders. Returns triangle positions.
function snowCap(geo, shape, k) {
  const p = geo.attributes.position;
  let top = 0;
  for (let i = 0; i < p.count; i++) top = Math.max(top, p.getY(i));
  const cut = top * (shape === 2 ? 0.78 : 0.68);
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > cut) {
    x0 = Math.min(x0, p.getX(i)); x1 = Math.max(x1, p.getX(i)); z0 = Math.min(z0, p.getZ(i)); z1 = Math.max(z1, p.getZ(i));
  }
  const over = [1.14, 1.1, 1.26][shape], rx = (x1 - x0) / 2 * over, rz = (z1 - z0) / 2 * over, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const th = (top - cut) * [1.35, 1.15, 1.15][shape] + 0.06;
  const g = new THREE.IcosahedronGeometry(1, 1), q = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < q.count; i++) {
    v.fromBufferAttribute(q, i);
    const lump = 0.94 + hash2(Math.round(v.x * 40) + k * 71, Math.round(v.y * 40) + Math.round(v.z * 40) * 5) * 0.12;
    let y = v.y >= 0 ? v.y * lump : v.y * 0.12;                    // rounded top, a thin soft lip underneath
    let x = v.x * lump, z = v.z * lump;
    if (shape === 1) { y *= 1 + 0.25 * x; x += 0.12 * (1 - y); }     // slumped: thicker and drooping toward +x
    if (shape === 2 && v.y < 0.2) y -= 0.35 * Math.max(0, Math.hypot(x, z) - 0.7);  // the wide lip bends down over the edge
    q.setXYZ(i, cx + x * rx, cut + y * th, cz + z * rz);
  }
  return q.array;
}
const rockMeshes = [];
for (let k = 0; k < ROCK_VARIANTS; k++) {
  const m = new THREE.InstancedMesh(rockGeo(k), modelMat, ROCK_MAX);
  m.count = 0; m.frustumCulled = false;
  scene.add(m);
  rockMeshes.push(m);
}
const rockM = new THREE.Matrix4(), rockQ = new THREE.Quaternion(), rockS = new THREE.Vector3(), rockP = new THREE.Vector3();
export function fillRocks(pagesInRange) {
  for (const m of rockMeshes) m.count = 0;
  for (const pg of pagesInRange) {
    for (const r of pg.rocks) {
      const m = rockMeshes[r.v];
      if (m.count >= ROCK_MAX) continue;
      rockQ.setFromAxisAngle(UP_Y, r.rot);
      rockM.compose(rockP.set(r.x, r.y, r.z), rockQ, rockS.set(r.s, r.s * 0.9, r.s));
      m.setMatrixAt(m.count++, rockM);
    }
  }
  for (const m of rockMeshes) m.instanceMatrix.needsUpdate = true;
}

// ---------- Deadfall (2027-01-02): fallen and leaning logs in the aspen groves, a thick cap of snow along the top ----------
// 3D, since a flat sprite log would swing round with the camera. One unit long along +x, radius 0.042, butt at x = 0;
// scaled by the log's length. Three kinds (Jack: at least 3 variants of each environment asset): whole and snapped in two,
// each in pale aspen with black scars or weathered grey dead conifer, and a fallen spruce, red-brown and still branchy,
// in the conifer stands. Mesh = shape * 2 + bark (the spruce ignores bark).
export const LOG_SHAPES = 3, LOG_VARIANTS = LOG_SHAPES * 2, LOG_MAX = 1200;
const LOG_BARK = [[0.74, 0.72, 0.65], [0.5, 0.45, 0.4], [0.4, 0.28, 0.2]], LOG_SCAR = [[0.24, 0.22, 0.21], [0.3, 0.27, 0.25], [0.24, 0.17, 0.13]];
const STUB = [[0.46, 0.42, 0.37], [0.46, 0.42, 0.37], [0.3, 0.22, 0.17]];
const END_GRAIN = [0.7, 0.56, 0.38];
function logGeo(shape, bark) {
  if (shape === 2) bark = 2;
  const R = 0.042, k = shape * 7 + bark * 3, bow = (x) => Math.sin(Math.PI * x) * R * (0.15 + 0.2 * hash2(k, 11));
  const parts = [];                     // [geometry, what]
  // a trunk piece from x0 to x1, lumpy rings; a broken end is splintered (its cap pulled out into points)
  const piece = (x0, x1, break0, break1) => {
    const L = x1 - x0, g = new THREE.CylinderGeometry(R * (1 - 0.28 * x1), R * (1 - 0.28 * x0), L, 9, Math.max(2, Math.round(L * 16)))
      .rotateZ(-Math.PI / 2).translate(x0 + L / 2, 0, 0), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i);
      const ring = Math.round(x * 16), lump = 0.92 + hash2(ring + k * 13, 5) * 0.16, y = p.getY(i), z = p.getZ(i);
      const end = Math.abs(x - x1) < 1e-4 ? break1 : Math.abs(x - x0) < 1e-4 ? break0 : 0;
      if (end) x += end * R * (0.3 + 1.6 * hash2(Math.round(y * 900) + k, Math.round(z * 900)));
      p.setXYZ(i, x, y * lump + bow(x), z * lump + Math.sin(Math.PI * x * 2) * R * 0.3 * (hash2(k, 12) - 0.5));
    }
    parts.push([g, 'trunk']);
  };
  if (shape === 1) { piece(0, 0.5, 0, 1); piece(0.6, 1, -1, 0); }
  else piece(0, 1, 0, 0);
  // broken branch stubs, pointing every way but down; the spruce keeps many more, and longer, toward its top
  const stubs = shape === 2 ? 16 : 6;
  for (let s = 0; s < stubs; s++) {
    const at = 0.15 + hash2(k * 31 + s, 7) * 0.8, a = (hash2(k * 17 + s, 3) - 0.5) * 3.2, len = R * (1.5 + hash2(k, s + 9) * 2.5) * (shape === 2 ? 0.8 + at * 1.6 : 1);
    if (shape === 1 && at > 0.45 && at < 0.68) continue;
    parts.push([new THREE.CylinderGeometry(R * 0.1, R * 0.22, len, 5).translate(0, len / 2 + R * 0.5, 0).rotateZ(-0.4).rotateX(a).translate(at, bow(at), 0), 'stub']);
  }
  const geos = parts.map(([g]) => g.index ? g.toNonIndexed() : g), n = geos.reduce((t, g) => t + g.attributes.position.count, 0);
  const pos = new Float32Array(n * 3), what = [];
  let o = 0;
  geos.forEach((g, q) => { pos.set(g.attributes.position.array, o); o += g.attributes.position.array.length; for (let i = 0; i < g.attributes.position.count; i++) what.push(parts[q][1]); });
  // the snow cap: lift the top of the trunk into a rounded pad, thinner toward the ends
  for (let i = 0; i < n; i++) {
    if (what[i] !== 'trunk') continue;
    const x = pos[i * 3], y = pos[i * 3 + 1] - bow(x);
    if (y > R * 0.15) pos[i * 3 + 1] = bow(x) + R * 0.15 + (y - R * 0.15) * (1.3 + 0.6 * Math.sin(Math.PI * Math.min(1, Math.max(0, x) * 1.15)));
  }
  // the far half of a snapped log kicked sideways and sunk a little where it landed
  if (shape === 1) for (let i = 0; i < n; i++) {
    const x = pos[i * 3] - 0.56, z = pos[i * 3 + 2];
    if (x < 0) continue;
    pos[i * 3] = 0.56 + x * Math.cos(0.32) - z * Math.sin(0.32); pos[i * 3 + 2] = x * Math.sin(0.32) + z * Math.cos(0.32); pos[i * 3 + 1] -= R * 0.35;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const c = new Float32Array(n * 3), h = new Float32Array(n), a = new THREE.Vector3(), b = new THREE.Vector3(), e = new THREE.Vector3();
  for (let i = 0; i < n; i += 3) {
    a.fromBufferAttribute(g.attributes.position, i); b.fromBufferAttribute(g.attributes.position, i + 1); e.fromBufferAttribute(g.attributes.position, i + 2);
    const nn = b.clone().sub(a).cross(e.clone().sub(a)).normalize(), t = hash2(Math.floor(i / 6) + k * 101, k * 7 + 3), w = what[i];
    let col = w === 'stub' ? STUB[bark] : Math.abs(nn.x) > 0.6 ? END_GRAIN : t < 0.13 ? LOG_SCAR[bark] : LOG_BARK[bark].map((v) => v * (0.9 + t * 0.12));
    if (nn.y > 0.55 && w === 'trunk') col = SNOWCAP;
    for (let j = 0; j < 3; j++) { c.set(col, (i + j) * 3); h[i + j] = pos[(i + j) * 3 + 1]; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.setAttribute('aH', new THREE.BufferAttribute(h, 1));
  return g;
}
const logMeshes = [];
for (let k = 0; k < LOG_VARIANTS; k++) {
  const m = new THREE.InstancedMesh(logGeo(k >> 1, k & 1), modelMat, LOG_MAX);
  m.count = 0; m.frustumCulled = false;
  scene.add(m);
  logMeshes.push(m);
}
const logE = new THREE.Euler(0, 0, 0, 'YZX');
export function fillLogs(pagesInRange) {
  for (const m of logMeshes) m.count = 0;
  for (const pg of pagesInRange) {
    for (const l of pg.logs) {
      const m = logMeshes[l.v];
      if (m.count >= LOG_MAX) continue;
      rockQ.setFromEuler(logE.set(0, l.yaw, l.pitch));
      rockM.compose(rockP.set(l.x, l.y, l.z), rockQ, rockS.set(l.len, l.len * l.fat, l.len * l.fat));
      m.setMatrixAt(m.count++, rockM);
    }
  }
  for (const m of logMeshes) m.instanceMatrix.needsUpdate = true;
}

// Chairlift terminal, from Jack's trip photos: a long closed pod on raked pylons, the turnaround ring sticking out of its
// back, a deck and a black operator hut. Frame: wheel at x = z = 0, ground y = 0, line toward -z.
const TCOL = { STEEL, DARK, UNDER: [0.1, 0.13, 0.22], SOFFIT: [0.36, 0.32, 0.27] };
// paint by lift: skirt, metal (roof, pylons). Dark grey everywhere but High Alpine.
const POD_DARK = { skirt: [0.25, 0.26, 0.3], metal: [0.24, 0.25, 0.29] };
const POD_PAINT = { 'High Alpine': { skirt: [0.35, 0.47, 0.54], metal: [0.5, 0.54, 0.58] } };
// pod outline from belly to ridge: [m in from the full half width, m above the belly]; the strips between the points are
// belly flare, skirt, glass, glass, metal roof
const POD = [[1.1, 0], [0.1, 0.45], [0, 1.6], [0.6, 2.7], [1.7, 3.5], [3.1, 3.9]];
export const POD_BACK = 0.7;                                 // m the pod reaches behind the wheel
export const POD_BELLY = 0.2;                                // m from the cable up to the pod's belly: cable, grips and ring run under it
export const podPylons = (L) => L > 12 ? [[-0.4, -2.6], [-L + 4.2, -L + 4.6]] : [[-0.4, -2.2], [-L + 2.2, -L + 2.4]];   // z at the foot, z at the belly
// boxes and quads with only the faces that can be seen: skip names faces by axis, + before - (X x Y y Z z)
function box(w, h, d, skip = '') {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(), keep = [...'XxYyZz'].flatMap((f, i) => skip.includes(f) ? [] : [i]);
  const src = g.attributes.position.array, out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(keep.flatMap((i) => [...src.subarray(i * 18, i * 18 + 18)]), 3));
  return out;
}
// corners in order round the face, seen from outside; uv in tiles
function quadPart(q, uv, col, tile = -1) {
  const g = new THREE.BufferGeometry(), i6 = [0, 1, 2, 0, 2, 3];
  g.setAttribute('position', new THREE.Float32BufferAttribute(i6.flatMap((i) => q[i]), 3));
  const p = part(g, col);
  if (tile >= 0) p.attributes.aT.array.set(i6.flatMap((i) => [uv[i][0], uv[i][1], tile + 1]));
  return p;
}
// Station shell: one outline at both ends, leaning in toward the ridge from height `from` up. O: the outline (see POD);
// look: [color, tile, m a tile, v0, v1] for each strip; recess: the line end above strip `from` set back under the roof.
function shell(O, look, { hw, L, y0, back, leanB = 1.5, leanF = 2.4, from = 1, recess = 0, belly, cap }) {
  const out = [], r = O.length - 1, lean = (k) => Math.max(0, O[k][1] - O[from][1]) / (O[r][1] - O[from][1]);
  const x = (k) => hw - O[k][0], y = (k) => y0 + O[k][1], zb = (k) => back - leanB * lean(k), zf = (k) => -L + leanF * lean(k);
  const P = (sx, j, z) => [sx * x(j), y(j), z(j)];
  for (let k = 0; k < r; k++) {
    const [col, tile = -1, pane = 4, v0 = 0, v1 = 0.999] = look[k];
    const face = (a, b, c, d, u) => out.push(quadPart([a, b, c, d], [[u(a), v0], [u(b), v0], [u(c), v1], [u(d), v1]], col, tile));
    const along = (p) => (p[2] + L) / pane, across = (p) => p[0] / pane + 0.5;
    face(P(1, k, zb), P(1, k, zf), P(1, k + 1, zf), P(1, k + 1, zb), along);
    face(P(-1, k, zf), P(-1, k, zb), P(-1, k + 1, zb), P(-1, k + 1, zf), along);
    if (recess && k >= from) {
      // the roof's underside over the recess; the end walls are the caller's
      const zi = (j) => zf(j) + recess;
      for (const sx of [1, -1]) {
        const q = [P(sx, k, zf), P(sx, k, zi), P(sx, k + 1, zi), P(sx, k + 1, zf)];
        out.push(quadPart(sx > 0 ? q : q.reverse(), null, belly));
      }
      continue;
    }
    face(P(-1, k, zb), P(1, k, zb), P(1, k + 1, zb), P(-1, k + 1, zb), across);
    face(P(1, k, zf), P(-1, k, zf), P(-1, k + 1, zf), P(1, k + 1, zf), across);
  }
  out.push(quadPart([[-x(r), y(r), zb(r)], [x(r), y(r), zb(r)], [x(r), y(r), zf(r)], [-x(r), y(r), zf(r)]], null, cap));
  out.push(quadPart([[-x(0), y0, zf(0)], [x(0), y0, zf(0)], [x(0), y0, zb(0)], [-x(0), y0, zb(0)]], null, belly));
  return out;
}
const ONE = [1, 1, 1], PANES = [[ONE, 17, 2.4, 0, 0.498], [ONE, 17, 2.4, 0.5, 0.998]];   // 17: TILES.podGlass, two strips to a pane
const pod = (hw, L, y0, paint) => shell(POD, [[paint.metal], [paint.skirt, TILES.podSkirt], ...PANES, [paint.metal]],
  { hw, L, y0, back: POD_BACK, from: 2, belly: TCOL.SOFFIT, cap: paint.metal });
// the track the grips run on, hung under the belly: two straights and the half ring round the back, with two spokes
function podTrack(arm, L, y0) {
  const out = [], h = POD_BELLY + 0.12, n = 9, w = 0.17;
  for (const s of [1, -1]) out.push(part(box(w * 2, h, L - 0.6, 'YZ').translate(s * arm, y0 - h / 2, -(L - 0.6) / 2), TCOL.STEEL));
  const p = (i, r, y) => { const a = (i / n) * Math.PI; return [r * Math.cos(a), y, r * Math.sin(a)]; }, a = arm - w, b = arm + w, y1 = y0 - h;
  for (let i = 0; i < n; i++) {
    const q = (...c) => out.push(quadPart(c, null, TCOL.STEEL));
    q(p(i + 1, b, y1), p(i, b, y1), p(i, b, y0), p(i + 1, b, y0));
    q(p(i, a, y1), p(i + 1, a, y1), p(i + 1, a, y0), p(i, a, y0));
    q(p(i, b, y0), p(i, a, y0), p(i + 1, a, y0), p(i + 1, b, y0));
    q(p(i, a, y1), p(i, b, y1), p(i + 1, b, y1), p(i + 1, a, y1));
  }
  for (const t of [0.34, 0.66]) { const [x, , z] = p(n * t, arm, 0); out.push(part(box(0.16, 0.14, z, 'Zz').translate(x, y0 - 0.16, z / 2), TCOL.STEEL)); }
  return out;
}
// raked pylon from its concrete foot into the belly: [half width, half depth], feet on the ground at y = foot
function pylon(z0, z1, hw, hl, foot, belly, col) {
  const y0 = foot, h = belly + 0.05 - y0, g = box(hw * 2, h, hl * 2, 'Yy').translate(0, h / 2, 0), p = g.attributes.position;
  for (let k = 0; k < p.count; k++) p.setZ(k, p.getZ(k) + z0 + (z1 - z0) * p.getY(k) / h);
  return [part(g.translate(0, y0, 0), col), part(box(hw * 2 + 0.9, 1.2, hl * 2 + 0.9, 'y').translate(0, foot - 0.35, z0), [1, 1, 1], null, TILES.concrete)];
}
// gable roof: width across, length along z, ridge height
function gable(w, l, h) {
  const a = [-w / 2, 0], b = [w / 2, 0], c = [0, h], pos = [];
  const v = (p, z) => [p[0], p[1], z];
  const quad = (p, q, r, s) => pos.push(...p, ...q, ...r, ...p, ...r, ...s);
  quad(v(a, l / 2), v(c, l / 2), v(c, -l / 2), v(a, -l / 2));
  quad(v(b, -l / 2), v(c, -l / 2), v(c, l / 2), v(b, l / 2));
  pos.push(...v(a, l / 2), ...v(b, l / 2), ...v(c, l / 2), ...v(b, -l / 2), ...v(a, -l / 2), ...v(c, -l / 2));
  quad(v(a, -l / 2), v(b, -l / 2), v(b, l / 2), v(a, l / 2));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}
// Station apron: a grid over the deck and apron with stationH heights, outer ring tucked under the ground.
export function apron(sd, base) {
  const step = 2.0, pos = [], A = sd.A;
  const us = [], vs = [];
  for (let u = sd.u0 - A; u < sd.u1 + A + step; u += step) us.push(Math.min(u, sd.u1 + A));
  for (let v = sd.v0 - A; v < sd.v1 + A + step; v += step) vs.push(Math.min(v, sd.v1 + A));
  const at = (u, v) => {
    const x = sd.x + sd.c * u + sd.s * v, z = sd.z - sd.s * u + sd.c * v, d = deckDist(sd, x, z);
    const y = d >= A ? sampleBase(x, z, stB).h - 0.4 : stationH(sd, x, z) + 0.03;
    return [u, y - base, v, d];
  };
  const grid = vs.map((v) => us.map((u) => at(u, v)));
  for (let b = 0; b < vs.length - 1; b++) for (let a = 0; a < us.length - 1; a++) {
    const p = grid[b][a], q = grid[b][a + 1], r = grid[b + 1][a + 1], t = grid[b + 1][a];
    if (p[3] === 0 && q[3] === 0 && r[3] === 0 && t[3] === 0) continue;      // under the deck
    if (p[3] >= A && q[3] >= A && r[3] >= A && t[3] >= A) continue;          // past the apron
    pos.push(...p.slice(0, 3), ...r.slice(0, 3), ...q.slice(0, 3), ...p.slice(0, 3), ...t.slice(0, 3), ...r.slice(0, 3));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.applyMatrix4(placeM(sd.x, base, sd.z, sd.yaw));
  return g;
}
// deck footprint in the station frame: [u0, u1] across, [v0, v1] along; side: which side the hut is on (+1 = +x)
export const deckRect = (arm, side = 1) => side > 0 ? [-(arm + 2.0), arm + 5.0, -7.5, 1.5] : [-(arm + 5.0), arm + 2.0, -7.5, 1.5];
// L: m the pod reaches up the line; feet: ground height under each pylon, from the base
export function chairTerminal(H, arm, foot, side, L, feet, name) {
  const P = [], add = (g, c, tile = -1) => P.push(part(g, c, null, tile)), W = [1, 1, 1];
  const paint = POD_PAINT[name] || POD_DARK, belly = H + POD_BELLY;
  P.push(...pod(arm + 1.7, L, belly, paint), ...podTrack(arm, L, belly));
  podPylons(L).forEach(([z0, z1], i) => P.push(...pylon(z0, z1, i ? 0.45 : 0.6, i ? 0.45 : 0.75, feet[i], belly, paint.metal)));
  // deck, flush with the snow, on its footing
  const [xl, xr, d0, d1] = deckRect(arm, side), xm = (xl + xr) / 2, zm = (d0 + d1) / 2;
  add(box(xr - xl, 0.5, d1 - d0, 'y').translate(xm, 0.25, zm), W, TILES.deck);
  add(box(xr - xl - 0.2, foot, d1 - d0 - 0.2, 'Yy').translate(xm, -foot / 2, zm), W, TILES.concrete);
  // operator hut: black boards, windows on the two sides along the line, doors at the ends, a flat snowy roof
  const hx = side * (arm + 3.4), hz = -3.8, hb = 0.5, out = side > 0 ? 'x' : 'X';
  add(box(3.0, 2.6, 3.0, 'Yy').translate(hx, hb + 1.3, hz), W, TILES.boards);
  add(box(3.06, 0.9, 2.2, 'YyZz').translate(hx, hb + 1.7, hz), W, TILES.podGlass);
  add(box(1.0, 2.0, 3.06, 'XxYy').translate(hx - side * 0.6, hb + 1.0, hz), TCOL.DARK);
  add(box(3.4, 0.16, 3.4, 'Y').translate(hx, hb + 2.68, hz), POD_DARK.metal);
  add(box(3.4, 0.2, 3.4, 'y').translate(hx, hb + 2.86, hz), W, TILES.roofSnow);
  add(box(0.16, 5.0, 0.16, 'Yy' + out).translate(hx + side * 1.58, hb + 1.9, hz - 1.3), TCOL.DARK);   // lamp post on the hut's outer wall
  return P;
}

// Gondola terminal, from Jack's Elk Camp photos: a long barrel-roofed shell on round columns, open below, with the glass at
// the line end set back behind a railed balcony. Same frame as the chairlift; floor top at y = 0.5.
export const gondolaDeck = (arm) => [-(arm + 4.0), arm + 4.0, -20.0, 5.0];
export const W = [1, 1, 1];
export const GPOD_L = { 'Sky Cab': 12 }, GPOD_LEN = 17;    // m the shell reaches up the line; the Sky Cab is the short village gondola
export const gondolaColumns = (L) => L > 14 ? [-0.6, -L / 2, -L + 2.4] : [-0.6, -L + 2.4];   // z of each column
const GREY = [0.44, 0.47, 0.51];
// belly flare, pale lip, dark ribbed skirt, then the barrel roof
const GPOD = [[0.9, 0], [0, 0.3], [0, 0.75], [0.15, 2.3], [0.9, 3.5], [2.3, 4.4], [4.1, 4.85]];
// the strip of a station's side that carries the lift's name (liftnames.js); H: m from the base up to the cable
export const nameStrip = (gondola, H, arm) => {
  const [O, k, hw] = gondola ? [GPOD, 2, arm + 2.6] : [POD, 1, arm + 1.7], y = H + POD_BELLY;
  return { hw: hw - O[k][0], in1: O[k + 1][0] - O[k][0], y0: y + O[k][1], y1: y + O[k + 1][1] };
};
export function gondolaTerminal(H, arm, foot, L) {
  const P = [], add = (g, c, tile = -1) => P.push(part(g, c, null, tile));
  const [xl, xr, d0, d1] = gondolaDeck(arm), zm = (d0 + d1) / 2, hw = arm + 2.6, belly = H + POD_BELLY, rec = 1.8;
  // floor and footing
  add(box(xr - xl, 0.5, d1 - d0, 'y').translate(0, 0.25, zm), W, TILES.concrete);
  add(box(xr - xl - 0.2, foot, d1 - d0 - 0.2, 'Yy').translate(0, -foot / 2, zm), W, TILES.concrete);
  const roof = [[1.05, 1.05, 1.1], TILES.metalRoof, 4, 0.02, 0.45];
  P.push(...shell(GPOD, [[GREY], [GREY], [[0.75, 0.75, 0.8], TILES.metalRoof], roof, roof, roof],
    { hw, L, y0: belly, back: 1.2, leanB: 0, leanF: 0, from: 2, recess: rec, belly: [0.36, 0.38, 0.42], cap: [0.29, 0.3, 0.33] }), ...podTrack(arm, L, belly));
  // glass end walls under the arch, and a pale rim round the line end
  const x = (k) => hw - GPOD[k][0], y = (k) => belly + GPOD[k][1], r = GPOD.length - 1, zi = -L + rec;
  for (let k = 2; k < r; k++) {
    const U = (v) => v / 2.4 + 0.5, v = (k - 2) / (r - 2), dv = 0.999 / (r - 2), pane = [W, TILES.podGlass];
    P.push(quadPart([[-x(k), y(k), 1.2], [x(k), y(k), 1.2], [x(k + 1), y(k + 1), 1.2], [-x(k + 1), y(k + 1), 1.2]], [[U(-x(k)), v], [U(x(k)), v], [U(x(k + 1)), v + dv], [U(-x(k + 1)), v + dv]], ...pane));
    P.push(quadPart([[x(k), y(k), zi], [-x(k), y(k), zi], [-x(k + 1), y(k + 1), zi], [x(k + 1), y(k + 1), zi]], [[U(x(k)), v], [U(-x(k)), v], [U(-x(k + 1)), v + dv], [U(x(k + 1)), v + dv]], ...pane));
    for (const s of [1, -1]) {
      const q = [[s * x(k), y(k), -L], [s * (x(k) - 0.3), y(k), -L], [s * (x(k + 1) - 0.3), y(k + 1) - 0.25, -L], [s * x(k + 1), y(k + 1), -L]];
      P.push(quadPart(s > 0 ? q : q.reverse(), null, GREY));
    }
  }
  P.push(quadPart([[x(r), y(r) - 0.25, -L], [-x(r), y(r) - 0.25, -L], [-x(r), y(r), -L], [x(r), y(r), -L]], null, GREY));
  P.push(quadPart([[x(r), y(r), zi], [-x(r), y(r), zi], [-x(r), y(r), -L], [x(r), y(r), -L]], null, [0.36, 0.38, 0.42]));   // flat of the arch, from below
  // balcony: the recess floor carried out past the end, with a rail
  const bw = (arm - 0.5) * 2, by = belly + 0.75, bz = -L - 1.8, deep = zi - bz;
  P.push(quadPart([[-x(2), by, zi], [x(2), by, zi], [x(2), by, -L], [-x(2), by, -L]], null, GREY));
  add(box(bw, 0.3, 1.8, 'Z').translate(0, by - 0.15, -L - 0.9), GREY);
  for (const h of [0.55, 1.05]) {
    add(box(bw, 0.07, 0.07, 'Xx').translate(0, by + h, bz + 0.06), TCOL.STEEL);
    for (const s of [1, -1]) add(box(0.07, 0.07, 1.8, 'Zz').translate(s * (bw / 2 - 0.04), by + h, -L - 0.9), TCOL.STEEL);
  }
  for (let k = 0; k <= 4; k++) add(box(0.07, 1.05, 0.07, 'Yy').translate((bw - 0.08) * (k / 4 - 0.5), by + 0.52, bz + 0.06), TCOL.STEEL);
  // round columns with tapered heads between the two tracks
  for (const z of gondolaColumns(L)) {
    const hh = 0.7, g = box((arm - 0.3) * 2, hh, 1.1, 'Y'), q = g.attributes.position;
    for (let k = 0; k < q.count; k++) if (q.getY(k) < 0) q.setX(k, q.getX(k) * 0.36);
    add(g.translate(0, belly - hh / 2, z), GREY);
    add(new THREE.CylinderGeometry(0.62, 0.62, belly - hh - 0.5, 10, 1, true).translate(0, 0.5 + (belly - hh - 0.5) / 2, z), GREY);
  }
  add(box(0.16, 4.4, 0.16, 'Yy').translate(arm + 3.8, 2.7, -19.6), TCOL.DARK);   // lamp post
  return P;
}
// Elk Camp Gondola top: the terminal between two flat-roofed buildings, laid out from the satellite outline in the
// terminal's frame (x across, east positive; z along the line, north negative; floor at y 0.5, the terminal's deck).
// The ground is the real bench from the laser scan (ELK_CAMP_PAD in world.js): level round the terminal, about 5 m
// lower behind the buildings to the north and east, so both stand on a concrete lower storey there.
const ELK = { stone: [1.05, 1.05, 1.05], cedar: [1.12, 1.0, 0.92], tan: [1.5, 1.6, 1.45], conc: [0.95, 0.95, 0.95], black: [0.13, 0.13, 0.15],
  glass: [0.85, 0.95, 1.1], rail: [0.1, 0.1, 0.11] };
const ELK_F = 0.5, ELK_DEEP = -7.5;                            // floor; how far the bases run down into the slope
const ELK_B = { x: 27.05, z: 2.75, yaw: 17.17 * Math.PI / 180, hw: 7, hl: 22, top: 8.6 };   // the restaurant's main hall: centre, turn, half size
const ELK_WEST = [-24.5, -12.5, -27, 4, 8.3];                  // west building: x0, x1, z0, z1, wall top
function elkSign() {
  const cv = document.createElement('canvas');
  cv.width = 64; cv.height = 128;
  const g = cv.getContext('2d');
  g.fillStyle = '#1c1f1a'; g.fillRect(0, 0, 64, 128);
  g.strokeStyle = '#b9a56a'; g.lineWidth = 2; g.strokeRect(3, 3, 58, 122);
  g.fillStyle = '#5d7440'; g.fillRect(6, 6, 52, 70);
  // the elk: body, neck and head, legs, antlers
  g.fillStyle = '#b5532a';
  g.fillRect(18, 44, 26, 12); g.fillRect(36, 30, 7, 18); g.fillRect(36, 26, 13, 7);
  for (const x of [19, 25, 36, 41]) g.fillRect(x, 54, 3, 18);
  g.strokeStyle = '#1c1f1a'; g.lineWidth = 2; g.beginPath();
  for (const sx of [-1, 1]) { g.moveTo(40, 27); g.lineTo(40 + sx * 9, 12); g.moveTo(40 + sx * 4, 20); g.lineTo(40 + sx * 11, 19); g.moveTo(40 + sx * 7, 15); g.lineTo(40 + sx * 13, 11); }
  g.stroke();
  g.fillStyle = '#e9e2c8'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 22px sans-serif';
  g.fillText('ELK', 32, 92); g.font = 'bold 15px sans-serif'; g.fillText('CAMP', 32, 112);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// The restaurant, east of the terminal: the service end Jack photographed from the north (tan wood boxes over a
// board-formed concrete storey, the ELK CAMP sign, the concrete chimney), a low tan wing beside the terminal with
// the three posters, and the main hall turned 17 degrees (cedar ground floor, black upper floor, deep flat roof
// over a terrace at its south end), with the stone stair tower on its east side.
function elkCampRestaurant() {
  const P = [], add = (g, c, tile = -1) => P.push(part(g, c, null, tile)), F = ELK_F, D = ELK_DEEP;
  const roof = (w, l, x, y, z) => add(BOX(w, 0.35, l, x, y, z), W, TILES.roofSnow);
  // sign box at the north end, over the lower storey's black doors, with the retaining wall that holds the terminal's snow
  add(BOX(5.6, F - D, 6.2, 11, D, -19.3), ELK.conc, TILES.concrete);
  add(BOX(6, 5, 7, 11, F, -19.5), ELK.tan, TILES.siding);
  roof(6, 7, 11, F + 5, -19.5);
  add(BOX(3.2, 3.0, 0.12, 12, F - 3.7, -22.4 - 0.06), ELK.black, TILES.darkPanel);
  add(BOX(0.5, 4.2, 9, 8.25, F - 4.0, -27.5), ELK.conc, TILES.concrete);
  // recess with the chimney between the sign box and the hall
  add(BOX(3.4, F + 4.4 - D, 4, 15.6, D, -17.4), ELK.conc, TILES.concrete);
  add(BOX(1.9, 4.6, 1.9, 15.6, F + 4.4, -17.6), ELK.conc, TILES.concrete);
  add(BOX(2.2, 0.3, 2.2, 15.6, F + 9.0, -17.6), W, TILES.roofSnow);
  // low wing along the terminal: tan wood, small windows, a door to the patio at its south end
  add(BOX(6, 4, 26, 11, F, -3), ELK.tan, TILES.siding);
  add(BOX(6.2, 0.5, 26.2, 11, F - 0.5, -3), ELK.black);
  roof(6, 26, 11, F + 4, -3);
  for (const z of [-12, -7]) add(BOX(0.12, 0.7, 1.2, 8 - 0.06, F + 2.3, z), ELK.glass, TILES.window);
  add(BOX(2.4, 2.5, 0.12, 11, F, 10 + 0.06), ELK.glass, TILES.window);
  // entrance link between the wing and the hall: glass doors facing the patio
  add(BOX(9, 3.6, 22, 18.5, F, -3.5), ELK.cedar, TILES.cedar);
  add(BOX(9, 0.45, 22, 18.5, F + 3.6, -3.5), ELK.black, TILES.darkPanel);
  roof(9, 22, 18.5, F + 4.05, -3.5);
  add(BOX(5.5, 2.8, 0.12, 17.6, F, 7.5 + 0.06), ELK.glass, TILES.window);
  // the three après posters on the wing's wall that faces the terminal
  [TILES.posterA, TILES.posterB, TILES.posterC].forEach((t, k) => {
    const pg = new THREE.PlaneGeometry(1.0, 1.52).rotateY(-Math.PI / 2).translate(8 - 0.03, F + 1.6, 6.5 - k * 1.4);
    P.push(partUV(pg, W, t, 11 / 64, 53 / 64, 0, 1));
  });
  // service block and stone stair tower (glass at its north-east corner) on the hall's east side
  add(BOX(5.5, F - D, 5.5, 33.7, D, -7.7), ELK.conc, TILES.concrete);
  add(BOX(5.7, 4, 5.7, 33.7, F, -7.7), ELK.tan, TILES.siding);
  roof(5.7, 5.7, 33.7, F + 4, -7.7);
  add(BOX(5.5, F + 0.8 - D, 5, 39.25, D, -2), ELK.stone, TILES.stone);
  add(BOX(2.9, 3.4, 5, 37.95, F + 0.8, -2), ELK.stone, TILES.stone);
  add(BOX(2.6, 3.4, 2.4, 40.7, F + 0.8, -0.7), ELK.stone, TILES.stone);
  add(BOX(2.5, 3.3, 2.5, 40.7, F + 0.8, -3.2), ELK.glass, TILES.window);
  add(BOX(5.9, 0.25, 5.4, 39.25, F + 4.2, -2), ELK.black);
  roof(5.7, 5.2, 39.25, F + 4.45, -2);
  // main hall, in its own frame (x across, z along; north end at -hl)
  const B = ELK_B, MB = new THREE.Matrix4().makeRotationY(B.yaw).setPosition(B.x, 0, B.z), Q = [], addB = (g, c, tile = -1) => Q.push(part(g, c, null, tile));
  const w = B.hw * 2 - 2, zs = -12, z1 = B.hl - 4.5, f1 = F + 3.6, f2 = f1 + 3.6;    // walls inset 1 m under the roof; service end north of zs; terrace south of z1
  addB(BOX(w, F - D, z1 + B.hl, 0, D, (z1 - B.hl) / 2), ELK.conc, TILES.concrete);
  // service end: tan over the concrete, lower flat roof
  addB(BOX(w + 0.4, 5, B.hl + zs + 0.2, 0, F, (zs - B.hl) / 2 - 0.1), ELK.tan, TILES.siding);
  addB(BOX(w + 0.4, 0.35, B.hl + zs + 0.2, 0, F + 5, (zs - B.hl) / 2 - 0.1), W, TILES.roofSnow);
  // dining hall: cedar ground floor with glass to the patio, the terrace and the valley side; black upper floor with glass bands
  const hl = z1 - zs, hz = (z1 + zs) / 2;
  addB(BOX(w, f1 - F, hl, 0, F, hz), ELK.cedar, TILES.cedar);
  addB(BOX(w + 0.3, f2 - f1, hl + 0.3, 0, f1, hz), ELK.black, TILES.darkPanel);
  for (const sx of [-1, 1]) {
    addB(BOX(0.12, 2.6, hl - 12, sx * (w / 2 + 0.06), F + 0.2, hz + 5), ELK.glass, TILES.curtain);
    addB(BOX(0.12, 2.2, hl - 3, sx * (w / 2 + 0.21), f1 + 0.7, hz), ELK.glass, TILES.curtain);
  }
  addB(BOX(w - 1.5, 2.8, 0.12, 0, F, z1 + 0.06), ELK.glass, TILES.curtain);
  addB(BOX(w - 1.5, 2.2, 0.12, 0, f1 + 0.7, z1 + 0.21), ELK.glass, TILES.curtain);
  addB(BOX(w - 2, 2.2, 0.12, 0, f1 + 0.7, zs - 0.21), ELK.glass, TILES.curtain);
  // deep flat roof: cedar soffit, black fascia, snow
  const rl = B.hl - zs + 1, rz = (B.hl + zs - 1) / 2;
  addB(BOX(B.hw * 2, 0.12, rl, 0, f2, rz), ELK.cedar, TILES.cedar);
  addB(BOX(B.hw * 2, 0.45, rl, 0, f2 + 0.12, rz), ELK.black, TILES.darkPanel);
  addB(BOX(B.hw * 2 - 0.3, 0.35, rl - 0.3, 0, f2 + 0.57, rz), W, TILES.roofSnow);
  // terrace under the roof's south end and the patio along the west side: stone walls, boards, black rail on the open edges
  const tz = (z1 + B.hl) / 2, tl = B.hl - z1, px0 = -B.hw - 9, pz0 = 5;
  addB(BOX(B.hw * 2, F - 0.1 - D, tl, 0, D, tz), ELK.stone, TILES.stone);
  addB(BOX(B.hw * 2, 0.1, tl, 0, F - 0.1, tz), W, TILES.deck);
  addB(BOX(9, F - 0.1 - D, B.hl - pz0, px0 + 4.5, D, (B.hl + pz0) / 2), ELK.stone, TILES.stone);
  addB(BOX(9, 0.1, B.hl - pz0, px0 + 4.5, F - 0.1, (B.hl + pz0) / 2), W, TILES.deck);
  for (const sx of [-1, 1]) addB(BOX(0.35, f2 - F, 0.35, sx * (B.hw - 0.5), F, B.hl - 0.5), ELK.black);
  const rail = (xa, za, xb, zb) => {
    const lx = Math.abs(xb - xa), lz = Math.abs(zb - za), n = Math.max(1, Math.round((lx + lz) / 2.4));
    addB(BOX(lx + 0.08, 0.08, lz + 0.08, (xa + xb) / 2, F + 1.05, (za + zb) / 2), ELK.rail);
    for (let k = 0; k <= n; k++) addB(BOX(0.06, 1.05, 0.06, xa + (xb - xa) * k / n, F, za + (zb - za) * k / n), ELK.rail);
  };
  rail(px0 + 0.1, B.hl - 0.1, B.hw - 0.1, B.hl - 0.1); rail(B.hw - 0.1, B.hl - 0.1, B.hw - 0.1, z1); rail(px0 + 0.1, B.hl - 0.1, px0 + 0.1, B.hl - 7);
  for (const g of Q) P.push(g.applyMatrix4(MB));
  return P;
}
// West building: no close photo, so its shape is the satellite outline and the one far view from the north: two
// storeys of glass and grey panels under a tan wood band toward the terminal and the north, dark siding elsewhere,
// a low tan room beside the terminal and a low block on its south-west corner.
function elkCampWest() {
  const P = [], add = (g, c, tile = -1) => P.push(part(g, c, null, tile)), F = ELK_F, D = ELK_DEEP;
  const [x0, x1, z0, z1, top] = ELK_WEST, xc = (x0 + x1) / 2, zc = (z0 + z1) / 2, w = x1 - x0, l = z1 - z0, band = 1.2;
  add(BOX(w, F - D, l, xc, D, zc), ELK.conc, TILES.concrete);
  add(BOX(w, top - band - F, l, xc, F, zc), ELK.black, TILES.darkPanel);
  add(BOX(w + 0.3, band, l + 0.3, xc, top - band, zc), ELK.tan, TILES.siding);
  add(BOX(w, 0.35, l, xc, top, zc), W, TILES.roofSnow);
  add(BOX(0.12, top - band - F - 0.3, l - 2, x1 + 0.06, F + 0.3, zc), ELK.glass, TILES.curtain);
  add(BOX(w - 1.5, top - band - F - 0.3, 0.12, xc, F + 0.3, z0 - 0.06), ELK.glass, TILES.curtain);
  add(BOX(0.12, 1.6, l - 8, x0 - 0.06, F + 4.6, zc), ELK.glass, TILES.curtain);
  add(BOX(w - 3, 2.4, 0.12, xc, F + 0.2, z1 + 0.06), ELK.glass, TILES.curtain);
  // low room toward the terminal, low block on the south-west corner
  add(BOX(4.3, 3.7, 6.5, x1 + 2.15, F, -1.75), ELK.tan, TILES.siding);
  add(BOX(4.3, 0.35, 6.5, x1 + 2.15, F + 3.7, -1.75), W, TILES.roofSnow);
  add(BOX(11.5, F + 4 - D, 15, x0 - 5.75, D, -2.5), ELK.conc, TILES.concrete);
  add(BOX(11.8, 1.0, 15.3, x0 - 5.75, F + 3.0, -2.5), ELK.tan, TILES.siding);
  add(BOX(11.5, 0.35, 15, x0 - 5.75, F + 4, -2.5), W, TILES.roofSnow);
  add(BOX(6, 2.2, 0.12, x0 - 5.75, F + 0.4, 5 + 0.06), ELK.glass, TILES.curtain);
  return P;
}
// Gondola tower: galvanized column with a ladder, crossarm with a railed walkway, sheave trains. Base y = 0, line along z.
export function gondolaTower(th, arm) {
  const P = [], add = (g, c, tile = -1) => P.push(part(g, c, null, tile)), wide = arm * 2 + 2.6;
  add(new THREE.BoxGeometry(2.6, 1.2, 2.6).translate(0, 0.3, 0), W, TILES.concrete);
  add(new THREE.CylinderGeometry(0.5, 0.62, th, 8).translate(0, th / 2, 0), W, TILES.steel);
  add(new THREE.CylinderGeometry(1.05, 1.05, 2.6, 8).translate(0, 1.9, 0), W, TILES.pad);
  add(new THREE.BoxGeometry(0.42, th - 3.4, 0.06).translate(0, 3.0 + (th - 3.4) / 2, 0.62), TCOL.STEEL);   // ladder
  add(new THREE.BoxGeometry(wide, 0.6, 0.7).translate(0, th, 0), W, TILES.steel);
  add(new THREE.BoxGeometry(wide, 0.08, 2.0).translate(0, th + 0.34, 0), TCOL.STEEL);                     // walkway
  for (const z of [-1.0, 1.0]) add(new THREE.BoxGeometry(wide, 0.06, 0.06).translate(0, th + 1.35, z), TCOL.STEEL);
  for (const x of [-wide / 2 + 0.1, 0, wide / 2 - 0.1]) for (const z of [-1.0, 1.0])
    add(new THREE.BoxGeometry(0.06, 1.0, 0.06).translate(x, th + 0.85, z), TCOL.STEEL);
  for (const sx of [-1, 1]) {
    add(new THREE.BoxGeometry(0.36, 0.5, 4.2).translate(sx * arm, th + 0.15, 0), TCOL.DARK);
  }
  return P;
}
// Gondola station: shell, deck and apron, solid columns, trees cleared; at the Elk Camp top, the restaurant and maintenance building.
export function gondolaStation(sd, arm, hh, base, m, elkTop) {
  apronGeos.push(apron(sd, base));
  STATIONS.push(sd);
  const toW = (u, v) => [sd.x + sd.c * u + sd.s * v, sd.z - sd.s * u + sd.c * v];
  const box = (u0, u1, v0, v1, y0, y1) => {
    const [x, z] = toW((u0 + u1) / 2, (v0 + v1) / 2);
    SOLIDS.push({ x, z, y: (y0 + y1) / 2, hx: (u1 - u0) / 2, hy: (y1 - y0) / 2, hz: (v1 - v0) / 2, c: sd.c, s: sd.s, what: 'gondola station' });
  };
  const y = sd.y;
  for (const v of gondolaColumns(sd.L)) { const [x, z] = toW(0, v); addObstacle({ x, z, y, r: 0.65, height: hh, what: 'gondola column' }); }
  const cut = (u0, u1, v0, v1, pad) => {
    const cs = [[u0, v0], [u1, v0], [u0, v1], [u1, v1]].map(([u, v]) => toW(u, v));
    const xs = cs.map((q) => q[0]), zs = cs.map((q) => q[1]);
    for (let jj = Math.floor((Math.min(...zs) - pad - Z0) / CELL); jj <= Math.ceil((Math.max(...zs) + pad - Z0) / CELL); jj++)
      for (let ii = Math.floor((Math.min(...xs) - pad - X0) / CELL); ii <= Math.ceil((Math.max(...xs) + pad - X0) / CELL); ii++) {
        if (ii < 0 || jj < 0 || ii >= NX || jj >= NZ) continue;
        const dx = X0 + ii * CELL - sd.x, dz = Z0 + jj * CELL - sd.z, u = sd.c * dx - sd.s * dz, v = sd.s * dx + sd.c * dz;
        if (u > u0 - pad && u < u1 + pad && v > v0 - pad && v < v1 + pad) LIFT_CUT[jj * NX + ii] = 1;
      }
  };
  for (let jj = Math.floor((sd.bz0 - Z0) / CELL); jj <= Math.ceil((sd.bz1 - Z0) / CELL); jj++)
    for (let ii = Math.floor((sd.bx0 - X0) / CELL); ii <= Math.ceil((sd.bx1 - X0) / CELL); ii++)
      if (ii >= 0 && jj >= 0 && ii < NX && jj < NZ && deckDist(sd, X0 + ii * CELL, Z0 + jj * CELL) < sd.A + 4) LIFT_CUT[jj * NX + ii] = 1;
  for (const v of [-1, -sd.L / 2, -sd.L + 1]) { const [x, z] = toW(0, v); casters.push({ x, z, h: 8.5, w: arm + 2.2 }); }
  if (!elkTop) return;
  liftParts.push(...placed(elkCampRestaurant(), m), ...placed(elkCampWest(), m));
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 3.4).rotateY(Math.PI).translate(12.4, ELK_F + 2.9, -23.03).applyMatrix4(m), new THREE.MeshBasicMaterial({ map: elkSign() }));
  addRinged(sign, 0, 400);
  const F = base + ELK_F, D = base + ELK_DEEP, [wx0, wx1, wz0, wz1, wtop] = ELK_WEST, B = ELK_B;
  // solid: west building and its two low parts; the restaurant's sign box, chimney, wing, link, service block, tower; the hall (turned)
  for (const [u0, u1, v0, v1, h] of [[wx0, wx1, wz0, wz1, wtop], [wx1, wx1 + 4.3, -5, 1.5, 4.2], [wx0 - 11.5, wx0, -10, 5, 4.5],
    [8, 14, -23, 10, 5.5], [8, 8.5, -32, -23, 0.5], [13.9, 17.3, -19.4, -15.4, 9.3], [14, 23, -14.5, 7.5, 4.5], [30.9, 36.5, -10.5, -4.9, 4.5], [36.5, 42, -4.5, 0.5, 5]])
    box(u0, u1, v0, v1, D, F + h);
  {
    const cb = Math.cos(B.yaw), sb = Math.sin(B.yaw), hall = (zc, hx, hz, h) => {
      const [x, z] = toW(B.x + sb * zc, B.z + cb * zc);
      SOLIDS.push({ x, z, y: (D + F + h) / 2, hx, hy: (F + h - D) / 2, hz, c: sd.c * cb - sd.s * sb, s: sd.s * cb + sd.c * sb, what: 'gondola station' });
    };
    hall(-2.25, B.hw - 1, B.hl - 2.25, B.top);            // the hall's walls
    hall(B.hl - 2.25, B.hw, 2.25, 0);                     // terrace
    const [x, z] = toW(B.x - cb * (B.hw + 4.5) + sb * 13.5, B.z + sb * (B.hw + 4.5) + cb * 13.5);
    SOLIDS.push({ x, z, y: (D + F) / 2, hx: 4.5, hy: (F - D) / 2, hz: 8.5, c: sd.c * cb - sd.s * sb, s: sd.s * cb + sd.c * sb, what: 'gondola station' });   // patio
  }
  cut(wx0 - 13, wx1 + 5, wz0 - 1, wz1 + 2, 3);
  cut(8, 46, -33, 31, 3);
  for (const [u, v, h, w] of [[(wx0 + wx1) / 2, -18, 8, 7], [(wx0 + wx1) / 2, -5, 8, 7], [11, -19, 6, 4], [11, -3, 4.5, 4], [24, -12, 6, 7], [27, 0, 8.5, 8], [31, 12, 8.5, 8]]) {
    const [x, z] = toW(u, v); casters.push({ x, z, h, w });
  }
}
export const liftParts = [], cablePts = [], casters = [], lampList = [], apronGeos = [];
