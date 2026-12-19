// Game state that more than one file changes.
export const state = {
  phase: 'ready',               // ready -> skiing -> back (fading to the summit); ride, unload on a lift
  cameraSnap: true,             // the next frame jumps the camera instead of easing
  workAll: false,               // a snapped camera (start, teleport) runs everything at once, behind the fade
  RUN_AREA: null,               // signed distance to any run (half meters, 10 m grid); null until unpacked
  PATCH: null,                  // the 2 m run grid once loaded
  patchOn: true,                // Tab: Detailed runs (2 m)
  shAt: null,                   // shadow canvas centre...
  shDirty: false,               // ...and a page built inside it marks it for a repaint
  sound: true,                  // Tab: Sound
  music: false,                 // Tab: Music (off by default, Jack 2026-11-04)
  camYaw: 0,                    // on foot: the way the camera looks (rad, 0 = north, + clockwise); the stick turns with it
  loaded: false,                // the start's runs are in: the title screen shows its prompt
};
