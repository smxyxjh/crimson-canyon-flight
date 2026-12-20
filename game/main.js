// main.js — Crimson Canyon Courier's sortie logic: takeoff from the mesa
// strip, the beacon-ring and crate-drop run down the canyon, thermals, fuel,
// hull damage, landing and the debrief. Rendering is render.js + hud.js,
// devices are input.js, sound is audio.js, geography is world.js.

import { RUNWAY, WORLD, buildCourse, buildScatter, buildThermals, onRunway, terrainHeight } from './world.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer } from './render.js';
import { createHud } from './hud.js';
import { applyShotPreset } from './shots.js';

const canvas = document.getElementById('sky');
const input = createInput(canvas);
const audio = createAudio();
const renderer = createRenderer(canvas);
const hud = createHud(canvas);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyM') say(audio.toggleMute() ? 'Sound off' : 'Sound on');
});

function freshPlane() {
  return {
    x: RUNWAY.x, z: RUNWAY.z - RUNWAY.length / 2 + 60, y: RUNWAY.y + 2.2,
    heading: 0, pitch: 0, roll: 0, speed: 0, vy: 0,
    throttle: 0, fuel: 100, hull: 100, cargo: 5, onGround: true,
  };
}

const state = {
  mode: 'title',            // title | flying | paused | debrief
  plane: freshPlane(),
  course: buildCourse(),
  thermals: buildThermals(),
  scatter: buildScatter(),
  objectiveIndex: 0,
  crates: [], particles: [],
  score: 0, elapsed: 0, time: 0,
  message: '', messageUntil: 0,
  inThermal: false, wasInThermal: false,
  ringsDone: 0, dropsDone: 0, result: null, frozen: false,
};

function say(text, seconds = 2.6) {
  state.message = text;
  state.messageUntil = state.time + seconds;
}

function resetSortie() {
  state.plane = freshPlane();
  state.course = buildCourse();
  state.objectiveIndex = 0;
  state.crates = []; state.particles = [];
  state.score = 0; state.elapsed = 0;
  state.ringsDone = 0; state.dropsDone = 0;
  state.result = null; state.inThermal = false;
  state.mode = 'flying';
  say('Throttle up with W — rotate at 55 kt', 4);
}

function burst(x, y, z, colour, count = 26, spread = 9) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.random() * spread;
    state.particles.push({
      x, y, z, colour, life: 0.7 + Math.random() * 0.7,
      vx: Math.cos(a) * r, vy: Math.random() * 7 - 1, vz: Math.sin(a) * r,
      size: 2 + Math.random() * 3.4,
    });
  }
}

function advanceGoal() {
  state.objectiveIndex++;
  const next = state.course[state.objectiveIndex];
  if (next?.kind === 'land') say('All mail delivered — bring her home', 4);
}

function checkRing(goal) {
  const p = state.plane;
  const d = Math.hypot(p.x - goal.x, p.y - goal.y, p.z - goal.z);
  if (d < goal.radius * 0.92) {
    const centred = Math.round(160 * (1 - d / goal.radius));
    state.score += 300 + centred;
    state.ringsDone++;
    burst(goal.x, goal.y, goal.z, '#ffd166', 34, 13);
    audio.ring();
    say(centred > 110 ? `Dead centre! +${300 + centred}` : `Ring threaded +${300 + centred}`);
    advanceGoal();
  } else if (p.z > goal.z + 320 && Math.abs(p.x - goal.x) > goal.radius) {
    say('Ring missed — the mail still goes north', 3.4);
    advanceGoal();
  }
}

function dropCrate() {
  const p = state.plane;
  if (p.cargo <= 0) { say('No crates left aboard', 2); return; }
  if (p.onGround) { say('Crates drop from the air, not the strip', 2); return; }
  p.cargo--;
  state.crates.push({
    x: p.x, y: p.y - 4, z: p.z,
    vx: Math.sin(p.heading) * p.speed * 0.72,
    vz: Math.cos(p.heading) * p.speed * 0.72, vy: -2,
  });
  audio.drop();
  say('Crate away!');
}

