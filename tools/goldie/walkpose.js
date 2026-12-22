// TOTK reference (Jack's clip, 2026-12-19): run nearly upright, hands low and relaxed, moderate heel lift; sprint leans
// well forward with arms pumping and a long stride.
// On-foot gait cycles for the two-layer sprites: walk, run and sprint, 12 phases each (phase 0 = left foot strikes).
// Legs and upper body render as separate layers (setPart): the jacket hem overlaps the pants, so the upper layer drawn
// on top hides the seam. Frames are centred on the hips, not the feet, so a gait cycle doesn't slide on the card.
// Body frame: x = her left, y = up, z = forward.
// Joint angles through one stride (phase 0 = this foot strikes, the other leg is half a cycle on), from published
// gait norms (walking: Perry; running and sprinting: Novacheck), in degrees. hip + = thigh forward, knee = bend,
// foot + = toes up. Points are [phase, angle], eased between.
const GAIT = {
  walk: {
    hip: [[0, 22], [0.12, 20], [0.3, 6], [0.5, -10], [0.6, -6], [0.72, 10], [0.87, 24], [1, 22]],
    knee: [[0, 4], [0.15, 16], [0.4, 4], [0.6, 36], [0.72, 55], [0.87, 25], [1, 4]],
    foot: [[0, 10], [0.1, 0], [0.48, -4], [0.6, -18], [0.7, -6], [0.88, 2], [1, 10]],
    lean: 0.04, B: 16, elbow: 6, bend: 4, twist: 4,   // arms hang and sway at her sides (Jack)
  },
  // TOTK run (Jack's clip): nearly upright, hands low and relaxed, moderate heel lift
  run: {
    hip: [[0, 26], [0.2, 8], [0.4, -12], [0.55, 2], [0.75, 30], [0.9, 30], [1, 26]],
    knee: [[0, 18], [0.15, 36], [0.4, 14], [0.55, 50], [0.7, 78], [0.87, 40], [1, 18]],
    foot: [[0, 4], [0.15, 0], [0.4, -24], [0.6, -12], [0.85, 0], [1, 4]],
    lean: 0.15, B: 26, elbow: 70, bend: 10, twist: 8,
  },
  // TOTK sprint: leans well forward, arms pumping, long stride
  sprint: {
    hip: [[0, 34], [0.18, 6], [0.35, -16], [0.55, 18], [0.75, 48], [0.9, 42], [1, 34]],
    knee: [[0, 22], [0.15, 40], [0.35, 18], [0.55, 80], [0.7, 96], [0.88, 50], [1, 22]],
    foot: [[0, -4], [0.35, -30], [0.6, -18], [0.9, -4], [1, -4]],
    lean: 0.5, B: 55, elbow: 90, bend: 10, twist: 12,
  },
};
// ski boots: stiff ankles (Jack D1: BOTW stride, a bit heavier)
const BOOT_ANKLE = 0.6;
function curve(pts, t) {
  t = ((t % 1) + 1) % 1;
  for (let i = 1; i < pts.length; i++) if (t <= pts[i][0]) {
    const [a, va] = pts[i - 1], [b, vb] = pts[i], u = (t - a) / (b - a), e = u * u * (3 - 2 * u);
    return va + (vb - va) * e;
  }
  return pts[pts.length - 1][1];
}
function gaitPose(g, phase) {
  const G = GAIT[g], r = Math.PI / 180, t = phase * 2 * Math.PI;
  const leg = (ph) => {
    const th = curve(G.hip, ph) * r, k = curve(G.knee, ph) * r;
    return { thigh: V(0, -Math.cos(th), Math.sin(th)), shin: V(0, -Math.cos(th - k), Math.sin(th - k)), foot: curve(G.foot, ph) * BOOT_ANKLE };
  };
  const L = leg(phase), R = leg(phase + 0.5);
  const arm = (off, sx) => {
    const a = -G.B * r * Math.sin(t + off);                             // opposite the leg on the same side
    const e = (G.elbow + G.bend * Math.max(0, Math.sin(t + off + Math.PI))) * r;
    return { arm: V(sx * 0.18, -Math.cos(a), Math.sin(a)), fore: V(sx * 0.12, -Math.cos(a + e), Math.sin(a + e)) };
  };
  const aL = arm(0, 1), aR = arm(Math.PI, -1);
  return {
    rot: { yaw: 0, roll: 0, pitch: 0 }, look: G.twist * Math.sin(t),
    torso: V(0, 1, G.lean), head: V(0, 1, G.lean * 0.4),
    thigh: [V(0.06, L.thigh.y, L.thigh.z), V(-0.06, R.thigh.y, R.thigh.z)], shin: [L.shin, R.shin],
    arm: [aL.arm, aR.arm], fore: [aL.fore, aR.fore], footPitch: [L.foot, R.foot],
    pole: [V(0, -1, 0), V(0, -1, 0)], skiYaw: [0, 0],
  };
}
for (const g in GAIT) for (let i = 0; i < 12; i++) POSES[`${g}${i}`] = gaitPose(g, i / 12);   // 12 frames a stride
POSES.idle = gaitPose('walk', 0.3);
POSES.idle.thigh = [V(0.07, -1, 0.02), V(-0.07, -1, 0.02)]; POSES.idle.shin = [V(0, -1, 0), V(0, -1, 0)]; POSES.idle.footPitch = [0, 0];
POSES.idle.arm = [V(0.2, -1, 0.05), V(-0.2, -1, 0.05)]; POSES.idle.fore = [V(0.15, -1, 0.35), V(-0.15, -1, 0.35)]; POSES.idle.look = 0;

