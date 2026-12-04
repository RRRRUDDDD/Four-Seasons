const PENTA = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];

export function createSoundEngine(audioState) {
  let windBuffer = null;
  function ensureContext() {
    if (audioState.muted) return null;
    if (!audioState.ctx) {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        audioState.ctx = new AudioCtx();
        audioState.gain = audioState.ctx.createGain();
        audioState.gain.gain.value = audioState.muted ? 0 : 1;
        audioState.gain.connect(audioState.ctx.destination);
      } catch {
        return null;
      }
    }
    if (audioState.ctx.state === "suspended") {
      audioState.ctx.resume().catch(() => {});
    }
    return audioState.ctx;
  }

  function playTone(freq, delay = 0, dur = 0.42, vol = 0.075, type = "sine", slideTo = null) {
    const ctx = ensureContext();
    if (!ctx || !audioState.gain) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur * 0.7);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(audioState.gain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.04);
  }

  return {
    pet(white, ecstatic) {
      const base = white ? 659.25 : 523.25;
      playTone(base, 0, 0.28, 0.065, "triangle", base * 1.18);
      playTone(base * 1.5, 0.07, 0.36, 0.05, "sine");
      if (ecstatic) {
        playTone(1046.5, 0.14, 0.45, 0.055, "sine");
        playTone(1318.5, 0.22, 0.55, 0.05, "sine");
      }
    },
    catPickup(white) {
      const base = white ? 587.33 : 493.88;
      playTone(base, 0, 0.2, 0.052, "triangle", base * 1.38);
      playTone(base * 1.5, 0.04, 0.24, 0.036, "sine", base * 1.72);
    },
    catDrop(white) {
      const base = white ? 659.25 : 523.25;
      playTone(base, 0, 0.18, 0.048, "triangle", base * 0.78);
      playTone(base * 0.75, 0.05, 0.22, 0.032, "sine");
    },
    lure() {
      const f = PENTA[Math.floor(Math.random() * 5)];
      playTone(f, 0, 0.34, 0.055, "sine");
    },
    catch() {
      playTone(783.99, 0, 0.24, 0.06, "triangle");
      playTone(1046.5, 0.08, 0.38, 0.06, "sine");
    },
    meteor() {
      [880, 1046.5, 1318.5, 1567.98].forEach((f, i) => playTone(f, i * 0.055, 0.55, 0.042, "sine"));
    },
    wind() {
      const ctx = ensureContext();
      if (!ctx || !audioState.gain) return;
      if (!windBuffer || windBuffer.sampleRate !== ctx.sampleRate) {
        const len = Math.floor(ctx.sampleRate * 0.9);
        windBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = windBuffer.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * 0.5;
      }
      const src = ctx.createBufferSource();
      src.buffer = windBuffer;
      src.playbackRate.value = 0.95 + Math.random() * 0.1;
      const filt = ctx.createBiquadFilter();
      filt.type = "bandpass";
      filt.frequency.setValueAtTime(520, ctx.currentTime);
      filt.frequency.exponentialRampToValueAtTime(1150, ctx.currentTime + 0.35);
      filt.frequency.exponentialRampToValueAtTime(420, ctx.currentTime + 0.85);
      filt.Q.value = 2.4;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.07, ctx.currentTime + 0.22);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.88);
      src.connect(filt);
      filt.connect(gain);
      gain.connect(audioState.gain);
      src.start();
      playTone(1174.66, 0.14, 0.5, 0.03, "sine");
      playTone(1567.98, 0.26, 0.55, 0.025, "sine");
    },
    lantern() {
      playTone(392.0, 0, 0.9, 0.055, "sine");
      playTone(587.33, 0.06, 0.95, 0.045, "sine");
      playTone(783.99, 0.14, 1.0, 0.038, "triangle");
    },
    season(key) {
      const map = { spring: 659.25, summer: 783.99, autumn: 587.33, winter: 880, ending: 523.25 };
      const f = map[key] || 659.25;
      playTone(f, 0, 0.45, 0.05, "sine");
      playTone(f * 1.25, 0.08, 0.55, 0.038, "sine");
    },
    celebrate() {
      [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((f, i) =>
        playTone(f, i * 0.07, 0.72, 0.05, "sine")
      );
    },
    dialTick(step = 0) {
      const f = PENTA[((step % PENTA.length) + PENTA.length) % PENTA.length];
      playTone(f, 0, 0.18, 0.036, "triangle");
    },
    bounce() {
      const f = PENTA[Math.floor(Math.random() * 4) + 2];
      playTone(f, 0, 0.22, 0.052, "triangle", f * 1.16);
    },
    call() {
      playTone(659.25, 0, 0.26, 0.05, "sine");
      playTone(987.77, 0.09, 0.38, 0.05, "triangle");
    },
    butterfly() {
      playTone(1318.5, 0, 0.22, 0.032, "sine", 1567.98);
      playTone(1567.98, 0.05, 0.26, 0.025, "sine");
    },
    lanternTap() {
      playTone(587.33, 0, 0.52, 0.048, "sine");
      playTone(880.0, 0.06, 0.62, 0.04, "triangle");
    },
    introStart() {
      playTone(392.0, 0, 1.35, 0.042, "sine");
      playTone(587.33, 0.14, 1.5, 0.032, "sine");
    },
    introWhiteAppear() {
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) =>
        playTone(f, i * 0.095, 0.95, 0.044, "sine")
      );
    },
    introMeet() {
      [392.0, 493.88, 587.33, 739.99, 880.0].forEach((f, i) =>
        playTone(f, i * 0.06, 1.15, 0.042, i % 2 === 0 ? "sine" : "triangle")
      );
    },
    introBloom() {
      [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98].forEach((f, i) =>
        playTone(f, i * 0.065, 1.35, 0.048, "sine")
      );
    }
  };
}
