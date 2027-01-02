// Red sandstone (2027-01-02): the Maroon Formation shows red on the peaks round Snowmass and only a little on the ski
// mountain itself. tools/runs/redrock.py scores it from a July satellite photo; this uploads it (decoded in world.js) for the
// terrain shader, which paints the banded faces (scene.js).
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { FAR, NX, NZ, RED_F, RED_N } from './world.js';
import { terrainMat } from './scene.js';

const upload = (px, nx, nz) => {
  const t = new THREE.DataTexture(px, nx, nz, THREE.RedFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
};
terrainMat.uniforms.uRedN.value = upload(RED_N, NX, NZ);
terrainMat.uniforms.uRedF.value = upload(RED_F, FAR.nx, FAR.nz);
