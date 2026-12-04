import { clamp01, roundRect, smooth } from "../engine/util.js";
import { TAU, getSeasonName } from "./constants.js";

function drawHeartShape(ctx, x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.35);
  ctx.bezierCurveTo(x - s * 0.85, y - s * 0.25, x - s * 0.55, y - s * 0.95, x, y - s * 0.35);
  ctx.bezierCurveTo(x + s * 0.55, y - s * 0.95, x + s * 0.85, y - s * 0.25, x, y + s * 0.35);
  ctx.closePath();
  ctx.fill();
}

function drawStarShape(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const rad = i % 2 === 0 ? r : r * 0.32;
    const px = x + Math.cos(a) * rad;
    const py = y + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

// 预渲染粒子精灵：运行时只做 drawImage + globalAlpha，避免逐粒子建渐变
function makeSprite(paint, size = 128) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  paint(c.getContext("2d"), size);
  return c;
}

function radialSprite(stops) {
  return makeSprite((g, s) => {
    const r = s / 2;
    const grad = g.createRadialGradient(r, r, 0, r, r, r);
    for (const [o, col] of stops) grad.addColorStop(o, col);
    g.fillStyle = grad;
    g.fillRect(0, 0, s, s);
  });
}

const sprites = {
  hoverWarm: radialSprite([
    [0, "rgba(255,224,166,1)"],
    [1, "rgba(255,224,166,0)"]
  ]),
  hoverCool: radialSprite([
    [0, "rgba(156,204,255,1)"],
    [1, "rgba(156,204,255,0)"]
  ]),
  meteorWarm: radialSprite([
    [0, "rgba(255,255,255,1)"],
    [0.35, "rgba(255,175,195,0.58)"],
    [1, "rgba(255,175,195,0)"]
  ]),
  meteorCool: radialSprite([
    [0, "rgba(255,255,255,1)"],
    [0.35, "rgba(175,215,255,0.58)"],
    [1, "rgba(175,215,255,0)"]
  ]),
  firefly: radialSprite([
    [0, "rgba(255,255,210,1)"],
    [0.35, "rgba(175,248,135,0.65)"],
    [1, "rgba(175,248,135,0)"]
  ]),
  lureTrail: radialSprite([
    [0, "rgba(255,244,205,1)"],
    [1, "rgba(255,244,205,0)"]
  ]),
  lureOrb: radialSprite([
    [0, "rgba(255,252,232,1)"],
    [0.3, "rgba(255,205,120,0.65)"],
    [0.65, "rgba(255,140,168,0.23)"],
    [1, "rgba(255,140,168,0)"]
  ]),
  wand: radialSprite([
    [0, "rgba(255,252,235,1)"],
    [0.4, "rgba(255,196,125,0.57)"],
    [1, "rgba(255,196,125,0)"]
  ]),
  halo: radialSprite([
    [0, "rgba(255,220,130,1)"],
    [0.45, "rgba(255,148,72,0.4)"],
    [1, "rgba(255,148,72,0)"]
  ])
};

// 爱心/星芒按颜色缓存（烘焙柔光，替代逐帧 shadowBlur）
const SHAPE_BAKE_SIZE = 28;
const shapeSprites = new Map();

function shapeSprite(color, kind) {
  const key = kind + color;
  let c = shapeSprites.get(key);
  if (c) return c;
  c = makeSprite((g, s) => {
    g.shadowColor = color;
    g.shadowBlur = SHAPE_BAKE_SIZE * 0.9;
    g.fillStyle = color;
    const mid = s / 2;
    if (kind === "heart") drawHeartShape(g, mid, mid, SHAPE_BAKE_SIZE);
    else drawStarShape(g, mid, mid, SHAPE_BAKE_SIZE * 0.68);
  });
  shapeSprites.set(key, c);
  return c;
}

