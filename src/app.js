import { SubjectScene } from "./engine/stage.js";
import { createSeasonFlow } from "./engine/seasonFlow.js";
import { seasonsSubject } from "./scene/index.js";
import { TAU, computeForwardTurns, getHandAngle, getHandPhase } from "./scene/constants.js";
import { SEASON_LABELS, SEASON_ORDER, SEASON_TARGETS, resolveRuntimeConfig } from "./config/appConfig.js";
import { createMusicPlayer } from "./audio/musicPlayer.js";
import { createSoundEngine } from "./audio/soundEngine.js";
import { bindPointerController } from "./interaction/pointerController.js";
import { createHud } from "./ui/hud.js";
import { createDock } from "./ui/dock.js";
import { createWishDialog } from "./ui/wishDialog.js";
import { createShortcutsModal } from "./ui/shortcutsModal.js";
import { createLandscapeStage } from "./ui/landscapeStage.js";
import { sendLanternWish } from "./services/lanternMailer.js";

const even = (n) => Math.round(n / 2) * 2;
const TIMELINE_MIN = 0.35;
const TIMELINE_MAX = 28.2;
const TURN_SPAN = 6.25;
const AUTO_CYCLE_SPEED = 0.48; // 柔和自动轮回流速（不黑屏）
const INTRO_DURATION = 13.2;
const VOID_T = -3.6;

function introTimelineT(it) {
  if (it < 5.35) return VOID_T;
  if (it < 6.85) return -3.13 + ((it - 5.35) / 1.5) * (3.12 - -3.13);
  if (it < 8.2) return 3.12 + ((it - 6.85) / 1.35) * (9.35 - 3.12);
  if (it < 9.75) return 9.35 + ((it - 8.2) / 1.55) * (15.63 - 9.35);
  if (it < 11.3) return 15.63 + ((it - 9.75) / 1.55) * (22.03 - 15.63);
  return 22.03;
}

