const CURSOR_LABELS = {
  cat0: "🐾 轻点撸小白 · 拖拽抱起",
  cat1: "🐾 轻点撸小黑 · 拖拽抱起",
  hub: "✨ 轻点切换下一季",
  hand: "⏳ 拖拽拨动四季",
  bezel: "⏳ 拖拽表盘切四季",
  willow: "🍃 轻点摇柳唤风",
  butterfly: "🦋 轻点惊起蝴蝶",
  lantern: "🏮 轻点点亮星愿"
};
// 中心水潭的悬停提示由场景按季节给出（水潭 / 温泉），后面拼上切季是否已解锁
const HUB_UNLOCKED_SUFFIX = " · 轻点切下一季";
const HUB_LOCKED_SUFFIX = " · 🔒 走完一轮四季后可切季";

export function bindPointerController({
  canvas,
  cursorTag,
  getState,
  getViewportSize,
  mapClientPoint,
  clientToCanvasNdc,
  sceneInst,
  sfx,
  onWakeDock,
  onUnlockAudio,
  onCameraMoved,
  onBumpStats,
  onToast,
  onToggleFullscreen,
  onAdvanceSeason,
  onDialScrubStart,
  onDialScrubDelta,
  onDialScrubEnd,
  onOpenWishDialog,
  onInteract
}) {
  const pointers = new Map();
  let dragState = null;
  let lastPinchDist = null;
  let lastSwipeWindAt = 0;
  let lastWandInteractAt = 0;
  let wandMoveAccum = 0;
  let lastWandPos = null;
  let lastTapAt = 0;
  let lastTapPos = null;
  let lastTapType = null;
  let doubleTapResetCam = false; // 这次双击已用来复位镜头，随后的 dblclick 不再切换全屏
  let hoverFrame = 0;
  let hoverPending = false;
  let lastCursorLabel = null;
  const pendingHover = { nx: 0, ny: 0, px: 0, py: 0, W: 0, H: 0, move: 0 };

  function toStagePoint(clientX, clientY) {
    if (mapClientPoint) return mapClientPoint(clientX, clientY);
    return [clientX, clientY];
  }

  function clientToNdc(clientX, clientY) {
    if (clientToCanvasNdc) return clientToCanvasNdc(clientX, clientY);
    const r = canvas.getBoundingClientRect();
    const nx = ((clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
    const ny = -(((clientY - r.top) / Math.max(1, r.height)) * 2 - 1);
    return [nx, ny];
  }

  function updateCursorTag(hit, clientX, clientY, hidden = false) {
    if (!cursorTag) return;
    const key = hit ? (hit.type === "cat" ? `cat${hit.catIndex}` : hit.type) : null;
    const pondHint = key === "hub" ? sceneInst.getPondHint?.() : null;
    const label = hidden || !hit
      ? null
      : pondHint
        ? pondHint + (getState().hubUnlocked ? HUB_UNLOCKED_SUFFIX : HUB_LOCKED_SUFFIX)
        : key === "hub" && !getState().hubUnlocked
          ? HUB_LOCKED_SUFFIX.trim()
          : CURSOR_LABELS[key] || null;
    if (!label) {
      cursorTag.classList.remove("show");
      return;
    }
    if (label !== lastCursorLabel) {
      cursorTag.textContent = label;
      lastCursorLabel = label;
    }
    cursorTag.style.transform = `translate3d(${clientX}px, ${clientY}px, 0) translate(-50%, -135%)`;
    cursorTag.classList.add("show");
  }

  function clearHoldTimer(state) {
    if (state && state.holdTimer) {
      clearTimeout(state.holdTimer);
      state.holdTimer = null;
    }
  }

  function cancelHoverFrame() {
    if (hoverFrame) {
      cancelAnimationFrame(hoverFrame);
      hoverFrame = 0;
    }
    hoverPending = false;
    pendingHover.move = 0;
  }

  function flushHover() {
    hoverFrame = 0;
    if (!hoverPending) return;
    hoverPending = false;
    const p = pendingHover;
    const move = p.move;
    p.move = 0;
    if (!getState().started || dragState) return;
    sceneInst.setPointerParallax(p.nx, p.ny);
    const hit = sceneInst.setHover(p.nx, p.ny, p.W, p.H, false);
    const isDial = hit.type === "hand" || hit.type === "bezel";
    const isInteractive =
      hit.type === "cat" ||
      hit.type === "willow" ||
      hit.type === "hub" ||
      hit.type === "butterfly" ||
      hit.type === "lantern";
    canvas.classList.toggle("hover-dial", isDial);
    canvas.classList.toggle("hover-interactive", isInteractive);
    updateCursorTag(hit, p.px, p.py, false);

    if (move > 52 && performance.now() - lastSwipeWindAt > 1100 && (hit.type === "dial" || hit.type === "willow")) {
      lastSwipeWindAt = performance.now();
      sceneInst.shakeWillow(0.5);
      sfx.wind();
      onInteract?.("wind");
    }
  }

  canvas.addEventListener("contextmenu", (e) => {
    if (getState().started) e.preventDefault();
  });

  canvas.addEventListener("pointerdown", (e) => {
    cancelHoverFrame();
    const { started, paused, wandMode } = getState();
    if (!started) return;
    onWakeDock();
    if (!paused) onUnlockAudio();
    doubleTapResetCam = false;

    canvas.setPointerCapture?.(e.pointerId);
    const [px, py] = toStagePoint(e.clientX, e.clientY);
    pointers.set(e.pointerId, { x: px, y: py });

    if (pointers.size === 2) {
      clearHoldTimer(dragState);
      const pts = [...pointers.values()];
      lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (dragState?.mode === "dial") {
        sceneInst.setDialGrabbed(false);
        onDialScrubEnd?.();
      } else if (dragState?.mode === "cat" && dragState.draggingCat) {
        sceneInst.endDragCat?.();
      }
      dragState = null;
      canvas.classList.remove("dragging", "dialing");
      updateCursorTag(null, 0, 0, true);
      return;
    }

    const [W, H] = getViewportSize();
    const [nx, ny] = clientToNdc(e.clientX, e.clientY);
    const downHit = sceneInst.hitTest(nx, ny, W, H);
    const isRightButton = e.button === 2;

    // 右键拖拽草地直接触发临时逗猫光棒
    if (wandMode || (isRightButton && downHit.type === "dial")) {
      dragState = {
        id: e.pointerId,
        mode: "wand",
        startX: px,
        startY: py,
        lastX: px,
        lastY: py,
        moved: false,
        downHit
      };
      sceneInst.setHover(nx, ny, W, H, true);
      updateCursorTag(null, 0, 0, true);
      return;
    }

    const isDialGrab = downHit.type === "hand" || downHit.type === "bezel";
    const isCatGrab = !isRightButton && downHit.type === "cat";
    dragState = {
      id: e.pointerId,
      mode: isDialGrab ? "dial" : isCatGrab ? "cat" : "orbit",
      startX: px,
      startY: py,
      lastX: px,
      lastY: py,
      moved: false,
      downHit,
      catIndex: isCatGrab ? downHit.catIndex : -1,
      draggingCat: false,
      lastDialAngle: isDialGrab ? sceneInst.getDialAngleAt(nx, ny) : null,
      holdTimer: null,
      holdTriggered: false
    };

    if (isDialGrab) {
      sceneInst.setDialGrabbed(true);
      onDialScrubStart?.();
      canvas.classList.add("dialing");
      updateCursorTag(null, 0, 0, true);
      return;
    }

    // 长按草地/雪地：无需按钮直接唤出临时逗猫光棒；长按夜空：弹出放孔明灯许愿面板
    if (downHit.type === "dial" || downHit.type === "sky") {
      const startNx = nx;
      const startNy = ny;
      dragState.holdTimer = setTimeout(() => {
        if (!dragState || dragState.id !== e.pointerId || dragState.moved) return;
        dragState.holdTriggered = true;
        if (downHit.type === "dial") {
          dragState.mode = "temp_wand";
          canvas.classList.add("wand-on");
          sceneInst.setHover(startNx, startNy, W, H, true);
          sfx.lure();
          onToast("✨ 已唤出逗猫光棒，滑动可引导双猫追扑", 1800);
          lastWandInteractAt = performance.now();
          wandMoveAccum = 0;
          onInteract?.("wand");
        } else if (downHit.type === "sky") {
          onOpenWishDialog?.();
        }
      }, 280);
    }
  });

  canvas.addEventListener("pointermove", (e) => {
    const { started, wandMode } = getState();
    if (!started) return;
    onWakeDock();

    const [px, py] = toStagePoint(e.clientX, e.clientY);
    if (pointers.has(e.pointerId)) {
      pointers.set(e.pointerId, { x: px, y: py });
    }

    if (pointers.size === 2) {
      const pts = [...pointers.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (lastPinchDist !== null) {
        sceneInst.addCameraZoom((lastPinchDist - dist) * 0.025);
        onCameraMoved();
      }
      lastPinchDist = dist;
      return;
    }

    const [W, H] = getViewportSize();
    const [nx, ny] = clientToNdc(e.clientX, e.clientY);

    if (wandMode || dragState?.mode === "wand" || dragState?.mode === "temp_wand") {
      const wandHit = sceneInst.setHover(nx, ny, W, H, true);
      updateCursorTag(null, 0, 0, true);
      if (wandHit && (wandHit.type === "dial" || wandHit.type === "cat" || wandHit.type === "hub")) {
        const now = performance.now();
        if (lastWandPos) {
          wandMoveAccum += Math.hypot(px - lastWandPos[0], py - lastWandPos[1]);
        }
        lastWandPos = [px, py];
        if (wandMoveAccum > 95 && now - lastWandInteractAt > 1100) {
          lastWandInteractAt = now;
          wandMoveAccum = 0;
          onInteract?.("wand");
        }
      }
      return;
    }
    lastWandPos = null;
    wandMoveAccum = 0;

    if (dragState && dragState.id === e.pointerId) {
      const dx = px - dragState.lastX;
      const dy = py - dragState.lastY;
      const total = Math.hypot(px - dragState.startX, py - dragState.startY);

      if (dragState.mode === "dial") {
        if (total > 4) dragState.moved = true;
        const curAngle = sceneInst.getDialAngleAt(nx, ny);
        if (curAngle !== null && dragState.lastDialAngle !== null) {
          const dTheta = Math.atan2(
            Math.sin(curAngle - dragState.lastDialAngle),
            Math.cos(curAngle - dragState.lastDialAngle)
          );
          if (Math.abs(dTheta) > 0.002 && Math.abs(dTheta) < 1.2) {
            onDialScrubDelta?.(dTheta);
          }
          dragState.lastDialAngle = curAngle;
        }
      } else if (dragState.mode === "cat") {
        if (!dragState.draggingCat && total > 6) {
          dragState.draggingCat = true;
          dragState.moved = true;
          canvas.classList.add("dragging");
          updateCursorTag(null, 0, 0, true);
          sceneInst.startDragCat?.(dragState.catIndex, nx, ny);
          sfx.catPickup?.(dragState.catIndex === 0);
          onInteract?.("cat_drag");
        }
        if (dragState.draggingCat) {
          sceneInst.moveDragCat?.(nx, ny);
        }
      } else if (total > 8) {
        clearHoldTimer(dragState);
        dragState.moved = true;
        canvas.classList.add("dragging");
        updateCursorTag(null, 0, 0, true);
        sceneInst.addCameraOrbit(-dx * 0.006, dy * 0.024);
        onCameraMoved();
      }

      dragState.lastX = px;
      dragState.lastY = py;
    } else {
      pendingHover.nx = nx;
      pendingHover.ny = ny;
      pendingHover.px = px;
      pendingHover.py = py;
      pendingHover.W = W;
      pendingHover.H = H;
      pendingHover.move += Math.hypot(e.movementX || 0, e.movementY || 0);
      hoverPending = true;
      if (!hoverFrame) hoverFrame = requestAnimationFrame(flushHover);
    }
  });

  function finishPointer(e) {
    cancelHoverFrame();
    const { started, wandMode } = getState();
    pointers.delete(e.pointerId);
    if (pointers.size < 2) lastPinchDist = null;
    canvas.classList.remove("dragging", "dialing");

    if (!dragState || dragState.id !== e.pointerId) return;
    const state = dragState;
    clearHoldTimer(state);
    dragState = null;

    if (state.mode === "dial") {
      sceneInst.setDialGrabbed(false);
      onDialScrubEnd?.();
      if (state.moved) return;
    }
    if (state.mode === "cat" && state.draggingCat) {
      sceneInst.endDragCat?.();
      return;
    }
    if (state.mode === "temp_wand") {
      if (!wandMode) {
        canvas.classList.remove("wand-on");
        sceneInst.clearHover();
      }
      return;
    }
    if (state.mode === "wand" || state.holdTriggered || state.moved || !started) return;

    const [W, H] = getViewportSize();
    const [px, py] = toStagePoint(e.clientX, e.clientY);
    const [nx, ny] = clientToNdc(e.clientX, e.clientY);
    const hit = sceneInst.hitTest(nx, ny, W, H);
    const now = performance.now();
    const isDoubleTap =
      now - lastTapAt < 320 &&
      lastTapType === hit.type &&
      lastTapPos &&
      Math.hypot(px - lastTapPos[0], py - lastTapPos[1]) < 36;
    lastTapAt = now;
    lastTapPos = [px, py];
    lastTapType = hit.type;

    if (hit.type === "lantern") {
      const label = sceneInst.tapLantern(hit.lanternIndex);
      if (label) {
        sfx.lanternTap();
        onBumpStats(0, 1);
        onToast(`🏮 轻触星愿灯「${label}」，星火更明亮了`, 2000);
        onInteract?.("lantern");
      }
    } else if (hit.type === "cat" || (state.mode === "cat" && state.catIndex >= 0)) {
      const catIndex = hit.type === "cat" ? hit.catIndex : state.catIndex;
      const res = sceneInst.petCat(catIndex);
      sfx.pet(catIndex === 0, !!(res && res.ecstatic));
      onBumpStats(res && res.twinCuddle ? 2 : 1, 0);
      if (res && res.twinCuddle) {
        const pairToast = {
          nuzzle: "💕 小白和小黑凑过来蹭蹭头了！",
          groom: "🫧 一只趴下，另一只帮它舔起了毛",
          tag: "🐾 小白和小黑绕着圈追起来了！"
        };
        onToast(pairToast[res.pairKind] || "💕 小白和小黑凑到一起互动了！", 2400);
      }
      onInteract?.("cat");
    } else if (hit.type === "butterfly") {
      sceneInst.pokeButterfly(hit.butterflyIndex);
      sfx.butterfly();
      onInteract?.("butterfly");
    } else if (hit.type === "hub") {
      sceneInst.tapPond?.(hit.point);
      onAdvanceSeason?.();
    } else if (hit.type === "willow") {
      sceneInst.shakeWillow(1.3);
      sfx.wind();
      onToast("🍃 轻摇垂柳，唤起一阵四季微风", 2000);
      onInteract?.("willow");
    } else if (hit.type === "dial") {
      if (isDoubleTap) {
        sceneInst.callCats(hit.point.x, hit.point.z);
        sfx.call();
        onToast("🔔 呼唤小白和小黑跑过来了", 1800);
        onInteract?.("call");
      } else if (!wandMode) {
        sceneInst.dropLure(hit.point.x, hit.point.z);
        sfx.lure();
        onInteract?.("lure");
      }
    } else if (hit.type === "hand" || hit.type === "bezel") {
      onAdvanceSeason?.();
    } else if (hit.type === "sky") {
      if (isDoubleTap && sceneInst.isCameraMoved()) {
        doubleTapResetCam = true;
        sceneInst.resetCamera();
        onCameraMoved();
        onToast("镜头已复位", 1400);
      } else {
        sceneInst.spawnMeteor(hit.uv[0], hit.uv[1]);
        sfx.meteor();
        onBumpStats(0, 1);
        onToast("🌠 划过一颗许愿流星，长按夜空可放孔明灯", 2200);
        onInteract?.("meteor");
      }
    }
  }

  canvas.addEventListener("pointerup", finishPointer);
  canvas.addEventListener("pointercancel", finishPointer);
  canvas.addEventListener("pointerleave", () => {
    cancelHoverFrame();
    if (dragState) return;
    sceneInst.clearHover();
    canvas.classList.remove("hover-interactive", "hover-dial", "dragging", "dialing");
    updateCursorTag(null, 0, 0, true);
  });

  canvas.addEventListener(
    "wheel",
    (e) => {
      if (!getState().started) return;
      e.preventDefault();
      onWakeDock();
      sceneInst.addCameraZoom(e.deltaY * 0.0085);
      onCameraMoved();
    },
    { passive: false }
  );

  canvas.addEventListener("dblclick", (e) => {
    if (!getState().started) return;
    // 第二下已经把偏移的镜头复位：这次双击只算复位，不再切换全屏
    if (doubleTapResetCam) {
      doubleTapResetCam = false;
      return;
    }
    const [W, H] = getViewportSize();
    const [nx, ny] = clientToNdc(e.clientX, e.clientY);
    const hit = sceneInst.hitTest(nx, ny, W, H);
    if (hit.type === "sky" && !sceneInst.isCameraMoved()) {
      onToggleFullscreen();
    }
  });
}
