const MOBILE_UA_RE = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|HarmonyOS/i;

export function isMobileDevice() {
  if (typeof navigator === "undefined" || typeof window === "undefined") return false;
  const ua = navigator.userAgent || "";
  const isMobileUA = MOBILE_UA_RE.test(ua);
  const isIPadOS = /Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1;
  const isCoarsePointer = Boolean(window.matchMedia?.("(pointer: coarse)").matches);
  return isMobileUA || isIPadOS || isCoarsePointer;
}

function isTextInputFocused() {
  const el = document.activeElement;
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || el.isContentEditable;
}

function readViewport() {
  const vv = window.visualViewport;
  if (vv && vv.width > 0 && vv.height > 0 && Math.abs((vv.scale || 1) - 1) < 0.02) {
    return {
      vw: Math.max(1, Math.round(vv.width)),
      vh: Math.max(1, Math.round(vv.height)),
      offsetLeft: Math.round(vv.offsetLeft || 0),
      offsetTop: Math.round(vv.offsetTop || 0)
    };
  }
  return {
    vw: Math.max(1, window.innerWidth),
    vh: Math.max(1, window.innerHeight),
    offsetLeft: 0,
    offsetTop: 0
  };
}

export function createLandscapeStage(stageEl, { forceMobileLandscape = true } = {}) {
  const listeners = new Set();
  const settleTimers = [];

  let initialized = false;
  let mobile = isMobileDevice();
  let rotated = false;
  let stageW = Math.max(1, window.innerWidth);
  let stageH = Math.max(1, window.innerHeight);

  function applyLayout({ vw, vh, offsetLeft, offsetTop }) {
    const w = rotated ? vh : vw;
    const h = rotated ? vw : vh;
    stageW = w;
    stageH = h;

    document.documentElement.classList.toggle("mobile-device", mobile);
    document.documentElement.classList.toggle("force-landscape", rotated);

    if (stageEl) {
      stageEl.style.width = `${w}px`;
      stageEl.style.height = `${h}px`;
      stageEl.style.left = `${rotated ? offsetLeft + vw : offsetLeft}px`;
      stageEl.style.top = `${offsetTop}px`;
      stageEl.style.setProperty("--stage-w", `${w}px`);
      stageEl.style.setProperty("--stage-h", `${h}px`);
    }
  }

  function sync(emit = true) {
    mobile = isMobileDevice();
    // 软键盘弹出时会压缩移动端的 innerHeight，输入期间保持当前横屏布局避免画面翻转或挤压
    if (initialized && mobile && isTextInputFocused()) {
      return;
    }

    const vp = readViewport();
    const prevW = stageW;
    const prevH = stageH;
    const prevRotated = rotated;
    const nextRotated = Boolean(forceMobileLandscape && mobile && vp.vh > vp.vw);

    rotated = nextRotated;
    applyLayout(vp);
    initialized = true;

    if (emit && (stageW !== prevW || stageH !== prevH || rotated !== prevRotated)) {
      const snapshot = { w: stageW, h: stageH, rotated, mobile };
      for (const fn of listeners) fn(snapshot);
    }
  }

  function scheduleSettleSync() {
    while (settleTimers.length) clearTimeout(settleTimers.pop());
    sync(true);
    settleTimers.push(
      setTimeout(() => sync(true), 120),
      setTimeout(() => sync(true), 320)
    );
  }

  function clientToStage(clientX, clientY) {
    if (!stageEl) return [clientX, clientY];
    const r = stageEl.getBoundingClientRect();
    if (rotated) {
      return [clientY - r.top, r.right - clientX];
    }
    return [clientX - r.left, clientY - r.top];
  }

  function clientToCanvasNdc(canvas, clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    if (rotated) {
      const u = (clientY - r.top) / Math.max(1, r.height);
      const v = (r.right - clientX) / Math.max(1, r.width);
      return [u * 2 - 1, -(v * 2 - 1)];
    }
    const nx = ((clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
    const ny = -(((clientY - r.top) / Math.max(1, r.height)) * 2 - 1);
    return [nx, ny];
  }

  async function tryLockNativeLandscape() {
    if (!forceMobileLandscape || !isMobileDevice()) return false;
    const orientation = window.screen?.orientation;
    if (!orientation || typeof orientation.lock !== "function") return false;
    try {
      await orientation.lock("landscape");
      return true;
    } catch {
      return false;
    }
  }

  sync(false);

  window.addEventListener("resize", () => sync(true));
  window.addEventListener("orientationchange", scheduleSettleSync);
  window.screen?.orientation?.addEventListener?.("change", scheduleSettleSync);
  window.visualViewport?.addEventListener?.("resize", () => sync(true));
  window.visualViewport?.addEventListener?.("scroll", () => sync(true));
  window.addEventListener("focusout", () => {
    setTimeout(() => sync(true), 120);
  });

  return {
    getSize: () => ({ w: stageW, h: stageH }),
    isRotated: () => rotated,
    isMobile: () => mobile,
    sync: () => sync(true),
    clientToStage,
    clientToCanvasNdc,
    tryLockNativeLandscape,
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    }
  };
}
