// shots.js — deterministic screenshot presets (?shot=flight and friends).
// Each preset parks the courier in a real moment of the run — same physics
// state, same renderer, same HUD — so the screenshots are honest renders of
// the game, frozen at the instant that shows it best.

import { RUNWAY, riverX } from './world.js';

function setPlane(state, patch) {
  Object.assign(state.plane, {
    pitch: 0, roll: 0, vy: 0, onGround: false, hull: 100,
  }, patch);
}

export const SHOT_PRESETS = {
  // Cover: low over the river at dusk, first beacon ring dead ahead.
  flight(state) {
    setPlane(state, {
      x: riverX(120), z: 120, y: 108, heading: 0.06,
      speed: 52, throttle: 0.72, fuel: 88, cargo: 5, roll: -0.14,
    });
    state.objectiveIndex = 0;
    state.score = 0;
    state.elapsed = 38;
    state.mode = 'flying';
    state.message = 'Beacon ring ahead';
    state.messageUntil = state.time + 99;
  },
  // Mid-run: a crate under its parachute over the riverside camp pad,
  // thermal dust spiralling off the wall to port.
  drop(state) {
    const pad = state.course[2];
    setPlane(state, {
      x: pad.x + 90, z: pad.z - 560, y: pad.y + 158, heading: -0.14,
      speed: 47, throttle: 0.64, fuel: 71, cargo: 4, roll: 0.18,
    });
    state.objectiveIndex = 2;
    state.score = 950;
    state.elapsed = 196;
    state.mode = 'flying';
    state.crates.push({
      x: pad.x - 84, z: pad.z - 240, y: pad.y + 126, vx: 4, vz: 16, vy: -6,
    });
    state.message = 'Crate away!';
    state.messageUntil = state.time + 99;
  },
  // Home: lined up on the mesa strip, edge lamps lit, fuel low but enough.
  landing(state) {
    setPlane(state, {
      x: RUNWAY.x + 14, z: RUNWAY.z - 980, y: RUNWAY.y + 74, heading: -0.02,
      speed: 35, throttle: 0.32, fuel: 34, cargo: 2, pitch: -0.05,
    });
    state.objectiveIndex = state.course.length - 1;
    state.score = 3150;
    state.elapsed = 512;
    state.mode = 'flying';
    state.message = 'Mesa strip in sight';
    state.messageUntil = state.time + 99;
  },
  // Title over a live canyon backdrop, instruments already lit beneath.
  title(state) {
    setPlane(state, {
      x: riverX(-60), z: -60, y: 196, heading: 0.1,
      speed: 50, throttle: 0.7, fuel: 100, cargo: 5, roll: 0.1,
    });
    state.objectiveIndex = 0;
    state.score = 0;
    state.elapsed = 0;
    state.mode = 'title';
  },
};

export function applyShotPreset(state, name) {
  const preset = SHOT_PRESETS[name];
  if (!preset) return false;
  preset(state);
  state.frozen = true;   // hold the instant; the renderer still draws it live
  return true;
}
