// hud.js — the lit instrument panel and every screen that is not the world:
// compass tape, altitude / speed / heading readouts, artificial horizon,
// fuel and hull gauges, the objective banner with its steering arrow, a route
// strip map, and the title, pause and debrief screens. Canvas 2D, drawn over
// render.js's frame so the numbers stay crisp at any window size.

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const FONT = '"Trebuchet MS", "Segoe UI", sans-serif';
const INK = '#ffe9d2', AMBER = '#ffd166', TEAL = '#3fd0c9', RED = '#ff6b5e';

export function createHud(canvas) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;

  function panel(x, y, w, h, radius = 14) {
    ctx.fillStyle = 'rgba(26,12,22,0.72)';
    ctx.strokeStyle = 'rgba(255,190,130,0.45)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fill(); ctx.stroke();
  }

  function chip(x, y, label, value, accent = AMBER) {
    panel(x, y, 168, 62, 12);
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,233,210,0.75)';
    ctx.font = `700 14px ${FONT}`;
    ctx.fillText(label, x + 14, y + 22);
    ctx.fillStyle = accent;
    ctx.font = `800 30px ${FONT}`;
    ctx.fillText(value, x + 14, y + 52);
  }

  // Compass tape across the top: cardinal points slide past the lubber line.
  function compass(headingDeg) {
    const w = 460, x = W / 2 - w / 2, y = 14;
    panel(x, y, w, 46, 12);
    ctx.save();
    ctx.beginPath(); ctx.roundRect(x, y, w, 46, 12); ctx.clip();
    ctx.textAlign = 'center';
    for (let d = -70; d <= 70; d += 5) {
      const deg = ((Math.round(headingDeg / 5) * 5 + d) % 360 + 360) % 360;
      const sx = W / 2 + (d - (headingDeg % 5)) * 3.1;
      const major = deg % 30 === 0;
      ctx.strokeStyle = major ? AMBER : 'rgba(255,233,210,0.5)';
      ctx.lineWidth = major ? 2.4 : 1.2;
      ctx.beginPath(); ctx.moveTo(sx, y + 34); ctx.lineTo(sx, y + (major ? 20 : 27)); ctx.stroke();
      if (major) {
        const name = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[deg] ?? String(deg / 10).padStart(2, '0');
        ctx.fillStyle = deg % 90 === 0 ? AMBER : INK;
        ctx.font = `800 ${deg % 90 === 0 ? 19 : 14}px ${FONT}`;
        ctx.fillText(name, sx, y + 18);
      }
    }
    ctx.restore();
    ctx.fillStyle = RED;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 8, y + 46); ctx.lineTo(W / 2 + 8, y + 46); ctx.lineTo(W / 2, y + 34);
    ctx.closePath(); ctx.fill();
  }

  // Round gauge with a needle, ticks and a lit rim — flown, not drawn flat.
  function gauge(cx, cy, r, label, value, min, max, unit, dangerBelow = null) {
    const rim = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.2, cx, cy, r);
    rim.addColorStop(0, '#4a2c3a'); rim.addColorStop(1, '#1d0f1c');
    ctx.fillStyle = rim;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,190,130,0.65)'; ctx.lineWidth = 2.4; ctx.stroke();
    const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
    for (let i = 0; i <= 10; i++) {
      const a = a0 + (a1 - a0) * (i / 10);
      const danger = dangerBelow !== null && min + (max - min) * (i / 10) <= dangerBelow;
      ctx.strokeStyle = danger ? RED : 'rgba(255,233,210,0.8)';
      ctx.lineWidth = i % 5 === 0 ? 2.6 : 1.4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r * 0.78, cy + Math.sin(a) * r * 0.78);
      ctx.lineTo(cx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92);
      ctx.stroke();
    }
    const t = clamp((value - min) / (max - min), 0, 1);
    const na = a0 + (a1 - a0) * t;
    ctx.strokeStyle = AMBER; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.shadowColor = '#ffb84d'; ctx.shadowBlur = 7;
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(na) * r * 0.18, cy - Math.sin(na) * r * 0.18);
    ctx.lineTo(cx + Math.cos(na) * r * 0.82, cy + Math.sin(na) * r * 0.82);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#2c1826';
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.14, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = AMBER; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = INK; ctx.font = `700 12px ${FONT}`;
    ctx.fillText(label, cx, cy + r * 0.52);
    ctx.fillStyle = AMBER; ctx.font = `800 15px ${FONT}`;
    ctx.fillText(`${Math.round(value)}${unit}`, cx, cy + r * 0.52 + 17);
  }

  // Artificial horizon: sky over canyon inside a brass ring, pitch ladder.
  function horizon(cx, cy, r, pitch, roll) {
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(-roll);
    const dy = clamp(pitch * r * 1.5, -r, r);
    ctx.fillStyle = '#7a4a78'; ctx.fillRect(-r * 1.5, -r * 1.5 + dy, r * 3, r * 1.5);
    ctx.fillStyle = '#a34a34'; ctx.fillRect(-r * 1.5, dy, r * 3, r * 1.5);
    ctx.strokeStyle = 'rgba(255,240,220,0.85)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-r * 1.5, dy); ctx.lineTo(r * 1.5, dy); ctx.stroke();
    ctx.lineWidth = 1.4;
    for (const step of [-20, -10, 10, 20]) {
      const ly = dy - step * r * 0.026;
      ctx.beginPath(); ctx.moveTo(-r * 0.34, ly); ctx.lineTo(r * 0.34, ly); ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,190,130,0.75)'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    // Fixed aircraft symbol in the middle.
    ctx.strokeStyle = AMBER; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.shadowColor = '#ffb84d'; ctx.shadowBlur = 6;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.62, cy); ctx.lineTo(cx - r * 0.2, cy); ctx.lineTo(cx - r * 0.2, cy + 6);
    ctx.moveTo(cx + r * 0.62, cy); ctx.lineTo(cx + r * 0.2, cy); ctx.lineTo(cx + r * 0.2, cy + 6);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = AMBER;
    ctx.beginPath(); ctx.arc(cx, cy, 3.4, 0, Math.PI * 2); ctx.fill();
  }

  function bar(x, y, w, label, fraction, colour, text) {
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,233,210,0.8)';
    ctx.font = `700 12px ${FONT}`;
    ctx.fillText(label, x, y - 4);
    ctx.fillStyle = 'rgba(255,233,210,0.16)';
    ctx.beginPath(); ctx.roundRect(x, y, w, 11, 5); ctx.fill();
    ctx.fillStyle = fraction < 0.22 ? RED : colour;
    ctx.beginPath(); ctx.roundRect(x, y, Math.max(8, w * clamp(fraction, 0, 1)), 11, 5); ctx.fill();
    ctx.fillStyle = INK; ctx.font = `800 13px ${FONT}`;
    ctx.fillText(text, x + w + 8, y + 10);
  }

  // Route strip: the whole run north up the canyon, dots for each goal.
  function routeMap(state) {
    const x = W - 92, y = 150, w = 64, h = 330;
    panel(x, y, w, h, 12);
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,233,210,0.75)'; ctx.font = `700 11px ${FONT}`;
    ctx.fillText('ROUTE', x + w / 2, y + 17);
    const mapX = (wx) => x + w / 2 + clamp(wx / 1500, -1, 1) * (w / 2 - 9);
    const mapY = (wz) => y + h - 24 - clamp((wz + 700) / 4700, 0, 1) * (h - 58);
    ctx.strokeStyle = 'rgba(120,180,220,0.55)'; ctx.lineWidth = 3;
    ctx.beginPath();
    for (let z = -700; z <= 4000; z += 160) {
      const rx = 300 * Math.sin(z * 0.00135) + 130 * Math.sin(z * 0.0039 + 1.7);
      const px = mapX(rx), py = mapY(z);
      if (z === -700) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
    state.course.forEach((goal, i) => {
      ctx.fillStyle = i < state.objectiveIndex ? '#78e6a0'
        : i === state.objectiveIndex ? AMBER : 'rgba(255,233,210,0.55)';
      ctx.beginPath();
      ctx.arc(mapX(goal.x), mapY(goal.z), i === state.objectiveIndex ? 5.5 : 3.6, 0, Math.PI * 2);
      ctx.fill();
    });
    const px = mapX(state.plane.x), py = mapY(state.plane.z);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(state.plane.heading);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -8); ctx.lineTo(5.5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5.5, 6);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function objectiveBanner(state) {
    const goal = state.course[state.objectiveIndex];
    if (!goal) return;
    const dx = goal.x - state.plane.x, dz = goal.z - state.plane.z;
    const dist = Math.hypot(dx, dz);
    const bearing = Math.atan2(dx, dz);
    let rel = bearing - state.plane.heading;
    rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    const label = goal.kind === 'ring' ? 'Thread the beacon ring'
      : goal.kind === 'drop' ? `Drop a crate — ${goal.label}` : 'Land on the mesa strip';
    panel(W / 2 - 265, 70, 530, 52, 12);
    ctx.save();
    ctx.translate(W / 2 - 228, 96);
    ctx.rotate(rel);
    ctx.fillStyle = AMBER;
    ctx.shadowColor = '#ffb84d'; ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.moveTo(0, -15); ctx.lineTo(10, 10); ctx.lineTo(0, 4); ctx.lineTo(-10, 10);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.textAlign = 'left';
    ctx.fillStyle = INK; ctx.font = `800 21px ${FONT}`;
    ctx.fillText(label, W / 2 - 202, 94);
    ctx.fillStyle = 'rgba(255,233,210,0.78)'; ctx.font = `700 15px ${FONT}`;
    const distText = dist >= 1000 ? `${(dist / 1000).toFixed(2)} km` : `${Math.round(dist)} m`;
    ctx.fillText(`Goal ${state.objectiveIndex + 1} of ${state.course.length} · ${distText} · score ${state.score}`, W / 2 - 202, 115);
  }

  function drawFlightHud(state) {
    const p = state.plane;
    const headingDeg = ((p.heading * 180 / Math.PI) % 360 + 360) % 360;
    const altFt = Math.max(0, p.y * 3.281);
    const speedKt = p.speed * 1.944;
    compass(headingDeg);
    chip(18, 14, 'ALTITUDE', `${Math.round(altFt).toLocaleString('en-US')} ft`);
    chip(18, 86, 'AIRSPEED', `${Math.round(speedKt)} kt`, TEAL);
    chip(W - 186, 14, 'HEADING', `${String(Math.round(headingDeg)).padStart(3, '0')}°`);
    objectiveBanner(state);
    routeMap(state);

    // The panel: horizon flanked by altimeter and airspeed dials, bars below.
    panel(W / 2 - 340, H - 164, 680, 152, 18);
    gauge(W / 2 - 242, H - 106, 50, 'ALTIMETER', altFt / 100, 0, 40, '00ft');
    horizon(W / 2, H - 106, 52, p.pitch, p.roll);
    gauge(W / 2 + 242, H - 106, 50, 'AIRSPEED', speedKt, 0, 160, 'kt', 42);
    bar(W / 2 - 324, H - 34, 128, 'FUEL', p.fuel / 100, '#f08a4b', `${Math.round(p.fuel)}%`);
    bar(W / 2 - 158, H - 34, 128, 'THROTTLE', p.throttle, TEAL, `${Math.round(p.throttle * 100)}%`);
    bar(W / 2 + 8, H - 34, 128, 'HULL', p.hull / 100, '#78e6a0', `${Math.round(p.hull)}%`);
    ctx.textAlign = 'left';
    ctx.fillStyle = p.cargo > 0 ? AMBER : 'rgba(255,233,210,0.55)';
    ctx.font = `800 15px ${FONT}`;
    ctx.fillText(p.cargo > 0 ? `▣ CRATES ×${p.cargo}` : '▢ NO CRATES', W / 2 + 196, H - 24);
    // Vertical speed readout under the horizon.
    const vs = clamp(p.vy * 3.281 * 60 / 100, -20, 20);
    ctx.textAlign = 'center';
    ctx.fillStyle = vs >= 0 ? '#78e6a0' : RED;
    ctx.font = `800 14px ${FONT}`;
    ctx.fillText(`${vs >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(vs))}00`, W / 2 + 86, H - 100);
    ctx.fillStyle = 'rgba(255,233,210,0.7)';
    ctx.font = `700 11px ${FONT}`;
    ctx.fillText('fpm', W / 2 + 86, H - 84);
    if (state.inThermal) {
      ctx.fillStyle = TEAL; ctx.font = `800 17px ${FONT}`;
      ctx.fillText('THERMAL LIFT — FREE CLIMB', W / 2, 146);
    }
    if (p.speed < 21 && !p.onGround) {
      ctx.fillStyle = RED; ctx.font = `900 26px ${FONT}`;
      if (Math.sin(state.time * 7) > -0.2) ctx.fillText('STALL — NOSE DOWN, ADD POWER', W / 2, 178);
    }
    if (state.message && state.time < state.messageUntil) {
      ctx.textAlign = 'center';
      ctx.font = `900 34px ${FONT}`;
      ctx.fillStyle = 'rgba(26,12,22,0.55)';
      const w = ctx.measureText(state.message).width + 56;
      ctx.beginPath(); ctx.roundRect(W / 2 - w / 2, 196, w, 56, 14); ctx.fill();
      ctx.fillStyle = AMBER;
      ctx.shadowColor = '#ffb84d'; ctx.shadowBlur = 12;
      ctx.fillText(state.message, W / 2, 235);
      ctx.shadowBlur = 0;
    }
    // Elapsed sortie clock, top-right under the heading chip.
    const mins = Math.floor(state.elapsed / 60), secs = Math.floor(state.elapsed % 60);
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,233,210,0.85)'; ctx.font = `700 15px ${FONT}`;
    ctx.fillText(`SORTIE ${mins}:${String(secs).padStart(2, '0')}`, W - 18, 104);
  }

  function centredLines(lines, startY, gap) {
    ctx.textAlign = 'center';
    lines.forEach(([text, size, colour, weight = 700], i) => {
      ctx.fillStyle = colour;
      ctx.font = `${weight} ${size}px ${FONT}`;
      ctx.fillText(text, W / 2, startY + i * gap);
    });
  }

  function drawTitle(state) {
    ctx.fillStyle = 'rgba(20,8,18,0.34)';
    ctx.fillRect(0, 0, W, H);
    panel(W / 2 - 430, 132, 860, 424, 24);
    centredLines([
      ['CRIMSON CANYON', 64, AMBER, 900],
      ['C O U R I E R', 40, INK, 900],
      ['The evening mail run: thread the beacon rings low over the river,', 20, INK],
      ['drop crates to the camps below, ride the thermals to save fuel,', 20, INK],
      ['and put her down on the mesa strip before the light goes.', 20, INK],
    ], 206, 42);
    centredLines([
      ['W / S  throttle        ↑ ↓  pitch        ← → or A / D  bank & turn', 19, TEAL],
      ['Drag the mouse to steer · wheel trims throttle · SPACE drops a crate', 19, TEAL],
      ['SHIFT boost · P pause · R restart · M mute', 19, TEAL],
    ], 430, 32);
    const pulse = 0.72 + 0.28 * Math.sin(state.time * 3.4);
    ctx.globalAlpha = pulse;
    centredLines([['Press ENTER or click to take off', 26, AMBER, 900]], 534, 30);
    ctx.globalAlpha = 1;
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(20,8,18,0.52)';
    ctx.fillRect(0, 0, W, H);
    panel(W / 2 - 270, H / 2 - 130, 540, 260, 20);
    centredLines([
      ['PAUSED', 46, AMBER, 900],
      ['The canyon waits. So does the mail.', 19, INK],
      ['P or ENTER — resume      R — restart sortie', 18, TEAL],
    ], H / 2 - 44, 46);
  }

  function drawDebrief(state) {
    ctx.fillStyle = 'rgba(20,8,18,0.5)';
    ctx.fillRect(0, 0, W, H);
    panel(W / 2 - 360, 118, 720, 452, 24);
    const r = state.result;
    centredLines([
      [r.title, 46, r.won ? AMBER : RED, 900],
      [r.line, 20, INK],
    ], 196, 46);
    const rows = [
      ['Beacon rings threaded', `${r.rings} / ${r.ringsTotal}`],
      ['Crates delivered', `${r.drops} / ${r.dropsTotal}`],
      ['Sortie time', `${Math.floor(r.elapsed / 60)}:${String(Math.floor(r.elapsed % 60)).padStart(2, '0')}`],
      ['Fuel remaining', `${Math.round(r.fuel)}%`],
      ['Hull condition', `${Math.round(r.hull)}%`],
      ['Landing', r.landing],
      ['SCORE', String(r.score)],
      ['Courier grade', r.grade],
    ];
    ctx.font = `700 21px ${FONT}`;
    rows.forEach(([label, value], i) => {
      const y = 292 + i * 34;
      ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,233,210,0.85)';
      ctx.fillText(label, W / 2 - 270, y);
      ctx.textAlign = 'right'; ctx.fillStyle = i >= 6 ? AMBER : INK;
      ctx.font = `800 21px ${FONT}`;
      ctx.fillText(value, W / 2 + 270, y);
      ctx.font = `700 21px ${FONT}`;
    });
    const pulse = 0.72 + 0.28 * Math.sin(state.time * 3.4);
    ctx.globalAlpha = pulse;
    centredLines([['Press ENTER or R to fly the run again', 22, TEAL, 900]], 598, 30);
    ctx.globalAlpha = 1;
  }

  return { drawFlightHud, drawTitle, drawPaused, drawDebrief };
}
