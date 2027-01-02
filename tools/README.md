# Golden Ski tools

Scripts that build the game's data and art. They read their big inputs from the project's shared folder,
`/mnt/project-files/golden-ski/`, and write into the folder you run them in. Copy results into
`games/golden-ski/snowmass/` by hand.

| Folder | Builds | Inputs (shared folder) |
| --- | --- | --- |
| `runs/` | `data/runs.js` and `data/runs/` (the 2 m runs, edge trees, signs, ropes, roads, stand-in blocks) | `source-data/runs/` |
| `goldie/` | Goldie's sprite sheet (`assets/sprites/goldie_body*`) | `art/goldie/` model |
| `textures/` | The station atlas (`assets/textures/station_atlas*`) and the apr&egrave;s posters. `pod_tiles.py` adds the lift station tiles to the finished atlas, so run it last | `art/textures/` |
| `prerender/` | Tree and prop sprites with normal maps from a GLB model | a GLB from `art/` |
| `trellis/` | TRELLIS image-to-3D models and FLUX reference images (Hugging Face) | a reference image |
| (shared folder) `title-screen/src/` | The title screen art (`assets/title/logo.png`, `goldie.png`): logo SVG + pixel pass, Goldie's custom carve render and pole fix | `art/goldie/` model, `title-screen/src/AudiowideWS.ttf` |
| `replay/` | The replay check: scripted runs that prove a cleanup didn't change her movement | |
| `vendor/` | three.js r128 for the headless renders in `goldie/` and `prerender/` | |

## Runs

```sh
mkdir -p /tmp/runs && sh tools/runs/bake_runs.sh /tmp/runs games/golden-ski/snowmass/data/mountain.js
cp /tmp/runs/runs.js games/golden-ski/snowmass/data/runs.js
cp -r /tmp/runs/runs/. games/golden-ski/snowmass/data/runs/
```

The ground is the 2024 USGS laser scan (`source-data/lidar-2024/`) with thin packed snow on top: `runs/scan.py`, which also
writes the 10 m mountain into the given `mountain.js`. `mountain-input.js` stays the old mountain: it fills in where the scan
has no data. Roads that cross or carry runs come from the scan, so they aren't cut by hand (Wood Rd's bridge still is).

Needs numpy, scipy, opencv and scikit-image. `GOLDEN_SKI_RUNS` points at a different input folder. Delete chunk files
the bake no longer writes. The fences in `source-data/runs/fences.json` come from `runs/fences.py` (laser-note pins
walked along the run edges); rerun it after the runs move, then `export.py`.

The forest map's aspens come from `runs/aspen.py` (leaf color, October against July satellite photos). It rewrites the
cover field in `source-data/runs/mountain-input.js` and `data/mountain.js`; run `trees.py`, `signs.py` and `export.py`
after it. The aspen sprite is drawn by `textures/aspen_sprite.py`; the tree variants (spruce, fir, young trees, snag, oak brush, bare and snowy) by `textures/tree_sprites.py` from the refs in `references/trees/figma/` (shared folder).

## Goldie

1. `node goldie/run3.js <model.glb> <poses> <yaws> <tilts> <outdir>` renders body-only albedo and normal passes
   (Playwright with Chromium). It poses the model on the stock three.js Michelle rig: put `Michelle.glb` from the
   three.js examples next to `run3.js` first.
2. `python3 goldie/sheet3.py <outdir> <sheet name>` packs them into the atlas and JSON the game reads.
3. Flip frames (`assets/sprites/goldie_air*`): `node goldie/run_air.js <model.glb> flip 0,22.5,...,180 -90,-67.5,...,90 <outdir>`
   renders the tuck centred on her turning point from every elevation, then
   `PAL=<goldie_body.png> CENTER=1 python3 goldie/sheet3.py <outdir> <out> 1024 goldie_air` packs it in the body sheet's palette.
4. Charge and grind frames (`assets/sprites/goldie_trick*`): `POSEJS=movepose.js,chargepose.js node goldie/runpole.js <model.glb>
   charge_1,charge_2,charge_3,grind 0,22.5,...,180 0,12,45 <outdir>`, then
   `PAL=<goldie_body.png> PALADD=34,44,96 python3 goldie/sheet3.py <outdir> <out> 1024 goldie_trick`.
5. Skid and turning pole-push frames (`assets/sprites/goldie_skid*`): `POSEJS=polepose.js,skidpose.js node goldie/runpole.js <model.glb>
   <skid1..3, slide, pole_reach, pole_plant, pole_crunch, pole_push, each _l and _r> 0,22.5,...,180 0,12,45 <outdir>`, then
   `PAL=<goldie_body.png> python3 goldie/sheet3.py <outdir> <out> 2048 goldie_skid`.
6. Stances at speed, low carves and the turning tuck (`assets/sprites/goldie_stance*`): the same with `POSEJS=stancepose.js`, poses
   ready, fast, low15, low30 and tuck20 (the last three _l and _r), sheet name goldie_stance.
7. On-foot legs and upper body (`assets/sprites/goldie_legs*`, `goldie_upper*`): `node goldie/runfoot.js <model.glb>
   walk0,...,walk11,run0,...,sprint11,idle,<the jump poses listed in walkpose.js> 0,22.5,...,180 12 <outdir>` renders each gait frame split in two (gait
   keyframes in `walkpose.js`; jacket and gloves go to upper, pants and boots to legs), then
   `python3 goldie/despeck.py <outdir>/legs <outdir>/upper` drops stray triangles, then for each layer
   `PAL=<goldie_body.png> python3 goldie/sheet3.py <outdir>/legs <out> 1024 goldie_legs` (and `upper`).

## Textures

Run in an empty folder: `python3 make_textures.py` (procedural atlas and posters), then
`python3 make_flux_atlas.py` (photo grain from the FLUX swatches). `flux_swatches.py` makes new swatches.

## TRELLIS and FLUX

`python3 trellis/run.py <image> <out.glb> [seed]` and `python3 trellis/flux.py "<prompt>" <out.png>` need a
Hugging Face token in `HF_TOKEN` (or `token`). `colormatch.py` and `colorpass.py` fix TRELLIS's pale textures.
Big models run on Jack's PC with TRELLIS v1.

## Replay check

Drives Goldie through 15 scripted runs (carving, poling, an ollie, the big kicker, two rails, moguls, three tree hits,
three wall hits, a lift ride) and records every physics step. Record before changing movement code, check after:

```sh
node tools/replay/replay.mjs record /tmp/before.json
node tools/replay/replay.mjs check /tmp/before.json     # "all runs identical", or which run differs and where
```

Needs Playwright. In the cloud jsDelivr is blocked: set `THREE` to a local `three@0.160.0` `build/three.module.js`
(`npm pack three@0.160.0`). Touch gestures aren't covered; test those on a phone.