// The jump (Jack A1 C1): crouch to take off, legs tucked in the air (one higher, as Link does), knees bent on landing.
// thigh/shin from hip angle (+ forward) and knee bend, degrees; arms as body-frame directions (x her left).
const legAt = (sx, hip, knee) => { const r = Math.PI / 180, th = hip * r, k = knee * r; return [V(sx * 0.06, -Math.cos(th), Math.sin(th)), V(0, -Math.cos(th - k), Math.sin(th - k))]; };
function jumpPose(lean, L, R, arm, fore) {
  const p = gaitPose('walk', 0), a = legAt(1, ...L), b = legAt(-1, ...R);
  Object.assign(p, { torso: V(0, 1, lean), head: V(0, 1, lean * 0.3), thigh: [a[0], b[0]], shin: [a[1], b[1]], footPitch: [-6, -6], look: 0,
    arm: [V(arm[0], arm[1], arm[2]), V(-arm[0], arm[1], arm[2])], fore: [V(fore[0], fore[1], fore[2]), V(-fore[0], fore[1], fore[2])] });
  return p;
}
POSES.jump_crouch = jumpPose(0.6, [48, 85], [44, 80], [0.2, -0.85, -0.45], [0.15, -0.9, -0.2]);
POSES.jump_air = jumpPose(0.2, [70, 100], [-12, 45], [0.6, -0.5, 0.3], [0.45, -0.25, 0.6]);
POSES.jump_land = jumpPose(0.5, [42, 78], [38, 72], [0.35, -0.55, 0.55], [0.25, -0.35, 0.8]);