function updateCrates(dt) {
  const goal = state.course[state.objectiveIndex];
  state.crates = state.crates.filter((crate) => {
    crate.vy = Math.max(crate.vy - 14 * dt, -6.5);   // parachute terminal sink
    crate.vx *= 1 - 0.55 * dt; crate.vz *= 1 - 0.55 * dt;
    crate.vx += 1.6 * dt;                            // evening breeze, eastward
    crate.x += crate.vx * dt; crate.y += crate.vy * dt; crate.z += crate.vz * dt;
    const ground = terrainHeight(crate.x, crate.z);
    if (crate.y > ground + 1) return true;
    const onPad = goal?.kind === 'drop'
      && Math.hypot(crate.x - goal.x, crate.z - goal.z) < goal.radius;
    if (onPad) {
      const off = Math.hypot(crate.x - goal.x, crate.z - goal.z);
      const points = 500 + Math.round(220 * (1 - off / goal.radius));
      state.score += points;
      state.dropsDone++;
      burst(crate.x, ground + 3, crate.z, '#78e6a0', 30, 8);
      audio.delivered();
      say(`Delivered to ${goal.label} +${points}`, 3.6);
      advanceGoal();
    } else {
      burst(crate.x, ground + 2, crate.z, '#d9b98c', 16, 6);
      audio.bump();
      say(goal?.kind === 'drop' ? 'Crate down off the pad — try again' : 'Crate down in the scrub', 3);
      if (state.plane.cargo === 0 && state.course.slice(state.objectiveIndex).some((g) => g.kind === 'drop')) {
        state.plane.cargo = 1;
        say('Reserve crate rigged from the spares locker', 3.6);
      }
    }
    return false;
  });
}

function endSortie(won, title, line, landing) {
  const p = state.plane;
  const ringsTotal = state.course.filter((g) => g.kind === 'ring').length;
  const dropsTotal = state.course.filter((g) => g.kind === 'drop').length;
  if (won) {
    state.score += Math.round(p.fuel * 4 + p.hull * 3 + Math.max(0, 900 - state.elapsed));
    audio.fanfare();
  }
  const grade = !won ? '—'
    : state.score >= 4200 ? 'S · Canyon legend'
    : state.score >= 3400 ? 'A · Mail ace'
    : state.score >= 2500 ? 'B · Steady hand'
    : state.score >= 1500 ? 'C · Route learned' : 'D · Home safe';
  state.result = {
    won, title, line, landing, grade,
    rings: state.ringsDone, ringsTotal, drops: state.dropsDone, dropsTotal,
    elapsed: state.elapsed, fuel: p.fuel, hull: p.hull, score: state.score,
  };
  state.mode = 'debrief';
}

function touchDown() {
  const p = state.plane;
  const gentle = p.vy > -6.5 && Math.abs(p.roll) < 0.42;
  if (onRunway(p.x, p.z) && p.speed < 52 && gentle) {
    p.onGround = true;
    burst(p.x, p.y, p.z, '#e8d3ae', 30, 7);
    const complete = state.objectiveIndex >= state.course.length - 1;
    endSortie(true,
      complete ? 'RUN COMPLETE' : 'DOWN SAFE',
      complete ? 'Every camp fed, every ring threaded, home before dark.'
               : 'You brought her home early — some mail still aboard.',
      p.vy > -2.4 ? 'Greased it on' : 'Firm, but fair');
  } else if (gentle && p.speed < 34 && terrainHeight(p.x, p.z) > 120) {
    p.onGround = true;
    endSortie(false, 'ROUGH FIELD LANDING',
      'Down in one piece on the mesa. The mail walks from here.', 'Off-strip');
  } else {
    p.hull = Math.max(0, p.hull - 55);
    burst(p.x, p.y + 2, p.z, '#ff8a5e', 46, 12);
    audio.bump();
    if (p.hull <= 0 || p.speed > 62 || p.vy < -13) {
      endSortie(false, 'SHE\'S DOWN',
        'The canyon keeps the wreck; the pilot walks out swearing.', 'Crash');
    } else {
      p.y = terrainHeight(p.x, p.z) + 16;
      p.vy = 4; p.speed *= 0.72; p.roll *= 0.4;
      say('Scraped the rocks! Hull damaged — climb!', 3.4);
    }
  }
}

