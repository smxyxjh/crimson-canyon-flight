// world.js — the canyon itself: terrain height, the winding river, the mesa
// airstrip, beacon rings, crate pads and the evening thermals. Pure data and
// maths; rendering and flying live in render.js and main.js. Units are metres,
// x east, z north, y up. Heading 0 faces north (+z), growing clockwise.

export const WORLD = {
  bound: 4200,          // soft edge of the charted canyon country
  plateau: 185,         // mesa-top height the airstrip sits on
  floor: 8,             // river level at the canyon bottom
  gravity: 9.8,
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smooth = (a, b, t) => { const u = clamp((t - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };

// The river snakes north; the canyon is carved around its centre line.
export function riverX(z) {
  return 300 * Math.sin(z * 0.00135) + 130 * Math.sin(z * 0.0039 + 1.7);
}

// Layered ridges so the mesa tops are not billiard tables.
function ridgeNoise(x, z) {
  return 14 * Math.sin(x * 0.004 + z * 0.0016)
       + 9 * Math.sin(z * 0.006 - x * 0.0022)
       + 5 * Math.sin((x + z) * 0.011);
}

// The airstrip: a graded strip on the west mesa, heading north.
export const RUNWAY = { x: -560, z: -260, length: 760, width: 52, y: WORLD.plateau, heading: 0 };

function runwayBlend(x, z) {
  const dx = Math.abs(x - RUNWAY.x);
  const dz = Math.abs(z - RUNWAY.z);
  const across = 1 - smooth(RUNWAY.width * 0.9, RUNWAY.width * 3.4, dx);
  const along = 1 - smooth(RUNWAY.length * 0.52, RUNWAY.length * 0.85, dz);
  return Math.min(across, along);
}

export function terrainHeight(x, z) {
  const d = Math.abs(x - riverX(z));
  // Canyon walls: flat floor, steep red walls, then the high mesa.
  const wall = smooth(135, 580, d);
  let h = WORLD.floor + (WORLD.plateau - WORLD.floor) * Math.pow(wall, 1.35);
  // Terraced strata benches on the walls, like real sandstone steps.
  h += Math.sin(h * 0.055) * 4.5 * wall * (1 - wall) * 4;
  h += ridgeNoise(x, z) * smooth(300, 900, d);
  // Distant buttes rise beyond the charted run.
  const rim = smooth(2600, 4200, Math.hypot(x, z - 900));
  h += rim * 190;
  const flat = runwayBlend(x, z);
  return h * (1 - flat) + RUNWAY.y * flat;
}

export function onRunway(x, z) {
  return Math.abs(x - RUNWAY.x) < RUNWAY.width * 0.62
      && Math.abs(z - RUNWAY.z) < RUNWAY.length * 0.52;
}

// The evening courier run: thread the beacon rings low over the river, drop
// mail crates onto the lit pads, then come home to the mesa strip before the
// light (and the fuel) runs out. Rings sit over the water; pads on the banks.
function ringAt(z, lift, radius) {
  return { kind: 'ring', x: riverX(z), z, y: WORLD.floor + lift, radius, label: 'Beacon ring' };
}
function padAt(z, side, label) {
  const x = riverX(z) + side * 150;
  return { kind: 'drop', x, z, y: terrainHeight(x, z), radius: 42, label };
}

export function buildCourse() {
  return [
    ringAt(420, 95, 46),
    ringAt(980, 70, 42),
    padAt(1420, -1, 'Riverside camp'),
    ringAt(1850, 120, 44),
    ringAt(2380, 62, 38),
    padAt(2780, 1, 'Ferry landing'),
    ringAt(3220, 105, 42),
    padAt(3560, -1, 'Lookout post'),
    { kind: 'land', x: RUNWAY.x, z: RUNWAY.z, y: RUNWAY.y, radius: 90, label: 'Mesa strip — land' },
  ];
}

// Thermals: columns of rising evening air off the sun-baked walls. Riding one
// gives free lift, which is free fuel — the courier's oldest trick.
export function buildThermals() {
  return [650, 1650, 2620, 3400].map((z, i) => ({
    x: riverX(z) + (i % 2 ? -190 : 190), z, radius: 95, lift: 7.5, top: 330,
  }));
}

// Scrub pines and boulders scattered deterministically on the mesa tops, so
// height reads at a glance. A tiny LCG keeps every load identical.
export function buildScatter(count = 260) {
  let seed = 20261220;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const items = [];
  for (let i = 0; i < count; i++) {
    const x = (rnd() * 2 - 1) * 2400;
    const z = -900 + rnd() * 5200;
    const y = terrainHeight(x, z);
    if (y < 60 || onRunway(x, z)) continue;
    items.push({ x, z, y, size: 7 + rnd() * 10, pine: rnd() < 0.72 });
  }
  return items;
}

// Dusk palette for a terrain facet: height and slope pick the stratum colour,
// warm light rakes in from the west so east faces fall into violet shade.
export function terrainColour(h, slope, facing) {
  const stops = [
    [0, [128, 84, 58]],    // wet riverbank mud
    [26, [186, 108, 66]],  // lower talus
    [80, [224, 122, 70]],  // red wall
    [140, [238, 152, 88]], // orange band
    [185, [226, 168, 108]],// mesa top scrub
    [300, [196, 140, 110]],// far buttes in haze
  ];
  let a = stops[0], b = stops[stops.length - 1];
  for (let i = 1; i < stops.length; i++) {
    if (h <= stops[i][0]) { a = stops[i - 1]; b = stops[i]; break; }
  }
  const t = clamp((h - a[0]) / Math.max(1, b[0] - a[0]), 0, 1);
  const shade = clamp(0.84 + facing * 0.34 - slope * 0.14, 0.55, 1.22);
  const rgb = a[1].map((v, i) => Math.round((v + (b[1][i] - v) * t) * shade));
  return `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
}