// no skis or poles on foot; frames centred on the hips (x, z), feet on the snow (y)
const _gpose = window.pose;
window.pose = function (name) {
  _gpose(name);
  poles.forEach(m => { m.visible = false; m.userData.hidden = true; });
  const p = POSES[name];
  if (p.footPitch) ['Left', 'Right'].forEach((s, i) => {
    // the foot along the ground, pitched (toes up +); its forward is the body's, levelled
    // keep the rest pitch of the ankle->toe bone (it points down at rest), and never lift the toes (Jack: no toes-up)
    const rest = Math.asin(footBind[i].y), a = rest + Math.min(0, p.footPitch[i]) * Math.PI / 180;
    aim(bones[s + 'Foot'], bones[s + 'ToeBase'], footBind[i].clone().setY(0).normalize().multiplyScalar(Math.cos(a)).setY(Math.sin(a)).normalize());
  });
  scene.updateMatrixWorld(true);
  // stand on the boot soles (the skis no longer set the ground): lowest boot vertex at y = 0
  const body = skinned, pos = body.geometry.attributes.position, v = new THREE.Vector3();
  if (!window._bootIdx) {
    const si = body.geometry.attributes.skinIndex, names = body.skeleton.bones.map(b => b.name.replace('mixamorig', '').replace(':', ''));
    window._bootIdx = []; for (let i = 0; i < pos.count; i++) if (/Foot|Toe/.test(names[si.getX(i)])) window._bootIdx.push(i);
  }
  let minY = 1e9; for (const i of window._bootIdx) { v.fromBufferAttribute(pos, i); body.boneTransform(i, v); v.applyMatrix4(body.matrixWorld); minY = Math.min(minY, v.y); }
  const h = bones.Hips.getWorldPosition(new THREE.Vector3());
  model.position.x -= h.x; model.position.z -= h.z; model.position.y -= minY;
  scene.updateMatrixWorld(true);
};

// The layers: the jacket (gold in the texture) and everything above it is the upper body; the pants and boots
// below it are the legs. The upper layer is drawn on top, so its hem covers the top of the pants.
let parts = null;
window.setPart = function (which) {
  if (!parts) {
    const body = skinned, g = body.geometry, n = g.attributes.position.count, legs = new Uint8Array(n);
    const img = body.material.map.image, cv = document.createElement('canvas');
    cv.width = img.width; cv.height = img.height; const cx = cv.getContext('2d'); cx.drawImage(img, 0, 0);
    const px = cx.getImageData(0, 0, img.width, img.height).data, uv = g.attributes.uv;
    const hipY = bones.Hips.getWorldPosition(new THREE.Vector3()).y, v = new THREE.Vector3();
    const si = g.attributes.skinIndex, sw = g.attributes.skinWeight, G4 = ['getX', 'getY', 'getZ', 'getW'];
    const names = body.skeleton.bones.map(b => b.name.replace('mixamorig', '').replace(':', ''));
    for (let i = 0; i < n; i++) {
      const x = Math.min(img.width - 1, Math.floor(uv.getX(i) * img.width)), y = Math.min(img.height - 1, Math.floor(uv.getY(i) * img.height));
      const o = (y * img.width + x) * 4, r = px[o], gg = px[o + 1], b = px[o + 2];
      const gold = r > 120 && r > b * 1.6 && gg > b * 1.2;
      v.fromBufferAttribute(g.attributes.position, i); body.boneTransform(i, v); v.applyMatrix4(body.matrixWorld);
      let best = 0, bw = -1; for (let k = 0; k < 4; k++) { const w = sw[G4[k]](i); if (w > bw) { bw = w; best = si[G4[k]](i); } }
      legs[i] = !gold && /Hips|UpLeg|Leg|Foot|Toe/.test(names[best]) && v.y < hipY + 0.05 ? 1 : 0;
    }
    const idx = g.index ? g.index.array : [...Array(n).keys()], A = [], B = [];
    for (let k = 0; k < idx.length; k += 3) {
      const s = legs[idx[k]] + legs[idx[k + 1]] + legs[idx[k + 2]];
      (s === 3 ? A : B).push(idx[k], idx[k + 1], idx[k + 2]);
    }
    const mk = (list) => {
      const gg = g.clone(); gg.setIndex(list);
      const m = new THREE.SkinnedMesh(gg, body.material); m.frustumCulled = false;
      scene.add(m); m.bind(body.skeleton, body.bindMatrix); return m;
    };
    parts = { all: body, legs: mk(A), upper: mk(B) };
  }
  for (const k of ['all', 'legs', 'upper']) parts[k].visible = k === which;
  skinned = parts[which];
};
