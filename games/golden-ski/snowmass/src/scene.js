// Renderer, camera, Snowlight, textures, sky, the terrain mesh, the work queue and the far peaks.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { state } from './state.js';
import { CHUNK, LOD_DIST, LOD_STEPS, SUPER, TREE_FAR, clamp } from './config.js';
import { CELL, FAR, FH, H, NX, NZ, X0, X1, Z0, Z1, aspen, conifer, gridH, isRock, runDist } from './world.js';

// ---------- Scene ----------
const stage = document.getElementById('stage');
export const fadeEl = document.getElementById('fade');

// no antialiasing: hard pixel edges for the 320x180 look
export const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
stage.appendChild(renderer.domElement);
export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.5, 45000);

// Snowlight: shaders light raw colors and write them straight to the screen.
export const SUN_DIR = new THREE.Vector3(-0.8, 0.75, 0.25).normalize();
export const SUN_COLOR = new THREE.Vector3(1.0, 0.98, 0.92);
export const SKY_COLOR = new THREE.Vector3(0.42, 0.55, 0.85);
export const SNOW_ALBEDO = new THREE.Vector3(0.95, 0.97, 1.0);
export const FOG = new THREE.Vector3(217 / 255, 228 / 255, 238 / 255);
export const BOUNCE = SUN_COLOR.clone().multiplyScalar(Math.max(0, SUN_DIR.y)).addScaledVector(SKY_COLOR, 0.6).multiply(SNOW_ALBEDO);
// fog is [near, far] in meters
export const TIMES = {
  noon:   { name: 'Noon', sun: [-0.8, 0.75, 0.25], sunC: [1.0, 0.98, 0.92], sky: [0.42, 0.55, 0.85], snow: [0.95, 0.97, 1.0], fogC: [217, 228, 238], fog: [1500, 70000], lamp: [0, 0, 0],
    zen: [22, 72, 190], hor: [150, 192, 238], glowC: [222, 236, 248], cLit: [255, 255, 255], cMid: [222, 232, 246], cDark: [150, 172, 210], stars: 0, cover: 0.5, sunA: 1, moonA: 0 },
  golden: { name: 'Golden hour', sun: [0.85, 0.3, -0.45], sunC: [1.25, 0.72, 0.38], sky: [0.36, 0.34, 0.6], snow: [1.0, 0.9, 0.84], fogC: [228, 179, 163], fog: [1300, 60000], lamp: [0, 0, 0],
    zen: [150, 96, 92], hor: [255, 196, 96], glowC: [255, 236, 130], cLit: [255, 190, 118], cMid: [206, 124, 108], cDark: [112, 78, 100], stars: 0, cover: 0.5, sunA: 1, moonA: 0 },
  dusk:   { name: 'Dusk', menu: false, sun: [0.7, 0.12, -0.6], sunC: [0.75, 0.45, 0.5], sky: [0.24, 0.22, 0.45], snow: [0.95, 0.9, 0.95], fogC: [120, 84, 112], fog: [1000, 45000], lamp: [0.9, 0.6, 0.3],
    zen: [34, 34, 84], hor: [206, 112, 120], glowC: [240, 140, 110], cLit: [236, 132, 120], cMid: [140, 86, 118], cDark: [66, 52, 88], stars: 0.35, cover: 0.45, sunA: 0.6, moonA: 0.4 },
  night:  { name: 'Night', sun: [-0.5, 0.6, 0.6], sunC: [0.3, 0.36, 0.55], sky: [0.1, 0.13, 0.26], snow: [0.9, 0.93, 1.0], fogC: [28, 34, 47], fog: [600, 20000], lamp: [1.7, 1.15, 0.6],
    zen: [6, 9, 26], hor: [28, 36, 58], glowC: [28, 36, 58], cLit: [70, 80, 108], cMid: [44, 52, 76], cDark: [24, 29, 46], stars: 1, cover: 0.25, sunA: 0, moonA: 1 },
  dawn:   { name: 'Dawn', sun: [-0.85, 0.22, 0.48], sunC: [1.1, 0.8, 0.7], sky: [0.4, 0.42, 0.68], snow: [0.98, 0.93, 0.95], fogC: [214, 186, 196], fog: [1200, 60000], lamp: [0, 0, 0],
    zen: [64, 84, 156], hor: [240, 190, 180], glowC: [255, 222, 196], cLit: [255, 214, 204], cMid: [206, 170, 190], cDark: [124, 116, 160], stars: 0.15, cover: 0.38, sunA: 1, moonA: 0 },
  storm:  { name: 'Storm', sun: [-0.1, 1.0, 0.25], sunC: [0.32, 0.33, 0.36], sky: [0.66, 0.69, 0.75], snow: [0.93, 0.95, 0.98], fogC: [176, 184, 194], fog: [40, 900], lamp: [0, 0, 0],
    zen: [150, 156, 166], hor: [182, 188, 198], glowC: [190, 194, 202], cLit: [206, 210, 218], cMid: [176, 182, 192], cDark: [140, 146, 158], stars: 0, cover: 1, sunA: 0, moonA: 0 },
};
// The day clock: a whole day in DAY_LEN seconds, each time of day held, then blended into the next. Dusk sits between
// golden and night so the blend goes through pink and violet instead of brown; it is not in the Tab menu.
// [fraction of the day, time of day]; between two entries the look blends from one to the other.
export const DAY_LEN = 1200;
export const DAY_KEYS = [[0.0, 'dawn'], [0.12, 'noon'], [0.38, 'noon'], [0.5, 'golden'], [0.58, 'dusk'], [0.65, 'night'], [0.9, 'night'], [1.0, 'dawn']];
export const DAY_AT = { dawn: 0.0, noon: 0.15, golden: 0.5, night: 0.7 };     // where the Tab menu jumps the clock to
// Shadows are painted top down on a canvas SH_SIZE meters across that follows the camera.
export const SH_PX = 1024, SH_SIZE = 768;
export const LIGHT = {
  uSun: { value: SUN_DIR }, uSunC: { value: SUN_COLOR }, uSky: { value: SKY_COLOR }, uSnow: { value: SNOW_ALBEDO },
  uBounce: { value: BOUNCE }, uFog: { value: FOG }, uFogNear: { value: 1500 }, uFogFar: { value: 70000 }, uTreeFar: { value: TREE_FAR },
  uShadow: { value: null }, uShO: { value: new THREE.Vector2() }, uLamps: { value: [0, 1, 2, 3].map(() => new THREE.Vector3(0, -1e5, 0)) },
  uLampC: { value: new THREE.Vector3() }, uTrack: { value: null }, uTrO: { value: new THREE.Vector2(-1e6, -1e6) },
};
export const LIGHT_GLSL = /* glsl */ `
  uniform vec3 uSun, uSunC, uSky, uSnow, uBounce, uFog, uLampC;
  uniform float uFogNear, uFogFar, uTreeFar;
  uniform sampler2D uShadow; uniform vec2 uShO; uniform vec3 uLamps[4];
  uniform sampler2D uTrack; uniform vec2 uTrO;
  float band(float v) { return max(0.12, floor(v * 4.0 + 0.5) / 4.0); }
  float band0(float v) { return floor(v * 4.0 + 0.5) / 4.0; }
  float hash(vec2 p) { return fract(sin(dot(floor(p), vec2(12.9898, 78.233))) * 43758.5453); }
  // 1 where the shadow canvas blocks the sun
  float shade(vec3 p) {
    vec2 uv = (p.xz - uShO) / ${SH_SIZE}.0;
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
    return texture2D(uShadow, vec2(uv.x, 1.0 - uv.y)).r;
  }
  // ski tracks around Goldie (tracks.js, 96 m across): groove depth in red, lip in green, the inside of the turn
  // in blue (cut deeper there, so the groove has a steep wall inside and a ramp outside); height in m
  vec3 trackT(vec2 xz) {
    vec2 uv = (xz - uTrO) / 96.0;
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec3(0.0);
    return texture2D(uTrack, vec2(uv.x, 1.0 - uv.y)).rgb;
  }
  float trackH(vec2 xz) {
    vec3 t = trackT(xz);
    return 0.06 * t.g * (1.0 - min(1.0, t.r * 6.0)) - 0.16 * t.r - 0.1 * t.b * min(1.0, t.r * 4.0);
  }
  // LAMPS is defined only at night (applyTime), so daytime shaders skip the loop
  vec3 lamps(vec3 p, vec3 n) {
    vec3 l = vec3(0.0);
  #ifdef LAMPS
    for (int i = 0; i < 4; i++) { vec3 v = uLamps[i] - p; float d = length(v); l += uLampC * band0(max(0.0, dot(n, v / d)) / (1.0 + d * d / 160.0)); }
  #endif
    return l;
  }
  vec3 finish(vec3 alb, vec3 l, float dist, float cap) {
    float m = max(max(l.r, l.g), max(l.b, 0.001));
    l = l / m * band(min(cap, m));
    // distance haze
    float f = smoothstep(uFogNear, uFogFar, dist);
    return mix(min(alb * l * 1.1, 1.0), uFog, sqrt(f) * 0.92);
  }`;