export function createFXOverlay({ project3D, getCatWorldPos, getGustBoost }) {
  const fxHearts = [];
  const fxBubbles = [];
  const fxSeasonal = [];
  const fxMeteors = [];
  const fxLanterns = [];
  const fxRipples = [];
  const fxDrops = [];
  const voidDust = Array.from({ length: 28 }, (_, i) => ({
    x: (Math.sin(i * 12.9898) * 43758.5453) % 1,
    y: (Math.sin(i * 78.233) * 19341.123) % 1,
    size: 1.1 + (i % 4) * 0.55,
    speed: 0.012 + (i % 5) * 0.004,
    phase: i * 1.37
  })).map((d) => ({
    ...d,
    x: Math.abs(d.x),
    y: Math.abs(d.y)
  }));

  // solid：在浅色水面上先描一道深色底边，亮圈才看得清
  function addRipple(x, y, z, color = "rgba(255,228,162,1)", maxR = 46, solid = false) {
    fxRipples.push({ x, y, z, color, maxR, age: 0, maxAge: 0.72, solid });
    if (fxRipples.length > 24) fxRipples.shift();
  }

  function hitTestLantern(px, py, W, H) {
    const hitR = Math.max(28, Math.min(W, H) * 0.042);
    for (let i = fxLanterns.length - 1; i >= 0; i--) {
      const L = fxLanterns[i];
      const scr = project3D(L.x, L.y, L.z, W, H);
      if (!scr) continue;
      if (Math.hypot(scr.x - px, scr.y - py) < hitR) return i;
    }
    return -1;
  }

  function tapLantern(idx) {
    const L = fxLanterns[idx];
    if (!L) return null;
    L.boost = 1.0;
    L.vy = Math.min(0.95, L.vy + 0.22);
    addHearts(L.x, L.y + 0.2, L.z, 5, "warm");
    addRipple(L.x, L.y, L.z, "rgba(255,212,126,1)", 42);
    return L.text || "星愿灯";
  }

  function addBubble(catIdx, text, dur = 2.0) {
    for (let i = fxBubbles.length - 1; i >= 0; i--) {
      if (fxBubbles[i].catIdx === catIdx) fxBubbles.splice(i, 1);
    }
    fxBubbles.push({ catIdx, text, age: 0, maxAge: dur, white: catIdx === 0 });
  }

  // 水珠：世界坐标下带重力的小水点，落到 floor 高度（水面或地面）就消失
  function addSplash(x, y, z, scale = 1) {
    const n = Math.round(22 * scale);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const out = 0.5 + Math.random() * 1.3;
      fxDrops.push({
        x,
        y: y + 0.02,
        z,
        vx: Math.cos(a) * out,
        vy: 1.6 + Math.random() * 2.2,
        vz: Math.sin(a) * out * 0.7,
        size: 3 + Math.random() * 3.2,
        age: 0,
        maxAge: 0.7 + Math.random() * 0.3,
        floor: y
      });
    }
  }

  function addDroplets(x, y, z, count = 10, speed = 1) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const out = (0.9 + Math.random() * 1.5) * speed;
      fxDrops.push({
        x,
        y,
        z,
        vx: Math.cos(a) * out,
        vy: 0.6 + Math.random() * 1.9 * speed,
        vz: Math.sin(a) * out * 0.6,
        size: 2.4 + Math.random() * 2.6,
        age: 0,
        maxAge: 0.55 + Math.random() * 0.25,
        floor: y - 0.45
      });
    }
    if (fxDrops.length > 160) fxDrops.splice(0, fxDrops.length - 160);
  }

  function addHearts(x, y, z, count = 6, palette = "warm") {
    const cols =
      palette === "blue"
        ? ["#a9d4ff", "#ffe1a6", "#ff9db7", "#ffffff"]
        : ["#ff8da8", "#ffd990", "#ffb4c6", "#fff1cc"];
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const spd = 0.25 + Math.random() * 0.55;
      fxHearts.push({
        x: x + (Math.random() - 0.5) * 0.32,
        y: y + Math.random() * 0.25,
        z: z + (Math.random() - 0.5) * 0.32,
        vx: Math.cos(a) * spd,
        vy: 0.75 + Math.random() * 0.85,
        vz: Math.sin(a) * spd,
        size: 7 + Math.random() * 7,
        color: cols[i % cols.length],
        kind: Math.random() < 0.72 ? "heart" : "star",
        age: 0,
        maxAge: 1.2 + Math.random() * 0.7,
        phase: Math.random() * TAU
      });
    }
  }

  function spawnSeasonal(x, y, z, count = 20, spread = 0.9, t = 0, opts = {}) {
    const s = getSeasonName(t);
    const kind = opts.kind || (s === "spring" ? "petal" : s === "summer" ? "firefly" : s === "autumn" ? "leaf" : "snow");
    const lifeScale = opts.lifeScale ?? 1;
    const wind = opts.wind;
    const windSpeed = opts.windSpeed ?? (kind === "firefly" ? 0.5 : kind === "snow" ? 0.85 : 1.3);
    const sizeScale = opts.sizeScale ?? 1;
    const stagger = opts.stagger ?? 0;
    const origins = opts.origins && opts.origins.length ? opts.origins : null;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const r = Math.random() * spread;
      let px = x + Math.cos(a) * r;
      let py = y + Math.random() * 0.6;
      let pz = z + Math.sin(a) * r;
      if (origins) {
        const o = origins[(Math.random() * origins.length) | 0];
        px = o[0] + (Math.random() - 0.5) * 0.22;
        py = o[1] + (Math.random() - 0.5) * 0.18;
        pz = o[2] + (Math.random() - 0.5) * 0.22;
      }
      let vx, vy, vz;
      if (wind) {
        // 顺风为主、少量横向散开：像被一阵风从枝头带走，而不是原地炸开
        const kindSpeed = kind === "firefly" ? 0.45 : kind === "snow" ? 0.85 : 1;
        const along = windSpeed * kindSpeed * (0.55 + Math.random() * 0.95);
        const side = (Math.random() - 0.5) * (kind === "firefly" ? 0.22 : 0.6);
        vx = wind[0] * along - wind[1] * side;
        vz = wind[1] * along + wind[0] * side;
        vy =
          kind === "firefly"
            ? 0.28 + Math.random() * 0.4
            : kind === "snow"
              ? -0.18 - Math.random() * 0.26
              : 0.05 + Math.random() * 0.22;
      } else {
        vx = kind === "leaf" ? 0.9 + Math.random() * 1.4 : Math.cos(a) * (0.25 + Math.random() * 0.65);
        vz = kind === "leaf" ? 0.3 + Math.random() * 0.8 : Math.sin(a) * (0.25 + Math.random() * 0.65);
        vy =
          kind === "firefly"
            ? 0.35 + Math.random() * 0.6
            : kind === "snow"
              ? -0.25 - Math.random() * 0.35
              : 0.15 + Math.random() * 0.55;
      }
      const baseSize = kind === "firefly" ? 3.5 + Math.random() * 3.5 : 4.5 + Math.random() * 5;
      fxSeasonal.push({
        x: px,
        y: py,
        z: pz,
        vx,
        vy,
        vz,
        kind,
        wind: wind ? 1 : 0,
        size: baseSize * sizeScale,
        rot: Math.random() * TAU,
        vrot: (Math.random() - 0.5) * 5,
        hue: Math.random(),
        age: -Math.random() * stagger,
        maxAge: (2.0 + Math.random() * 1.8) * lifeScale,
        phase: Math.random() * TAU
      });
    }
    if (fxSeasonal.length > 260) fxSeasonal.splice(0, fxSeasonal.length - 260);
  }

  function spawnMeteor(uvX, uvY) {
    const sx = typeof uvX === "number" ? clamp01(uvX) : 0.58 + Math.random() * 0.36;
    const sy = typeof uvY === "number" ? clamp01(Math.max(0.55, uvY)) : 0.72 + Math.random() * 0.23;
    const angleRad = ((16 + Math.random() * 14) * Math.PI) / 180;
    const len = 0.34 + Math.random() * 0.24;
    const warm = Math.random() < 0.62;
    fxMeteors.push({
      sx,
      sy,
      dx: -Math.cos(angleRad) * len,
      dy: -Math.sin(angleRad) * len * 1.15,
      age: 0,
      dur: 0.85 + Math.random() * 0.45,
      warm,
      sparks: []
    });
  }

  function launchLantern(text) {
    const a = (Math.random() - 0.5) * 1.8;
    const r = 1.6 + Math.random() * 1.8;
    const x = Math.sin(a) * r;
    const z = Math.cos(a) * r * 0.65;
    fxLanterns.push({
      x,
      y: 0.45,
      z,
      vx: (Math.random() - 0.5) * 0.14,
      vy: 0.48 + Math.random() * 0.16,
      vz: -0.18 - Math.random() * 0.14,
      text: (text || "").trim().slice(0, 18),
      age: 0,
      maxAge: 13.5,
      phase: Math.random() * TAU
    });
    addBubble(Math.random() < 0.5 ? 0 : 1, "许愿啦 ✨", 2.0);
    if (fxLanterns.length > 14) fxLanterns.shift();
  }

  function draw(
    ctx,
    W,
    H,
    t,
    animT,
    dt,
    { activeLure, onExpireLure, wandTrail, hoveredCatIdx = -1, draggedCatIdx = -1, getCatGroundPos = null, introVisual = null }
  ) {
    const stepDt = Math.min(0.06, Math.max(0.001, dt));
    const uiScale = Math.max(0.75, H / 1080);
    const gustBoost = getGustBoost();

    // -1. 开场动画专属光影（虚无孤影 / 小白暖光 / 世界苏醒光波 / 四季回春微光）
    if (introVisual) {
      const { voidAura = 0, blackPos, whitePortal = 0, whitePortalPos, whiteGlow = 0, whitePos, bloomWave = 0, bloomPos, springFlash = 0 } = introVisual;

      if (voidAura > 0.01) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        if (blackPos) {
          const bScr = project3D(blackPos[0], blackPos[1], blackPos[2], W, H);
          if (bScr) {
            const rx = 155 * uiScale;
            const ry = 46 * uiScale;
            ctx.save();
            ctx.translate(bScr.x, bScr.y + 10 * uiScale);
            ctx.scale(1, ry / rx);
            const g = ctx.createRadialGradient(0, 0, rx * 0.05, 0, 0, rx);
            g.addColorStop(0, `rgba(116,162,255,${0.18 * voidAura})`);
            g.addColorStop(0.5, `rgba(68,108,195,${0.08 * voidAura})`);
            g.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(0, 0, rx, 0, TAU);
            ctx.fill();
            ctx.restore();
          }
        }
        for (const d of voidDust) {
          const px = ((d.x + Math.sin(animT * 0.22 + d.phase) * 0.03) % 1) * W;
          const py = (((d.y - animT * d.speed) % 1) + 1) % 1 * H;
          const tw = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(animT * 1.4 + d.phase));
          ctx.fillStyle = `rgba(156,192,255,${0.22 * voidAura * tw})`;
          ctx.beginPath();
          ctx.arc(px, py, d.size * uiScale, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      }

      if (whitePortal > 0.01 && whitePortalPos) {
        const pScr = project3D(whitePortalPos[0], whitePortalPos[1], whitePortalPos[2], W, H);
        if (pScr) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          const pulse = 1 + 0.08 * Math.sin(animT * 5.2);
          const rad = 148 * uiScale * (0.45 + 0.55 * whitePortal) * pulse;
          const rg = ctx.createRadialGradient(pScr.x, pScr.y, 0, pScr.x, pScr.y, rad);
          rg.addColorStop(0, `rgba(255,252,238,${0.82 * whitePortal})`);
          rg.addColorStop(0.28, `rgba(255,222,158,${0.48 * whitePortal})`);
          rg.addColorStop(0.62, `rgba(255,176,128,${0.16 * whitePortal})`);
          rg.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = rg;
          ctx.beginPath();
          ctx.arc(pScr.x, pScr.y, rad, 0, TAU);
          ctx.fill();

          // 柔和垂直光柱
          const beamW = 54 * uiScale * whitePortal;
          const beamH = 290 * uiScale;
          const bg = ctx.createLinearGradient(pScr.x, pScr.y - beamH, pScr.x, pScr.y + 42 * uiScale);
          bg.addColorStop(0, "rgba(255,232,184,0)");
          bg.addColorStop(0.55, `rgba(255,226,170,${0.14 * whitePortal})`);
          bg.addColorStop(1, "rgba(255,214,152,0)");
          ctx.fillStyle = bg;
          ctx.fillRect(pScr.x - beamW, pScr.y - beamH, beamW * 2, beamH + 42 * uiScale);
          ctx.restore();
        }
      }

      if (whiteGlow > 0.01 && whitePos) {
        const wScr = project3D(whitePos[0], whitePos[1] + 0.35, whitePos[2], W, H);
        if (wScr) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          const rad = 96 * uiScale * (0.85 + 0.15 * Math.sin(animT * 4.5));
          const rg = ctx.createRadialGradient(wScr.x, wScr.y, 0, wScr.x, wScr.y, rad);
          rg.addColorStop(0, `rgba(255,244,212,${0.32 * whiteGlow})`);
          rg.addColorStop(0.45, `rgba(255,204,132,${0.14 * whiteGlow})`);
          rg.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = rg;
          ctx.beginPath();
          ctx.arc(wScr.x, wScr.y, rad, 0, TAU);
          ctx.fill();
          ctx.restore();
        }
      }

      if (bloomWave > 0.005 && bloomWave < 0.995 && bloomPos) {
        const bScr = project3D(bloomPos[0], bloomPos[1], bloomPos[2], W, H);
        if (bScr) {
          const ease = 1 - Math.pow(1 - bloomWave, 3);
          const fade = Math.sin(bloomWave * Math.PI);
          const maxDim = Math.max(W, H);
          const rRing = (24 + ease * maxDim * 0.72);
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          const cg = ctx.createRadialGradient(bScr.x, bScr.y, 0, bScr.x, bScr.y, rRing * 0.85);
          cg.addColorStop(0, `rgba(255,248,224,${0.44 * (1 - bloomWave)})`);
          cg.addColorStop(0.35, `rgba(255,210,136,${0.2 * fade})`);
          cg.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = cg;
          ctx.beginPath();
          ctx.arc(bScr.x, bScr.y, rRing * 0.85, 0, TAU);
          ctx.fill();

          ctx.strokeStyle = `rgba(255,232,172,${0.62 * fade})`;
          ctx.lineWidth = (4.5 * (1 - ease) + 1.2) * uiScale;
          ctx.beginPath();
          ctx.ellipse(bScr.x, bScr.y, rRing, rRing * 0.52, 0, 0, TAU);
          ctx.stroke();
          ctx.restore();
        }
      }

      if (springFlash > 0.005) {
        const hScr = project3D(0, 0.3, 0, W, H) || { x: W * 0.5, y: H * 0.5 };
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const rMax = Math.max(W, H) * 0.68;
        const sg = ctx.createRadialGradient(hScr.x, hScr.y, 0, hScr.x, hScr.y, rMax);
        sg.addColorStop(0, `rgba(255,244,208,${0.22 * springFlash})`);
        sg.addColorStop(0.42, `rgba(255,214,142,${0.09 * springFlash})`);
        sg.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = sg;
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }
    }

    // 0. 悬停 / 拖拽小猫柔和光晕 + 拖拽地面落点提示 + 触控涟漪
    const glowCatIdx = draggedCatIdx >= 0 ? draggedCatIdx : hoveredCatIdx;
    if (glowCatIdx >= 0) {
      const [cx, cy, cz] = getCatWorldPos(glowCatIdx);
      const isDragged = draggedCatIdx === glowCatIdx;
      const scr = project3D(cx, cy + (isDragged ? 0.5 : 0.42), cz, W, H);
      if (scr) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const pulse = 1 + 0.08 * Math.sin(animT * (isDragged ? 7.5 : 6));
        const rad = (isDragged ? 58 : 46) * uiScale * pulse;
        ctx.globalAlpha = isDragged ? (glowCatIdx === 0 ? 0.34 : 0.36) : glowCatIdx === 0 ? 0.22 : 0.24;
        ctx.drawImage(glowCatIdx === 0 ? sprites.hoverWarm : sprites.hoverCool, scr.x - rad, scr.y - rad, rad * 2, rad * 2);
        ctx.restore();
      }
      if (isDragged && getCatGroundPos) {
        const [gx, gy, gz, overWater] = getCatGroundPos(glowCatIdx);
        const gScr = project3D(gx, gy + 0.05, gz, W, H);
        if (gScr) {
          const pulse = 1 + 0.07 * Math.sin(animT * 7);
          // 落点在水潭上方时换成水色，提示松手就会丢进水里
          const rx = (overWater ? 34 : 28) * uiScale * pulse;
          const ry = rx * 0.48;
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.strokeStyle = overWater
            ? "rgba(200,240,255,0.82)"
            : glowCatIdx === 0 ? "rgba(255,224,166,0.58)" : "rgba(156,204,255,0.62)";
          ctx.lineWidth = 1.6 * uiScale;
          ctx.beginPath();
          ctx.ellipse(gScr.x, gScr.y, rx, ry, 0, 0, TAU);
          ctx.stroke();

          ctx.fillStyle = overWater
            ? "rgba(170,224,255,0.3)"
            : glowCatIdx === 0 ? "rgba(255,232,182,0.28)" : "rgba(176,216,255,0.28)";
          ctx.beginPath();
          ctx.ellipse(gScr.x, gScr.y, rx * 0.52, ry * 0.52, 0, 0, TAU);
          ctx.fill();
          ctx.restore();
        }
      }
    }

    for (let i = fxRipples.length - 1; i >= 0; i--) {
      const rp = fxRipples[i];
      rp.age += stepDt;
      if (rp.age >= rp.maxAge) {
        fxRipples.splice(i, 1);
        continue;
      }
      const scr = project3D(rp.x, rp.y, rp.z, W, H);
      if (!scr) continue;
      const u = rp.age / rp.maxAge;
      const ease = 1 - (1 - u) * (1 - u);
      const rad = (8 + rp.maxR * ease) * uiScale;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = (1 - u) * 0.72;
      ctx.strokeStyle = rp.color;
      ctx.lineWidth = (2.2 * (1 - u) + 0.6) * uiScale;
      ctx.beginPath();
      ctx.ellipse(scr.x, scr.y, rad, rad * 0.56, 0, 0, TAU);
      if (rp.solid) {
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = (1 - u) * 0.5;
        ctx.strokeStyle = "rgba(20,48,66,1)";
        ctx.lineWidth = (4.6 * (1 - u) + 1.6) * uiScale;
        ctx.stroke();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = (1 - u) * 0.9;
        ctx.strokeStyle = rp.color;
        ctx.lineWidth = (2.2 * (1 - u) + 0.6) * uiScale;
      }
      ctx.stroke();
      ctx.restore();
    }

    // 1. 许愿流星（屏幕空间）
    for (let i = fxMeteors.length - 1; i >= 0; i--) {
      const m = fxMeteors[i];
      m.age += stepDt;
      const p = m.age / m.dur;
      if (p > 1.85) {
        fxMeteors.splice(i, 1);
        continue;
      }
      const headP = Math.min(1, p);
      const hx = (m.sx + m.dx * headP) * W;
      const hy = (1 - (m.sy + m.dy * headP - 0.03 * headP * headP)) * H;
      if (p <= 1.05 && Math.random() < 0.85) {
        m.sparks.push({
          x: hx + (Math.random() - 0.5) * 4 * uiScale,
          y: hy + (Math.random() - 0.5) * 4 * uiScale,
          vx: (-m.dx * 16 + (Math.random() - 0.5) * 18) * uiScale,
          vy: (18 + Math.random() * 26) * uiScale,
          age: 0,
          maxAge: 0.55 + Math.random() * 0.5,
          size: (1.5 + Math.random() * 2.2) * uiScale
        });
      }
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      if (p <= 1.15) {
        const tailP = Math.max(0, headP - 0.32);
        const tx = (m.sx + m.dx * tailP) * W;
        const ty = (1 - (m.sy + m.dy * tailP - 0.03 * tailP * tailP)) * H;
        const fade = smooth(p / 0.08) * (1 - smooth((p - 0.82) / 0.33));
        const grad = ctx.createLinearGradient(tx, ty, hx, hy);
        grad.addColorStop(0, "rgba(255,220,180,0)");
        grad.addColorStop(
          0.65,
          m.warm ? `rgba(255,155,180,${0.48 * fade})` : `rgba(170,210,255,${0.48 * fade})`
        );
        grad.addColorStop(1, `rgba(255,250,240,${0.95 * fade})`);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 3.2 * uiScale;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(hx, hy);
        ctx.stroke();

        const rad = 18 * uiScale;
        ctx.globalAlpha = 0.95 * fade;
        ctx.drawImage(m.warm ? sprites.meteorWarm : sprites.meteorCool, hx - rad, hy - rad, rad * 2, rad * 2);
        ctx.globalAlpha = 1;
      }
      for (let j = m.sparks.length - 1; j >= 0; j--) {
        const sp = m.sparks[j];
        sp.age += stepDt;
        if (sp.age >= sp.maxAge) {
          m.sparks.splice(j, 1);
          continue;
        }
        sp.x += sp.vx * stepDt;
        sp.y += sp.vy * stepDt;
        const al = (1 - sp.age / sp.maxAge) * (0.65 + 0.35 * Math.sin(animT * 24 + j));
        ctx.fillStyle = m.warm ? `rgba(255,205,215,${al})` : `rgba(215,232,255,${al})`;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.size, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    // 2. 季节互动微粒（落樱 / 萤火虫 / 秋叶 / 雪晶）
    const curSeason = getSeasonName(t);
    const activeKind =
      curSeason === "spring"
        ? "petal"
        : curSeason === "summer"
          ? "firefly"
          : curSeason === "autumn"
            ? "leaf"
            : "snow";
    const isThawingSpring = Boolean(introVisual && introVisual.springFlash > 0.01);
    for (let i = fxSeasonal.length - 1; i >= 0; i--) {
      const p = fxSeasonal[i];
      const matchesSeason = isThawingSpring ? p.kind === "petal" : p.kind === activeKind;
      const ageSpeed = matchesSeason ? 1 : introVisual ? 2.85 : 1.75;
      p.age += stepDt * ageSpeed;
      if (p.age < 0) continue;
      if (p.age >= p.maxAge) {
        fxSeasonal.splice(i, 1);
        continue;
      }
      const u = p.age / p.maxAge;
      const breeze = 1 + gustBoost * 1.3;
      if (p.wind) {
        // 风送微粒：初速里已有顺风分量，随时间缓慢收速，只保留轻微漂摆
        const coast = 0.62 + 0.6 * Math.max(0, 1 - u * 1.45);
        if (p.kind === "firefly") {
          p.x += (p.vx * coast + Math.sin(animT * 2.4 + p.phase) * 0.3) * stepDt;
          p.y += (p.vy + Math.cos(animT * 1.9 + p.phase) * 0.16) * stepDt;
          p.z += (p.vz * coast + Math.cos(animT * 2.1 + p.phase) * 0.3) * stepDt;
        } else {
          p.vx *= 1 - Math.min(0.5, stepDt * 0.35);
          p.vz *= 1 - Math.min(0.5, stepDt * 0.35);
          p.x += (p.vx * coast + Math.sin(animT * 3 + p.phase) * 0.34) * stepDt;
          p.y += (p.vy - (p.kind === "snow" ? 0.1 : p.kind === "leaf" ? 0.46 : 0.34) * u) * stepDt;
          p.z += (p.vz * coast + Math.cos(animT * 2.6 + p.phase) * 0.28) * stepDt;
          if (p.y < 0.18) {
            p.y = 0.18;
            p.vx *= 0.9;
            p.vz *= 0.9;
          }
        }
      } else if (p.kind === "firefly") {
        p.x += (p.vx * 0.4 + Math.sin(animT * 2.4 + p.phase) * 0.45) * stepDt;
        p.y += (p.vy + Math.cos(animT * 1.9 + p.phase) * 0.22) * stepDt;
        p.z += (p.vz * 0.4 + Math.cos(animT * 2.1 + p.phase) * 0.45) * stepDt;
      } else {
        p.x += (p.vx * breeze + Math.sin(animT * 3 + p.phase) * 0.35) * stepDt;
        p.y += (p.vy - (p.kind === "snow" ? 0.12 : 0.38) * u) * stepDt;
        p.z += (p.vz * breeze + Math.cos(animT * 2.6 + p.phase) * 0.28) * stepDt;
        if (p.y < 0.18) {
          p.y = 0.18;
          p.vx *= 0.85;
          p.vz *= 0.85;
        }
      }
      p.rot += p.vrot * stepDt;
      const scr = project3D(p.x, p.y, p.z, W, H);
      if (!scr) continue;
      const al = smooth(u / 0.12) * (1 - smooth((u - 0.65) / 0.35));
      const sz = p.size * uiScale;
      ctx.save();
      ctx.translate(scr.x, scr.y);
      if (p.kind === "firefly") {
        ctx.globalCompositeOperation = "lighter";
        const glow = al * (0.55 + 0.45 * Math.sin(animT * 6.5 + p.phase));
        const rad = sz * 3.4;
        ctx.globalAlpha = glow;
        ctx.drawImage(sprites.firefly, -rad, -rad, rad * 2, rad * 2);
      } else if (p.kind === "petal") {
        ctx.rotate(p.rot);
        ctx.fillStyle =
          p.hue < 0.5 ? `rgba(255,222,232,${al * 0.9})` : `rgba(255,246,232,${al * 0.9})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, sz * 0.95, sz * 0.55, 0, 0, TAU);
        ctx.fill();
      } else if (p.kind === "leaf") {
        ctx.rotate(p.rot);
        ctx.fillStyle =
          p.hue < 0.55 ? `rgba(252,196,78,${al * 0.92})` : `rgba(236,128,46,${al * 0.9})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, sz * 1.25, sz * 0.42, 0, 0, TAU);
        ctx.fill();
      } else {
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = `rgba(218,236,255,${al * 0.88})`;
        drawStarShape(ctx, 0, 0, sz * 0.8);
      }
      ctx.restore();
    }

    // 3. 逗猫光球（含弹跳拖尾）
    if (activeLure) {
      activeLure.age += stepDt;
      if (activeLure.age >= activeLure.maxAge) {
        onExpireLure();
      } else {
        const idleHop =
          activeLure.air > 0.01
            ? 0
            : Math.abs(Math.sin(activeLure.age * 4.5)) * 0.14 * Math.exp(-activeLure.age * 0.35);
        const curY = activeLure.y + (activeLure.air || 0) + idleHop;
        if (activeLure.trail && activeLure.trail.length) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          for (let i = 0; i < activeLure.trail.length; i++) {
            const tp = activeLure.trail[i];
            const tscr = project3D(tp.x, tp.y, tp.z, W, H);
            if (!tscr) continue;
            const al = Math.max(0, 1 - tp.age / 0.36) * 0.55;
            const tr = (4 + 10 * al) * uiScale;
            ctx.globalAlpha = al;
            ctx.drawImage(sprites.lureTrail, tscr.x - tr, tscr.y - tr, tr * 2, tr * 2);
          }
          ctx.restore();
        }
        const scr = project3D(activeLure.x, curY, activeLure.z, W, H);
        if (scr) {
          const fade =
            smooth(activeLure.age / 0.15) *
            (1 - smooth((activeLure.age - (activeLure.maxAge - 0.8)) / 0.8));
          const pulse = 1 + 0.14 * Math.sin(animT * 9);
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          const rOuter = 28 * uiScale * pulse;
          ctx.globalAlpha = 0.95 * fade;
          ctx.drawImage(sprites.lureOrb, scr.x - rOuter, scr.y - rOuter, rOuter * 2, rOuter * 2);
          ctx.globalAlpha = 1;

          const ringU = (animT * 0.9) % 1;
          ctx.strokeStyle = `rgba(255,224,158,${(1 - ringU) * 0.45 * fade})`;
          ctx.lineWidth = 1.6 * uiScale;
          ctx.beginPath();
          ctx.arc(scr.x, scr.y, (10 + ringU * 28) * uiScale, 0, TAU);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // 4. 逗猫光棒拖尾
    if (wandTrail.length) {
      for (let i = wandTrail.length - 1; i >= 0; i--) {
        wandTrail[i].age += stepDt;
        if (wandTrail[i].age > 0.55) wandTrail.splice(i, 1);
      }
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < wandTrail.length; i++) {
        const tp = wandTrail[i];
        const scr = project3D(tp.x, tp.y, tp.z, W, H);
        if (!scr) continue;
        const al = Math.max(0, 1 - tp.age / 0.55);
        const rad = (i === wandTrail.length - 1 ? 22 : 10 * al + 3) * uiScale;
        ctx.globalAlpha = al * 0.92;
        ctx.drawImage(sprites.wand, scr.x - rad, scr.y - rad, rad * 2, rad * 2);
      }
      ctx.restore();
    }

    // 5. 飘浮孔明灯（含自定义心愿文字）
    for (let i = fxLanterns.length - 1; i >= 0; i--) {
      const L = fxLanterns[i];
      L.age += stepDt;
      if (L.age >= L.maxAge) {
        fxLanterns.splice(i, 1);
        continue;
      }
      const u = L.age / L.maxAge;
      L.x += (L.vx + Math.sin(animT * 0.9 + L.phase) * 0.12 + gustBoost * 0.25) * stepDt;
      L.y += L.vy * stepDt;
      L.z += L.vz * stepDt;
      L.boost = Math.max(0, (L.boost || 0) - stepDt * 1.4);
      const scr = project3D(L.x, L.y, L.z, W, H);
      if (!scr) continue;
      const fade = smooth(u / 0.08) * (1 - smooth((u - 0.78) / 0.22));
      const depthScale = Math.max(0.45, Math.min(1.25, 1 - u * 0.45)) * uiScale;
      const lw = 24 * depthScale * (1 + L.boost * 0.14);
      const lh = 31 * depthScale * (1 + L.boost * 0.14);
      const flicker = 0.88 + 0.12 * Math.sin(animT * 11 + L.phase) + L.boost * 0.45;

      ctx.save();
      ctx.translate(scr.x, scr.y);
      ctx.globalCompositeOperation = "lighter";
      const haloR = 52 * depthScale;
      ctx.globalAlpha = 0.65 * fade * flicker;
      ctx.drawImage(sprites.halo, -haloR, -haloR, haloR * 2, haloR * 2);
      ctx.globalAlpha = 1;

      ctx.globalCompositeOperation = "source-over";
      const bodyG = ctx.createLinearGradient(0, -lh * 0.55, 0, lh * 0.5);
      bodyG.addColorStop(0, `rgba(225,96,52,${0.86 * fade})`);
      bodyG.addColorStop(0.55, `rgba(255,182,82,${0.92 * fade})`);
      bodyG.addColorStop(1, `rgba(255,244,195,${0.95 * fade})`);
      ctx.fillStyle = bodyG;
      ctx.beginPath();
      ctx.moveTo(-lw * 0.38, -lh * 0.52);
      ctx.quadraticCurveTo(0, -lh * 0.66, lw * 0.38, -lh * 0.52);
      ctx.quadraticCurveTo(lw * 0.58, -lh * 0.05, lw * 0.34, lh * 0.48);
      ctx.lineTo(-lw * 0.34, lh * 0.48);
      ctx.quadraticCurveTo(-lw * 0.58, -lh * 0.05, -lw * 0.38, -lh * 0.52);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = `rgba(255,252,225,${fade})`;
      ctx.beginPath();
      ctx.arc(0, lh * 0.42, 3.2 * depthScale, 0, TAU);
      ctx.fill();

      if (L.text) {
        ctx.font = `${Math.round(14 * Math.max(0.85, depthScale))}px "PingFang SC","Microsoft YaHei",sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.shadowColor = "rgba(255,190,100,0.85)";
        ctx.shadowBlur = 10 * depthScale;
        ctx.fillStyle = `rgba(255,244,218,${fade * 0.94})`;
        ctx.fillText(L.text, 0, lh * 0.62);
      }
      ctx.restore();
    }

    // 6. 飘浮爱心与小星星
    for (let i = fxHearts.length - 1; i >= 0; i--) {
      const h = fxHearts[i];
      h.age += stepDt;
      if (h.age >= h.maxAge) {
        fxHearts.splice(i, 1);
        continue;
      }
      const u = h.age / h.maxAge;
      h.x += (h.vx + Math.sin(animT * 5 + h.phase) * 0.22) * stepDt;
      h.y += h.vy * stepDt;
      h.z += h.vz * stepDt;
      h.vx *= 0.96;
      h.vz *= 0.96;
      const scr = project3D(h.x, h.y, h.z, W, H);
      if (!scr) continue;
      const al = smooth(u / 0.14) * (1 - smooth((u - 0.58) / 0.42));
      const s = h.size * uiScale * (0.75 + 0.35 * Math.sin(u * Math.PI));
      const spr = shapeSprite(h.color, h.kind);
      const half = (s * 64) / SHAPE_BAKE_SIZE;
      ctx.save();
      ctx.globalAlpha = al;
      ctx.drawImage(spr, scr.x - half, scr.y - half, half * 2, half * 2);
      ctx.restore();
    }

    // 6.5 水花与水珠
    for (let i = fxDrops.length - 1; i >= 0; i--) {
      const d = fxDrops[i];
      d.age += stepDt;
      if (d.age >= d.maxAge) {
        fxDrops.splice(i, 1);
        continue;
      }
      d.vy -= 7.5 * stepDt;
      d.x += d.vx * stepDt;
      d.y += d.vy * stepDt;
      d.z += d.vz * stepDt;
      if (d.y < d.floor) {
        fxDrops.splice(i, 1);
        continue;
      }
      const scr = project3D(d.x, d.y, d.z, W, H);
      if (!scr) continue;
      const u = d.age / d.maxAge;
      const rad = d.size * uiScale * (1 - u * 0.35);
      ctx.save();
      // 深色描边加白色水芯：落在浅色水面上或夜色里都看得清
      ctx.fillStyle = `rgba(24,56,78,${(1 - u) * 0.42})`;
      ctx.beginPath();
      ctx.arc(scr.x, scr.y, rad * 1.45, 0, TAU);
      ctx.fill();
      ctx.fillStyle = `rgba(255,255,255,${(1 - u) * 0.95})`;
      ctx.beginPath();
      ctx.arc(scr.x, scr.y - rad * 0.15, rad, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    // 7. 小猫情绪气泡
    for (let i = fxBubbles.length - 1; i >= 0; i--) {
      const b = fxBubbles[i];
      b.age += stepDt;
      if (b.age >= b.maxAge) {
        fxBubbles.splice(i, 1);
        continue;
      }
      const u = b.age / b.maxAge;
      const [cx, cy, cz] = getCatWorldPos(b.catIdx);
      const scr = project3D(cx, cy + 1.02 + u * 0.28, cz, W, H);
      if (!scr) continue;
      const al = smooth(u / 0.12) * (1 - smooth((u - 0.72) / 0.28));
      const fontSize = Math.round(14 * Math.max(0.85, uiScale));
      ctx.save();
      ctx.globalAlpha = al;
      ctx.font = `500 ${fontSize}px "PingFang SC","Microsoft YaHei",sans-serif`;
      const tw = ctx.measureText(b.text).width;
      const padX = 12 * uiScale;
      const padY = 6 * uiScale;
      const bw = tw + padX * 2;
      const bh = fontSize + padY * 2;
      const bx = scr.x - bw / 2;
      const by = scr.y - bh;
      ctx.fillStyle = b.white ? "rgba(38, 28, 22, 0.72)" : "rgba(14, 22, 42, 0.76)";
      ctx.strokeStyle = b.white ? "rgba(255, 214, 152, 0.62)" : "rgba(156, 204, 255, 0.62)";
      ctx.lineWidth = 1.2 * uiScale;
      roundRect(ctx, bx, by, bw, bh, bh * 0.5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = b.white ? "#fff2db" : "#e3f0ff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(b.text, scr.x, by + bh * 0.52);
      ctx.restore();
    }
  }

  return {
    addBubble,
    addHearts,
    addRipple,
    addSplash,
    addDroplets,
    spawnSeasonal,
    spawnMeteor,
    launchLantern,
    hitTestLantern,
    tapLantern,
    draw
  };
}
