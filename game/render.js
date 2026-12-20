// render.js — the chase camera and everything it sees: dusk sky, the carved
// canyon as a projected height-field, the river catching the last light,
// beacon rings, crate pads, thermal columns, and the courier plane herself
// with her instruments' glow spilling from the cockpit. Canvas 2D only.

import { RUNWAY, riverX, terrainColour, terrainHeight } from './world.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const FOCAL = H * 1.05;

  // Camera basis for one frame: behind and above the plane, rolled a little
  // with her so banking feels like banking without making the HUD swim.
  function makeCamera(plane) {
    const back = 34, up = 11;
    const fx = Math.sin(plane.heading), fz = Math.cos(plane.heading);
    const cam = {
      x: plane.x - fx * back, z: plane.z - fz * back,
      y: plane.y + up - Math.sin(plane.pitch) * 10,
      fx, fz, rx: fz, rz: -fx,
      pitch: plane.pitch * 0.72, roll: plane.roll * 0.5,
    };
    cam.project = (x, y, z) => {
      const dx = x - cam.x, dz = z - cam.z;
      const cz = dx * cam.fx + dz * cam.fz;
      if (cz < 4) return null;
      const cx = dx * cam.rx + dz * cam.rz;
      const cy = y - cam.y - cz * Math.tan(cam.pitch);
      let sx = W / 2 + (cx / cz) * FOCAL;
      let sy = H * 0.46 - (cy / cz) * FOCAL;
      const ox = sx - W / 2, oy = sy - H * 0.46;
      const cos = Math.cos(-cam.roll), sin = Math.sin(-cam.roll);
      sx = W / 2 + ox * cos - oy * sin;
      sy = H * 0.46 + ox * sin + oy * cos;
      return { x: sx, y: sy, z: cz, scale: FOCAL / cz };
    };
    return cam;
  }

  function drawSky(plane, time) {
    const grad = ctx.createLinearGradient(0, 0, 0, H * 0.72);
    grad.addColorStop(0, '#241433');
    grad.addColorStop(0.34, '#5b2340');
    grad.addColorStop(0.58, '#b84a3c');
    grad.addColorStop(0.8, '#f08a4b');
    grad.addColorStop(1, '#ffc37a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    // Early stars up where the blue has already gone.
    ctx.fillStyle = 'rgba(255,240,220,0.8)';
    for (let i = 0; i < 70; i++) {
      const sx = ((i * 173.3) % W), sy = ((i * 97.7) % (H * 0.3));
      ctx.globalAlpha = 0.25 + 0.55 * Math.abs(Math.sin(time * 0.7 + i));
      ctx.fillRect(sx, sy, 2, 2);
    }
    ctx.globalAlpha = 1;
    // The sun, west-northwest: its screen place swings as you turn.
    const sunBearing = Math.atan2(-0.92, 0.39);
    let rel = sunBearing - plane.heading;
    rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    if (Math.abs(rel) < 1.15) {
      const sx = W / 2 + Math.tan(rel) * FOCAL * 0.9;
      const sy = H * 0.46 - Math.tan(0.055 + plane.pitch * 0.72) * FOCAL;
      const glow = ctx.createRadialGradient(sx, sy, 8, sx, sy, 240);
      glow.addColorStop(0, 'rgba(255,214,150,0.95)');
      glow.addColorStop(0.18, 'rgba(255,160,90,0.55)');
      glow.addColorStop(1, 'rgba(255,140,80,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(sx - 240, sy - 240, 480, 480);
      ctx.fillStyle = '#ffe3ae';
      ctx.beginPath(); ctx.arc(sx, sy, 34, 0, Math.PI * 2); ctx.fill();
    }
    // Flat-bottomed dusk clouds drifting with parallax against the heading.
    ctx.fillStyle = 'rgba(84,36,58,0.75)';
    for (let i = 0; i < 9; i++) {
      const drift = ((i * 331 - plane.heading * 260 - time * 3) % (W + 420) + W + 420) % (W + 420) - 210;
      const cy = 52 + (i % 4) * 44, cw = 150 + (i % 3) * 90;
      ctx.beginPath();
      ctx.ellipse(drift, cy, cw, 13 + (i % 3) * 5, 0, 0, Math.PI * 2);
      ctx.ellipse(drift + cw * 0.4, cy - 10, cw * 0.55, 11, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    drawFarMesas(plane);
  }

  // Silhouette buttes on the horizon, two parallax layers.
  function drawFarMesas(plane) {
    for (const [parallax, colour, base] of [[140, 'rgba(96,42,58,0.85)', 0.5], [260, 'rgba(66,30,48,0.95)', 0.545]]) {
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.moveTo(0, H * base + 90);
      for (let sx = 0; sx <= W; sx += 32) {
        const n = Math.sin((sx + plane.heading * parallax) * 0.006)
                + 0.6 * Math.sin((sx + plane.heading * parallax) * 0.017 + 2);
        const top = H * base - Math.max(0, n) * 46 + Math.sin(plane.pitch) * 120;
        ctx.lineTo(sx, top);
        ctx.lineTo(sx + 16, top);
      }
      ctx.lineTo(W, H * base + 90);
      ctx.closePath(); ctx.fill();
    }
  }

  // The height-field: grid in camera space, denser near, painted far to near.
  function drawTerrain(cam) {
    const rows = 36, cols = 46;
    const grid = [];
    for (let r = 0; r <= rows; r++) {
      const dist = 26 * Math.pow(1.16, r);           // 26 m .. ~4.6 km
      const half = dist * 1.25;
      const row = [];
      for (let c = 0; c <= cols; c++) {
        const side = -half + (2 * half * c) / cols;
        const wx = cam.x + cam.fx * dist + cam.rx * side;
        const wz = cam.z + cam.fz * dist + cam.rz * side;
        const wy = terrainHeight(wx, wz);
        row.push({ wx, wy, wz, p: cam.project(wx, wy, wz) });
      }
      grid.push(row);
    }
    for (let r = rows - 1; r >= 0; r--) {
      for (let c = 0; c < cols; c++) {
        const a = grid[r][c], b = grid[r][c + 1], d = grid[r + 1][c + 1], e = grid[r + 1][c];
        if (!a.p || !b.p || !d.p || !e.p) continue;
        const h = (a.wy + b.wy + d.wy + e.wy) / 4;
        const slope = Math.abs(b.wy - a.wy) + Math.abs(e.wy - a.wy);
        const facing = clamp((a.wy - b.wy) / 26, -1, 1); // west light, east shade
        ctx.fillStyle = haze(terrainColour(h, slope * 0.04, facing), a.p.z);
        ctx.strokeStyle = ctx.fillStyle;   // seal hairline gaps between facets
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(a.p.x, a.p.y); ctx.lineTo(b.p.x, b.p.y);
        ctx.lineTo(d.p.x, d.p.y); ctx.lineTo(e.p.x, e.p.y);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    }
  }

  // Blend a colour toward the violet dusk with distance.
  function haze(rgb, dist) {
    const t = clamp((dist - 700) / 3400, 0, 0.78);
    if (t <= 0) return rgb;
    const m = rgb.match(/\d+/g).map(Number);
    const target = [110, 58, 74];
    return `rgb(${m.map((v, i) => Math.round(lerp(v, target[i], t))).join(',')})`;
  }

  // The river: a ribbon of hammered copper where it catches the sky.
  function drawRiver(cam, plane, time) {
    ctx.beginPath();
    let started = false;
    const points = [];
    for (let z = plane.z - 500; z <= plane.z + 4200; z += 90) {
      const cx = riverX(z);
      const left = cam.project(cx - 40, 10, z);
      const right = cam.project(cx + 40, 10, z);
      if (left && right) points.push([left, right]);
    }
    for (const [l] of points) { if (!started) { ctx.moveTo(l.x, l.y); started = true; } else ctx.lineTo(l.x, l.y); }
    for (let i = points.length - 1; i >= 0; i--) ctx.lineTo(points[i][1].x, points[i][1].y);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, H * 0.4, 0, H);
    grad.addColorStop(0, '#e8875a');
    grad.addColorStop(0.5, '#7d5a78');
    grad.addColorStop(1, '#3d4a72');
    ctx.fillStyle = grad;
    ctx.globalAlpha = 0.92;
    ctx.fill();
    ctx.globalAlpha = 1;
    // Sun glitter: short bright dashes crawling along the water.
    ctx.strokeStyle = 'rgba(255,205,140,0.75)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 26; i++) {
      const z = plane.z - 200 + ((i * 173 + time * 26) % 2600);
      const p = cam.project(riverX(z) + Math.sin(i * 7.3) * 30, 10.5, z);
      if (!p) continue;
      ctx.beginPath(); ctx.moveTo(p.x - 9 * p.scale * 0.14, p.y); ctx.lineTo(p.x + 9 * p.scale * 0.14, p.y); ctx.stroke();
    }
  }

  function quad(cam, corners, fill) {
    const pts = corners.map(([x, y, z]) => cam.project(x, y, z));
    if (pts.some((p) => !p)) return null;
    ctx.fillStyle = fill;
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath(); ctx.fill();
    return pts;
  }

  // The mesa strip: graded earth, white threshold bars, edge lamps lit amber.
  function drawRunway(cam, time) {
    const { x, z, length, width, y } = RUNWAY;
    const hw = width / 2, hl = length / 2;
    quad(cam, [[x - hw, y + 0.4, z - hl], [x + hw, y + 0.4, z - hl],
               [x + hw, y + 0.4, z + hl], [x - hw, y + 0.4, z + hl]], '#4c3a36');
    for (let i = -4; i <= 4; i++) {  // centreline dashes
      const cz = z + i * 78;
      quad(cam, [[x - 1.6, y + 0.7, cz - 20], [x + 1.6, y + 0.7, cz - 20],
                 [x + 1.6, y + 0.7, cz + 20], [x - 1.6, y + 0.7, cz + 20]], '#f4e3c2');
    }
    for (const end of [-1, 1]) {     // threshold piano keys
      for (let i = -2; i <= 2; i++) {
        const kx = x + i * 9, kz = z + end * (hl - 26);
        quad(cam, [[kx - 2.4, y + 0.7, kz - 16], [kx + 2.4, y + 0.7, kz - 16],
                   [kx + 2.4, y + 0.7, kz + 16], [kx - 2.4, y + 0.7, kz + 16]], '#fdf3da');
      }
    }
    const blink = 0.65 + 0.35 * Math.sin(time * 4);
    for (let i = 0; i <= 10; i++) {
      const lz = z - hl + (length * i) / 10;
      for (const side of [-1, 1]) {
        const p = cam.project(x + side * (hw + 3), y + 1.6, lz);
        if (!p) continue;
        ctx.fillStyle = `rgba(255,176,84,${blink})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.6, p.scale * 0.55), 0, Math.PI * 2); ctx.fill();
      }
    }
    // The little windsock hut beside the strip, lamp in the window.
    const hut = cam.project(x + hw + 42, y + 7, z - 60);
    if (hut) {
      const s = hut.scale;
      ctx.fillStyle = '#5d3b2e';
      ctx.fillRect(hut.x - 7 * s * 0.14, hut.y - 5 * s * 0.14, 14 * s * 0.14, 8 * s * 0.14);
      ctx.fillStyle = '#ffd98c';
      ctx.fillRect(hut.x - 2 * s * 0.14, hut.y - 3 * s * 0.14, 3.4 * s * 0.14, 3.4 * s * 0.14);
    }
  }

  // Beacon rings hang over the river; the live one pulses gold, done ones
  // fade to a memory of green, the rest wait pale.
  function drawRing(cam, ring, state, time) {
    const segments = 36;
    const pulse = state === 'live' ? 1 + 0.05 * Math.sin(time * 5) : 1;
    ctx.lineWidth = state === 'live' ? 7 : 4;
    ctx.strokeStyle = state === 'live' ? '#ffd166'
      : state === 'done' ? 'rgba(120,230,160,0.55)' : 'rgba(255,226,190,0.6)';
    ctx.shadowColor = state === 'live' ? '#ffb84d' : 'transparent';
    ctx.shadowBlur = state === 'live' ? 18 : 0;
    ctx.beginPath();
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const p = cam.project(ring.x + Math.cos(a) * ring.radius * pulse,
                            ring.y + Math.sin(a) * ring.radius * pulse, ring.z);
      if (!p) { ctx.shadowBlur = 0; return; }
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
    // Guide lights on the ring's cardinal points.
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + time * 0.8;
      const p = cam.project(ring.x + Math.cos(a) * ring.radius, ring.y + Math.sin(a) * ring.radius, ring.z);
      if (!p) continue;
      ctx.fillStyle = '#fff3d6';
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(2, p.scale * 0.8), 0, Math.PI * 2); ctx.fill();
    }
  }

  // A crate pad: canvas circle, corner lanterns, a beacon of light when live.
  function drawPad(cam, pad, state, time) {
    const r = pad.radius;
    const pts = [];
    for (let i = 0; i <= 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const px = pad.x + Math.cos(a) * r, pz = pad.z + Math.sin(a) * r;
      const p = cam.project(px, terrainHeight(px, pz) + 1.2, pz);
      if (!p) return;
      pts.push(p);
    }
    ctx.fillStyle = state === 'live' ? 'rgba(255,209,102,0.34)' : 'rgba(240,220,190,0.2)';
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = state === 'live' ? '#ffd166' : 'rgba(255,226,190,0.65)';
    ctx.lineWidth = state === 'live' ? 4 : 2;
    ctx.stroke();
    const centre = cam.project(pad.x, pad.y + 2, pad.z);
    if (centre && state === 'live') {
      const beam = ctx.createLinearGradient(0, centre.y - 190, 0, centre.y);
      beam.addColorStop(0, 'rgba(255,209,102,0)');
      beam.addColorStop(1, 'rgba(255,209,102,0.4)');
      ctx.fillStyle = beam;
      const w = Math.max(7, centre.scale * 5);
      ctx.fillRect(centre.x - w / 2, centre.y - 190, w, 190);
      ctx.fillStyle = '#fff3d6';
      ctx.font = `700 ${Math.max(13, centre.scale * 3.4)}px Trebuchet MS, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('DROP', centre.x, centre.y - 12 - 6 * Math.sin(time * 3));
    }
  }

  // Thermals show as slow spirals of dust and a circling hawk, if you look.
  function drawThermal(cam, thermal, time) {
    ctx.strokeStyle = 'rgba(255,214,160,0.2)';
    ctx.lineWidth = 2;
    for (let band = 0; band < 2; band++) {
      ctx.beginPath();
      for (let i = 0; i <= 40; i++) {
        const t = i / 40;
        const a = t * Math.PI * 5 + time * 1.4 + band * 2.1;
        const r = thermal.radius * (0.35 + 0.5 * t);
        const p = cam.project(thermal.x + Math.cos(a) * r,
                              30 + t * (thermal.top - 30), thermal.z + Math.sin(a) * r);
        if (!p) break;
        if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }
    const hawkA = time * 0.9;
    const hawk = cam.project(thermal.x + Math.cos(hawkA) * thermal.radius * 0.7,
                             thermal.top - 40 + Math.sin(time * 2) * 4,
                             thermal.z + Math.sin(hawkA) * thermal.radius * 0.7);
    if (hawk) {
      const s = Math.max(3, hawk.scale * 1.6);
      ctx.strokeStyle = '#2c1826'; ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(hawk.x - s, hawk.y + Math.sin(time * 6) * 1.5);
      ctx.quadraticCurveTo(hawk.x, hawk.y - s * 0.45, hawk.x + s, hawk.y + Math.sin(time * 6) * 1.5);
      ctx.stroke();
    }
  }

  function drawScatter(cam, scatter) {
    for (const item of scatter) {
      const p = cam.project(item.x, item.y, item.z);
      if (!p || p.z > 2600) continue;
      const s = item.size * p.scale * 0.14;
      if (s < 1.2) continue;
      if (item.pine) {
        ctx.fillStyle = '#33402c';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - s * 2.1);
        ctx.lineTo(p.x - s * 0.55, p.y);
        ctx.lineTo(p.x + s * 0.55, p.y);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,170,110,0.35)';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - s * 2.1);
        ctx.lineTo(p.x - s * 0.55, p.y);
        ctx.lineTo(p.x, p.y);
        ctx.closePath(); ctx.fill();
      } else {
        ctx.fillStyle = '#7a4a3a';
        ctx.beginPath(); ctx.ellipse(p.x, p.y - s * 0.3, s * 0.7, s * 0.42, 0, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  function drawCrates(cam, crates) {
    for (const crate of crates) {
      const p = cam.project(crate.x, crate.y, crate.z);
      if (!p) continue;
      const s = Math.max(4, p.scale * 1.5);
      // Parachute canopy above, crate swinging beneath on its lines.
      ctx.fillStyle = '#e4572e';
      ctx.beginPath(); ctx.arc(p.x, p.y - s * 1.7, s * 1.15, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#f6e7ce';
      ctx.beginPath(); ctx.arc(p.x, p.y - s * 1.7, s * 0.55, Math.PI, 0); ctx.fill();
      ctx.strokeStyle = 'rgba(255,240,220,0.85)'; ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(p.x - s * 1.1, p.y - s * 1.7); ctx.lineTo(p.x, p.y);
      ctx.moveTo(p.x + s * 1.1, p.y - s * 1.7); ctx.lineTo(p.x, p.y);
      ctx.stroke();
      ctx.fillStyle = '#8a5a33';
      ctx.fillRect(p.x - s * 0.55, p.y, s * 1.1, s * 0.9);
      ctx.strokeStyle = '#5d3b1f'; ctx.strokeRect(p.x - s * 0.55, p.y, s * 1.1, s * 0.9);
    }
  }

  function drawParticles(cam, particles) {
    for (const pt of particles) {
      const p = cam.project(pt.x, pt.y, pt.z);
      if (!p) continue;
      ctx.fillStyle = pt.colour;
      ctx.globalAlpha = clamp(pt.life, 0, 1) * 0.75;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1.5, pt.size * p.scale * 0.12), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // The courier herself, seen from behind and above: cream fuselage, crimson
  // wing, teal tail, a mail crate slung underneath while she carries one.
  function drawPlane(plane, time, cargo) {
    const cx = W / 2, cy = H * 0.615 + Math.sin(plane.pitch) * 26;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(plane.roll * 0.82);
    const squash = 1 - Math.abs(Math.sin(plane.pitch)) * 0.16;
    ctx.scale(1, squash);
    // Soft shadow of the wing on nothing — a dark echo for depth.
    ctx.fillStyle = 'rgba(30,10,18,0.28)';
    ctx.beginPath(); ctx.ellipse(0, 58, 150, 17, 0, 0, Math.PI * 2); ctx.fill();
    // Main wing with rounded tips and cream leading edge.
    const wing = ctx.createLinearGradient(0, -14, 0, 22);
    wing.addColorStop(0, '#c1273f'); wing.addColorStop(1, '#7e1a30');
    ctx.fillStyle = wing;
    ctx.beginPath();
    ctx.moveTo(-168, 6); ctx.quadraticCurveTo(-172, -12, -150, -13);
    ctx.lineTo(-34, -16); ctx.lineTo(34, -16); ctx.lineTo(150, -13);
    ctx.quadraticCurveTo(172, -12, 168, 6);
    ctx.quadraticCurveTo(120, 16, 40, 15); ctx.lineTo(-40, 15);
    ctx.quadraticCurveTo(-120, 16, -168, 6);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f6e7ce';
    ctx.fillRect(-166, -13, 332, 5);
    // Registration stripes and ailerons.
    ctx.fillStyle = 'rgba(246,231,206,0.85)';
    ctx.fillRect(-128, -6, 46, 7); ctx.fillRect(82, -6, 46, 7);
    ctx.strokeStyle = 'rgba(60,12,24,0.55)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-150, 9); ctx.lineTo(-52, 11);
    ctx.moveTo(52, 11); ctx.lineTo(150, 9); ctx.stroke();
    // Fuselage tapering to the tail that faces the camera.
    const body = ctx.createLinearGradient(-30, 0, 30, 0);
    body.addColorStop(0, '#d9c9a8'); body.addColorStop(0.5, '#fdf3da'); body.addColorStop(1, '#c9b18c');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(-24, -34); ctx.quadraticCurveTo(0, -46, 24, -34);
    ctx.lineTo(17, 34); ctx.quadraticCurveTo(0, 46, -17, 34);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#14635d';
    ctx.beginPath();
    ctx.moveTo(-24, -8); ctx.lineTo(24, -8); ctx.lineTo(20, 8); ctx.lineTo(-20, 8);
    ctx.closePath(); ctx.fill();
    // Cockpit glass catching the sunset, pilot's scarf fluttering.
    const glass = ctx.createLinearGradient(0, -44, 0, -12);
    glass.addColorStop(0, '#ffd9a0'); glass.addColorStop(0.55, '#8a4a63'); glass.addColorStop(1, '#3d2b4d');
    ctx.fillStyle = glass;
    ctx.beginPath(); ctx.ellipse(0, -27, 15, 17, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7e1a30'; ctx.lineWidth = 3; ctx.stroke();
    ctx.strokeStyle = '#e4572e'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(4, -20);
    ctx.quadraticCurveTo(22 + Math.sin(time * 9) * 5, -8, 30 + Math.sin(time * 11) * 7, 6);
    ctx.stroke();
    // Tailplane and fin, nearest the camera, teal with a crimson flash.
    ctx.fillStyle = '#14635d';
    ctx.beginPath();
    ctx.moveTo(-64, 40); ctx.quadraticCurveTo(-66, 30, -52, 30);
    ctx.lineTo(52, 30); ctx.quadraticCurveTo(66, 30, 64, 40);
    ctx.quadraticCurveTo(30, 47, -30, 47); ctx.quadraticCurveTo(-52, 47, -64, 40);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#0f4a46';
    ctx.beginPath();
    ctx.moveTo(-5, 44); ctx.lineTo(0, 8); ctx.lineTo(9, 30); ctx.lineTo(7, 46);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c1273f';
    ctx.beginPath(); ctx.moveTo(0, 10); ctx.lineTo(8, 28); ctx.lineTo(1, 30); ctx.closePath(); ctx.fill();
    // Propeller arc up front, blurred by speed, hub glinting.
    const propAlpha = 0.16 + plane.throttle * 0.3;
    ctx.strokeStyle = `rgba(40,24,30,${propAlpha})`;
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.ellipse(0, -48, 52, 15, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#3a2a30';
    ctx.beginPath(); ctx.arc(0, -48, 6, 0, Math.PI * 2); ctx.fill();
    // Fixed gear with spats, and the slung mail crate while loaded.
    ctx.strokeStyle = '#4a3436'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(-30, 12); ctx.lineTo(-44, 34);
    ctx.moveTo(30, 12); ctx.lineTo(44, 34); ctx.stroke();
    ctx.fillStyle = '#7e1a30';
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.ellipse(side * 46, 38, 9, 13, side * 0.2, 0, Math.PI * 2); ctx.fill();
    }
    if (cargo) {
      ctx.strokeStyle = 'rgba(70,45,25,0.9)'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(-14, 18); ctx.lineTo(-11, 40);
      ctx.moveTo(14, 18); ctx.lineTo(11, 40); ctx.stroke();
      ctx.fillStyle = '#a06a38';
      ctx.fillRect(-15, 40, 30, 24);
      ctx.strokeStyle = '#65401f'; ctx.lineWidth = 2;
      ctx.strokeRect(-15, 40, 30, 24);
      ctx.beginPath(); ctx.moveTo(-15, 40); ctx.lineTo(15, 64);
      ctx.moveTo(15, 40); ctx.lineTo(-15, 64); ctx.stroke();
      ctx.fillStyle = '#fdf3da';
      ctx.font = '700 10px Trebuchet MS, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('MAIL', 0, 55);
    }
    // Navigation lights: red port, green starboard, white tail strobe.
    const strobe = (time % 1.2) < 0.09;
    for (const [lx, colour] of [[-168, '#ff4d4d'], [168, '#4dff88']]) {
      ctx.fillStyle = colour;
      ctx.shadowColor = colour; ctx.shadowBlur = 12;
      ctx.beginPath(); ctx.arc(lx, 2, 4.5, 0, Math.PI * 2); ctx.fill();
    }
    if (strobe) {
      ctx.fillStyle = '#ffffff'; ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 16;
      ctx.beginPath(); ctx.arc(0, 47, 4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.shadowBlur = 0;
    ctx.restore();
  }

  // One full frame of the world. HUD and screens are hud.js's job.
  function draw(state) {
    const { plane, course, objectiveIndex, thermals, scatter, crates, particles, time } = state;
    drawSky(plane, time);
    const cam = makeCamera(plane);
    drawTerrain(cam);
    drawRiver(cam, plane, time);
    drawRunway(cam, time);
    drawScatter(cam, scatter);
    const ahead = (x, z) => (x - cam.x) * cam.fx + (z - cam.z) * cam.fz > 24;
    for (const thermal of thermals) if (ahead(thermal.x, thermal.z)) drawThermal(cam, thermal, time);
    course.forEach((goal, i) => {
      const forward = (goal.x - cam.x) * cam.fx + (goal.z - cam.z) * cam.fz;
      if (forward < (i < objectiveIndex ? 280 : 24)) return;  // done rings fade behind you
      const goalState = i < objectiveIndex ? 'done' : i === objectiveIndex ? 'live' : 'next';
      if (goal.kind === 'ring') drawRing(cam, goal, goalState, time);
      else if (goal.kind === 'drop') drawPad(cam, goal, goalState, time);
    });
    drawCrates(cam, crates);
    drawParticles(cam, particles);
    drawPlane(plane, time, plane.cargo > 0);
    return cam;
  }

  return { draw, width: W, height: H };
}