const loader = new THREE.TextureLoader();
const asset = (name) => new URL(`../assets/${name}.png`, import.meta.url).href;
export async function loadTex(name, { pixel = true, repeat = false, mips = false } = {}) {
  const t = await loader.loadAsync(asset(name));
  t.magFilter = pixel ? THREE.NearestFilter : THREE.LinearFilter;
  t.minFilter = mips ? THREE.LinearMipmapLinearFilter : t.magFilter;
  t.generateMipmaps = mips;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
export const [cordT, cordN, powT, powN, goldieT, goldieN] = await Promise.all([
  loadTex('textures/corduroy', { repeat: true, mips: true }), loadTex('textures/corduroy_n', { repeat: true, mips: true }),
  loadTex('textures/powder', { repeat: true, mips: true }), loadTex('textures/powder_n', { repeat: true, mips: true }),
  loadTex('sprites/goldie_body'), loadTex('sprites/goldie_body_n'),
]);
// Goldie's sheet is read top-down by the rects in its JSON
goldieT.flipY = goldieN.flipY = false;
export const GOLDIE = await (await fetch(new URL('../assets/sprites/goldie_body.json', import.meta.url))).json();
// her flip frames: a second, smaller sheet in the same palette
export const [goldieAirT, goldieAirN] = await Promise.all([loadTex('sprites/goldie_air'), loadTex('sprites/goldie_air_n')]);
goldieAirT.flipY = goldieAirN.flipY = false;
export const GOLDIE_AIR = await (await fetch(new URL('../assets/sprites/goldie_air.json', import.meta.url))).json();
// her double-pole frames: same layout as the body sheet (pose, tilt, yaw), same palette
export const [goldiePoleT, goldiePoleN] = await Promise.all([loadTex('sprites/goldie_pole'), loadTex('sprites/goldie_pole_n')]);
goldiePoleT.flipY = goldiePoleN.flipY = false;
export const GOLDIE_POLE = await (await fetch(new URL('../assets/sprites/goldie_pole.json', import.meta.url))).json();
// her transition frames (absorb, pop, unweight): same layout again
export const [goldieMoveT, goldieMoveN] = await Promise.all([loadTex('sprites/goldie_move'), loadTex('sprites/goldie_move_n')]);
goldieMoveT.flipY = goldieMoveN.flipY = false;
export const GOLDIE_MOVE = await (await fetch(new URL('../assets/sprites/goldie_move.json', import.meta.url))).json();
// her ollie charge and rail grind frames: same layout again
export const [goldieTrickT, goldieTrickN] = await Promise.all([loadTex('sprites/goldie_trick'), loadTex('sprites/goldie_trick_n')]);
goldieTrickT.flipY = goldieTrickN.flipY = false;
export const GOLDIE_TRICK = await (await fetch(new URL('../assets/sprites/goldie_trick.json', import.meta.url))).json();
// On foot she is two cards from two sheets: legs (pants, boots) and upper (jacket, arms, head), the jacket over the pants.
// skids (legs turned under her, chest facing her way) and the pole push in a turn
export const [goldieSkidT, goldieSkidN] = await Promise.all([loadTex('sprites/goldie_skid'), loadTex('sprites/goldie_skid_n')]);
goldieSkidT.flipY = goldieSkidN.flipY = false;
export const GOLDIE_SKID = await (await fetch(new URL('../assets/sprites/goldie_skid.json', import.meta.url))).json();
// stances at speed and the tuck leaning into a turn
export const [goldieStanceT, goldieStanceN] = await Promise.all([loadTex('sprites/goldie_stance'), loadTex('sprites/goldie_stance_n')]);
goldieStanceT.flipY = goldieStanceN.flipY = false;
export const GOLDIE_STANCE = await (await fetch(new URL('../assets/sprites/goldie_stance.json', import.meta.url))).json();
// on foot: legs and upper body
export const [goldieLegsT, goldieLegsN, goldieUpperT, goldieUpperN] = await Promise.all(
  ['goldie_legs', 'goldie_legs_n', 'goldie_upper', 'goldie_upper_n'].map((n) => loadTex('sprites/' + n)));
goldieLegsT.flipY = goldieLegsN.flipY = goldieUpperT.flipY = goldieUpperN.flipY = false;
export const [GOLDIE_LEGS, GOLDIE_UPPER] = await Promise.all(['goldie_legs', 'goldie_upper'].map(async (n) =>
  (await fetch(new URL(`../assets/sprites/${n}.json`, import.meta.url))).json()));
export const [stationT, stationN] = await Promise.all([loadTex('textures/station_atlas'), loadTex('textures/station_atlas_n')]);
export const TREE_KINDS = ['spruce', 'fir', 'aspen', 'snowghost', 'pole', 'sign', 'gate_red', 'gate_blue', 'outcrop',
  // tree variants (2027-01-01, tools/textures/tree_sprites.py): each conifer shape bare and snowy; the thin bare trees last
  ...['spruce_tall', 'spruce_broad', 'spruce_young', 'fir_spire', 'fir_full', 'fir_small'].flatMap((k) => [k + '_bare', k + '_snow']),
  'oak', 'aspen_forked', 'aspen_young', 'snag',
  // dry grass and weed stalks through the snow (2027-01-02), drawn near only, no collision
  'grass_a', 'grass_b', 'weeds',
  // willow brush at run edges (2027-01-02), same layer and rules as the grass
  'willow_a', 'willow_b',
  // a dead conifer snapped off two thirds up and a tall broken stump (2027-01-02); solid, so after the thin range
  'snag_broken', 'snag_stump', 'snag_stump_b'];
const loadImg = (n) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = asset(n); });
export const treeImgs = await Promise.all(TREE_KINDS.flatMap((k) => [k, k + '_n']).map((n) => loadImg(`sprites/${n}`)));
// storm: the snow-plastered spruce replaces the spruce
export const stormImgs = await Promise.all(['sprites/storm_spruce', 'sprites/storm_spruce_n'].map(loadImg));

