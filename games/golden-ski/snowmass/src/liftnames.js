// The lift's name on both sides of each station, at the end toward the line, from Jack's photos: big rounded capitals on
// High Alpine, a snowflake and plain white lettering on the others. One canvas, one mesh, one draw.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { LIGHT, LIGHT_GLSL, scene } from './scene.js';
import { RING_FAR } from './buildings.js';

const ROW = 48, WIDE = 512, END = 0.6;           // px a name's row and the canvas width; m from the letters to the pod's end
const BIG = ['High Alpine'];

function flake(g, x, y, r) {
  g.lineWidth = 2.5; g.beginPath();
  for (let k = 0; k < 6; k++) {
    const c = Math.cos(k * Math.PI / 3 + Math.PI / 6), s = Math.sin(k * Math.PI / 3 + Math.PI / 6), m = r * 0.6, b = r * 0.32;
    g.moveTo(x, y); g.lineTo(x + c * r, y + s * r);
    for (const t of [1, -1]) { g.moveTo(x + c * m, y + s * m); g.lineTo(x + c * (m + b * 0.6) - s * b * t, y + s * (m + b * 0.6) + c * b * t); }
  }
  g.stroke();
}
// draws one name from the left of its row; returns its width in px
function letter(g, name, y) {
  g.textBaseline = 'middle'; g.lineJoin = g.lineCap = 'round';
  if (BIG.includes(name)) {
    g.font = '900 40px "Arial Narrow", Arial, sans-serif';
    const t = name.toUpperCase().split('').join('\u200a'), k = 0.82;
    g.save(); g.translate(4, y); g.scale(k, 1); g.lineWidth = 3;
    g.fillText(t, 0, 1); g.strokeText(t, 0, 1); g.restore();
    return 8 + g.measureText(t).width * k;
  }
  flake(g, 15, y, 12);
  g.lineWidth = 2; g.beginPath(); g.moveTo(36, y + 13); g.lineTo(41, y - 13); g.stroke();
  g.font = '600 32px "Trebuchet MS", "Segoe UI", Roboto, sans-serif';
  g.fillText(name, 50, y + 1);
  return 54 + g.measureText(name).width;
}

// stations: { name, m, hw, y0, y1, in1, L }: placement matrix, half width at the strip's foot, its foot and top, how far its
// top leans in, pod length
export function addLiftNames(stations) {
  const names = [...new Set(stations.map((s) => s.name))], cv = document.createElement('canvas');
  cv.width = WIDE; cv.height = ROW * names.length;
  const g = cv.getContext('2d');
  g.fillStyle = g.strokeStyle = '#fff';
  const wide = names.map((n, i) => Math.min(WIDE, letter(g, n, (i + 0.5) * ROW)));
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 4;
  const pos = [], nrm = [], uv = [], v = new THREE.Vector3(), nm = new THREE.Vector3();
  for (const s of stations) {
    const i = names.indexOf(s.name), h = Math.hypot(s.y1 - s.y0, s.in1), w = Math.min(wide[i] * h / ROW, s.L - 2 * END);
    const za = -s.L + END, zb = za + w, u1 = wide[i] / WIDE, v1 = 1 - i / names.length, v0 = v1 - 1 / names.length, out = 0.03;
    for (const sx of [1, -1]) {
      // read from outside: on the + side the line end is on the right
      const [zl, zr] = sx > 0 ? [zb, za] : [za, zb], lo = s.hw + out, hi = s.hw - s.in1 + out;
      const c = [[lo, s.y0, zl, 0, v0], [lo, s.y0, zr, u1, v0], [hi, s.y1, zr, u1, v1], [hi, s.y1, zl, 0, v1]];
      nm.set(sx * (s.y1 - s.y0), s.in1, 0).normalize().transformDirection(s.m);
      for (const k of [0, 1, 2, 0, 2, 3]) {
        const [x, y, z, a, b] = c[k];
        v.set(sx * x, y, z).applyMatrix4(s.m);
        pos.push(v.x, v.y, v.z); nrm.push(nm.x, nm.y, nm.z); uv.push(a, b);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const mat = new THREE.ShaderMaterial({
    uniforms: Object.assign({ uNames: { value: tex } }, LIGHT), transparent: true, depthWrite: false,
    vertexShader: `
      varying vec2 vUv; varying vec3 vP; varying vec3 vN; varying float vD;
      void main() {
        vUv = uv; vP = position; vN = normal;
        vec4 mv = viewMatrix * vec4(position, 1.0);
        vD = -mv.z;
        mv.xyz *= 0.998;                              // in front of the skirt at any distance
        gl_Position = vD > ${RING_FAR}.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
      }`,
    fragmentShader: `
      ${LIGHT_GLSL}
      uniform sampler2D uNames;
      varying vec2 vUv; varying vec3 vP; varying vec3 vN; varying float vD;
      void main() {
        float a = texture2D(uNames, vUv).a;
        if (a < 0.05) discard;
        vec3 l = uSunC * band(max(0.0, dot(vN, uSun))) + uSky * (0.35 + 0.35 * vN.y) + lamps(vP, vN) * 1.2 + 0.05;
        gl_FragColor = vec4(finish(vec3(0.95), l, vD, 1.25), a);
      }`,
  });
  scene.add(new THREE.Mesh(geo, mat));
}
