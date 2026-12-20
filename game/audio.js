// audio.js — every sound is synthesised with WebAudio: a puttering radial
// engine whose note follows the throttle, wind over the wings, the chime of a
// beacon ring, the thump of a crate landing. No audio files, no network.

export function createAudio() {
  let ctx = null, engine = null, engineGain = null, wind = null, windGain = null, muted = false;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    // Engine: two detuned saws through a low-pass, amplitude-chopped by an LFO
    // so it putters like a small radial instead of humming like a synth.
    engineGain = ctx.createGain(); engineGain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 520; filter.Q.value = 2;
    engine = [0, 7].map((detune) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth'; osc.frequency.value = 62; osc.detune.value = detune;
      osc.connect(filter); osc.start(); return osc;
    });
    const chop = ctx.createOscillator(); chop.frequency.value = 11;
    const chopDepth = ctx.createGain(); chopDepth.gain.value = 0.35;
    chop.connect(chopDepth); chopDepth.connect(engineGain.gain); chop.start();
    filter.connect(engineGain); engineGain.connect(ctx.destination);
    // Wind: looped filtered noise, louder the faster the air moves.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    wind = ctx.createBufferSource(); wind.buffer = buffer; wind.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass'; band.frequency.value = 720; band.Q.value = 0.6;
    windGain = ctx.createGain(); windGain.gain.value = 0;
    wind.connect(band); band.connect(windGain); windGain.connect(ctx.destination);
    wind.start();
    return true;
  }

  function blip(freq, seconds, type = 'sine', volume = 0.16, slideTo = null) {
    if (muted || !ensure()) return;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    const now = ctx.currentTime;
    osc.type = type; osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + seconds);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
    osc.connect(gain); gain.connect(ctx.destination);
    osc.start(now); osc.stop(now + seconds + 0.02);
  }

  return {
    unlock() { if (!muted) ensure(); },
    toggleMute() { muted = !muted; if (muted && engineGain) engineGain.gain.value = 0; return muted; },
    // Called each frame with the flight state; smooth ramps avoid zipper noise.
    update(throttle, speed, flying) {
      if (!ctx || muted) return;
      const now = ctx.currentTime;
      const rpm = flying ? 48 + throttle * 74 : 0;
      for (const osc of engine) osc.frequency.setTargetAtTime(rpm, now, 0.09);
      engineGain.gain.setTargetAtTime(flying ? 0.05 + throttle * 0.075 : 0, now, 0.12);
      windGain.gain.setTargetAtTime(flying ? Math.min(0.11, speed * 0.0016) : 0, now, 0.2);
    },
    ring() { blip(880, 0.28, 'sine', 0.18); setTimeout(() => blip(1318, 0.36, 'sine', 0.16), 90); },
    drop() { blip(420, 0.5, 'triangle', 0.14, 140); },
    delivered() { blip(659, 0.22, 'triangle', 0.18); setTimeout(() => blip(988, 0.4, 'triangle', 0.18), 110); },
    thermal() { blip(523, 0.7, 'sine', 0.07, 784); },
    bump() { blip(90, 0.3, 'square', 0.2, 45); },
    fanfare() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => blip(f, 0.5, 'triangle', 0.17), i * 140)); },
  };
}