// The sky (2026-11-03): painted in the shader so it can blend through the whole day. One sphere rides with the camera
// behind everything: a horizon-to-zenith gradient cut into flat bands with an ordered dither (the retro look), a glow
// and a hard disc for the sun, a moon and stars at night. Clouds are two painted layers, as Xenoblade does it (Jack's
// refs, references/sky-xenoblade/): a bank of puffy cumulus round the horizon that slowly turns, and broken clouds
// overhead that drift with the wind. Their textures hold only shade (r) and cover (a), shaded here between three
// tones tinted by the time of day (atmosphere.js). Made with FLUX, keyed off their blue sky. uCloudy (the weather's slow
// breathing, atmosphere.js) and the night thin both layers: some days are cloudy, some open, and nights show the stars.
const [cloudBankT, cloudOverT] = await Promise.all([loadTex('textures/cloud_bank', { pixel: false, mips: true }), loadTex('textures/cloud_over', { pixel: false, mips: true })]);
for (const t of [cloudBankT, cloudOverT]) { t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.needsUpdate = true; }
cloudBankT.wrapT = THREE.ClampToEdgeWrapping;
const v3 = () => new THREE.Vector3();
export const SKY = {
  uZen: { value: v3() }, uHor: { value: v3() }, uGlowC: { value: v3() }, uCloudLit: { value: v3() }, uCloudMid: { value: v3() },
  uCloudDark: { value: v3() }, uFogC: { value: v3() }, uSunD: { value: v3().set(0, 1, 0) }, uMoonD: { value: v3().set(0, 1, 0) },
  uSunA: { value: 1 }, uMoonA: { value: 0 }, uStars: { value: 0 }, uCover: { value: 0.45 }, uCloudy: { value: 1 }, uTime: { value: 0 },
  uWind: { value: new THREE.Vector2(0.006, 0.002) }, uBank: { value: cloudBankT }, uOver: { value: cloudOverT },
};
export const sky = (() => {
  const mat = new THREE.ShaderMaterial({
    uniforms: SKY,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 uZen, uHor, uGlowC, uCloudLit, uCloudMid, uCloudDark, uFogC, uSunD, uMoonD;
      uniform float uSunA, uMoonA, uStars, uCover, uCloudy, uTime; uniform vec2 uWind; uniform sampler2D uBank, uOver; varying vec3 vDir;
      float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y);
      }
      float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int k = 0; k < 4; k++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
      float bayer(vec2 c) {
        vec2 q = mod(floor(c), 4.0);
        int i = int(q.x + q.y * 4.0);
        float m[16]; m[0]=0.;m[1]=8.;m[2]=2.;m[3]=10.;m[4]=12.;m[5]=4.;m[6]=14.;m[7]=6.;m[8]=3.;m[9]=11.;m[10]=1.;m[11]=9.;m[12]=15.;m[13]=7.;m[14]=13.;m[15]=5.;
        for (int k = 0; k < 16; k++) if (k == i) return m[k] / 16.0;
        return 0.0;
      }
      void main() {
        vec3 d = normalize(vDir);
        float e = d.y, dith = bayer(gl_FragCoord.xy / 2.0);
        // gradient in 10 flat bands, dithered at each step
        float g = pow(clamp(e, 0.0, 1.0), 0.45);
        g = (floor(g * 10.0 + dith) ) / 10.0;
        vec3 col = mix(uHor, uZen, g);
        // the glow round the sun warms the horizon on its side
        float sd = max(dot(d, uSunD), 0.0);
        float glow = pow(sd, 6.0) * (1.0 - g * 0.7) * uSunA;
        col = mix(col, uGlowC, floor(glow * 4.0 + dith) / 4.0 * 0.8);
        // stars: one in some cells of a fine grid on the dome, fading in with the night
        if (uStars > 0.0 && e > 0.0) {
          vec3 c = floor(d * 240.0);
          float h = hash(c);
          if (h > 0.988) col += vec3(0.75, 0.8, 1.0) * uStars * (0.5 + 0.5 * sin(uTime * (1.0 + h * 3.0) + h * 40.0)) * smoothstep(0.0, 0.15, e);
        }
        // sun and moon: hard discs
        if (sd > 0.9992) col = mix(col, vec3(1.0, 0.98, 0.9), uSunA);
        float md = dot(d, uMoonD);
        if (md > 0.9994) col = mix(col, vec3(0.92, 0.93, 0.98), uMoonA);
        // overcast (storm): the whole sky goes to the clouds' mid tone
        col = mix(col, uCloudMid, smoothstep(0.7, 1.0, uCover));
        // a cloud texel: its shade runs smoothly from the shadow tone through mid to the lit tone, and its cover blends
        // it softly over the sky, so the clouds keep their painted detail (Jack 2026-11-03: less lattice, more real)
        #define CLOUD(t) { vec3 cc = t.r < 0.5 ? mix(uCloudDark, uCloudMid, t.r * 2.0) : mix(uCloudMid, uCloudLit, t.r * 2.0 - 1.0); col = mix(col, cc, smoothstep(0.08, 0.7, t.a)); }
        // overhead: a flat layer high above, seen in perspective, drifting with the wind
        if (e > 0.03) {
          vec4 t = texture2D(uOver, d.xz / (e + 0.15) * 0.6 + uWind * uTime);
          t.a *= smoothstep(0.03, 0.2, e) * clamp(uCover * 2.0, 0.0, 1.0) * uCloudy * (1.0 - 0.9 * uStars);
          CLOUD(t)
        }
        // the bank: 4 mirrored copies round the horizon, its base hidden behind the far peaks, to about 11 degrees up
        float az = atan(d.z, d.x) / 6.2831853 + 0.5 + uTime * 0.0004;
        float bv = (asin(clamp(e, -1.0, 1.0)) + 0.035) / 0.22;
        if (bv > 0.0 && bv < 1.0) {
          vec4 t = texture2D(uBank, vec2(az * 4.0, bv));
          // the bank comes in separate groups with open sky between, never a closed ring: a slow wave round the
          // horizon (turning with the bank) thins it out, and cloudier days close the gaps
          float a6 = az * 6.2831853;
          float group = 0.5 + 0.3 * sin(a6 * 3.0 + 0.7) + 0.2 * sin(a6 * 7.0 + 2.1);
          // the group's edge is broken up by the overhead clouds' own shapes, so it ends in puffs, not a straight cut
          float lumps = texture2D(uOver, vec2(az * 5.0, bv * 0.6 + 0.3)).a;
          float c = 0.66 - 0.32 * min(uCloudy, 1.0), m = smoothstep(c - 0.12, c + 0.12, group * 0.75 + lumps * 0.45 - 0.2 * bv);
          t.a = smoothstep(1.0 - m, 1.25 - m, t.a) * t.a;
          t.a *= clamp(uCloudy * 1.3, 0.0, 1.0) * (1.0 - 0.85 * uStars);     // thin bank: its soft edges go first
          CLOUD(t)
        }
        // below the horizon the haze
        col = mix(col, uFogC, smoothstep(0.01, -0.03, e));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1000, 48, 24), mat);
  m.renderOrder = -2;
  m.frustumCulled = false;
  scene.add(m);
  // below the sky, the haze color
  scene.background = new THREE.Color().setRGB(FOG.x, FOG.y, FOG.z, THREE.SRGBColorSpace);
  return m;
})();

