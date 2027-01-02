// Golden Ski on Snowmass. Units are meters: x east, z south of the FreePlay start, y above sea level.
// Tuning numbers for the skiing, and small helpers.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

// ---------- Tuning ----------
export const STEP = 1 / 60;            // s per physics update: 60 a second, whatever the frame rate
export const G = 9.81;
export const SNOW = {
  groomed: { friction: 0.04, grip: 1.15 },
  powder: { friction: 0.13, grip: 0.75 },
  chopped: { friction: 0.10, grip: 0.95 },
};
// Chopped snow (Tab: physics.chop): runs groomed only now and then, and the rough rim of every groomed run. Its lumps
// make her grip come and go: she chatters at speed and settles when she slows.
export const CHOPPED = {
  LUMP: 1.3,                    // m between lumps
  UNEVEN: 0.3,                  // share of her grip that comes and goes, at FULL_V and up
  FULL_V: 20,                   // m/s
  RIM: 3,                       // m inside a groomed edge where the rough rim starts
  SHAKE: 0.025,                 // m her body is shaken up and down, as drawn
};
export const PUSH = 3.5;               // m/s push off at the summit and after a wipeout
export const STOP_TIME = 3;            // s stalled on flat ground before the trip back up
export const FLAT = 0.06;              // too gentle to restart by pointing downhill
export const EDGE_MARGIN = 150;        // m from the map edge before the trip back up