export function startApp(subject = seasonsSubject) {
  const runtime = resolveRuntimeConfig();
  const duration = subject.minDuration;
  const paletteKey = subject.palettes[runtime.palette] ? runtime.palette : subject.defaultPalette;

  const stageEl = document.getElementById("app-stage");
  const landscapeStage = createLandscapeStage(stageEl, {
    forceMobileLandscape: runtime.forceMobileLandscape
  });
  const view = document.getElementById("view");
  const ctx2d = view.getContext("2d");
  const glCanvas = document.createElement("canvas");
  const startOverlay = document.getElementById("start");
  const statusEl = document.getElementById("status");
  const goBtn = document.getElementById("go");
  const cursorTag = document.getElementById("cursor-tag");

  let W = 0;
  let H = 0;
  let scene = null;
  let phase = "idle"; // idle | intro | playing
  let started = false;
  let paused = false;
  let seasonLocked = true; // 默认自由互动模式，不强行播视频
  let firstCycleDone = false; // 首个四季轮回（春→夏→秋→冬→春）走完前，不允许轻点直接跳季
  let wandMode = false;
  let timelineT = VOID_T;
  let animTime = 0;
  let introTime = 0;
  let introCueMarks = {};
  let scrub = null;
  let autoWrap = null;
  let dialWrap = null;
  let liveWrap = null;
  let lastDialTickStep = 0;
  let flowSparkStep = 0;
  let lastAnnouncedSeason = "spring";

  const seasonFlow = createSeasonFlow({
    order: SEASON_ORDER,
    targets: SEASON_TARGETS,
    getAngle: getHandAngle,
    turnSpan: TURN_SPAN
  });

  let frames = 0;
  let lastNow = performance.now();
  let acc = 0;
  let reductions = 0;
  let scale = 1;
  let cssSize = landscapeStage.getSize();
  let prevFrameNow = performance.now();

  const hud = createHud({
    onMilestone: () => {
      scene?.inst.celebrateMilestone();
      sfx.celebrate();
    }
  });

  const audioBase = `${import.meta.env.BASE_URL}assets/audio/`;
  const music = createMusicPlayer({
    audioSources: [
      { src: `${audioBase}bgm-shionari.webm`, type: 'audio/webm; codecs="opus"' },
      { src: `${audioBase}bgm-shionari.mp3`, type: "audio/mpeg" }
    ],
    metadata: {
      title: "潮鳴り",
      artist: "折戸伸治",
      album: "CLANNAD ORIGINAL SOUNDTRACK"
    },
    onInterrupted: () => hud.toast("声音被系统暂停了，点一下屏幕继续", 6000),
    onResumed: () => hud.hideToast()
  });
  const sfx = createSoundEngine(music.state);

  const wishDialog = createWishDialog({
    onSubmit: (text) => {
      const wish = text || "所愿皆成";
      scene.inst.launchLantern(wish);
      sfx.lantern();
      hud.bumpStats(0, 1);
      hud.toast(text ? `🏮 孔明灯「${wish}」已随晚风升空` : "🏮 放飞了一盏许愿孔明灯", 2600);
      sendLanternWish(wish).then((result) => {
        if (result.ok) {
          hud.toast(`🏮 孔明灯「${wish}」已升空 · 📮 心愿已寄往邮箱`, 3200);
        } else if (!result.skipped) {
          hud.toast("🏮 孔明灯已升空 · 📮 心愿邮件未寄出", 3400);
        }
      });
      triggerSeasonFlow();
    }
  });

  const helpModal = createShortcutsModal();

  const dock = createDock({
    onTogglePause: () => setPaused(!paused),
    onJumpSeason: (key) => jumpToSeason(key),
    onToggleLock: () => toggleSeasonLock(),
    onToggleWand: () => toggleWandMode(),
    onSpawnMeteor: () => {
      scene.inst.spawnMeteor();
      sfx.meteor();
      hud.bumpStats(0, 1);
      hud.toast("🌠 召唤了一颗许愿流星", 1800);
      triggerSeasonFlow();
    },
    onTriggerWind: () => {
      scene.inst.triggerWind();
      sfx.wind();
      hud.toast("🍃 晚风拂过草坪与垂柳", 1800);
      triggerSeasonFlow();
    },
    onToggleWish: () => wishDialog.toggle(),
    onResetCamera: () => {
      scene.inst.resetCamera();
      dock.syncResetCam(false);
      hud.toast("镜头已复位", 1400);
    },
    onToggleMute: () => toggleMute(),
    onToggleFullscreen: () => toggleFullscreen(),
    onToggleHelp: () => helpModal.toggle()
  });

  function fitCss() {
    const stageSize = landscapeStage.getSize();
    if (runtime.aspect === "full") {
      const { w, h } = stageSize;
      view.style.width = `${w}px`;
      view.style.height = `${h}px`;
      return { w, h };
    }
    const ratio = runtime.portrait ? 9 / 16 : 16 / 9;
    let w = stageSize.w;
    let h = stageSize.w / ratio;
    if (h > stageSize.h) {
      h = stageSize.h;
      w = stageSize.h * ratio;
    }
    view.style.width = `${w}px`;
    view.style.height = `${h}px`;
    return { w, h };
  }

  function renderSize(size, currentScale = 1) {
    const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1.25), 2);
    if (runtime.aspect === "full") {
      const aspect = Math.max(0.45, Math.min(2.6, size.w / Math.max(1, size.h)));
      const shortCss = Math.min(size.w, size.h);
      const shortTarget =
        Math.max(540, Math.min(1080, runtime.quality || Math.round(shortCss * dpr))) * currentScale;
      const s = Math.max(480, even(shortTarget));
      if (size.w >= size.h) {
        return [even(s * aspect), s];
      }
      return [s, even(s / aspect)];
    }
    const short =
      Math.max(
        540,
        Math.min(1080, runtime.quality || Math.round((runtime.portrait ? size.w : size.h) * dpr))
      ) * currentScale;
    const s = Math.max(480, even(short));
    const l = even((s * 16) / 9);
    return runtime.portrait ? [s, l] : [l, s];
  }

  function applySize(w, h) {
    W = w;
    H = h;
    view.width = W;
    view.height = H;
    scene.setSize(W, H, 1);
    ctx2d.imageSmoothingEnabled = true;
    ctx2d.imageSmoothingQuality = "low";
  }

  function renderAt(t, dt = 0.016, animT = t) {
    scene.render(t, dt, animT);
    ctx2d.drawImage(glCanvas, 0, 0, W, H);
    scene.inst.drawFX?.(ctx2d, W, H, t, animT, dt);
  }

  async function setPaused(next) {
    if (!started || next === paused) return;
    paused = next;
    await music.setPaused(paused);
    dock.syncPlay(paused);
    hud.toast(paused ? "已暂停画面" : "继续体验", 1400);
  }

  function toggleMute() {
    const muted = music.toggleMute();
    dock.syncSound(muted);
    hud.toast(muted ? "已静音" : "已开启声音", 1600);
  }

  function applySpringWrap(wrap) {
    liveWrap = wrap;
    scene?.inst.setSpringWrap?.(wrap);
  }

  function makeForwardWrap(fromT, toT, inherited = null) {
    if (inherited) {
      const totalTurns = inherited.totalTurns;
      const totalSpan = inherited.totalSpan ?? totalTurns * TURN_SPAN;
      const startAngle = inherited.angle - inherited.sweptTurns * TAU;
      return {
        anchorT: inherited.anchorT ?? fromT,
        toT,
        startAngle,
        startPhase: inherited.thawStart,
        totalTurns,
        totalSpan,
        dist: inherited.dist ?? inherited.sweptTurns * TURN_SPAN
      };
    }
    const startAngle = getHandAngle(fromT);
    const startPhase = getHandPhase(fromT);
    const targetPhase = getHandPhase(toT);
    const totalTurns = computeForwardTurns(startPhase, targetPhase);
    return {
      anchorT: fromT,
      toT,
      startAngle,
      startPhase,
      totalTurns,
      totalSpan: totalTurns * TURN_SPAN,
      dist: 0
    };
  }

  function wrapSnapshotFrom(w, distOverride = w.dist) {
    const dist = Math.max(0, Math.min(w.totalSpan, distOverride));
    const sweptTurns = dist / TURN_SPAN;
    const progress = Math.max(0, Math.min(1, dist / Math.max(0.001, w.totalSpan)));
    const thaw = Math.max(0, Math.min(1, sweptTurns / Math.min(1, w.totalTurns)));
    return {
      anchorT: w.anchorT,
      thaw,
      thawStart: w.startPhase,
      angle: w.startAngle + sweptTurns * TAU,
      camBlend: progress,
      progress,
      sweptTurns,
      totalTurns: w.totalTurns,
      totalSpan: w.totalSpan,
      dist
    };
  }

  // 冬→春顺时针回卷走完即视为过了一整个周期（互动流转、自动轮回、拨盘、快捷切季共用）
  function markFirstCycleDone() {
    if (firstCycleDone) return;
    firstCycleDone = true;
    scene?.inst.announceHubUnlock?.();
    hud.toast("🌱 首个四季轮回已完成 · 轻点中心水潭即可一键切往下一季", 3600);
  }

  function finishForwardWrap(toT = SEASON_TARGETS.spring) {
    autoWrap = null;
    dialWrap = null;
    timelineT = toT;
    applySpringWrap(null);
    scene?.inst.softBlendCats?.();
    markFirstCycleDone();
  }

  function cancelSeasonFlow() {
    seasonFlow.cancel();
    scene?.inst.setFlowIntensity?.(0);
    hud.syncFlow(seasonFlow.getState(timelineT));
  }

  function triggerSeasonFlow() {
    if (!started || paused || !seasonLocked) return;
    if (scrub) {
      if (scrub.mode === "thaw") return;
      scrub = null;
    }
    const res = seasonFlow.registerInteraction(timelineT);
    if (res.ignored) return;
    if (res.started) {
      flowSparkStep = Math.floor((res.state.wrap ? res.state.wrap.dist : timelineT) * 2.5);
    }
    hud.syncFlow(res.state, { pulse: res.started || res.accelerated });
  }

  function jumpToSeason(key, withPulse = false) {
    if (!started) return;
    const target = SEASON_TARGETS[key];
    if (typeof target !== "number") return;
    if (paused) setPaused(false);
    const prevWrap = liveWrap;
    autoWrap = null;
    dialWrap = null;
    cancelSeasonFlow();

    const shouldForwardThaw = key === "spring" && (prevWrap || timelineT > target + 0.35);
    if (shouldForwardThaw) {
      const w = makeForwardWrap(timelineT, target, prevWrap);
      const remainFrac = Math.max(0.25, 1 - w.dist / Math.max(0.001, w.totalSpan));
      scrub = {
        mode: "thaw",
        wrap: w,
        fromDist: w.dist,
        toDist: w.totalSpan,
        to: target,
        elapsed: 0,
        dur: 1.45 * remainFrac
      };
      timelineT = w.anchorT;
      applySpringWrap(wrapSnapshotFrom(w, w.dist));
    } else {
      if (prevWrap && prevWrap.thaw >= 0.5) {
        timelineT = SEASON_TARGETS.spring;
      }
      applySpringWrap(null);
      const span = Math.abs(target - timelineT);
      const dur = Math.max(1.05, Math.min(2.6, span * 0.175));
      scrub = { mode: "linear", from: timelineT, to: target, elapsed: 0, dur };
    }

    lastAnnouncedSeason = key;
    if (withPulse) scene.inst.pulseHub(target);
    sfx.season(key);
    hud.toast(SEASON_LABELS[key] || "", 2200);
  }

  function advanceSeason() {
    if (!firstCycleDone) {
      scene.inst.refuseHubTap?.();
      return;
    }
    const cur = liveWrap && liveWrap.thaw >= 0.6 ? "spring" : scene.inst.getSeasonName(timelineT);
    const idx = SEASON_ORDER.indexOf(cur);
    const nextKey = SEASON_ORDER[(idx + 1) % SEASON_ORDER.length];
    jumpToSeason(nextKey, true);
  }

  function toggleSeasonLock(force) {
    const nextLocked = typeof force === "boolean" ? force : !seasonLocked;
    if (nextLocked === seasonLocked) return;
    seasonLocked = nextLocked;
    if (!seasonLocked) {
      const prevWrap = liveWrap;
      cancelSeasonFlow();
      if (prevWrap && !scrub) {
        autoWrap = makeForwardWrap(timelineT, SEASON_TARGETS.spring, prevWrap);
        timelineT = autoWrap.anchorT;
        applySpringWrap(wrapSnapshotFrom(autoWrap));
      }
    } else if (autoWrap) {
      const w = autoWrap;
      autoWrap = null;
      const frac = w.dist / Math.max(0.001, w.totalSpan);
      if (frac >= 0.15) {
        scrub = {
          mode: "thaw",
          wrap: w,
          fromDist: w.dist,
          toDist: w.totalSpan,
          to: SEASON_TARGETS.spring,
          elapsed: 0,
          dur: Math.max(0.35, 1.2 * (1 - frac))
        };
      } else {
        applySpringWrap(null);
      }
    }
    scene.inst.setSeasonLock(seasonLocked);
    dock.syncLock(seasonLocked);
    hud.toast(
      seasonLocked
        ? "已切换互动流转：每次互动推动四季流向下一季（最高 3×），也可亲手拨动麦穗"
        : "已开启持续自动轮回：随时拖拽麦穗指针可接管时间",
      2800
    );
  }

  function toggleWandMode(force) {
    wandMode = typeof force === "boolean" ? force : !wandMode;
    view.classList.toggle("wand-on", wandMode);
    if (!wandMode) scene.inst.clearHover();
    dock.syncWand(wandMode);
    hud.toast(wandMode ? "✨ 逗猫光棒已开启：划过草地引导双猫追扑" : "已切回自由互动模式", 2400);
  }

  function restart() {
    if (!started) return;
    resetPerfSampler();
    scrub = null;
    autoWrap = null;
    dialWrap = null;
    applySpringWrap(null);
    cancelSeasonFlow();
    toggleSeasonLock(true);
    timelineT = SEASON_TARGETS.spring;
    lastAnnouncedSeason = "spring";
    scene.inst.resetCats(timelineT);
    scene.inst.resetCamera();
    dock.syncResetCam(false);
    if (!music.isRunning()) music.startLoop(1);
    if (paused) setPaused(false);
    hud.toast("已回到初春并复位视角", 1800);
  }

  async function enterFullscreen() {
    if (document.fullscreenElement) return;
    try {
      await document.documentElement.requestFullscreen?.();
    } catch {
      // Ignore if fullscreen is blocked by browser policy
    }
    landscapeStage.tryLockNativeLandscape();
  }

  async function toggleFullscreen() {
    if (document.fullscreenElement) {
      await document.exitFullscreen?.();
    } else {
      await enterFullscreen();
    }
  }

  function resetPerfSampler() {
    acc = 0;
    frames = 0;
    lastNow = performance.now();
  }

  function adaptResolution(now) {
    if (document.hidden) {
      lastNow = now;
      return;
    }
    acc += Math.min(Math.max(0, now - lastNow), 100);
    lastNow = now;
    frames++;
    if (frames < 90) return;
    const avg = acc / frames;
    frames = 0;
    acc = 0;
    if (avg > 30 && reductions < 3 && !runtime.quality) {
      reductions++;
      scale *= 0.8;
      scene?.inst.setBladeCount?.(scene.counts.blades * scale * scale);
      const [w, h] = renderSize(cssSize, scale);
      if (w !== W || h !== H) applySize(w, h);
    }
  }

  function runIntroAudioCues(it) {
    if (it >= 1.95 && !introCueMarks.whiteAppear) {
      introCueMarks.whiteAppear = true;
      sfx.introWhiteAppear();
      music.setMusicGain(0.82, 2.0);
    }
    if (it >= 4.45 && !introCueMarks.meet) {
      introCueMarks.meet = true;
      sfx.introMeet();
    }
    if (it >= 4.78 && !introCueMarks.bloom) {
      introCueMarks.bloom = true;
      sfx.introBloom();
      music.setMusicGain(1.0, 1.6);
    }
    if (it >= 5.65 && !introCueMarks.spring) {
      introCueMarks.spring = true;
      sfx.season("spring");
    }
    if (it >= 7.08 && !introCueMarks.summer) {
      introCueMarks.summer = true;
      sfx.season("summer");
    }
    if (it >= 8.42 && !introCueMarks.autumn) {
      introCueMarks.autumn = true;
      sfx.season("autumn");
    }
    if (it >= 9.95 && !introCueMarks.winter) {
      introCueMarks.winter = true;
      sfx.season("winter");
    }
    if (it >= 11.3 && !introCueMarks.springReturn) {
      introCueMarks.springReturn = true;
      sfx.season("spring");
    }
  }

  function finishIntro() {
    if (phase === "playing") return;
    phase = "playing";
    started = true;
    resetPerfSampler();
    scrub = null;
    timelineT = SEASON_TARGETS.spring;
    lastAnnouncedSeason = "spring";
    cancelSeasonFlow();
    view.classList.add("interactive");
    music.setMusicGain(1, 0.7);
    scene.inst.setIntroState(null, {
      resetCatPositions: false,
      targetT: SEASON_TARGETS.spring
    });
    scene.inst.setSeasonLock(seasonLocked);
    scene.inst.welcomePlayable?.();
    dock.syncSound(music.state.muted);
    dock.syncPlay(paused);
    dock.syncLock(seasonLocked);
    dock.syncWand(wandMode);
    dock.syncResetCam(false);
    hud.showStats();
    dock.wake();
    setTimeout(() => {
      if (phase === "playing") {
        hud.toast("每次互动都会推动四季流向下一季（最高 3×）· 轻点撸猫/抛球/摇柳 · 按 H 查看全部玩法", 5000);
      }
    }, 320);
  }

  function loop(now) {
    const dt = Math.min(0.06, Math.max(0.001, (now - prevFrameNow) / 1e3));
    prevFrameNow = now;

    if (runtime.freezeAt !== null) {
      renderAt(runtime.freezeAt, 0.016, runtime.freezeAt);
    } else if (phase === "idle") {
      animTime += dt;
      scene.inst.setIntroState({ mode: "idle" });
      renderAt(VOID_T, dt, animTime);
    } else if (phase === "intro") {
      animTime += dt;
      introTime += dt;
      timelineT = introTimelineT(introTime);
      scene.inst.setIntroState({ mode: "playing", time: introTime });
      runIntroAudioCues(introTime);
      renderAt(timelineT, dt, animTime);
      if (introTime >= INTRO_DURATION) {
        finishIntro();
      }
    } else {
      if (!paused) {
        animTime += dt;
        if (scrub) {
          scrub.elapsed += dt;
          const u = Math.min(1, scrub.elapsed / scrub.dur);
          const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
          if (scrub.mode === "thaw") {
            const dist = scrub.fromDist + (scrub.toDist - scrub.fromDist) * e;
            scrub.wrap.dist = dist;
            if (u >= 1) {
              if (scrub.toDist <= 0.001) {
                timelineT = scrub.wrap.anchorT;
                scrub = null;
                applySpringWrap(null);
              } else {
                const target = scrub.to;
                scrub = null;
                finishForwardWrap(target);
              }
            } else {
              applySpringWrap(wrapSnapshotFrom(scrub.wrap, dist));
            }
          } else {
            timelineT = scrub.from + (scrub.to - scrub.from) * e;
            if (u >= 1) scrub = null;
          }
        } else if (dialWrap) {
          applySpringWrap(wrapSnapshotFrom(dialWrap));
        } else if (!seasonLocked) {
          if (autoWrap) {
            autoWrap.dist += dt * AUTO_CYCLE_SPEED;
            if (autoWrap.dist >= autoWrap.totalSpan) {
              finishForwardWrap(SEASON_TARGETS.spring);
              lastAnnouncedSeason = "spring";
            } else {
              applySpringWrap(wrapSnapshotFrom(autoWrap));
            }
          } else {
            timelineT += dt * AUTO_CYCLE_SPEED;
            if (timelineT >= TIMELINE_MAX) {
              timelineT = TIMELINE_MAX;
              autoWrap = makeForwardWrap(TIMELINE_MAX, SEASON_TARGETS.spring);
              applySpringWrap(wrapSnapshotFrom(autoWrap));
            }
          }
        } else {
          const flowRes = seasonFlow.step(timelineT, dt);
          timelineT = flowRes.t;
          if (flowRes.moving) {
            applySpringWrap(flowRes.wrap);
            scene.inst.setFlowIntensity?.(Math.min(1, flowRes.state.liveSpeedMult / 3));
            const sparkStep = Math.floor((flowRes.wrap ? flowRes.wrap.dist : timelineT) * 2.5);
            if (sparkStep !== flowSparkStep) {
              flowSparkStep = sparkStep;
              scene.inst.spawnHandSparks(flowRes.wrap ? SEASON_TARGETS.spring : timelineT);
            }
            hud.syncFlow(flowRes.state);
          } else if (flowRes.arrived && flowRes.arrivedKey) {
            applySpringWrap(null);
            if (flowRes.wrapped) scene.inst.softBlendCats?.();
            scene.inst.setFlowIntensity?.(0);
            lastAnnouncedSeason = flowRes.arrivedKey;
            scene.inst.pulseHub(timelineT);
            sfx.season(flowRes.arrivedKey);
            hud.syncFlow(flowRes.state, { arrivedKey: flowRes.arrivedKey });
            hud.toast(`${SEASON_LABELS[flowRes.arrivedKey] || ""} · 已停驻，再互动续流`, 3000);
            if (flowRes.wrapped) markFirstCycleDone();
          } else {
            applySpringWrap(null);
            scene.inst.setFlowIntensity?.(0);
          }
        }
        adaptResolution(now);
      }
      renderAt(timelineT, paused ? 0 : dt, animTime);
      dock.syncSeason(liveWrap && liveWrap.thaw >= 0.6 ? "spring" : scene.inst.getSeasonName(timelineT));
    }
    requestAnimationFrame(loop);
  }

  function bindKeyboardShortcuts() {
    window.addEventListener("keydown", (e) => {
      if (wishDialog.isInputFocused()) return;
      if (e.key === "Escape") {
        if (phase === "intro") return;
        if (helpModal.isOpen()) helpModal.toggle(false);
        else if (wishDialog.isOpen()) wishDialog.toggle(false);
        return;
      }
      if (helpModal.isOpen()) {
        if (e.key === "?" || e.key === "h" || e.key === "H") {
          e.preventDefault();
          helpModal.toggle(false);
        } else if (!e.target.closest?.("#help-modal") && (e.code === "Space" || e.key === "Enter")) {
          e.preventDefault();
        }
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        if (phase === "idle") goBtn.click();
        else if (phase === "playing") toggleSeasonLock();
      } else if (e.key === "1") jumpToSeason("spring", true);
      else if (e.key === "2") jumpToSeason("summer", true);
      else if (e.key === "3") jumpToSeason("autumn", true);
      else if (e.key === "4") jumpToSeason("winter", true);
      else if (e.key === "l" || e.key === "L") {
        if (started) toggleSeasonLock();
      } else if (e.key === "d" || e.key === "D") {
        if (started) toggleWandMode();
      } else if (e.key === "c" || e.key === "C") {
        if (!started) return;
        scene.inst.callCats();
        sfx.call();
        hud.toast("🔔 呼唤小白和小黑跑过来了", 1800);
        triggerSeasonFlow();
      } else if (e.key === "s" || e.key === "S") {
        if (!started) return;
        scene.inst.spawnMeteor();
        sfx.meteor();
        hud.bumpStats(0, 1);
        triggerSeasonFlow();
      } else if (e.key === "w" || e.key === "W") {
        if (!started) return;
        scene.inst.triggerWind();
        sfx.wind();
        triggerSeasonFlow();
      } else if (e.key === "k" || e.key === "K") {
        if (started) wishDialog.toggle();
      } else if (e.key === "v" || e.key === "V") {
        if (!started) return;
        scene.inst.resetCamera();
        dock.syncResetCam(false);
        hud.toast("镜头已复位", 1400);
      } else if (e.key === "m" || e.key === "M") toggleMute();
      else if (e.key === "f" || e.key === "F") toggleFullscreen();
      else if (e.key === "r" || e.key === "R") restart();
      else if (e.key === "?" || e.key === "h" || e.key === "H") {
        if (started) helpModal.toggle();
      }
    });
  }

  async function boot() {
    statusEl.textContent = "…";
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

    scene = new SubjectScene(subject, glCanvas, {
      palette: paletteKey,
      portrait: runtime.portrait,
      mobile: runtime.mobile,
      blades: runtime.blades || undefined,
      duration
    });
    scene.inst.setSeasonLock(seasonLocked);

    scene.inst.setEventHandler((ev, payload) => {
      if (ev === "catch") {
        sfx.catch();
        hud.bumpStats(1, 0);
      } else if (ev === "bounce") {
        sfx.bounce();
      } else if (ev === "cat_land") {
        sfx.catDrop(payload?.idx === 0);
        if (payload?.twinCuddle) {
          sfx.pet(payload.idx === 0, false);
          hud.bumpStats(2, 0);
          hud.toast("💕 把小白和小黑放到一起，它们凑头蹭了起来！", 2400);
          triggerSeasonFlow();
        }
      } else if (ev === "pond_splash") {
        sfx.splash(!!payload?.hot);
        hud.bumpStats(1, 0);
        triggerSeasonFlow();
      } else if (ev === "pond_out") {
        sfx.shake();
      } else if (ev === "pond_heat") {
        sfx.steam();
      } else if (ev === "pond_hit" || ev === "pond_paw") {
        sfx.paw();
      } else if (ev === "pond_sip") {
        sfx.sip();
      } else if (ev === "pond_tap") {
        sfx.plink();
      }
    });

    cssSize = fitCss();
    const [w, h] = renderSize(cssSize);
    applySize(w, h);

    landscapeStage.onChange(({ w: nextW, h: nextH, mobile }) => {
      const nowPortrait = runtime.aspect === "auto" && !(runtime.forceMobileLandscape && mobile) && nextH > nextW;
      if (runtime.aspect === "auto" && nowPortrait !== runtime.portrait) {
        window.location.reload();
        return;
      }
      cssSize = fitCss();
      if (runtime.aspect === "full") {
        const [nw, nh] = renderSize(cssSize, scale);
        if (nw !== W || nh !== H) applySize(nw, nh);
      }
    });

    if (runtime.freezeAt === null) {
      await music.prepare();
    }

    if (import.meta.env.DEV) window.__player = {
      renderAt,
      scene,
      clock: music.getClock,
      audio: music.state,
      get phase() {
        return phase;
      },
      get timelineT() {
        return timelineT;
      },
      get flow() {
        return seasonFlow.getState(timelineT);
      },
      get myLovePermanent() {
        return scene?.inst.isMyLovePermanent?.() ?? false;
      },
      get size() {
        return [W, H];
      },
      get rotated() {
        return landscapeStage.isRotated();
      }
    };

    if (runtime.freezeAt !== null) {
      phase = "playing";
      started = true;
      scene.inst.setIntroState(null);
      startOverlay.remove();
      view.classList.add("on", "interactive");
      requestAnimationFrame(loop);
      return;
    }

    scene.inst.setIntroState({ mode: "idle" });
    renderAt(VOID_T, 0.016, 0);
    view.classList.add("on");
    statusEl.textContent = "";
    goBtn.disabled = false;

    goBtn.addEventListener(
      "click",
      async () => {
        // 全屏必须由用户手势触发，浏览器不允许页面加载时直接进入，因此在 START 点击时自动进入
        void enterFullscreen();
        const unlocked = music.unlock();
        try {
          await Promise.race([unlocked, new Promise((r) => setTimeout(r, 180))]);
        } catch {
          // Proceed even if audio unlock times out
        }
        phase = "intro";
        introTime = 0;
        introCueMarks = {};
        timelineT = VOID_T;
        scene.inst.setIntroState({ mode: "playing", time: 0 });
        music.startLoop(0.55);
        sfx.introStart();
        startOverlay.classList.add("gone");
        setTimeout(() => {
          if (music.hasMusic() && !music.isRunning()) {
            hud.toast("声音没能启动，点一下画面即可恢复", 5000);
          } else if (music.hasMusic() && music.isIOS) {
            hud.toast("听不到声音?请把手机侧边静音键拨到响铃并调高音量", 7000);
          }
        }, 2500);
      },
      { once: true }
    );

    bindPointerController({
      canvas: view,
      cursorTag,
      getState: () => ({ started, paused, wandMode, hubUnlocked: firstCycleDone }),
      getViewportSize: () => [W, H],
      mapClientPoint: landscapeStage.clientToStage,
      clientToCanvasNdc: (cx, cy) => landscapeStage.clientToCanvasNdc(view, cx, cy),
      sceneInst: scene.inst,
      sfx,
      onWakeDock: dock.wake,
      onUnlockAudio: () => {
        if (music.hasMusic() && !music.isRunning()) music.unlock();
      },
      onCameraMoved: () => dock.syncResetCam(scene.inst.isCameraMoved()),
      onBumpStats: hud.bumpStats,
      onToast: hud.toast,
      onToggleFullscreen: toggleFullscreen,
      onAdvanceSeason: advanceSeason,
      onDialScrubStart: () => {
        const prevWrap = liveWrap;
        scrub = null;
        autoWrap = null;
        cancelSeasonFlow();
        if (!seasonLocked) {
          seasonLocked = true;
          scene.inst.setSeasonLock(true);
          dock.syncLock(true);
        }
        if (prevWrap) {
          dialWrap = makeForwardWrap(timelineT, SEASON_TARGETS.spring, prevWrap);
          timelineT = dialWrap.anchorT;
          applySpringWrap(wrapSnapshotFrom(dialWrap));
          lastDialTickStep = Math.floor(dialWrap.dist * 2);
        } else {
          dialWrap = null;
          lastDialTickStep = Math.floor(timelineT * 2);
        }
      },
      onDialScrubDelta: (dTheta) => {
        const deltaT = (dTheta / TAU) * TURN_SPAN;
        if (dialWrap) {
          dialWrap.dist += deltaT;
          if (dialWrap.dist <= 0) {
            const under = dialWrap.dist;
            const anchor = dialWrap.anchorT;
            dialWrap = null;
            applySpringWrap(null);
            timelineT = Math.max(TIMELINE_MIN, Math.min(TIMELINE_MAX, anchor + under));
          } else if (dialWrap.dist >= dialWrap.totalSpan) {
            const overflow = dialWrap.dist - dialWrap.totalSpan;
            finishForwardWrap(SEASON_TARGETS.spring);
            timelineT = Math.min(TIMELINE_MAX, SEASON_TARGETS.spring + overflow);
          } else {
            applySpringWrap(wrapSnapshotFrom(dialWrap));
          }
        } else if (timelineT + deltaT > TIMELINE_MAX) {
          const over = timelineT + deltaT - TIMELINE_MAX;
          timelineT = TIMELINE_MAX;
          dialWrap = makeForwardWrap(TIMELINE_MAX, SEASON_TARGETS.spring);
          dialWrap.dist = over;
          applySpringWrap(wrapSnapshotFrom(dialWrap));
        } else {
          timelineT = Math.max(TIMELINE_MIN, Math.min(TIMELINE_MAX, timelineT + deltaT));
        }
        const metric = dialWrap ? dialWrap.dist : timelineT;
        const step = Math.floor(metric * 2);
        if (step !== lastDialTickStep) {
          lastDialTickStep = step;
          sfx.dialTick(step);
          scene.inst.spawnHandSparks(dialWrap ? SEASON_TARGETS.spring : timelineT);
        }
        const curSeason = dialWrap && liveWrap && liveWrap.thaw >= 0.6 ? "spring" : scene.inst.getSeasonName(timelineT);
        if (curSeason !== lastAnnouncedSeason) {
          lastAnnouncedSeason = curSeason;
          hud.toast(SEASON_LABELS[curSeason] || "", 1800);
        }
      },
      onDialScrubEnd: () => {
        if (dialWrap) {
          const w = dialWrap;
          dialWrap = null;
          const frac = w.dist / Math.max(0.001, w.totalSpan);
          if (frac >= 0.25) {
            scrub = {
              mode: "thaw",
              wrap: w,
              fromDist: w.dist,
              toDist: w.totalSpan,
              to: SEASON_TARGETS.spring,
              elapsed: 0,
              dur: Math.max(0.28, 1.15 * (1 - frac))
            };
            lastAnnouncedSeason = "spring";
          } else {
            scrub = {
              mode: "thaw",
              wrap: w,
              fromDist: w.dist,
              toDist: 0,
              to: w.anchorT,
              elapsed: 0,
              dur: Math.max(0.18, 0.7 * frac)
            };
          }
          return;
        }
        const curSeason = scene.inst.getSeasonName(timelineT);
        lastAnnouncedSeason = curSeason;
      },
      onOpenWishDialog: () => {
        wishDialog.toggle(true);
        hud.toast("🏮 写下心愿，放飞属于此刻的孔明灯", 2200);
      },
      onInteract: () => triggerSeasonFlow()
    });

    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) {
        resetPerfSampler();
        if (started && !paused && music.hasMusic() && !music.isRunning()) {
          music.unlock();
        }
      }
    });

    bindKeyboardShortcuts();
    requestAnimationFrame(loop);
  }

  boot().catch((err) => {
    console.error(err);
    statusEl.textContent = `加载失败：${err.message || err}。请用最新版 Chrome、Edge 或 Safari 打开。`;
  });
}