// ---------- Terrain: flat shaded, lit by Snowlight ----------
// aCov per vertex: groomed edge distance, rock, conifer and aspen density (far tint).
export const terrainMat = new THREE.ShaderMaterial({
  uniforms: Object.assign({ uCord: { value: cordT }, uCordN: { value: cordN }, uPow: { value: powT }, uPowN: { value: powN },
    uRock: { value: new THREE.Vector3(0.5, 0.48, 0.45) }, uForest: { value: new THREE.Vector3(0.15, 0.26, 0.21) },
    uAspen: { value: new THREE.Vector3(0.44, 0.39, 0.34) },
    // the 10 m ground is cut away under the 2 m run mesh
    uPMask: { value: new THREE.DataTexture(new Uint8Array(4), 1, 1) }, uPMin: { value: new THREE.Vector2() }, uPSize: { value: new THREE.Vector2(1, 1) },
    uPOn: { value: 0 }, uPFar: { value: 0 },
    // each run's snow (snow.js) on the 10 m grid: red bumps, green chopped
    uChop: { value: 0 },                                  // m of chopped rim inside the groomed edges (CHOPPED.RIM)
    uSnowT: { value: new THREE.DataTexture(new Uint8Array(4), 1, 1) }, uSnowG: { value: new THREE.Vector4(X0 - CELL / 2, Z0 - CELL / 2, NX * CELL, NZ * CELL) },
    // lumpy snow the cats leave under lower Coney Express (tools/runs/scan.py STRIPS): x0, z0, x1, z1 of each stretch
    uLumpy: { value: [new THREE.Vector4(1314.0, -4804.3, 1149.7, -4627.1), new THREE.Vector4(1149.7, -4627.1, 1137.5, -4613.4), new THREE.Vector4(1018.1, -4478.8, 925.1, -4374.0)] },
    // what grows on the hills past the drawn trees (hills.js), on the mountain and on the far grid
    uScrub: { value: new THREE.Vector3(0.37, 0.32, 0.28) },
    uHillN: { value: new THREE.DataTexture(new Uint8Array(4), 1, 1) }, uHillF: { value: new THREE.DataTexture(new Uint8Array(4), 1, 1) },
    uHillG: { value: new THREE.Vector4(FAR.x0 - FAR.cell / 2, FAR.z0 - FAR.cell / 2, FAR.nx * FAR.cell, FAR.nz * FAR.cell) },
    // red sandstone share from the satellite (redrock.js): on the mountain over uSnowG, on the far grid over uHillG
    uRedN: { value: new THREE.DataTexture(new Uint8Array(4), 1, 1) }, uRedF: { value: new THREE.DataTexture(new Uint8Array(4), 1, 1) },
    // roads painted into the ground (slopes.js): a mask over the box x0, z0, width, depth, so a road lies on whichever
    // ground mesh is showing and can never float above it or sink under it
    uRoad: { value: new THREE.DataTexture(new Uint8Array(4), 1, 1) }, uRoadB: { value: new THREE.Vector4(0, 0, 1, 1) } }, LIGHT),
  vertexShader: /* glsl */ `
    attribute vec4 aCov;
    attribute vec3 aN;
    varying vec3 vP; varying vec4 vCov; varying float vD; varying vec3 vN;
#ifdef PATCH
    attribute vec4 aRun; varying vec4 vRun;
#endif
    void main() {
      vec4 w = modelMatrix * vec4(position, 1.0);
      vP = w.xyz; vCov = aCov; vN = aN;
#ifdef PATCH
      vRun = aRun;
#endif
      vec4 mv = viewMatrix * w;
      // skirts sit just behind the ground so the ground wins depth ties and no seams show
#ifndef MOGUL
      if (aN.y > 0.0 && aN.y < 1.5) mv.xyz *= 1.003;
#endif
      vD = -mv.z;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */ `
    ${LIGHT_GLSL}
    uniform sampler2D uCord, uCordN, uPow, uPowN;
    uniform vec4 uLumpy[3];
    uniform vec3 uRock, uForest, uAspen, uScrub;
    uniform sampler2D uHillN, uHillF; uniform vec4 uHillG;
    uniform sampler2D uRedN, uRedF;
    uniform sampler2D uPMask; uniform vec2 uPMin, uPSize; uniform float uPOn, uPFar;
    uniform sampler2D uSnowT; uniform vec4 uSnowG; uniform float uChop;
    uniform sampler2D uRoad; uniform vec4 uRoadB;
    float vnoise(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
    }
    varying vec3 vP; varying vec4 vCov; varying float vD; varying vec3 vN;
#ifdef PATCH
    varying vec4 vRun;
#endif
    void main() {
#ifndef PATCH
      if (uPOn > 0.5 && distance(vP.xz, cameraPosition.xz) < uPFar) {
        vec2 pm = (vP.xz - uPMin) / uPSize;
        if (pm.x > 0.0 && pm.y > 0.0 && pm.x < 1.0 && pm.y < 1.0 && texture2D(uPMask, pm).r > 0.5) discard;
      }
#else
      if (distance(vP.xz, cameraPosition.xz) > uPFar) discard;
#endif
      vec3 fn = normalize(cross(dFdx(vP), dFdy(vP)));
      if (dot(vN, vN) > 1e-8) fn = normalize(vN);            // skirt: lit like the ground above it; moguls: softened normals
      vec2 uv = vec2(vP.x, -vP.z) / 8.0;
      float dith = (hash(vP.xz * 0.5) - 0.5) * 0.6;          // ragged 2 m blocks at groomed / powder / rock edges
#ifdef PATCH
      dith *= 0.3;                                           // crisper edge on the 2 m runs
#endif
      float edge = vCov.x + dith * 2.5;                      // m from the groomed edge
      bool groomed = edge < 0.0;
      // where the cats went round something (tower pads, lumpy strips) the edge jumps: no windrow, shadow line or rough rim there
      vec2 dpx = dFdx(vP.xz), dpy = dFdy(vP.xz);
      float dex = dFdx(vCov.x), dey = dFdy(vCov.x), ddet = dpx.x * dpy.y - dpx.y * dpy.x;
      bool jump = length(vec2(dex * dpy.y - dey * dpx.y, dey * dpx.x - dex * dpy.x)) > 1.9 * abs(ddet);
      vec3 tx = vec3(1.0, 0.0, 0.0), ty = vec3(0.0, 0.0, -1.0);   // world directions of the texture's x and y
      vec2 cuv = uv;
      float lane = 0.0, seam = 0.0, worn = 1.0;
#ifdef PATCH
      // groomer lanes: the corduroy runs down the run in 5 m passes, each a touch off line and a shade different
      vec2 rd = normalize(vRun.zw + vec2(0.0, 1e-4));
      float li = floor(vRun.y / 5.0), lf = fract(vRun.y / 5.0);
      lane = hash(vec2(li, 3.1)) - 0.5;
      cuv = vec2(vRun.y + vRun.x * lane * 0.06, vRun.x + hash(vec2(li, 8.7)) * 8.0) / 8.0;
      tx = vec3(rd.y, 0.0, -rd.x); ty = vec3(rd.x, 0.0, rd.y);
      seam = 1.0 - smoothstep(0.0, 0.05, min(lf, 1.0 - lf));   // the ridge where two passes overlap
      worn = 1.0 - smoothstep(1.2, 1.8, length(vRun.zw));       // pristine runs (slopes.js) stay fresh corduroy
#endif
      vec3 alb = (groomed ? texture2D(uCord, cuv).rgb : texture2D(uPow, uv).rgb) * uSnow;
      vec3 tn = (groomed ? texture2D(uCordN, cuv).rgb : texture2D(uPowN, uv).rgb) * 2.0 - 1.0;
      float near = 1.0 - smoothstep(60.0, 300.0, vD);        // texture lighting fades with distance...
      float wear = 0.0, hard = 0.0;
      if (groomed) {
        // skier wear: fresh corduroy at the sides, the middle skied smooth, hardpack showing on the steep pitches
        wear = worn * smoothstep(4.0, 12.0, -edge) * smoothstep(0.25, 0.65, vnoise(vP.xz * 0.04) * 0.6 + vnoise(vP.xz * 0.15) * 0.4 + 0.15);
        hard = smoothstep(0.1, 0.22, 1.0 - fn.y) * smoothstep(0.45, 0.7, vnoise(vP.xz * 0.08 + 3.0)) * wear;
        tn *= 1.0 - 0.85 * wear;
      }
      vec3 n = normalize(fn + (tx * tn.x + ty * tn.y) * (groomed ? 0.12 : 0.18) * near);
      alb = mix(uSnow, alb, 0.45 * near * (1.0 - 0.8 * wear));   // ...and so does the pattern
      if (groomed) {
        alb *= 1.0 + lane * 0.05 * near * (1.0 - wear);
        alb = mix(alb, vec3(1.0), seam * 0.25 * near * (1.0 - wear));
        // worn snow: flat and a little grey
        alb *= 1.0 - 0.04 * wear;
#ifdef PATCH
        // faint scraped streaks down the run, crossing a little either side of the fall line
        vec2 sa = vec2(dot(vP.xz, rd), dot(vP.xz, vec2(rd.y, -rd.x)));
        float st = max(vnoise(vec2(sa.y * 0.97 + sa.x * 0.26, (sa.x * 0.97 - sa.y * 0.26) * 0.04) * vec2(1.2, 1.0)),
                       vnoise(vec2(sa.y * 0.97 - sa.x * 0.26, (sa.x * 0.97 + sa.y * 0.26) * 0.04) * vec2(1.2, 1.0) + 9.0));
        alb *= 1.0 - 0.035 * wear * smoothstep(0.7, 0.92, st) * near;
#endif
        alb = mix(alb, alb * vec3(0.88, 0.92, 0.99), hard);
      }
      // the run's own snow: bumps (never groomed) or chopped (skied off since the groomer)
      vec2 sn = texture2D(uSnowT, (vP.xz - uSnowG.xy) / uSnowG.zw).rg;
      float rimOnly = 1.0 - smoothstep(0.0, 0.6, sn.g);
      if (uChop > 0.0 && !jump) sn.g = max(sn.g, (1.0 - sn.r) * smoothstep(-uChop, -0.3 * uChop, edge + (vnoise(vP.xz * 0.5) - 0.5) * 1.5));   // rough rim
      if (edge < 0.0 && sn.r + sn.g > 0.02) {
        vec3 pw = mix(uSnow, texture2D(uPow, uv).rgb * uSnow, 0.45 * near);
        // bump runs: ungroomed snow (the moguls themselves are snow.js tiles)
        alb = mix(alb, pw, sn.r);
        vec3 pn = texture2D(uPowN, uv).rgb * 2.0 - 1.0;          // no corduroy ridges under the thick snow
        n = normalize(mix(n, normalize(fn + vec3(pn.x, 0.0, -pn.y) * 0.18 * near), sn.r));
        // chopped: corduroy scraped away in patches, small lumps where it was pushed around
        float scrape = smoothstep(0.42, 0.6, vnoise(vP.xz * 0.25) * 0.7 + vnoise(vP.xz * 0.9) * 0.3);
        vec2 lg = vec2(vnoise(vP.xz * 1.1 + 7.0) - vnoise(vP.xz * 1.1 + vec2(7.4, 7.0)), vnoise(vP.xz * 1.1 + 7.0) - vnoise(vP.xz * 1.1 + vec2(7.0, 7.4))) * 0.9;
        if (uChop == 0.0) {
          alb = mix(alb, pw, sn.g * scrape);
          n = normalize(n + vec3(lg.x, 0.0, lg.y) * sn.g * scrape * near);
        } else {
          // (Tab: physics.chop) after Jack's Campground photos: skiers' linked turns down the run, each scraped smooth with
          // the snow it pushed piled along its outside, and more of it left at the run's sides. Along a rim it follows the edge.
          vec2 dn = vec2(0.0, 1.0);
#ifdef PATCH
          dn = rd;
#endif
          float al = dot(vP.xz, dn), ac = dot(vP.xz, vec2(dn.y, -dn.x));
#ifdef PATCH
          al = vRun.x; ac = vRun.y;                                                    // along and across the run, bends and all
#endif
          float pile = 0.0, swept = 0.0, groove = 0.0, sure = 1.0;
#ifdef PATCH
          sure = smoothstep(0.66, 0.96, length(vRun.zw));                              // 0 where two run lines meet (slopes.js)
#endif
          for (int q = 0; q < 3; q++) {                                                // three sets of skiers, lanes overlapping
            float fq = float(q), W = 6.0 + 1.3 * fq, a = ac + fq * 3.3 + (vnoise(vec2(al * 0.03, fq * 9.0)) - 0.5) * 5.0;
            float id = floor(a / W), h1 = hash(vec2(id, 21.0 + fq)), h2 = hash(vec2(id, 33.0 + fq));
            float ph = al * 6.2832 / (15.0 + 9.0 * h1) + h2 * 6.2832, sw = sin(ph);
            float off = (a - (id + 0.5) * W - sw * W * 0.22) * sign(sw), bend = smoothstep(0.0, 0.4, abs(sw));   // m outside the turn
            float ragged = off + (vnoise(vP.xz * 1.1) - 0.5) * 0.7, here = smoothstep(0.08, 0.28, vnoise(vec2(id * 3.7 + fq, al * 0.03)));
            pile = max(pile, smoothstep(0.1, 0.4, ragged) * (1.0 - smoothstep(1.1, 2.1, ragged)) * bend * here * smoothstep(0.1, 1.0, W * 0.5 - abs(a - (id + 0.5) * W) + (vnoise(vP.xz * 1.6) - 0.5) * 0.8));
            swept = max(swept, (1.0 - smoothstep(0.1, 0.35, abs(off))) * here);
            groove = max(groove, (1.0 - smoothstep(0.05, 0.1, abs(abs(off) - 0.2))) * here);
          }
          pile *= sure; swept *= sure; groove *= sure;
          float side = smoothstep(-12.0, -3.0, edge) * smoothstep(0.3, 0.55, vnoise(vP.xz * 0.35));
          float rib = 0.4 + 0.32 * max(pile, side * (1.0 - swept));
          float rim = max(1.0 - abs(edge + 0.5) / 0.9, 1.0 - abs(edge + 2.5) / 0.8);
          rib = mix(rib, 0.3 + 0.5 * smoothstep(0.0, 0.5, rim) * smoothstep(0.1, 0.35, vnoise(vP.xz * 0.5)), rimOnly);
          float clump = smoothstep(0.46, 0.68, rib) * sn.g, close = 1.0 - smoothstep(35.0, 70.0, vD);
          alb = mix(alb, uSnow, sn.g * 0.6);
          n = normalize(mix(n, fn, sn.g * 0.8));                                         // no corduroy left
          alb *= mix(vec3(1.0), vec3(0.84, 0.89, 0.98), clump * (1.0 - 0.6 * close));      // the ribbons read from far off
          if (close > 0.0) {
            // the skis' own grooves along each turn
            alb *= mix(vec3(1.0), vec3(0.84, 0.89, 0.98), groove * sn.g * (1.0 - clump) * (1.0 - rimOnly) * close);
            // crumbled snow: soft heaps at three sizes, swelling out of the smooth snow at a pile's sides and sinking
            // back into it, the hollows between a little bluer
            float k = smoothstep(0.0, 0.7, clump) * close;
            if (k > 0.0) {
              const float E = 0.1;
              vec2 w = vP.xz + (vec2(vnoise(vP.xz * 1.3), vnoise(vP.xz * 1.3 + 40.0)) - 0.5) * 0.25;
              #define HEAP(p) (vnoise((p) * 1.8) * 0.5 + abs(vnoise((p) * 3.4 + 11.0) - 0.5) * 0.72 + abs(vnoise((p) * 6.5 + 23.0) - 0.5) * 0.3)   // the last two are creased: lumps with a break between them
              float hp = HEAP(w), hx = HEAP(w + vec2(E, 0.0)), hz = HEAP(w + vec2(0.0, E));
              n = normalize(n - vec3(hx - hp, 0.0, hz - hp) / E * 0.32 * k);
              alb *= mix(vec3(1.0), vec3(0.84, 0.9, 0.99), k * (1.0 - smoothstep(0.26, 0.42, hp)));
            }
          }
        }
      }
      // windrow just off the groomed edge, then a thin shadow line
      if (jump) {}
      else if (edge > 0.0 && edge < 1.6) { alb = mix(alb, vec3(1.0), 0.35); n = normalize(n + vec3(0.0, 0.25, 0.0)); }
      else if (edge >= 1.6 && edge < 2.4) alb *= 0.82;
      // lumpy, untouched snow: soft mounds a few metres across, the hollows and small pockmarks between them bluer
      if (edge > 1.5 && vD < 400.0) {
        float ld = 99.0;
        for (int q = 0; q < 3; q++) { vec2 a = vP.xz - uLumpy[q].xy, b = uLumpy[q].zw - uLumpy[q].xy; ld = min(ld, length(a - b * clamp(dot(a, b) / dot(b, b), 0.0, 1.0))); }
        float lk = 1.0 - smoothstep(7.0, 10.0, ld);
        if (lk > 0.0) {
          const float E = 0.15;
          #define MOUND(p) (vnoise((p) * 0.42) * 1.0 + vnoise((p) * 1.05 + 9.0) * 0.34)
          float m0 = MOUND(vP.xz), mx = MOUND(vP.xz + vec2(E, 0.0)), mz = MOUND(vP.xz + vec2(0.0, E));
          n = normalize(n - vec3(mx - m0, 0.0, mz - m0) / E * 0.5 * lk);
          alb *= mix(vec3(1.0), vec3(0.88, 0.92, 0.99), lk * (1.0 - smoothstep(0.38, 0.6, m0)));
          alb *= mix(vec3(1.0), vec3(0.8, 0.86, 0.97), lk * smoothstep(0.82, 0.9, vnoise(vP.xz * 1.5 + 31.0)) * (1.0 - smoothstep(60.0, 120.0, vD)));
        }
      }
      // roads: plowed concrete, a little snow blown onto the edges
      vec2 ru = (vP.xz - uRoadB.xy) / uRoadB.zw;
      if (ru.x > 0.0 && ru.y > 0.0 && ru.x < 1.0 && ru.y < 1.0) {
        float rm = texture2D(uRoad, ru).r;
        if (rm > 0.0) {
          float r = smoothstep(0.05, 0.9, rm - (vnoise(vP.xz * 0.6) - 0.5) * 0.2);
          vec3 conc = vec3(0.56, 0.55, 0.53) * (0.9 + 0.2 * vnoise(vP.xz * 1.7));
          alb = mix(alb, conc, r);
          n = normalize(mix(n, fn, r));
        }
      }
      // ski tracks: lit from the groove's slope, the floor a shade bluer
      float th = trackH(vP.xz);
      if (th != 0.0 && vD < 70.0) {
        const float E = 0.094;
        vec2 tg = vec2(trackH(vP.xz + vec2(E, 0.0)) - trackH(vP.xz - vec2(E, 0.0)), trackH(vP.xz + vec2(0.0, E)) - trackH(vP.xz - vec2(0.0, E))) / (2.0 * E);
        n = normalize(n + vec3(-tg.x, 0.0, -tg.y) * 1.4 * (1.0 - smoothstep(40.0, 70.0, vD)));
        alb *= mix(vec3(1.0), vec3(0.86, 0.9, 1.0), clamp(-th * 7.0, 0.0, 1.0));
        // the inside wall is shaded whatever the sun, so the dark side swaps with the turn
        vec3 tt = trackT(vP.xz);
        alb *= mix(vec3(1.0), vec3(0.72, 0.79, 0.95), tt.b * min(1.0, tt.r * 3.0));
      }
      if (vCov.y + dith > 0.5) alb = uRock;
      float far = smoothstep(uTreeFar * 0.6, uTreeFar, vD);
      if (far > 0.0) {
        vec2 hu = (vP.xz - uSnowG.xy) / uSnowG.zw;
        bool nearby = hu.x > 0.0 && hu.y > 0.0 && hu.x < 1.0 && hu.y < 1.0;
        vec2 hill = nearby ? texture2D(uHillN, hu).rg : texture2D(uHillF, (vP.xz - uHillG.xy) / uHillG.zw).rg;
        float streak = 0.0;
        if (nearby) { streak = hill.g; hill.g = 0.0; }
        // broken into patches, snow showing between them
        float pt = (vnoise(vP.xz / 70.0) - 0.5) * 0.4 + (vnoise(vP.xz / 24.0) - 0.5) * 0.4 + (vnoise(vP.xz / 9.0) - 0.5) * 0.4;
        alb = mix(alb, uScrub, smoothstep(0.42, 0.58, hill.r + pt * step(0.02, hill.r)) * far * 0.85);
        alb = mix(alb, uForest, smoothstep(0.3, 0.55, hill.g + pt * step(0.02, hill.g)) * far * 0.85);
        alb = mix(alb, uForest, clamp(vCov.z, 0.0, 1.0) * far * 0.85);
        alb = mix(alb, uAspen, smoothstep(0.3, 0.6, vCov.w + pt * step(0.02, vCov.w)) * (1.0 - streak) * far * 0.7);
      }
      // red sandstone where the satellite saw it, showing on the steep faces in bands, snow on the ledges between
      if (!groomed) {
        vec2 ru = (vP.xz - uSnowG.xy) / uSnowG.zw;
        bool rin = ru.x > 0.0 && ru.y > 0.0 && ru.x < 1.0 && ru.y < 1.0;
        float red = rin ? texture2D(uRedN, ru).r : texture2D(uRedF, (vP.xz - uHillG.xy) / uHillG.zw).r;
        float steep = rin ? 1.0 - smoothstep(0.62, 0.86, fn.y) : 1.0 - smoothstep(0.8, 0.95, fn.y);
        float rr = smoothstep(0.15, 0.45, red + (vnoise(vP.xz / 40.0) - 0.5) * 0.3) * steep;
        if (rr > 0.0) {
          float bnd = fract(vP.y / (rin ? 9.0 : 22.0) + vnoise(vP.xz / 90.0) * 0.8);
          vec3 rc = bnd < 0.5 ? vec3(0.56, 0.29, 0.21) : bnd < 0.8 ? vec3(0.44, 0.22, 0.17) : bnd < 0.94 ? vec3(0.62, 0.4, 0.3) : alb;
          alb = mix(alb, rc, clamp(rr * 1.3, 0.0, 1.0));
        }
      }
      vec3 l = uSunC * band(max(0.0, dot(n, uSun))) * (1.0 - shade(vP)) + uSky * (0.4 + 0.2 * n.y) + lamps(vP, n);
      gl_FragColor = vec4(finish(alb, l, vD, 1.0), 1.0);
    }`,
});

// 320 m chunks near the camera, merged 4 x 4 far away, each LOD built on demand. Skirts hide cracks between LODs.
const NCX = Math.ceil((NX - 1) / CHUNK), NCZ = Math.ceil((NZ - 1) / CHUNK);
const chunks = [];
function buildChunk(ch, level) {
  const step = LOD_STEPS[level];
  const is = [], js = [];
  for (let i = ch.i0; i < ch.i1; i += step) is.push(i);
  is.push(ch.i1);
  for (let j = ch.j0; j < ch.j1; j += step) js.push(j);
  js.push(ch.j1);
  const nx = is.length, nz = js.length;
  const ring = 2 * (nx + nz) - 4;
  const n = nx * nz + 2 * ring;
  const pos = new Float32Array(n * 3), cov = new Float32Array(n * 4), nrm = new Float32Array(n * 3);
  const put = (v, i, j, drop, skirt) => {
    const k = j * NX + i;
    pos[v * 3] = X0 + i * CELL; pos[v * 3 + 1] = H[k] - drop; pos[v * 3 + 2] = Z0 + j * CELL;
    cov[v * 4] = runDist(k); cov[v * 4 + 1] = isRock(k); cov[v * 4 + 2] = conifer(k); cov[v * 4 + 3] = aspen(k);
    // smooth normals (y 2 on the surface, 1 on skirts, so only skirts are pushed back)
    const ys = skirt ? 1 : 2;
    nrm[v * 3] = -ys * (gridH(i + 1, j) - gridH(i - 1, j)) / (2 * CELL);
    nrm[v * 3 + 1] = ys;
    nrm[v * 3 + 2] = -ys * (gridH(i, j + 1) - gridH(i, j - 1)) / (2 * CELL);
  };
  for (let b = 0; b < nz; b++) for (let a = 0; a < nx; a++) put(b * nx + a, is[a], js[b], 0);
  const idx = [];
  for (let b = 0; b < nz - 1; b++) {
    for (let a = 0; a < nx - 1; a++) {
      const v = b * nx + a;
      if ((a + b) & 1) idx.push(v, v + nx, v + 1, v + 1, v + nx, v + nx + 1);
      else idx.push(v, v + nx, v + nx + 1, v, v + nx + 1, v + 1);
    }
  }
  // skirt: copy the edge loop and drop a second copy below it
  const loop = [];
  for (let a = 0; a < nx; a++) loop.push(a);
  for (let b = 1; b < nz; b++) loop.push(b * nx + nx - 1);
  for (let a = nx - 2; a >= 0; a--) loop.push((nz - 1) * nx + a);
  for (let b = nz - 2; b > 0; b--) loop.push(b * nx);
  const drop = step * CELL * 1.5 + 4;
  loop.forEach((v, q) => {
    put(nx * nz + q, is[v % nx], js[Math.floor(v / nx)], 0, true);
    put(nx * nz + ring + q, is[v % nx], js[Math.floor(v / nx)], drop, true);
  });
  for (let q = 0; q < ring; q++) {
    const a = nx * nz + q, b = nx * nz + (q + 1) % ring, a2 = a + ring, b2 = b + ring;
    idx.push(a, a2, b, b, a2, b2, a, b, a2, b, b2, a2);   // both windings
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aCov', new THREE.BufferAttribute(cov, 4));
  geo.setAttribute('aN', new THREE.BufferAttribute(nrm, 3));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, terrainMat);
  mesh.matrixAutoUpdate = false;
  scene.add(mesh);
  return mesh;
}
const piece = (i0, j0, i1, j1) => ({ i0, j0, i1: Math.min(i1, NX - 1), j1: Math.min(j1, NZ - 1), meshes: [], level: -1 });
for (let sj = 0; sj < NCZ; sj += SUPER) {
  for (let si = 0; si < NCX; si += SUPER) {
    const sup = piece(si * CHUNK, sj * CHUNK, (si + SUPER) * CHUNK, (sj + SUPER) * CHUNK);
    sup.kids = [];
    for (let cj = sj; cj < Math.min(sj + SUPER, NCZ); cj++) {
      for (let ci = si; ci < Math.min(si + SUPER, NCX); ci++) sup.kids.push(piece(ci * CHUNK, cj * CHUNK, (ci + 1) * CHUNK, (cj + 1) * CHUNK));
    }
    chunks.push(sup);
  }
}
// ---------- Work queue ----------
// Heavy builds (terrain sizes, run meshes, tree pages) wait here and run nearest first, WORK_MS a frame, so arriving
// somewhere new is spread over frames. Whatever is showing stays until its replacement is built.
export const WORK_MS = 3, work = new Map();
export function queueWork(key, d, run) {
  const w = work.get(key);
  if (w) w.d = d; else work.set(key, { d, run });
}
// one queue key per (object, level)
export const workKey = (o, level) => ((o.workKeys ||= [])[level] ||= {});
export function runWork() {
  const t0 = performance.now();
  while (work.size && (state.workAll || performance.now() - t0 < WORK_MS)) {
    let bk, bw;
    for (const [k, w] of work) if (!bw || w.d < bw.d) { bk = k; bw = w; }
    work.delete(bk);
    bw.run();
  }
}
const pieceDist = (p, cx, cz) => Math.hypot(Math.max(0, X0 + p.i0 * CELL - cx, cx - X0 - p.i1 * CELL), Math.max(0, Z0 + p.j0 * CELL - cz, cz - Z0 - p.j1 * CELL));
function showPiece(p, level) {
  if (level === p.level) return;
  if (level >= 0 && !p.meshes[level]) p.meshes[level] = buildChunk(p, level);
  p.meshes.forEach((m, l) => { if (m) m.visible = l === level; });
  // free the finest LOD once the piece is well away
  if (level !== 0 && level !== 1 && p.meshes[0]) { scene.remove(p.meshes[0]); p.meshes[0].geometry.dispose(); p.meshes[0] = null; }
  p.level = level;
}
// true once a piece's mesh at this level exists; otherwise queue it (or, with nothing of the area showing, build it now)
function terrainReady(p, level, d, now) {
  if (level < 0 || p.meshes[level]) return true;
  if (now || state.workAll) { p.meshes[level] = buildChunk(p, level); return true; }
  queueWork(workKey(p, level), d, () => { if (!p.meshes[level]) { p.meshes[level] = buildChunk(p, level); p.meshes[level].visible = false; } });
  return false;
}
export function updateTerrain() {
  const cx = camera.position.x, cz = camera.position.z;
  for (const sup of chunks) {
    const d = pieceDist(sup, cx, cz), kidsShown = sup.kids.some((k) => k.level >= 0);
    if (d >= LOD_DIST[1]) {
      const level = d < LOD_DIST[2] ? 2 : d < LOD_DIST[3] ? 3 : 4;
      if (!terrainReady(sup, level, d, sup.level < 0 && !kidsShown)) continue;
      showPiece(sup, level);
      for (const k of sup.kids) showPiece(k, -1);
    } else {
      const dk = sup.kids.map((k) => pieceDist(k, cx, cz)), lv = dk.map((v) => v < LOD_DIST[0] ? 0 : v < LOD_DIST[1] ? 1 : 2);
      const ok = sup.kids.map((k, n) => terrainReady(k, lv[n], dk[n], sup.level < 0 && k.level < 0));
      // the far piece stays until every kid can replace it
      if (!kidsShown && sup.level >= 0 && !ok.every(Boolean)) continue;
      showPiece(sup, -1);
      sup.kids.forEach((k, n) => { if (ok[n]) showPiece(k, lv[n]); });
    }
  }
}

// Surrounding peaks to ~25 km from the 100 m data, with a hole under the 10 m mountain: 200 m triangles within 3 km,
// 400 m to 8 km, 800 m past that. 1.6 km blocks, skirts where sizes differ, one draw.
{
  const S = 2, nx = Math.floor((FAR.nx - 1) / S) + 1, nz = Math.floor((FAR.nz - 1) / S) + 1, cell = FAR.cell * S, B = 8;
  const inner = (x, z, m) => x > X0 + m && x < X1 - m && z > Z0 + m && z < Z1 - m;
  const hk = (a, b) => FH[clamp(b * S, 0, FAR.nz - 1) * FAR.nx + clamp(a * S, 0, FAR.nx - 1)];
  const pos = [], cov = [], nrm = [], idx = [];
  const put = (i, j, drop, skirt) => {
    const x = FAR.x0 + i * cell, z = FAR.z0 + j * cell, h = hk(i, j);
    const gx = (hk(i + 1, j) - hk(i - 1, j)) / (2 * cell), gz = (hk(i, j + 1) - hk(i, j - 1)) / (2 * cell), slope = Math.hypot(gx, gz);
    // tucked under the 10 m mountain where they overlap
    const out = Math.hypot(Math.max(X0 - x, 0, x - X1), Math.max(Z0 - z, 0, z - Z1));
    pos.push(x, h - 14 * clamp(1 - out / 800, 0, 1) - drop, z);
    cov.push(60, slope > 0.85 ? 1 : 0, 0, 0);
    if (skirt) nrm.push(-gx, 1, -gz); else nrm.push(0, 0, 0);
    return pos.length / 3 - 1;
  };
  const stepOf = (bi, bj) => {
    if (bi < 0 || bj < 0 || bi >= nx - 1 || bj >= nz - 1) return 0;
    const i1 = Math.min(bi + B, nx - 1), j1 = Math.min(bj + B, nz - 1);
    const out = Math.hypot(Math.max(X0 - FAR.x0 - i1 * cell, 0, FAR.x0 + bi * cell - X1), Math.max(Z0 - FAR.z0 - j1 * cell, 0, FAR.z0 + bj * cell - Z1));
    return out < 3000 ? 1 : out < 8000 ? 2 : 4;
  };
  for (let bj = 0; bj < nz - 1; bj += B) {
    for (let bi = 0; bi < nx - 1; bi += B) {
      const i1 = Math.min(bi + B, nx - 1), j1 = Math.min(bj + B, nz - 1), step = stepOf(bi, bj);
      const is = [], js = [];
      for (let i = bi; i < i1; i += step) is.push(i);
      is.push(i1);
      for (let j = bj; j < j1; j += step) js.push(j);
      js.push(j1);
      const w = is.length, v0 = pos.length / 3;
      for (const j of js) for (const i of is) put(i, j, 0);
      for (let b = 0; b < js.length - 1; b++) {
        for (let a = 0; a < w - 1; a++) {
          if (inner(FAR.x0 + (is[a] + is[a + 1]) / 2 * cell, FAR.z0 + (js[b] + js[b + 1]) / 2 * cell, 260)) continue;
          const v = v0 + b * w + a;
          idx.push(v, v + w, v + 1, v + 1, v + w, v + w + 1);
        }
      }
      // skirt only where the neighbor block is another size
      const drop = step * cell * 0.6 + 20;
      const skirt = (pts) => {
        const top = pts.map(([i, j]) => put(i, j, 0, true)), bot = pts.map(([i, j]) => put(i, j, drop, true));
        for (let q = 0; q < pts.length - 1; q++) {
          const a = top[q], b = top[q + 1], a2 = bot[q], b2 = bot[q + 1];
          idx.push(a, a2, b, b, a2, b2, a, b, a2, b, b2, a2);
        }
      };
      const other = (n) => n > 0 && n !== step;
      if (other(stepOf(bi, bj - B))) skirt(is.map((i) => [i, bj]));
      if (other(stepOf(bi, bj + B))) skirt(is.map((i) => [i, j1]));
      if (other(stepOf(bi - B, bj))) skirt(js.map((j) => [bi, j]));
      if (other(stepOf(bi + B, bj))) skirt(js.map((j) => [i1, j]));
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('aCov', new THREE.BufferAttribute(new Float32Array(cov), 4));
  geo.setAttribute('aN', new THREE.BufferAttribute(new Float32Array(nrm), 3));
  geo.setIndex(idx);
  const m = new THREE.Mesh(geo, terrainMat);
  m.frustumCulled = false;
  scene.add(m);
}
export const canvas = renderer.domElement;