function updateFlight(dt) {
  const p = state.plane;
  const intent = input.poll();
  state.elapsed += dt;

  // Throttle: keys ramp it, the wheel trims it, boost burns fuel for urge.
  if (intent.throttleUp) p.throttle += 0.55 * dt;
  if (intent.throttleDown) p.throttle -= 0.7 * dt;
  p.throttle = clamp(p.throttle + intent.wheelTrim, 0, 1);
  intent.wheelTrim = 0;
  const boosting = intent.boost && p.fuel > 0 && !p.onGround;
  if (p.fuel <= 0) p.throttle = 0;
  p.fuel = Math.max(0, p.fuel - dt * (0.16 + p.throttle * 0.62 + (boosting ? 0.9 : 0)));
  if (p.fuel < 18 && p.fuel > 0 && Math.floor(state.elapsed) % 12 === 0) say('Fuel low — thermals are free lift', 2);

  // Attitude: pitch and roll chase the pilot's hands, faster with airspeed.
  const authority = clamp(p.speed / 46, 0.25, 1.25);
  p.pitch = clamp(p.pitch + intent.pitch * 0.85 * authority * dt, -0.62, 0.55);
  if (!intent.pitch) p.pitch *= 1 - 0.55 * dt;
  const targetRoll = intent.roll * 1.02;
  p.roll += (targetRoll - p.roll) * Math.min(1, 3.4 * dt);

  if (p.onGround) {
    const accel = p.throttle * 13 - p.speed * 0.16 - 1.1;
    p.speed = Math.max(0, p.speed + accel * dt);
    p.heading += intent.roll * 0.24 * dt * clamp(p.speed / 18, 0, 1);
    p.y = terrainHeight(p.x, p.z) + 2.2;
    p.vy = 0;
    if (p.speed > 27 && (p.pitch > 0.06 || p.speed > 40)) {
      p.onGround = false;
      p.vy = 3.2;
      say('Airborne — follow the gold arrow north', 3.4);
    }
  } else {
    // Energy: engine pushes, drag and climbing bleed, diving pays back.
    const thrust = p.throttle * (boosting ? 17.5 : 12.5);
    const drag = 0.0038 * p.speed * p.speed + Math.abs(p.roll) * 1.7;
    p.speed = clamp(p.speed + (thrust - drag - Math.sin(p.pitch) * WORLD.gravity * 0.92) * dt, 0, 86);
    const stalled = p.speed < 21;
    if (stalled) p.pitch = clamp(p.pitch - 0.5 * dt, -0.62, 0.55);
    p.heading += Math.sin(p.roll) * 0.62 * authority * dt * clamp(42 / Math.max(p.speed, 18), 0.55, 1.5);
    // Thermals: rising air off the hot walls, strongest near the core.
    state.wasInThermal = state.inThermal;
    state.inThermal = false;
    let lift = 0;
    for (const thermal of state.thermals) {
      const d = Math.hypot(p.x - thermal.x, p.z - thermal.z);
      if (d < thermal.radius && p.y < thermal.top) {
        lift = Math.max(lift, thermal.lift * (1 - d / thermal.radius));
        state.inThermal = true;
      }
    }
    if (state.inThermal && !state.wasInThermal) { audio.thermal(); say('Thermal! Ease the throttle, take the free climb', 2.8); }
    const sink = stalled ? 7.5 : 1.15 + Math.abs(p.roll) * 1.3;
    p.vy = Math.sin(p.pitch) * p.speed * 0.86 + lift - sink + (boosting ? 1.2 : 0);
    p.y += p.vy * dt;
    if (p.y > 620) { p.y = 620; p.vy = Math.min(p.vy, 0); }
  }

  p.x += Math.sin(p.heading) * p.speed * dt;
  p.z += Math.cos(p.heading) * p.speed * dt;
  if (Math.hypot(p.x, p.z - 900) > WORLD.bound) say('Edge of the chart — turn back to the canyon', 2);

  // Exhaust puffs, denser at full throttle.
  if (p.throttle > 0.25 && Math.random() < dt * 22) {
    state.particles.push({
      x: p.x - Math.sin(p.heading) * 7, y: p.y - 1, z: p.z - Math.cos(p.heading) * 7,
      vx: 0, vy: 1.4, vz: 0, life: 0.8, size: 2.6, colour: '#e8d8c8',
    });
  }

  const goal = state.course[state.objectiveIndex];
  if (goal?.kind === 'ring' && !p.onGround) checkRing(goal);
  updateCrates(dt);

  // Ground contact decides how the sortie ends.
  if (!p.onGround && p.y <= terrainHeight(p.x, p.z) + 2.2) touchDown();
  audio.update(p.throttle, p.speed, state.mode === 'flying');
}

function updateParticles(dt) {
  state.particles = state.particles.filter((pt) => {
    pt.life -= dt;
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt;
    pt.vy -= 2.2 * dt;
    return pt.life > 0;
  });
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - (frame.last ?? now)) / 1000 || 0.016);
  frame.last = now;
  if (!state.frozen) state.time += dt;

  const presses = input.takePresses();
  if (state.mode === 'title' && (presses.start || presses.drop)) {
    audio.unlock();
    resetSortie();
  } else if (state.mode === 'flying') {
    if (presses.pause) state.mode = 'paused';
    if (presses.drop) dropCrate();
    if (presses.restart) resetSortie();
    if (!state.frozen && state.mode === 'flying') updateFlight(dt);
  } else if (state.mode === 'paused') {
    if (presses.pause || presses.start) state.mode = 'flying';
    if (presses.restart) resetSortie();
  } else if (state.mode === 'debrief') {
    if (presses.start || presses.restart) resetSortie();
  }
  if (!state.frozen) updateParticles(dt);

  renderer.draw(state);
  hud.drawFlightHud(state);
  if (state.mode === 'title') hud.drawTitle(state);
  else if (state.mode === 'paused') hud.drawPaused();
  else if (state.mode === 'debrief') hud.drawDebrief(state);
}

// Screenshot presets freeze a real moment; normal play starts at the title.
const shot = new URLSearchParams(location.search).get('shot');
if (shot) {
  state.time = 12.4;
  applyShotPreset(state, shot);
}
requestAnimationFrame(frame);
