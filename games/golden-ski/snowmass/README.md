# Golden Ski: Snowmass

FreePlay on a true-size Snowmass: Momentum physics with carve turns, the 18 real lifts with a chairlift ride, and
every run rebuilt from traced outlines on a 2 m grid. FreePlay starts at the Village Express top, facing down
Sunnyside. What's in the game and what comes next is in the
[Golden Ski plan](https://claude.ai/artifact/QNT5jc4pSLqKkMy6pGxaAm).

- Controls: arrows or WASD steer, Up/W poles, Down/S brakes, Shift tucks, hold Space to load an ollie.
- E (or the button on a phone) uses what is in reach: at a trail-map board it opens the map. Anywhere else it takes the
  skis off and puts them back on.
- On foot: arrows or WASD run the way the
  camera looks, Shift sprints, Ctrl walks; drag the mouse to turn the camera. Phone: drag on the left is the stick (short
  walks, longer runs, full sprints), drag on the right turns the camera. Space (or a quick tap) jumps.
  On phones, drag to steer, swipe down to pole, swipe up to brake. M or a two-finger tap opens the map.
  On a controller, the left stick steers, tucks (forward) and brakes (back), and spins and flips her in the air; the right
  trigger loads and jumps, A poles, Y uses what is in reach (or takes her skis off), View opens the map, the right stick looks around.
- Tab menu (three-finger tap on phones), for testing: Freecam, Crashes (off by default), New braking (on by default), Chopped snow (on by default), New moguls (off by default), New carving and jumps (on by default), collision shapes, Sound, speed
  readout (mph and frame rate), perf stats, pixel look, detailed runs (2 m), Noon / Golden hour / Night / Storm, and
  a start at the top or bottom of any lift.

## Files

No build step: `index.html` loads `src/main.js` as a module and three.js comes from jsDelivr.

| Path | What's in it |
| --- | --- |
| `src/config.js` | Every tuning number for her movement (`SKI`, `KNEE`, `LEGS`, `FINISH`, `GRIND`, `HIT`, `BAIL`) and the mountain, small helpers |
| `src/state.js` | Game state that more than one file changes |
| `src/world.js` | Ground sampling: heights, cover, runs, the 2 m run grid, solids, bridges, kickers |
| `src/scene.js` | Renderer, camera, Snowlight, textures, painted sky + clouds, terrain mesh, work queue, far peaks |
| `src/buildings.js` | Kit models, detail rings, rocks, lift terminals, the Elk Camp restaurant, the boilerplate kit (condo, chalet, village block, hut) |
| `src/trees.js` | Trees, clumps and props, paged in around the camera |
| `src/lifts.js` | Lift lines, towers, cable, chairs, cabins; kicker meshes |
| `src/slopes.js` | Signs, ropes, fence, roads, the 2 m run meshes and streaming, start points |
| `src/props.js` | Mountain operations props: snowcats, patrol huts, map boards and rope mazes at lift bottoms, ski racks |
| `src/glades.js` | Trees through the glade runs, with tree wells |
| `src/landforms.js` | Rock bands, cornices, wind lips and rock outcrops on the expert terrain |
| `src/collview.js` | World collision view (Tab: Show world collision): turquoise ground grid at the ride height, purple walls |
| `src/ride.js` | The chairlift ride cutscene |
| `src/atmosphere.js` | Lamps, shadows, storm snow, the day clock (time of day blends), pixel look |
| `src/wind.js` | Wind and gusts (heading, strength, gusts) for the wind sound and storm flakes |
| `src/goldie.js` | Goldie's sprite, skis, shadow and spray |
| `src/tracks.js` | Her ski tracks: grooves painted around her, shaded by Snowlight |
| `src/snow.js` | Each run's snow: real moguls on Long Shot and Timberline, chopped snow on The Edge, Slot and Campground |
| `src/skier.js` | Goldie's movement on skis: carving, poling, ollies, the air, landing, rails (`sk`) |
| `src/foot.js` | Goldie on foot: walk, run, sprint, skid turns, slopes (`sk.mode` 'foot') |
| `src/rigid.js` | One tumbling rigid body, shared by her bail and the objects she knocks loose |
| `src/objects.js` | Objects she can knock about or use: cones tumble, banners, poles and gates tip, the button's reach |
| `src/collide.js` | Trunks, walls and boxes, and the bail tumble |
| `src/input.js` | Keyboard and touch, read once per physics step into one snapshot |
| `src/pad.js` | Controller: sticks, buttons and rumble |
| `src/debug.js` | Tab menu, freecam, speed readout |
| `src/play.js` | The game's flow (start, trip back up, lift rides) and the fixed 60 Hz physics step; one movement mode per `sk.mode` |
| `src/audio.js` | Sound effects synthesized with Web Audio (ski hiss, wind, pole plants, landing thump) and the music player (songs crossfade, small-speaker filter) |
| `src/hudmap.js` | Minimap and full map |
| `src/main.js` | Rendering, main loop, test hooks (`window.__golden`) |
| `assets/sprites/` | Goldie's sheet, trees, poles, signs (each with a `_n` normal map) |
| `assets/textures/` | Snow textures and the station atlas |
| `assets/music/` | Jack's songs |
| `assets/models/` | The Elk Camp restaurant model and texture |
| `data/mountain.js` | Terrain, forest, lifts and run lines (10 m) |
| `data/objects.js` | The object catalog: each type's look, size, reaction, weight and use, and where every one stands |
| `data/site_ullrhof.js`, `data/site_elk_camp.js`, `data/site_elk_top.js` | Real ground shape round Ullrhof, the Elk Camp gondola top and the lodge at the top of Elk Camp from the 2024 laser scan, for their shaped sites in `world.js` (`tools/sites/site.py`) |
| `data/runs.js`, `data/runs/` | Run index, edge trees, signs, stand-in blocks; 2 m run tiles fetched by distance |

The files load in the order of the list in `src/` above (each file imports the one before it), the same order the
code ran in as one file. `data/runs.js` and `data/runs/` are built by `tools/runs` (see `tools/README.md`).

Data: elevation from USGS 3DEP (public domain). Forest and runs contain modified Copernicus Sentinel data 2025.
Trees along the runs from the Meta and WRI high resolution canopy height maps (CC BY 4.0). Lift and run lines and
building outlines from OpenStreetMap contributors (ODbL) via Overture Maps.
