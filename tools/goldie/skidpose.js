// Skids: her skis thrown sideways (deg from her way) and up on their uphill edges by `roll`, her chest and eyes still
// facing the way she travels, hips halfway round. Written for skis swung to her left (legs lean left, chest turned
// right) and mirrored. The bigger the skid the deeper the knees, with the hands out wide for balance.
function skidAt(swing, roll, deep) {
  const k = swing / 75, hipYaw = -0.4 * swing, look = -0.9 * swing;
  const rot = { yaw: hipYaw, roll, pitch: 0 }, U = w => upright(rot, look, w);
  return {
    rot, look, legRot: { roll },
    torso: U(V(0.05, 1, 0.42 + 0.2 * k)), head: U(V(0, 1, 0.15)),
    thigh: [V(0.1, -0.9, 0.5 + deep), V(-0.06, -1, 0.35 + deep)], shin: [V(0, -1, -0.45 - 0.4 * deep), V(0, -1, -0.4 - 0.4 * deep)],
    arm: [U(V(0.45 + 0.3 * k, -1, 0.45)), U(V(-0.45 - 0.3 * k, -1, 0.45))], fore: [U(V(0.3 + 0.2 * k, -0.35, 1)), U(V(-0.3 - 0.2 * k, -0.35, 1))],
    pole: [U(V(0.35 + 0.2 * k, -1, -0.55)), U(V(-0.35 - 0.2 * k, -1, -0.55))], skiYaw: [0, 0],
  };
}
for (const [n, s, r, d] of [[1, 25, 12, 0.1], [2, 50, 22, 0.25], [3, 75, 32, 0.4]]) { POSES[`skid${n}_l`] = skidAt(s, r, d); POSES[`skid${n}_r`] = mirror(POSES[`skid${n}_l`]); }

// The pole push in a turn: the same four poses with her legs leaning `roll` into the turn and her trunk staying over them,
// inside pole planted closer in. The game tilts the card for the leans in between.
function leanPole(p, roll) {
  const c = Math.cos(p.rot.pitch * deg), s = Math.sin(p.rot.pitch * deg), rot = { yaw: 0, roll, pitch: p.rot.pitch };
  const world = d => V(d.x, d.y * c - d.z * s, d.y * s + d.z * c), U = w => upright(rot, 0, w), lean = w => U(w.clone().add(new THREE.Vector3(0.12, 0, 0)));
  const q = { rot, legRot: { roll }, skiYaw: [0, 0], torso: lean(world(p.torso)), head: U(world(p.head)), thigh: p.thigh.map(world), shin: p.shin.map(world) };
  for (const k of ['arm', 'fore', 'pole']) if (p[k]) q[k] = p[k].map(d => U(world(d)));
  if (p.plant) q.plant = p.plant.map(([x, ...r]) => [x + 0.5 * Math.sin(roll * deg), ...r]);
  return q;
}
// the end of a hard turn: still leaning far in, the tails sliding out behind her
POSES.slide_l = skidAt(35, 38, 0.3); POSES.slide_r = mirror(POSES.slide_l);
for (const n of ['reach', 'plant', 'crunch', 'push']) { POSES[`pole_${n}_l`] = leanPole(DP[`pole_${n}`], 20); POSES[`pole_${n}_r`] = mirror(POSES[`pole_${n}_l`]); }
