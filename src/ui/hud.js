import { MILESTONES, SEASON_SHORT_LABELS, STATS_STORAGE_KEY } from "../config/appConfig.js";

function loadPersistedStats() {
  try {
    const raw = localStorage.getItem(STATS_STORAGE_KEY);
    if (!raw) return { love: 0, wish: 0 };
    const parsed = JSON.parse(raw);
    return {
      love: Number.isFinite(parsed.love) && parsed.love >= 0 ? parsed.love : 0,
      wish: Number.isFinite(parsed.wish) && parsed.wish >= 0 ? parsed.wish : 0
    };
  } catch {
    return { love: 0, wish: 0 };
  }
}

function savePersistedStats(love, wish) {
  try {
    localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify({ love, wish }));
  } catch {
    // Ignore storage quota or private mode restrictions
  }
}

export function createHud({ onMilestone }) {
  const hintEl = document.getElementById("hint");
  const statsEl = document.getElementById("hud-stats");
  const loveEl = document.getElementById("stat-love");
  const wishEl = document.getElementById("stat-wish");
  const flowEl = document.getElementById("flow-pill");
  const flowLabelEl = document.getElementById("flow-label");
  const flowSpeedEl = document.getElementById("flow-speed");
  const flowBarEl = document.getElementById("flow-bar");

  const initial = loadPersistedStats();
  let loveCount = initial.love;
  let wishCount = initial.wish;
  let toastTimer = null;
  let pulseTimer = null;
  let flowHideTimer = null;
  let flowPulseTimer = null;

  function renderStats() {
    if (loveEl) loveEl.textContent = String(loveCount);
    if (wishEl) wishEl.textContent = String(wishCount);
  }

  function toast(msg, ms = 2600) {
    if (!msg || !hintEl || hintEl.hidden) return;
    hintEl.textContent = msg;
    hintEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => hintEl.classList.remove("show"), ms);
  }

  function hideToast() {
    clearTimeout(toastTimer);
    hintEl?.classList.remove("show");
  }

  function showStats() {
    renderStats();
    statsEl?.classList.add("show");
  }

  function syncFlow(flowState, { pulse = false, arrivedKey = null } = {}) {
    if (!flowEl || flowEl.hidden) return;

    if (flowState?.active) {
      clearTimeout(flowHideTimer);
      flowEl.classList.add("show");
      flowEl.classList.remove("arrived");
      flowEl.classList.toggle("max", flowState.speedMult >= 3);
      flowEl.setAttribute("aria-hidden", "false");
      if (flowLabelEl) {
        flowLabelEl.textContent = `流向 ${SEASON_SHORT_LABELS[flowState.targetKey] || ""}`;
      }
      if (flowSpeedEl) {
        flowSpeedEl.textContent = `${flowState.speedMult.toFixed(1)}×`;
      }
      if (flowBarEl) {
        flowBarEl.style.width = `${Math.round(Math.max(0, Math.min(1, flowState.progress)) * 100)}%`;
      }
      if (pulse) {
        flowEl.classList.remove("pulse");
        void flowEl.offsetWidth;
        flowEl.classList.add("pulse");
        clearTimeout(flowPulseTimer);
        flowPulseTimer = setTimeout(() => flowEl.classList.remove("pulse"), 260);
      }
      return;
    }

    if (arrivedKey) {
      clearTimeout(flowHideTimer);
      flowEl.classList.add("show", "arrived");
      flowEl.classList.remove("max", "pulse");
      flowEl.setAttribute("aria-hidden", "false");
      if (flowLabelEl) {
        flowLabelEl.textContent = `${SEASON_SHORT_LABELS[arrivedKey] || ""} · 已停驻`;
      }
      if (flowSpeedEl) {
        flowSpeedEl.textContent = "停驻";
      }
      if (flowBarEl) {
        flowBarEl.style.width = "100%";
      }
      flowHideTimer = setTimeout(() => {
        flowEl.classList.remove("show", "arrived");
        flowEl.setAttribute("aria-hidden", "true");
      }, 1700);
      return;
    }

    clearTimeout(flowHideTimer);
    flowEl.classList.remove("show", "arrived", "max", "pulse");
    flowEl.setAttribute("aria-hidden", "true");
  }

  function bumpStats(loveAdd = 0, wishAdd = 0) {
    const prevLove = loveCount;
    loveCount += loveAdd;
    wishCount += wishAdd;
    renderStats();
    savePersistedStats(loveCount, wishCount);

    if (statsEl) {
      statsEl.classList.add("pulse");
      clearTimeout(pulseTimer);
      pulseTimer = setTimeout(() => statsEl.classList.remove("pulse"), 260);
    }

    if (loveAdd > 0 && MILESTONES.some((m) => prevLove < m && loveCount >= m)) {
      onMilestone?.(loveCount);
      toast(`✨ 心动值达到 ${loveCount}！双猫为你召唤了专属星雨`, 3600);
    }
  }

  statsEl?.addEventListener("click", (e) => {
    e.stopPropagation();
    const moods = [
      `小白和小黑很开心！已收获 ${loveCount} 次心动、${wishCount} 份星愿`,
      "小提示：连点同一只小猫 3 下，它会开心得原地起跳哦！",
      "小提示：把两只小猫逗到一起再轻摸，会触发双猫贴贴彩蛋 ♥"
    ];
    toast(moods[Math.floor(Math.random() * moods.length)], 3400);
  });

  renderStats();

  return {
    toast,
    hideToast,
    showStats,
    bumpStats,
    syncFlow,
    getCounts: () => ({ loveCount, wishCount })
  };
}
