// The object catalog: what every object is, and where each one stands. Plain data, metres, kg and degrees, with nothing
// in it about the engine, so another game can read it. Change a number in TYPES and every copy on the mountain changes.
//
//   look     what draws it: a kit model (src/objects.js MODELS), or a sprite from the tree atlas
//   size     half width along its face (0: a round post), radius or half thickness, height
//   reacts   'push': knocked loose, tumbles and slides. 'tip': hinged in the snow, leans over and springs back.
//   weight   kg: how hard it flies, and how much it slows her (she is 75 kg)
//   use      what the button does within `reach` m of it: 'map' opens the trail map, 'skis' takes skis off or on
//   solid    a fixed object already built elsewhere, found by its name in the collision list
export const TYPES = {
  cone: { look: 'cone', size: [0, 0.2, 0.7], reacts: 'push', weight: 3,
    bounce: 0.3,                // share of the speed kept off the snow
    slide: 0.4,                 // friction on the snow: lower slides further
    reset: 40 },                // m away, and out of sight, before it goes back to its spot
  bamboo: { look: 'bamboo', size: [0, 0.05, 2.2], reacts: 'tip', weight: 1,
    spring: 1.3,                // swings per second as it stands back up
    settle: 0.16 },             // how fast the swinging dies: 0 never, 1 no swing at all
  banner_dark: { look: 'banner_dark', size: [0.95, 0.08, 1.35], reacts: 'tip', weight: 4, spring: 0.9, settle: 0.3 },
  banner_orange: { look: 'banner_orange', size: [0.95, 0.08, 1.35], reacts: 'tip', weight: 4, spring: 0.9, settle: 0.3 },
  gate_red: { look: 'sprite', size: [0, 0.45, 2], reacts: 'tip', weight: 3, spring: 1.1, settle: 0.22 },
  gate_blue: { look: 'sprite', size: [0, 0.45, 2], reacts: 'tip', weight: 3, spring: 1.1, settle: 0.22 },
  map_board: { solid: 'trail map', use: 'map', reach: 3.5 },
  ski_rack: { solid: 'ski rack', use: 'skis', reach: 3 },
};

// [type, x, z, the way its face looks (degrees, 0 = south)]. From Jack's trip photos unless noted.
export const PLACED = [
  // High Alpine: dark SLOW banners where skiers come down to the lift
  ['banner_dark', 1091, -2450, 0], ['banner_dark', 1096.5, -2450, 0], ['banner_dark', 1099.5, -2445.5, 10],
  // Scooper (Lower): a row of orange ones above Lizard Lodge
  ['banner_orange', 443, -4434, -10], ['banner_orange', 447, -4435, -5], ['banner_orange', 451, -4435.5, 0], ['banner_orange', 455, -4435, 8],
  // top of Elk Camp
  ['cone', 3580, -800], ['cone', 3582.5, -798.5], ['cone', 3585, -797],
  // top of Alpine Springs
  ['cone', 1425, -2172], ['cone', 1424, -2169.5], ['cone', 1423, -2167],
  // Banzai Ridge, at the run's edges
  ['bamboo', -247, -3000], ['bamboo', -309, -2990], ['bamboo', -313, -2980],
  // flagged course on Scooper (Lower), Jack's laser notes batch 5 pin 4: every 20 m down a line 50 m beside the lift
  ...Array.from({ length: 9 }, (_, g) => {
    const a = 40 + g * 20, off = 50 + (g % 2 ? -5 : 5);
    return [g % 2 ? 'gate_blue' : 'gate_red', 275 + 0.5 * a + 0.867 * off, -4218 - 0.867 * a + 0.5 * off];
  }),
];

// Parked snowcats: [x, z, the way the blade points (degrees, 0 = south; left out = down the slope)]. Fixed and solid.
export const SNOWCATS = [
  [-372.4, -2862, 266], [-372, -2868, 266], [-371.6, -2874, 266],   // Max Park maintenance buildings, in a row
  [818, -4147, 250], [829, -4143, 235],                 // Lynn Britt Cabin (trip video IMG_4560)
];
