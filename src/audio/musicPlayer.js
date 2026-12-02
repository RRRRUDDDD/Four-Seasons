const IS_IOS =
  /iP(hone|ad|od)/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

function pickOrderedSources(audioSources, audioUrl) {
  const raw =
    Array.isArray(audioSources) && audioSources.length > 0
      ? audioSources
      : audioUrl
        ? [{ src: audioUrl, type: "" }]
        : [];

  if (raw.length <= 1 || typeof Audio === "undefined") {
    return raw.map((item) => (typeof item === "string" ? { src: item, type: "" } : item));
  }

  const probe = document.createElement("audio");
  const normalized = raw.map((item) => (typeof item === "string" ? { src: item, type: "" } : item));
  const scored = normalized
    .map((item, index) => {
      const support = item.type ? probe.canPlayType(item.type) : "maybe";
      const rank = support === "probably" ? 2 : support === "maybe" ? 1 : 0;
      return { item, rank, index };
    })
    .filter((entry) => entry.rank > 0)
    .sort((a, b) => b.rank - a.rank || a.index - b.index)
    .map((entry) => entry.item);

  return scored.length > 0 ? scored : normalized;
}

export function createMusicPlayer({ audioSources, audioUrl, metadata, onInterrupted, onResumed }) {
  const state = {
    ctx: null,
    media: null,
    gain: null,
    bgmGain: null,
    source: null,
    startAt: 0,
    muted: false,
    usingWebAudio: false,
    activeSrc: ""
  };

  let sources = [];
  let sourceIndex = 0;
  let hasFailedAll = false;
  let isPlaying = false;
  let isPaused = false;
  let pausedAt = 0;
  let targetBgmGain = 1;
  let volumeRaf = 0;
  let pauseTimer = 0;
  let pauseResolve = null;

  function clearPendingPause() {
    if (pauseTimer) {
      clearTimeout(pauseTimer);
      pauseTimer = 0;
    }
    if (pauseResolve) {
      const resolve = pauseResolve;
      pauseResolve = null;
      resolve();
    }
  }

  function cancelVolumeRaf() {
    if (volumeRaf) {
      cancelAnimationFrame(volumeRaf);
      volumeRaf = 0;
    }
  }

  function applyDirectVolume(target, rampSec) {
    const el = state.media;
    if (!el) return;
    cancelVolumeRaf();
    const clamped = Math.max(0, Math.min(1, target));
    if (rampSec <= 0.01) {
      el.volume = clamped;
      return;
    }
    const startVol = el.volume;
    const startTime = performance.now();
    const durMs = rampSec * 1000;
    const step = (now) => {
      const u = Math.min(1, (now - startTime) / durMs);
      el.volume = startVol + (clamped - startVol) * u;
      if (u < 1) {
        volumeRaf = requestAnimationFrame(step);
      } else {
        volumeRaf = 0;
      }
    };
    volumeRaf = requestAnimationFrame(step);
  }

  function ensureAudioGraph() {
    if (state.usingWebAudio && state.ctx && state.bgmGain) return true;
    const el = state.media;
    if (!el) return false;

    try {
      if (!state.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return false;
        state.ctx = new AudioCtx();
      }
      if (!state.gain) {
        state.gain = state.ctx.createGain();
        state.gain.gain.value = state.muted ? 0 : 1;
        state.gain.connect(state.ctx.destination);
      }
      if (!state.bgmGain) {
        state.bgmGain = state.ctx.createGain();
        state.bgmGain.gain.value = targetBgmGain;
        state.bgmGain.connect(state.gain);
      }
      if (!state.source) {
        state.source = state.ctx.createMediaElementSource(el);
        state.source.connect(state.bgmGain);
        el.volume = 1;
        el.muted = false;
      }
      state.usingWebAudio = true;
      state.ctx.onstatechange = () => {
        if (isPlaying && !isPaused && state.ctx.state !== "running") {
          onInterrupted?.();
        } else if (state.ctx.state === "running" && (!isPlaying || isPaused || !el.paused)) {
          onResumed?.();
        }
      };
      return true;
    } catch (err) {
      state.usingWebAudio = false;
      console.warn("Web Audio graph attachment skipped, using native media playback:", err);
      return false;
    }
  }

  function registerMediaSession() {
    if (!metadata || typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    try {
      if (typeof MediaMetadata !== "undefined") {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: metadata.title || "",
          artist: metadata.artist || "",
          album: metadata.album || ""
        });
      }
      navigator.mediaSession.setActionHandler?.("play", () => {
        if (isPlaying && isPaused) setPaused(false);
      });
      navigator.mediaSession.setActionHandler?.("pause", () => {
        if (isPlaying && !isPaused) setPaused(true);
      });
    } catch {
      // Ignore unsupported MediaSession actions
    }
  }

  function loadSource(index) {
    const el = state.media;
    const entry = sources[index];
    if (!el || !entry) return false;
    sourceIndex = index;
    state.activeSrc = entry.src;
    el.src = entry.src;
    el.load();
    return true;
  }

  function tryFallbackSource(resumePlayback = false) {
    if (sourceIndex + 1 >= sources.length) {
      hasFailedAll = true;
      return false;
    }
    loadSource(sourceIndex + 1);
    if (resumePlayback && isPlaying && !isPaused && state.media) {
      state.media.play()?.catch?.(() => {});
    }
    return true;
  }

  async function prepare() {
    sources = pickOrderedSources(audioSources, audioUrl);
    if (sources.length === 0) return false;
    if (state.media) return !hasFailedAll;

    try {
      const el = new Audio();
      el.loop = true;
      el.preload = "auto";
      el.playsInline = true;
      el.setAttribute("playsinline", "");
      el.setAttribute("webkit-playsinline", "");
      el.muted = state.muted;

      el.addEventListener("error", () => {
        const hadMore = tryFallbackSource(isPlaying && !isPaused);
        if (!hadMore) {
          console.warn("Background music unavailable, continuing with interactive SFX.");
        }
      });

      el.addEventListener("playing", () => {
        if (!isPaused) onResumed?.();
      });

      el.addEventListener("pause", () => {
        if (isPlaying && !isPaused && !el.ended) {
          onInterrupted?.();
        }
      });

      state.media = el;
      hasFailedAll = false;
      loadSource(0);
      return true;
    } catch (err) {
      state.media = null;
      hasFailedAll = true;
      console.warn("Background music unavailable, continuing with interactive SFX:", err);
      return false;
    }
  }

  function unlock() {
    try {
      if (navigator.audioSession) navigator.audioSession.type = "playback";
    } catch {
      // Ignore unsupported audioSession API
    }

    ensureAudioGraph();

    const tasks = [];
    if (state.ctx && state.ctx.state !== "running") {
      tasks.push(state.ctx.resume().catch(() => {}));
    }
    if (state.media && !hasFailedAll && isPlaying && !isPaused && state.media.paused) {
      const playPromise = state.media.play();
      if (playPromise?.catch) {
        tasks.push(playPromise.catch(() => {}));
      }
    }
    return tasks.length > 0 ? Promise.all(tasks) : Promise.resolve();
  }

  function setMusicGain(target = 1, rampSec = 0.8) {
    const clamped = Math.max(0, Math.min(1, target));
    targetBgmGain = clamped;
    if (state.usingWebAudio && state.bgmGain && state.ctx) {
      const now = state.ctx.currentTime;
      state.bgmGain.gain.cancelScheduledValues(now);
      state.bgmGain.gain.setValueAtTime(state.bgmGain.gain.value, now);
      if (rampSec <= 0.01) state.bgmGain.gain.setValueAtTime(clamped, now);
      else state.bgmGain.gain.linearRampToValueAtTime(clamped, now + rampSec);
    } else if (state.media) {
      applyDirectVolume(clamped, rampSec);
    }
  }

  function startLoop(initialGain = 1) {
    clearPendingPause();
    isPlaying = true;
    isPaused = false;
    const clamped = Math.max(0, Math.min(1, initialGain));
    targetBgmGain = clamped;

    const el = state.media;
    if (!el || hasFailedAll) {
      state.startAt = performance.now() / 1e3;
      return;
    }

    ensureAudioGraph();
    registerMediaSession();

    try {
      if (el.readyState > 0) el.currentTime = 0;
    } catch {
      // Ignore seek before metadata is loaded
    }

    if (state.usingWebAudio && state.bgmGain && state.ctx) {
      const now = state.ctx.currentTime;
      state.bgmGain.gain.cancelScheduledValues(now);
      state.bgmGain.gain.setValueAtTime(0.0001, now);
      state.bgmGain.gain.linearRampToValueAtTime(clamped, now + 0.06);
      if (state.ctx.state === "suspended") {
        state.ctx.resume().catch(() => {});
      }
    } else {
      el.muted = state.muted;
      el.volume = 0;
      applyDirectVolume(clamped, 0.06);
    }

    state.startAt = performance.now() / 1e3;
    const playPromise = el.play();
    if (playPromise?.catch) {
      playPromise.catch((err) => {
        if (err?.name === "NotSupportedError" && tryFallbackSource(true)) {
          return;
        }
        if (isPlaying && !isPaused) {
          onInterrupted?.();
        }
      });
    }
  }

  async function setPaused(paused) {
    clearPendingPause();
    isPaused = paused;
    const el = state.media;

    if (el && !hasFailedAll) {
      if (paused) {
        if (state.usingWebAudio && state.bgmGain && state.ctx) {
          const now = state.ctx.currentTime;
          state.bgmGain.gain.cancelScheduledValues(now);
          state.bgmGain.gain.setValueAtTime(state.bgmGain.gain.value, now);
          state.bgmGain.gain.linearRampToValueAtTime(0.0001, now + 0.07);
          await new Promise((r) => {
            pauseResolve = r;
            pauseTimer = setTimeout(() => {
              pauseTimer = 0;
              pauseResolve = null;
              r();
            }, 75);
          });
          if (!isPaused) return;
        }
        el.pause();
        if (state.ctx && state.ctx.state === "running") {
          await state.ctx.suspend().catch(() => {});
        }
      } else {
        if (state.ctx && state.ctx.state === "suspended") {
          await state.ctx.resume().catch(() => {});
        }
        if (state.usingWebAudio && state.bgmGain && state.ctx) {
          const now = state.ctx.currentTime;
          state.bgmGain.gain.cancelScheduledValues(now);
          state.bgmGain.gain.setValueAtTime(0.0001, now);
          state.bgmGain.gain.linearRampToValueAtTime(targetBgmGain, now + 0.14);
        } else {
          applyDirectVolume(targetBgmGain, 0.14);
        }
        await el.play()?.catch?.(() => {});
      }
    } else if (paused) {
      pausedAt = getClock();
    } else {
      state.startAt = performance.now() / 1e3 - pausedAt;
    }
  }

  function toggleMute() {
    state.muted = !state.muted;
    if (state.gain && state.ctx) {
      const now = state.ctx.currentTime;
      state.gain.gain.cancelScheduledValues(now);
      state.gain.gain.setValueAtTime(state.gain.gain.value, now);
      state.gain.gain.linearRampToValueAtTime(state.muted ? 0 : 1, now + 0.04);
    }
    if (state.media && !state.usingWebAudio) {
      state.media.muted = state.muted;
    }
    return state.muted;
  }

  function getClock() {
    if (!isPlaying) return 0;
    if (state.media && !hasFailedAll) {
      return state.media.currentTime || 0;
    }
    return isPaused ? pausedAt : Math.max(0, performance.now() / 1e3 - state.startAt);
  }

  return {
    state,
    isIOS: IS_IOS,
    prepare,
    unlock,
    startLoop,
    setMusicGain,
    setPaused,
    toggleMute,
    getClock,
    hasMusic: () => !!(state.media && !hasFailedAll),
    isRunning: () => {
      if (state.ctx && state.ctx.state !== "running") return false;
      if (state.media && !hasFailedAll && isPlaying && !isPaused) {
        return !state.media.paused;
      }
      return !!(state.ctx && state.ctx.state === "running");
    }
  };
}
