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

// The jump, second pass (Jack 2026-12-21: more poses for the levels of jump, like BOTW). Three jumps by her speed at
// take-off, each with its own rise, peak and fall, plus a long fall and three landings:
//   hop (standing): jump_crouch, hop_rise, hop_rise2, hop_apex, hop_fall, hop_fall2, land_soft
//   leap (running): leap_push, leap_rise, leap_apex, leap_fall, land_run     (_r: right leg leads, _l: left)
//   dash (sprinting): dash_rise, dash_apex, dash_fall                        (_r / _l; shares leap_push and land_run)
//   fall_long (off a drop, or a long time in the air), land_hard (after one)
// Legs: [hip, knee, foot] in degrees (hip + = thigh forward, knee = bend, foot - = toes down). Arms: upper arm and
// forearm directions in her body frame (x her left, y up, z forward), written for her LEFT arm; the right mirrors
// unless given.
const legAt = (sx, hip, knee) => { const r = Math.PI / 180, th = hip * r, k = knee * r; return [V(sx * 0.06, -Math.cos(th), Math.sin(th)), V(0, -Math.cos(th - k), Math.sin(th - k))]; };
function jumpPose(lean, L, R, armL, foreL, armR, foreR) {
  const p = gaitPose('walk', 0), a = legAt(1, L[0], L[1]), b = legAt(-1, R[0], R[1]);
  armR = armR || [-armL[0], armL[1], armL[2]]; foreR = foreR || [-foreL[0], foreL[1], foreL[2]];
  Object.assign(p, { torso: V(0, 1, lean), head: V(0, 1, lean * 0.3), thigh: [a[0], b[0]], shin: [a[1], b[1]],
    footPitch: [L[2] || 0, R[2] || 0], look: 0,
    arm: [V(...armL), V(...armR)], fore: [V(...foreL), V(...foreR)] });
  return p;
}
// the same pose with left and right swapped
function flipped(p) {
  const m = (v) => V(-v.x, v.y, v.z), sw = (a) => [m(a[1]), m(a[0])];
  return Object.assign({}, p, { thigh: sw(p.thigh), shin: sw(p.shin), arm: sw(p.arm), fore: sw(p.fore), footPitch: [p.footPitch[1], p.footPitch[0]], look: -p.look });
}
const FWD = [0.15, -0.35, 0.8], FWD_F = [0.1, 0.25, 0.8], BACK = [0.25, -0.65, -0.6], BACK_F = [0.2, -0.85, -0.45];
const RUN_A = [0.15, -0.75, 0.45], RUN_F = [0.1, -0.1, 0.9];
const R_ = (v) => [-v[0], v[1], v[2]];
// standing hop
POSES.jump_crouch = jumpPose(0.35, [36, 62], [32, 56], [0.2, -0.9, -0.3], [0.15, -0.8, 0.1]);
// her arms lift through the hop and are highest as she comes down (Jack 2027-01-01), two frames each way
POSES.hop_rise = jumpPose(0.06, [4, 6, -25], [-4, 8, -25], [0.22, -0.85, 0.3], [0.15, -0.3, 0.85]);
POSES.hop_rise2 = jumpPose(0.07, [12, 18, -22], [2, 14, -22], [0.35, -0.7, 0.35], [0.3, -0.05, 0.85]);
POSES.hop_apex = jumpPose(0.1, [28, 46, -8], [18, 34, -8], [0.5, -0.6, 0.3], [0.45, 0.1, 0.75]);
POSES.hop_fall = jumpPose(0.06, [18, 26, -10], [8, 16, -10], [0.65, -0.45, 0.2], [0.6, 0.25, 0.5]);
POSES.hop_fall2 = jumpPose(0.08, [12, 16, -10], [6, 10, -10], [0.5, -0.65, 0.2], [0.4, -0.15, 0.7]);
POSES.land_soft = jumpPose(0.3, [32, 58], [28, 52], [0.25, -0.8, 0.3], [0.2, -0.4, 0.8]);
// long fall and the landing after it
POSES.fall_long = jumpPose(0.02, [26, 46, -15], [8, 34, -15], [0.7, 0.3, 0.15], [0.55, 0.7, 0.2], [-0.8, 0.15, -0.1], [-0.75, 0.5, -0.05]);
POSES.land_hard = jumpPose(0.8, [78, 128], [72, 122], [0.3, -0.75, 0.55], [0.25, -0.92, 0.35]);
// running leap and sprint leap: right leg leads (her left arm comes forward); _l is the same flipped
const LEAPS = {
  leap_push: jumpPose(0.25, [-20, 8, -25], [40, 70], RUN_A, RUN_F, R_(BACK), R_(BACK_F)),
  leap_rise: jumpPose(0.22, [-25, 28, -20], [42, 62, -5], RUN_A, RUN_F, R_(BACK), R_(BACK_F)),
  leap_apex: jumpPose(0.16, [-28, 45, -20], [40, 40, -5], [0.3, -0.8, 0.35], [0.25, -0.3, 0.8], [-0.35, -0.85, -0.2], [-0.3, -0.7, 0.2]),
  leap_fall: jumpPose(0.1, [-8, 35, -12], [34, 12], [0.35, -0.8, 0.15], [0.3, -0.4, 0.7]),
  land_run: jumpPose(0.25, [-15, 45, -12], [30, 38], RUN_A, RUN_F, R_(BACK), R_(BACK_F)),
  dash_rise: jumpPose(0.5, [-32, 20, -28], [50, 80, -5], FWD, FWD_F, R_(BACK), R_(BACK_F)),
  dash_apex: jumpPose(0.4, [-40, 60, -25], [50, 40, -5], [0.2, -0.5, 0.75], [0.15, 0.2, 0.9], [-0.25, -0.7, -0.6], [-0.2, -0.85, -0.4]),
  dash_fall: jumpPose(0.28, [-12, 45, -12], [44, 18], [0.35, -0.75, 0.25], [0.3, -0.3, 0.75]),
};
for (const k in LEAPS) { POSES[k + '_r'] = LEAPS[k]; POSES[k + '_l'] = flipped(LEAPS[k]); }

// no skis or poles on foot; frames centred on the hips (x, z), feet on the snow (y)
const _gpose = window.pose;
window.pose = function (name) {
  fixUnderarm();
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
