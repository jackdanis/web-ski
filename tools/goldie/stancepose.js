// Going straight: athletic, and low and compact at speed (slow, she stands: stand). And the racing tuck leaning into a turn.
Object.assign(POSES, {
  ready: { // athletic: knees and hips bent, hands forward and apart
    rot: { yaw: 0, roll: 0, pitch: 0 }, torso: V(0, 1, 0.55), head: V(0, 1, 0.2),
    thigh: [V(0.13, -0.9, 0.6), V(-0.13, -0.9, 0.6)], shin: [V(0.01, -1, -0.5), V(-0.01, -1, -0.5)],
    arm: [V(0.5, -0.9, 0.5), V(-0.5, -0.9, 0.5)], fore: [V(0.15, -0.25, 1), V(-0.15, -0.25, 1)],
    pole: [V(0.3, -0.8, -0.8), V(-0.3, -0.8, -0.8)], skiYaw: [0, 0],
  },
  fast: { // at speed, no tuck: feet a little apart, deep knees, back lower, hands driving forward, poles back in the wind
    rot: { yaw: 0, roll: 0, pitch: 0 }, torso: V(0, 0.8, 0.85), head: V(0, 1, 0.4),
    thigh: [V(0.17, -0.65, 0.85), V(-0.17, -0.65, 0.85)], shin: [V(0.01, -1, -0.68), V(-0.01, -1, -0.68)],
    arm: [V(0.5, -0.75, 0.75), V(-0.5, -0.75, 0.75)], fore: [V(0, -0.12, 1), V(0, -0.12, 1)],
    pole: [V(0.3, -0.45, -1), V(-0.3, -0.45, -1)], skiYaw: [0, 0],
  },
});
function tuckAt(roll) { // legs lean into the turn, back stays flat and close to level
  const t = POSES.tuck, rot = { yaw: 0, roll, pitch: 0 }, U = (w) => upright(rot, 0, w.clone().add(new THREE.Vector3(0.1, 0, 0)));
  return { rot, legRot: { roll }, torso: U(t.torso), head: U(t.head), thigh: t.thigh, shin: t.shin,
    arm: t.arm.map(U), fore: t.fore.map(U), pole: t.pole.map(U), skiYaw: [0, 0] };
}
POSES.tuck20_l = tuckAt(20); POSES.tuck20_r = mirror(POSES.tuck20_l);
// gentle carves at speed: the low stance leaning in, chest a little to the outside as in the other carves
function lowAt(roll) {
  const f = POSES.fast, rot = { yaw: 0, roll, pitch: 0 }, look = -0.5 * roll, U = (w) => upright(rot, look, w);
  return { rot, look, legRot: { roll }, torso: U(f.torso), head: U(f.head), thigh: f.thigh, shin: f.shin,
    arm: f.arm.map(U), fore: f.fore.map(U), pole: f.pole.map(U), skiYaw: [0, 0] };
}
for (const r of [15, 30]) { POSES[`low${r}_l`] = lowAt(r); POSES[`low${r}_r`] = mirror(POSES[`low${r}_l`]); }
