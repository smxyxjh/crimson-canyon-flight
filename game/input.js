// input.js — keyboard and mouse, normalised into one pilot-intent object.
// Keys: W/S throttle, arrows (or A/D) roll and pitch, SPACE drops a crate,
// SHIFT is a brief engine boost, P pauses, R restarts, ENTER starts.
// Mouse: hold and drag to steer, wheel trims the throttle, click drops.

export function createInput(canvas) {
  const keys = new Set();
  const intent = {
    throttleUp: false, throttleDown: false,
    roll: 0, pitch: 0, boost: false,
    dropPressed: false, pausePressed: false,
    startPressed: false, restartPressed: false,
    mouseRoll: 0, mousePitch: 0, wheelTrim: 0,
  };
  let dragging = false, dragX = 0, dragY = 0, downAt = 0, downX = 0, downY = 0;

  const GAME_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);
  window.addEventListener('keydown', (e) => {
    if (GAME_KEYS.has(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'Space') intent.dropPressed = true;
    if (e.code === 'KeyP' || e.code === 'Escape') intent.pausePressed = true;
    if (e.code === 'Enter') intent.startPressed = true;
    if (e.code === 'KeyR') intent.restartPressed = true;
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => { keys.clear(); dragging = false; });

  canvas.addEventListener('pointerdown', (e) => {
    dragging = true; dragX = downX = e.clientX; dragY = downY = e.clientY;
    downAt = performance.now();
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    intent.mouseRoll = clamp((e.clientX - dragX) / 130, -1, 1);
    intent.mousePitch = clamp((e.clientY - dragY) / 130, -1, 1);
  });
  canvas.addEventListener('pointerup', (e) => {
    const quickTap = performance.now() - downAt < 260
      && Math.hypot(e.clientX - downX, e.clientY - downY) < 8;
    if (quickTap) { intent.dropPressed = true; intent.startPressed = true; }
    dragging = false; intent.mouseRoll = 0; intent.mousePitch = 0;
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    intent.wheelTrim += e.deltaY < 0 ? 0.06 : -0.06;
  }, { passive: false });

  // Fold the raw devices into axes once per frame; edge presses are consumed
  // by the caller through takePresses() so nothing fires twice.
  intent.poll = () => {
    intent.throttleUp = keys.has('KeyW');
    intent.throttleDown = keys.has('KeyS');
    intent.boost = keys.has('ShiftLeft') || keys.has('ShiftRight');
    const keyRoll = (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0)
                  - (keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0);
    const keyPitch = (keys.has('ArrowDown') ? 1 : 0) - (keys.has('ArrowUp') ? 1 : 0);
    intent.roll = clamp(keyRoll + intent.mouseRoll, -1, 1);
    intent.pitch = clamp(keyPitch + intent.mousePitch, -1, 1);
    return intent;
  };
  intent.takePresses = () => {
    const taken = {
      drop: intent.dropPressed, pause: intent.pausePressed,
      start: intent.startPressed, restart: intent.restartPressed,
    };
    intent.dropPressed = intent.pausePressed = false;
    intent.startPressed = intent.restartPressed = false;
    return taken;
  };
  return intent;
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