// ---------- Skiing ----------
// One velocity carries everything; nothing clamps it to the fall line, so you can carve uphill until you stall.
// Steering asks for a share of the tightest turn you can hold: radius = max(R_MIN, v^2 / grip). Goldie leans to balance
// the turn, so full steer is a clean carve at the grip limit. Carving costs speed; slow, the skis pivot; brake + steer
// is a skidded turn. Thinner air at altitude lowers drag, and wax glides better once moving.
export const SKI = {
  // turning
  R_MIN: 7,                     // m: tightest carve
  LAT_GRIP: 1.4,                // sideways grip = snow grip x this...
  GRIP_ASSIST: 1.1,             // ...x this arcade bonus (1.8 g groomed, 1.2 g powder)
  TUCK_GRIP: 0.6,               // tucked, less edge grip...
  TUCK_TURN: 0.5,               // ...and the tightest turn is twice as wide
  CLEAN: 0.92,                  // share of grip full steer asks for
  BITE: 1.15,                   // a held lean can bend the ski this much past R_MIN as the turn slows
  LEAN_T: 0.22,                 // s: body lean lag behind the stick
  EDGE_FULL: 1.1,               // rad of edge that counts as fully on edge (the carve sound)
  PIVOT: 2.4,                   // rad/s pivot at full steer, standing still...
  PIVOT_V: 3,                   // ...divided by (1 + speed / 3)
  SKID_TURN: 2.6,               // rad/s extra pivot in a skidded turn
  PATH_EASE: 0.3,               // share of the gap the smoothed path turn rate closes each step (spin off a lip, bank)
  // speed
  DRAG: 0.0045,                 // per (m/s)^2 standing (75 kg skier), at sea level...
  TUCK_DRAG: 0.0024,            // ...and tucked
  AIR_SCALE: 8500,              // m: drag x exp(-altitude / AIR_SCALE)
  FRIC_REST: 1.2,               // x the snow's friction at rest...
  FRIC_FAST: 0.6,               // ...easing toward this at speed...
  GLIDE: 3,                     // ...over this many m/s
  CREEP_V: 2,                   // m/s: below this, friction never holds more than...
  CREEP: 0.8,                   // ...this share of the slope's pull, so she always creeps off a slope
  STALL_V: 0.3,                 // m/s: below this she slides only along her skis
  SKID: 0.55,                   // speed lost to sideways slip, share of normal force
  BRAKE: 8.5,                   // m/s^2 hockey stop
  SKID_BRAKE: 2.5,              // m/s^2 braking in a skidded turn (instead of BRAKE)
  CAP: 34,                      // m/s: past this...
  CAP_DRAG: 0.25,               // ...an arcade drag of this x (speed - CAP)^2 holds the top speed
  // poling: reach, plant, crunch, follow-through; the shove lands while the poles are planted
  POLE: 1.7,                    // m/s per double-pole push from a standstill...
  POLE_MAX: 17.88,              // ...fading to zero at this speed (40 mph); at or above it she doesn't pole at all
  POLE_T: 0.5,                  // s for one push from a standstill...
  POLE_T_V: 0.035,              // ...plus this per m/s she is going (1.13 s at 40 mph)
  POLE_PHASES: [0.30, 0.12, 0.30, 0.28], // share of a push in each pose
  // jumping
  OLLIE_MIN: 3.0,               // m/s pop from a tap...
  OLLIE_MAX: 5.5,               // ...up to this after OLLIE_CHARGE s of loading
  OLLIE_CHARGE: 0.5,
  OLLIE_UP: 0.4,                // share of the pop straight up rather than off the slope
  POP_COOLDOWN: 0.15,           // s between ollies; counts down in the air too, so landing doesn't wait
  TAKEOFF_MARGIN: 0.0005,       // m per step a crest must drop away before it launches you
  // in the air
  AIR_G: 1.15,                  // x gravity: arcade hang time
  SPIN_IN: 7,                   // rad/s^2: steering in the air torques the spin
  SPIN_TUCK: 1.6,               // x spin rate tucked
  SPIN_DAMP: 0.4,               // spin lost per second with no steer...
  SPIN_SETTLE: 2,               // ...and below this rad/s...
  SPIN_SETTLE_DAMP: 3,          // ...this much more, so a slow spin settles
  FLIP_IN: 5,                   // rad/s^2: up/down in the air torques a flip (up = front flip), and it carries on
  FLIP_DAMP: 0.4,               // flip lost per second with nothing held
  // landing: keeps the momentum along the slope and absorbs only the part into the snow
  REAL_AIR: 0.22,               // s: shorter air is a bump, not a jump...
  REAL_DROP: 0.5,               // ...unless she dropped more than this (m)
  CLEAN_MISS: 25,               // degrees between skis and travel that still lands clean
  MISS_MIN_V: 2,                // m/s: slower than this, the angle doesn't count
  HARD_IMPACT: 11,              // m/s landing impact that's sloppy
  SLOPPY_KEEP: 0.4,             // a sloppy landing keeps at least this share of her speed
  LAND_CLEAN_T: 0.25,           // s of landing pose, clean...
  LAND_SLOPPY_T: 0.45,          // ...and sloppy
};
// Moguls: the knees soak up bumps.
export const KNEE = {
  REACH: 0.35,                  // m the legs can stretch below standing...
  BEND: 0.45,                   // ...and bend above it
  T: 0.3,                       // s for them to settle back
  SOAK: 0.15,                   // share of her speed lost per radian the snow under her turns over a bump
};
// Moguls (Tab: physics.moguls; Jack 2027-01-02: 1A 2A 3A). Her legs fold and stretch by themselves, but only so fast: a bump
// that lifts the skis slower than that costs nothing, a faster one knocks speed off her and throws her off its top. So
// the gaps between bumps are the fast line, and turning against the bumps is the brake.
export const BUMP = {
  LEGS: 2.4,                    // m/s her legs can fold...
  KNOCK: 2,                     // ...and the speed lost per m/s the snow rises faster than that
  THROW: [0.8, 0.5],            // m/s too fast before a top throws her, and the share of it that lifts her
  TOP: 2.2,                     // rad/s more her skis swing round on a bump's top, where they touch the least
  SET: 12,                      // m/s^2 scrubbed by a full edge set against a bump's side...
  STEEP: 0.35,                  // ...this steep or more...
  FULL_V: 7,                    // ...less below this speed (m/s), so slow turns don't stall her
};
// The carving and jumps (Tab: physics.feel).
// Her legs decide what is a jump, not a clock. When the snow drops away from under her, the flight is played forward:
// if the snow stays within her legs' REACH all the way, and she meets it again no harder than a fall of that height,
// her skis stay on it ('light', still turning). Otherwise, or whenever she pops with Space, it is a jump.
export const LEGS = {
  REACH: 0.35,                  // m her legs can stretch to keep her skis on the snow
  QUICK: 0.5,                   // edge changes take this share less time with no weight on the skis
  PRESS: [0.4, 1.5],            // the snow's push on her skis, x her weight: crests take grip away down to this, dips add up to this
  PRESS_T: 0.1,                 // s it is smoothed over
};
// Turns finish by skidding: held on past FROM degrees from straight downhill, her tails slide out, fully by TO.
export const FINISH = {
  FROM: 25, TO: 60,
  TURN: 60,                     // ...building up over this many degrees of the turn itself, so steering uphill doesn't whip them round
  SLIDE: 35,                    // degrees her tails slide out at most...
  SCRUB: 6,                     // ...scrubbing this much speed (m/s^2) on top of the skid itself...
  FULL_V: 9,                    // ...less below this speed (m/s), so slow turns don't stall her
  SLOPE: [0.06, 0.2],           // only on a slope: none on snow flatter than the first, all of it from the second
  T: 0.12,                      // s for the tails to let go and to bite again
};
// The brake (Tab: physics.brake). Pulling back throws her skis sideways. Snow piles up
// against the edges, gives way and piles up again: each bite is a length of slide, not a time. The faster she goes the
// slower the skis come round and the less they hold, so a stop from speed takes planning.
export const EDGE = {
  SWING: [40, 75],              // degrees her skis swing from her way: when slow, and from SWING_V up
  SWING_V: [3, 8],              // m/s
  COME: [0.06, 0.011],          // s for most of the swing: this, plus this per m/s
  BACK: 0.12,                   // s to straighten when let go
  HOLD: [1.02, 0.66],           // how hard the edges hold sideways, x the snow's push: standing, and from HOLD_V up
  HOLD_V: 27,                   // m/s
  BITE: [0.6, 0.05],            // m she slides per bite: this, plus this per m/s
  CHOP: [0.45, 1.55],           // x the hold as a bite starts, and just before the snow gives way
  CARVE: 0.55,                  // share of the turn a full skid leaves her
};
// Rails and boxes (Jack 2026-11-11: A2, B1, C1). She locks on when her feet come within LOCK m of a rail's line (or a
// box's top) at its height, moving along it, and keeps whatever way she faced. Her angle is her balance: steady with
// skis across or along the rail, wobbling in between; held off steady too long and she slips off the side.
export const GRIND = {
  LOCK: 0.15,                   // m from the rail's line (boxes: from the edge of the top) and above its top
  BELOW: 0.25,                  // m her feet may already be under the top (skiing up the ramp onto it)
  MIN_V: 1.5,                   // m/s along the rail to lock on
  MU: 0.06,                     // friction on the metal, x g
  STEADY: 15,                   // degrees off across/along that stays steady
  TIP: 2.4,                     // balance lost per second at 45 degrees off (falls at 1), scaled from STEADY
  RECOVER: 1.5,                 // balance won back per second while steady
  SLIP: 1.5,                    // m/s sideways she slips off with
  STOP_V: 0.3,                  // m/s: slower than this she drops off
  CD: 0.3,                      // s before she can lock on again after leaving
  RISE_V: 0.5,                  // m/s: still climbing faster than this in the air, she can't lock on yet
};
// ---------- On foot (Jack 2026-12-19: feels like BOTW) ----------
// The stick (or drag) picks the gait: a light push walks, more runs, full sprints; keys run, Shift sprints, Ctrl walks.
// No stamina. Turns are snappy; reversing past SKID_ANGLE at speed skids to a stop first, then turns. Numbers marked
// BOTW are from Link's player params (Player_Link.gparamlist); his walk and run speeds come from his animations instead.
export const FOOT = {
  GAITS: {                      // m/s, and m per full stride (two steps), which sets how fast the legs cycle
    walk: { V: 1.6, STRIDE: 1.5 },
    run: { V: 4.2, STRIDE: 2.7 },
    sprint: { V: 6.3, STRIDE: 3.5 },
  },
  STICK_RUN: 0.45, STICK_SPRINT: 0.9,   // drag past these shares of a full drag runs, then sprints
  ACCEL: 9,                     // m/s per s up to the gait's speed (about half a second to a run)...
  DECEL: 20,                    // ...down to a slower gait's...
  STOP: 12,                     // ...and to a stop with the stick let go (a short run-out, longer from a sprint)
  TURN: 11,                     // rad/s she turns toward the stick (about 630 degrees a second)
  SKID_ANGLE: 120,              // degrees: reversing more than this skids first (BOTW TurnEnableDirSub)
  SKID_V: 3,                    // m/s: slower than this she just turns round
  SKID_DECEL: 16,               // m/s per s while skidding
  UPHILL: 0.9,                  // share of speed lost per unit of slope rise along her way (sine of the climb)
  CLIMB_MAX: 50,                // degrees: steeper snow than this she can't stand on and slides down (BOTW ClimbEnableAngle)
  SLIDE: 6,                     // m/s per s she slides down snow that steep
  STEP_DOWN: 0.6,               // m the snow may drop away in one step and she still keeps her feet on it; more, she falls
  // how she leans (drawn only): into turns like a runner (balancing the turn, up to TURN_LEAN), forward as she speeds
  // up and back as she slows (PITCH_LEAN rad per m/s per s, up to PITCH_MAX)
  TURN_LEAN: 15, PITCH_LEAN: 0.012, PITCH_MAX: 0.14, LEAN_EASE: 10,
  // jump (Jack A1, D1; 2027-01-01 "we jump too high": 1 m -> 0.6 m): a hop that carries her speed, so running jumps go further; in the air she keeps a third of
  // her control (BOTW keeps Link's air speed low too)
  JUMP_H: 0.6, AIR_CONTROL: 1 / 3,
  // which jump she does, from her speed at take-off: a standing hop below HOP_V, a running leap, a sprint leap from
  // the sprint's speed band. Coming down faster than FALL_V (a drop of about 2.5 m) it is a fall, with a hard landing
  HOP_V: 1,
  FALL_V: 7,
  LAND_AIR: 0.25,               // s in the air before a landing shows at all: then knees bent for...
  LAND_T: 0.2,                  // ...this long standing, ...
  LAND_RUN_T: 0.12,             // ...this long landing into a run, ...
  LAND_HARD_T: 0.35,            // ...and this long (a deep crouch) after a fall
};
export const physics = { crashes: false, shapes: false, world: false, feel: true, brake: true, chop: true, moguls: false };
// ---------- Collision shapes and bails ----------
// Goldie is a capsule (hits walls and boxes) on a thin ski plate (meets the snow). A square hit, a sideways landing
// or a huge drop bails her: both shapes become one flat box that tumbles until it settles. Off by default (Tab: Crashes).
export const BODY = { R: 0.35, H: 1.7, PLATE_L: 1.7, PLATE_W: 0.3 };
export const HIT = {
  SWEEP: 0.15,                  // m between checks along a step, so fast skiers can't tunnel
  WALL: 0.7,                    // a push-out steeper than this (|y| of its direction) is a box top, not a wall
  SCRUB: 0.5,                   // share of her speed a square wall hit costs (glancing ones less)
  KNOCK: 1,                     // m/s into a trunk that is a knock, not a brush...
  KNOCK_KEEP: 0.3,              // ...keeping this share of her speed
  PINNED_V: 1,                  // m/s: stopped against something slower than this...
  SLIDE_OFF: 1.2,               // ...she eases round its downhill side at this speed
  TRUNK_TOP: 0.8,               // share of a tree's height its trunk blocks (above, she flies over)
};
export const BAIL = {
  HIT: 9,                       // m/s into a wall or trunk that bails (about 20 mph)
  MISS: 70,                     // degrees between skis and travel on landing that bails
  IMPACT: 16,                   // m/s landing impact that bails (about a 13 m drop)
  FLIP: 45,                     // degrees off upright (mid-flip) on landing that bails
  L: 1.8, W: 0.6, T: 0.25,      // body box: length, width, thickness
  MU: 0.7,                      // tumble friction on the snow
  E: 0.15,                      // tumble bounce
  SUB: 3,                       // tumble steps per physics step
  SPIN_DAMP: 0.3,               // spin lost per second tumbling...
  CONTACT_DAMP: 1.2,            // ...and more while touching the snow
  WALL_R: 0.35,                 // m: ball for the tumbling box against walls...
  WALL_E: 0.2,                  // ...bouncing off them this much
  SETTLE_V: 0.6, SETTLE_W: 1,   // m/s and rad/s: slower than both while touching...
  SETTLE_T: 0.5,                // ...for this long, after at least...
  MIN_T: 1,                     // ...this long, she gets up
  MAX: 6,                       // s before she gets up on any slope
  // how she's thrown: off a wall she bounces back, keeping a share of her speed, and flips backward; a bad landing
  // pitches her forward and rolls her toward her slide
  WALL_BOUNCE: 0.25, WALL_KEEP: 0.6,
  WALL_FLIP: 0.45, WALL_FLIP_MIN: 2, WALL_FLIP_MAX: 9,      // rad/s per m/s of hit
  PITCH: 0.35, PITCH_MIN: 2, PITCH_MAX: 8,                 // rad/s per m/s of slide
  ROLL: 0.2, ROLL_MIN: 0.5, ROLL_MAX: 5,
  WOBBLE: 2,                    // rad/s of random yaw
};

// ---------- The mountain ----------
export const TREE_FAR = 900;           // trees drawn within this; past it the forest is a ground tint
export const TREE_NEAR = [250, 350];    // single trees hand over to clumps across this
export const CLUMP = 32;               // m: one clump per square this size past TREE_NEAR
export const FILL_NEAR = [120, 160];   // packed run-edge fill fades out across this
export const CHUNK = 32;               // cells of 10 m per chunk
export const SUPER = 4;                // 4 x 4 chunks merge into one far piece
export const LOD_STEPS = [1, 2, 4, 8, 16]; // triangle size in cells
export const LOD_DIST = [250, 700, 1800, 4000]; // m to a piece's edge where it steps down a size

// ---------- Small helpers ----------
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// smoothstep on 0..1, clamped
export const ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export function hash2(i, j) {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export const cellKey = (ix, iz) => (ix + 4096) * 8192 + (iz + 4096);
export const UP_Y = new THREE.Vector3(0, 1, 0);
