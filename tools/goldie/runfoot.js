// node runfoot.js body.glb poses yaws tilts outdir : the gait poses (walkpose.js), each layer into outdir/<legs|upper|all>/
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
(async () => {
  const [bodyGlb, poses, yaws, tilts, outdir] = [process.argv[2], process.argv[3].split(','), process.argv[4].split(',').map(Number), process.argv[5].split(',').map(Number), process.argv[6]];
  const parts = (process.env.PARTS || 'legs,upper').split(',');
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage(); p.on('pageerror', e => console.error(String(e))); p.on('console', m => { if (m.type() === 'error') console.error(m.text()); });
  await p.goto('file://' + path.join(__dirname, 'pose2.html'));
  const u = f => 'data:model/gltf-binary;base64,' + fs.readFileSync(f).toString('base64');
  await p.evaluate(x => setup(x), u(path.join(__dirname, 'Michelle.glb')));
  await p.evaluate(([x]) => attachBody(x, {}), [u(bodyGlb)]);
  await p.addScriptTag({ content: fs.readFileSync(path.join(__dirname, 'walkpose.js'), 'utf8') });
  await p.evaluate(() => setSkis(false));
  for (const part of parts) {
    const dir = path.join(outdir, part); fs.mkdirSync(dir, { recursive: true });
    for (const name of poses) {
      await p.evaluate(([n, part]) => { pose(n); setPart(part); }, [name, part]);
      for (const t of tilts) for (const y of yaws) {
        const r = await p.evaluate(([y, t]) => shoot(y, t, 320, 2.5, 2.2), [y, t]);
        for (const k of ['albedo', 'normal']) fs.writeFileSync(path.join(dir, `${name}_t${t}_y${y}_${k}.png`), Buffer.from(r[k].split(',')[1], 'base64'));
      }
    }
  }
  await b.close();
})();
