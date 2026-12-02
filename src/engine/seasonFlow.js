const TAU = Math.PI * 2;

export const DEFAULT_FLOW_OPTIONS = {
  baseSpeed: 0.36, // timeline units/sec at 1x (~15-17s per season)
  minMultiplier: 1.0,
  maxMultiplier: 3.0,
  stepMultiplier: 0.4, // 1.0 -> 1.4 -> 1.8 -> 2.2 -> 2.6 -> 3.0
  arrivalEps: 0.35,
  arrivalCooldown: 0.55,
  boostDebounce: 0.14,
  turnSpan: 6.25,
  minWrapTurns: 0.85,
  getAngle: null
};

function forwardTurns(fromPhase, toPhase, minTurns = 0.85) {
  const rem = (((toPhase - fromPhase) % 1) + 1) % 1;
  return rem >= minTurns ? rem : 1 + rem;
}

export function createSeasonFlow({ order, targets, ...overrides }) {
  const cfg = { ...DEFAULT_FLOW_OPTIONS, ...overrides };
  const angleOf = typeof cfg.getAngle === "function" ? cfg.getAngle : (t) => (t / cfg.turnSpan) * TAU;

  let active = false;
  let targetKey = null;
  let startT = 0;
  let targetT = 0;
  let isWrapping = false;
  let wrapAnchorT = 0;
  let wrapStartAngle = 0;
  let wrapStartPhase = 0;
  let wrapTotalTurns = 1;
  let wrapTotalSpan = cfg.turnSpan;
  let wrapDist = 0;
  let interactions = 0;
  let targetMult = 0;
  let currentMult = 0;
  let cooldown = 0;
  let boostCooldown = 0;

  function resolveNextTarget(t) {
    for (const key of order) {
      const target = targets[key];
      if (typeof target === "number" && t < target - cfg.arrivalEps) {
        return { key, targetT: target, wrap: false };
      }
    }
    const firstKey = order[0];
    return { key: firstKey, targetT: targets[firstKey], wrap: true };
  }

  function getWrapSnapshot() {
    if (!active || !isWrapping) return null;
    const sweptTurns = wrapDist / cfg.turnSpan;
    const progress = Math.max(0, Math.min(1, wrapDist / Math.max(0.001, wrapTotalSpan)));
    const thaw = Math.max(0, Math.min(1, sweptTurns / Math.min(1, wrapTotalTurns)));
    return {
      anchorT: wrapAnchorT,
      thaw,
      thawStart: wrapStartPhase,
      angle: wrapStartAngle + sweptTurns * TAU,
      camBlend: progress,
      progress,
      sweptTurns,
      totalTurns: wrapTotalTurns,
      totalSpan: wrapTotalSpan,
      dist: wrapDist
    };
  }

  function computeProgress(currentT) {
    if (!active) return 0;
    if (isWrapping) {
      return Math.max(0, Math.min(1, wrapDist / Math.max(0.001, wrapTotalSpan)));
    }
    const span = Math.max(0.001, targetT - startT);
    return Math.max(0, Math.min(1, (currentT - startT) / span));
  }

  function getState(currentT = targetT) {
    return {
      active,
      targetKey,
      targetT,
      wrapping: active && isWrapping,
      wrap: getWrapSnapshot(),
      interactions,
      speedMult: active ? targetMult : 0,
      liveSpeedMult: active ? currentMult : 0,
      progress: computeProgress(currentT)
    };
  }

  function clearFlow(withCooldown = false) {
    active = false;
    targetKey = null;
    isWrapping = false;
    wrapAnchorT = 0;
    wrapStartAngle = 0;
    wrapStartPhase = 0;
    wrapTotalTurns = 1;
    wrapTotalSpan = cfg.turnSpan;
    wrapDist = 0;
    interactions = 0;
    targetMult = 0;
    currentMult = 0;
    boostCooldown = 0;
    cooldown = withCooldown ? cfg.arrivalCooldown : 0;
  }

  function registerInteraction(currentT) {
    if (!active) {
      if (cooldown > 0) {
        return { started: false, accelerated: false, ignored: true, state: getState(currentT) };
      }
      const next = resolveNextTarget(currentT);
      active = true;
      targetKey = next.key;
      startT = currentT;
      targetT = next.targetT;
      isWrapping = next.wrap;
      if (isWrapping) {
        wrapAnchorT = currentT;
        wrapStartAngle = angleOf(currentT);
        wrapStartPhase = (((wrapStartAngle / TAU) % 1) + 1) % 1;
        const targetPhase = (((angleOf(next.targetT) / TAU) % 1) + 1) % 1;
        wrapTotalTurns = forwardTurns(wrapStartPhase, targetPhase, cfg.minWrapTurns);
        wrapTotalSpan = wrapTotalTurns * cfg.turnSpan;
        wrapDist = 0;
      }
      interactions = 1;
      targetMult = cfg.minMultiplier;
      currentMult = 0.35;
      boostCooldown = cfg.boostDebounce;
      return { started: true, accelerated: false, ignored: false, state: getState(currentT) };
    }

    if (boostCooldown > 0) {
      return { started: false, accelerated: false, ignored: true, state: getState(currentT) };
    }

    boostCooldown = cfg.boostDebounce;
    interactions += 1;
    const prev = targetMult;
    targetMult = Math.min(
      cfg.maxMultiplier,
      Number((cfg.minMultiplier + (interactions - 1) * cfg.stepMultiplier).toFixed(2))
    );
    return {
      started: false,
      accelerated: targetMult > prev,
      capped: targetMult >= cfg.maxMultiplier,
      ignored: false,
      state: getState(currentT)
    };
  }

  function step(currentT, dt) {
    const safeDt = Math.max(0, dt);
    if (cooldown > 0) cooldown = Math.max(0, cooldown - safeDt);
    if (boostCooldown > 0) boostCooldown = Math.max(0, boostCooldown - safeDt);

    if (!active) {
      return {
        t: currentT,
        arrived: false,
        arrivedKey: null,
        moving: false,
        wrap: null,
        wrapped: false,
        state: getState(currentT)
      };
    }

    currentMult += (targetMult - currentMult) * Math.min(1, safeDt * 6.0);

    if (isWrapping) {
      const remaining = wrapTotalSpan - wrapDist;
      if (remaining <= 0.002) {
        const doneKey = targetKey;
        const doneT = targetT;
        clearFlow(true);
        return {
          t: doneT,
          arrived: true,
          arrivedKey: doneKey,
          moving: false,
          wrap: null,
          wrapped: true,
          state: getState(doneT)
        };
      }

      const decel = remaining < 0.2 ? Math.max(0.38, remaining / 0.2) : 1;
      const delta = Math.min(remaining, safeDt * cfg.baseSpeed * currentMult * decel);
      wrapDist += delta;

      if (wrapTotalSpan - wrapDist <= 0.002) {
        const doneKey = targetKey;
        const doneT = targetT;
        clearFlow(true);
        return {
          t: doneT,
          arrived: true,
          arrivedKey: doneKey,
          moving: false,
          wrap: null,
          wrapped: true,
          state: getState(doneT)
        };
      }

      const wrap = getWrapSnapshot();
      return {
        t: wrapAnchorT,
        arrived: false,
        arrivedKey: null,
        moving: true,
        wrap,
        wrapped: false,
        state: getState(wrapAnchorT)
      };
    }

    const remaining = targetT - currentT;
    if (remaining <= 0.002) {
      const doneKey = targetKey;
      const doneT = targetT;
      clearFlow(true);
      return {
        t: doneT,
        arrived: true,
        arrivedKey: doneKey,
        moving: false,
        wrap: null,
        wrapped: false,
        state: getState(doneT)
      };
    }

    const decel = remaining < 0.2 ? Math.max(0.38, remaining / 0.2) : 1;
    const delta = Math.min(remaining, safeDt * cfg.baseSpeed * currentMult * decel);
    const nextT = currentT + delta;

    if (targetT - nextT <= 0.002) {
      const doneKey = targetKey;
      const doneT = targetT;
      clearFlow(true);
      return {
        t: doneT,
        arrived: true,
        arrivedKey: doneKey,
        moving: false,
        wrap: null,
        wrapped: false,
        state: getState(doneT)
      };
    }

    return {
      t: nextT,
      arrived: false,
      arrivedKey: null,
      moving: true,
      wrap: null,
      wrapped: false,
      state: getState(nextT)
    };
  }

  return {
    registerInteraction,
    step,
    cancel: () => clearFlow(false),
    getState,
    resolveNextTarget
  };
}
