// Subtle tactile synth sound effects (Muted by default for classroom play!)
window.SoundFX = (function () {
  let ctx = null;
  let muted = true; // Default silent

  function ensureCtx() {
    if (!ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) ctx = new AudioCtx();
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(freq, duration, type = 'sine', gainVal = 0.08, delay = 0) {
    if (muted) return;
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  return {
    isMuted: () => muted,
    toggleMute: () => {
      muted = !muted;
      if (!muted) tone(520, 0.09, 'triangle', 0.07);
      return muted;
    },
    pop: () => tone(520, 0.08, 'triangle', 0.08),
    capture: () => {
      tone(440, 0.08, 'triangle', 0.08, 0);
      tone(660, 0.12, 'triangle', 0.08, 0.06);
    },
    success: () => {
      tone(523.25, 0.09, 'sine', 0.09, 0);
      tone(659.25, 0.09, 'sine', 0.09, 0.07);
      tone(783.99, 0.16, 'sine', 0.09, 0.14);
    },
    fail: () => {
      tone(280, 0.12, 'sawtooth', 0.05, 0);
      tone(210, 0.18, 'sawtooth', 0.05, 0.1);
    },
    bomb: () => {
      tone(150, 0.22, 'sawtooth', 0.09, 0);
      tone(90, 0.25, 'triangle', 0.09, 0.08);
    },
    win: () => {
      [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.18, 'triangle', 0.09, i * 0.09));
    },
  };
})();
