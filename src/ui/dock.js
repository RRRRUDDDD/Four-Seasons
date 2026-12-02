export function createDock({
  onTogglePause,
  onJumpSeason,
  onToggleLock,
  onToggleWand,
  onSpawnMeteor,
  onTriggerWind,
  onToggleWish,
  onResetCamera,
  onToggleMute,
  onToggleFullscreen,
  onToggleHelp
}) {
  const dockEl = document.getElementById("dock");
  if (!dockEl) {
    return {
      wake() {},
      syncPlay() {},
      syncSound() {},
      syncLock() {},
      syncWand() {},
      syncResetCam() {},
      syncSeason() {}
    };
  }
  const playBtn = document.getElementById("btn-play");
  const lockBtn = document.getElementById("btn-lock");
  const wandBtn = document.getElementById("btn-wand");
  const meteorBtn = document.getElementById("btn-meteor");
  const windBtn = document.getElementById("btn-wind");
  const lanternBtn = document.getElementById("btn-lantern");
  const resetCamBtn = document.getElementById("btn-reset-cam");
  const soundBtn = document.getElementById("snd");
  const fsBtn = document.getElementById("btn-fs");
  const helpBtn = document.getElementById("btn-help");
  const seasonBtns = [...dockEl.querySelectorAll(".dk-btn.season")];

  let idleTimer = null;
  let activeSeason = null;

  function wake() {
    if (!dockEl.classList.contains("ready")) dockEl.classList.add("ready");
    dockEl.classList.remove("idle");
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      dockEl.classList.add("idle");
    }, 3600);
  }

  function syncPlay(paused) {
    playBtn.textContent = paused ? "▶" : "⏸";
    playBtn.title = paused ? "继续流转 (空格)" : "暂停 (空格)";
    playBtn.setAttribute("aria-pressed", String(paused));
  }

  function syncSound(muted) {
    soundBtn.textContent = muted ? "🔇" : "🔊";
    soundBtn.title = muted ? "开启声音 (M)" : "静音 (M)";
    soundBtn.classList.toggle("active", muted);
    soundBtn.setAttribute("aria-pressed", String(muted));
  }

  function syncLock(locked) {
    lockBtn.textContent = locked ? "∞ 驻留" : "↻ 轮回";
    lockBtn.classList.toggle("active", locked);
    lockBtn.setAttribute("aria-pressed", String(locked));
  }

  function syncWand(enabled) {
    wandBtn.classList.toggle("active", enabled);
    wandBtn.setAttribute("aria-pressed", String(enabled));
  }

  function syncResetCam(moved) {
    resetCamBtn.classList.toggle("hidden", !moved);
  }

  function syncSeason(seasonKey) {
    if (seasonKey === activeSeason) return;
    activeSeason = seasonKey;
    for (const btn of seasonBtns) {
      const isCurrent = btn.dataset.s === seasonKey;
      btn.classList.toggle("active", isCurrent);
      btn.setAttribute("aria-pressed", String(isCurrent));
    }
  }

  function syncFullscreen() {
    const isFs = !!document.fullscreenElement;
    fsBtn.classList.toggle("active", isFs);
    fsBtn.setAttribute("aria-pressed", String(isFs));
  }

  playBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    onTogglePause();
  });
  for (const btn of seasonBtns) {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      onJumpSeason(btn.dataset.s);
    });
  }
  lockBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    onToggleLock();
  });
  wandBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    onToggleWand();
  });
  meteorBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    onSpawnMeteor();
  });
  windBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    onTriggerWind();
  });
  lanternBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    onToggleWish();
  });
  resetCamBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    onResetCamera();
  });
  soundBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    onToggleMute();
    wake();
  });
  fsBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    onToggleFullscreen();
  });
  helpBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    onToggleHelp();
  });

  document.addEventListener("fullscreenchange", syncFullscreen);

  return {
    wake,
    syncPlay,
    syncSound,
    syncLock,
    syncWand,
    syncResetCam,
    syncSeason
  };
}
