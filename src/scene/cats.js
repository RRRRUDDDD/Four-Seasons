import * as THREE from "three";
import { smooth } from "../engine/util.js";
import { canvasTex } from "../engine/gl.js";
var CW = 192;
var CH = 128;
var GROUND = 112;
var FRAMES = { walk: 8, run: 6, sit: 6, crouch: 6, leap: 1, cuddle: 6, dangle: 6, groom: 6, swim: 6, soak: 6, shake: 4, drink: 4 };
var RATE = { walk: 1.7, run: 3.1, sit: 0.45, crouch: 1.3, leap: 1, cuddle: 0.35, dangle: 1.9, groom: 0.55, swim: 2.6, soak: 0.7, shake: 3.4, drink: 3 };
// 屏幕上的行进方向偏离水平超过 from（弧度）时，身体开始朝行进方向倾，到 full 倾到上限 max
var TILT = { from: 0.5, full: 1.25, max: 0.5 };
// 水潭动作的贴图不赶启动：开场那段时间里分帧慢慢烘，真要用到而还没烘时再同步补上
var POND_ACTIONS = { swim: 1, soak: 1, shake: 1, drink: 1 };
var bakeQueue = [];
var bakeScheduled = false;
function scheduleBake() {
  if (bakeScheduled || !bakeQueue.length) return;
  bakeScheduled = true;
  const run = () => {
    bakeScheduled = false;
    const start = performance.now();
    while (bakeQueue.length && performance.now() - start < 6) bakeQueue.shift()();
    scheduleBake();
  };
  if (typeof requestIdleCallback === "function") requestIdleCallback(run, { timeout: 800 });
  else setTimeout(run, 40);
}
export const HEART = { t0: 25.3, t1: 27.1, x: 1.88, z: 3.38, k: 1.8 / 32, stretch: 1.8, widen: 0 };
// 双猫最终依偎点：爱心 z 向几何中心，精灵立姿会把猫身上移，屏幕上看正好落在爱心中间
export const HEART_CENTER = { x: HEART.x, z: 4.0 };
function heartRaw(a) {
  const y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
  const z = HEART.z - y * HEART.k * HEART.stretch;
  const back = Math.min(1, Math.max(0, (HEART.z - z) / 3.6));
  return [16 * Math.sin(a) ** 3 * HEART.k * (1 + HEART.widen * back), z];
}
var HEART_TABLE = (() => {
  const n = 400, pts = [], acc = [0];
  for (let i = 0; i <= n; i++) pts.push(heartRaw(Math.PI * i / n));
  for (let i = 1; i <= n; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, acc, len: acc[n] };
})();
export function heartPoint(u, side) {
  const { pts, acc, len } = HEART_TABLE, target = Math.min(1, Math.max(0, u)) * len;
  let i = acc.findIndex((v) => v >= target);
  if (i <= 0) i = 1;
  const f = (target - acc[i - 1]) / Math.max(1e-6, acc[i] - acc[i - 1]);
  const x = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, z = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f;
  return [HEART.x + x * side, z];
}
var SCRIPT = {
  white: [
    [0, 2.85, "sit", 0.6, 2.5, 0.6, 2.5, { face: 1 }],
    [2.85, 3.35, "leap", 0.6, 2.5, -0.2, 2.8, { h: 0.42 }],
    [3.35, 5, "run", -0.2, 2.8, -1, 2.2],
    [5, 6.6, "run", -1, 2.2, 0.4, 1.95],
    [6.6, 9.25, "sit", 0.4, 1.95, 0.4, 1.95, { face: 1 }],
    [9.25, 9.75, "leap", 0.4, 1.95, 0.4, 1.95, { h: 0.5, face: 1 }],
    [9.75, 12.5, "walk", 0.4, 1.95, 1.6, 2.4],
    [12.5, 14.5, "crouch", 1.6, 2.4, 1.6, 2.4, { face: -1 }],
    [14.5, 15.05, "leap", 1.6, 2.4, 0.8, 2.6, { h: 0.5 }],
    [15.05, 15.8, "sit", 0.8, 2.6, 0.8, 2.6, { face: 1 }],
    [15.8, 18.3, "walk", 0.8, 2.6, 0.3, 2.25],
    [18.3, 21, "walk", 0.3, 2.25, 1.3, 2.3],
    [21, 22.9, "walk", 1.3, 2.3, 1.74, 2.82],
    [22.9, HEART.t0, "sit", 1.74, 2.82, 1.74, 2.82, { face: 1 }],
    [HEART.t0, HEART.t1, "heart", 1.74, 2.82, 0, 0, { side: -1 }],
    [HEART.t1, 99, "cuddle", 0, 0, 0, 0, { side: -1 }]
  ],
  black: [
    [0, 2.55, "crouch", 1.9, 2.3, 1.9, 2.3, { face: -1 }],
    [2.55, 3.05, "leap", 1.9, 2.3, 0.95, 2.45, { h: 0.5 }],
    [3.05, 3.4, "crouch", 0.95, 2.45, 0.95, 2.45, { face: -1 }],
    [3.4, 5.2, "run", 0.95, 2.45, -0.7, 2.35],
    [5.2, 6.8, "run", -0.7, 2.35, 0.95, 2.05],
    [6.8, 9.2, "sit", 0.95, 2.05, 0.95, 2.05, { face: -1 }],
    [9.2, 11.6, "walk", 0.95, 2.05, -0.6, 2.5],
    [11.6, 13, "walk", -0.6, 2.5, 0.55, 2.7],
    [13, 14.85, "sit", 0.55, 2.7, 0.55, 2.7, { face: 1 }],
    [14.85, 15.35, "leap", 0.55, 2.7, 1.35, 2.95, { h: 0.45 }],
    [15.35, 17, "run", 1.35, 2.95, 2.3, 2.25],
    [17, 20.3, "walk", 2.3, 2.25, 2.75, 2.45],
    [20.3, 22.7, "walk", 2.75, 2.45, 2.02, 2.82],
    [22.7, HEART.t0, "sit", 2.02, 2.82, 2.02, 2.82, { face: -1 }],
    [HEART.t0, HEART.t1, "heart", 2.02, 2.82, 0, 0, { side: 1 }],
    [HEART.t1, 99, "cuddle", 0, 0, 0, 0, { side: 1 }]
  ]
};
export function catState(white, t) {
  const list = SCRIPT[white ? "white" : "black"];
  const seg = list.find((s) => t < s[1]) ?? list[list.length - 1];
  const [t0, t1, action, x0, z0, x1, z1, o = {}] = seg;
  const u = Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
  if (action === "heart" || action === "cuddle") {
    const fx = HEART_CENTER.x + o.side * 0.34, fz = HEART_CENTER.z;
    if (action === "heart") {
      const k2 = smooth(u);
      return { action: "walk", u, t0, face: fx >= x0 ? 1 : -1, air: 0, x: x0 + (fx - x0) * k2, z: z0 + (fz - z0) * k2, lean: 0 };
    }
    const near = o.side * -0.09 * smooth((t - t0) / 0.9);
    return { action: "cuddle", u, t0, face: -o.side, air: 0, x: fx + near, z: fz, lean: smooth((t - t0 - 0.3) / 1) };
  }
  const k = action === "leap" ? smooth(u) * 0.3 + u * 0.7 : u;
  const face = o.face ?? (x1 >= x0 ? 1 : -1);
  const air = action === "leap" ? (o.h ?? 0.4) * 4 * u * (1 - u) : 0;
  return { action, u, t0, face, air, x: x0 + (x1 - x0) * k, z: z0 + (z1 - z0) * k };
}
function pose(action, ph) {
  const s = Math.sin(ph), c = Math.cos(ph);
  const leg = (hx, hy, fx, fy, near) => ({ hx, hy, fx, fy, near });
  if (action === "walk") {
    const by = 88 + 1.5 * Math.abs(Math.cos(ph));
    const step = (hx, off, near) => {
      const sw = Math.sin(ph + off), lift = Math.max(0, Math.cos(ph + off)) * 5;
      return leg(hx, by + 6, hx + 8 * sw, GROUND - lift, near);
    };
    return {
      body: [84, by, 30, 16, 0],
      head: [117, 68 + by - 88, 21],
      ear: 0,
      legs: [step(102, Math.PI, false), step(68, 0, false), step(106, 0, true), step(64, Math.PI, true)],
      tail: [58, by - 4, 44, by - 26 + 4 * s, 34 + 3 * s, by - 40, 42 + 5 * s, by - 50]
    };
  }
  if (action === "run") {
    const by = 86 - 5 * Math.abs(s), rot = 0.1 * s;
    const fr = (hx, off, near) => leg(hx, by + 5, hx + 15 * Math.sin(ph + off), GROUND - Math.max(0, Math.cos(ph + off)) * 9, near);
    const bk = (hx, off, near) => leg(hx, by + 5, hx + 15 * Math.sin(ph + Math.PI + off), GROUND - Math.max(0, Math.cos(ph + Math.PI + off)) * 9, near);
    return {
      body: [84, by, 33 + 3 * s, 15, rot],
      head: [120, 66 + 3 * s, 20],
      ear: 0.35,
      legs: [fr(104, 0.5, false), bk(66, 0.5, false), fr(106, 0, true), bk(64, 0, true)],
      tail: [56, by - 3, 40, by - 10, 28, by - 14 - 4 * c, 16, by - 20 - 6 * c]
    };
  }
  if (action === "sit") {
    const tip = 4 * s;
    return {
      body: [84, 90, 19, 24, -0.28],
      haunch: [76, 100, 19],
      head: [94, 58, 22],
      ear: 0,
      legs: [leg(90, 92, 92, GROUND, false), leg(97, 92, 100, GROUND, true)],
      tail: [62, 106, 54, 116, 92, 118, 116, 110 - tip],
      tailLow: true
    };
  }
  if (action === "cuddle") {
    const br = 1.2 * s;
    return {
      body: [84, 90 + br * 0.4, 19, 24, -0.24],
      haunch: [76, 100, 19],
      head: [100, 62 + br * 0.3, 22],
      ear: 0.15,
      legs: [leg(90, 92, 92, GROUND, false), leg(97, 92, 100, GROUND, true)],
      tail: [62, 106, 66, 120, 104, 122, 126, 112],
      tailLow: true,
      closed: true
    };
  }
  if (action === "crouch") {
    const w = 1.6 * Math.sin(ph * 2);
    return {
      body: [82 + w, 99, 31, 12.5, 0.12 + 0.03 * Math.sin(ph * 2)],
      head: [119, 92, 20],
      ear: 0.5,
      legs: [leg(104, 104, 113, GROUND, false), leg(62 + w, 99, 70, GROUND, false), leg(108, 104, 118, GROUND, true), leg(58 + w, 100, 66, GROUND, true)],
      tail: [54 + w, 96, 40, 96, 30, 98 + 8 * s, 18, 92 + 10 * s]
    };
  }
  if (action === "groom") {
    const dip = 1.7 * (0.5 - 0.5 * Math.cos(ph));
    return {
      body: [84, 92, 20, 23, -0.34],
      haunch: [76, 101, 19],
      head: [95 + 2 * dip, 76 + dip, 20],
      ear: 0.2,
      legs: [leg(90, 93, 92, GROUND, false), leg(97, 93, 100, GROUND, true)],
      tail: [62, 106, 54, 116, 92, 118, 116, 110 - 4 * s],
      tailLow: true,
      closed: true
    };
  }
  if (action === "dangle") {
    return {
      body: [88, 79, 22, 25, -0.18 + 0.04 * s],
      head: [106, 50 + 1.2 * c, 21],
      ear: 0.35,
      legs: [
        leg(98, 77, 114 + 5 * s, 98 + 4 * c, false),
        leg(78, 96, 70 + 6 * c, 114 + 3 * s, false),
        leg(102, 79, 118 - 5 * s, 100 - 4 * c, true),
        leg(86, 97, 84 - 6 * c, 115 - 3 * s, true)
      ],
      tail: [70, 90, 52, 98 + 5 * s, 40, 109 + 4 * c, 32 + 6 * s, 115 - 3 * c]
    };
  }
  // 划水：水线就是贴图原点所在的 y=112，水面以下是实心不透明的，会被深度测试挡掉，
  // 所以只画露在水面上的头、背脊和交替拍水的前爪
  if (action === "swim") {
    const paddle = Math.sin(ph);
    return {
      body: [86, 108, 30, 9, 0.04 * paddle],
      head: [120, 86 + 1.5 * paddle, 21],
      ear: 0.15,
      neck: [104, 101, 114, 90, 15],
      legs: [leg(104, 106, 126 + 6 * paddle, 101 - 5 * Math.max(0, paddle), true), leg(96, 107, 112 - 6 * paddle, 104 - 5 * Math.max(0, -paddle), true)],
      tail: [58, 109, 50, 111, 44, 110, 34 + 2 * s, 109]
    };
  }
  // 泡温泉：只露出个脑袋，眯着眼享受
  if (action === "soak") {
    const bob = Math.sin(ph);
    return {
      body: [84, 112, 26, 6, 0],
      head: [110, 88 + 2 * bob, 22],
      ear: 0.05,
      neck: [98, 102, 106, 92, 14],
      legs: [leg(98, 108, 124 + 3 * bob, 106, true)],
      tail: [56, 112, 48, 113, 42, 112, 36, 111],
      closed: true
    };
  }
  // 甩水：站定后脑袋左右甩、耳朵向后压
  if (action === "shake") {
    const sw = Math.sin(ph);
    return {
      body: [86 + 1.5 * sw, 94, 31, 13, 0.06 * sw],
      head: [124 + 7 * sw, 84 + Math.abs(sw) * 2, 20],
      ear: 0.8,
      legs: [leg(104, 100, 110, GROUND, false), leg(64, 100, 60, GROUND, false), leg(108, 100, 114, GROUND, true), leg(68, 101, 64, GROUND, true)],
      tail: [54, 98, 42, 92, 30, 104 + 6 * sw, 20, 96 + 8 * sw],
      closed: true
    };
  }
  // 喝水：站在潭沿上把头探到水面上，舌头一伸一缩
  if (action === "drink") {
    const lap = Math.sin(ph);
    return {
      body: [82, 92, 31, 12.5, 0.14],
      head: [128, 105 + 1.5 * lap, 19],
      ear: 0.5,
      legs: [leg(104, 102, 112, GROUND, false), leg(62, 99, 70, GROUND, false), leg(108, 102, 116, GROUND, true), leg(58, 100, 66, GROUND, true)],
      tail: [54, 96, 40, 96, 30, 98 + 8 * s, 18, 92 + 10 * s],
      tongue: lap > 0.2
    };
  }
  return {
    body: [90, 80, 37, 14, 0],
    head: [127, 68, 20],
    ear: 0.6,
    legs: [leg(110, 85, 138, 90, false), leg(68, 85, 42, 96, false), leg(112, 86, 142, 84, true), leg(64, 86, 34, 100, true)],
    tail: [54, 76, 40, 70, 28, 66, 14, 60]
  };
}
function paintCat(ctx, P, white) {
  const fur = white ? "#f4ead8" : "#0f1322", shade = white ? "#d3c3aa" : "#232a3e";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const drawLeg = (l) => {
    ctx.beginPath();
    ctx.moveTo(l.hx, l.hy);
    ctx.quadraticCurveTo((l.hx + l.fx) / 2 + 2, (l.hy + l.fy) / 2, l.fx, l.fy - 3);
    ctx.strokeStyle = l.near ? fur : shade;
    ctx.lineWidth = 8.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(l.fx + 1.5, l.fy - 3, 5, 3.4, 0, 0, Math.PI * 2);
    ctx.fillStyle = l.near ? fur : shade;
    ctx.fill();
  };
  const drawTail = () => {
    const [a, b, c1, c2, d1, d2, e, f] = P.tail;
    ctx.beginPath();
    ctx.moveTo(a, b);
    ctx.bezierCurveTo(c1, c2, d1, d2, e, f);
    ctx.strokeStyle = fur;
    ctx.lineWidth = 8;
    ctx.stroke();
  };
  for (const l of P.legs) if (!l.near) drawLeg(l);
  if (!P.tailLow) drawTail();
  ctx.fillStyle = fur;
  const [bx, by, rx, ry, rot] = P.body;
  ctx.beginPath();
  ctx.ellipse(bx, by, rx, ry, rot, 0, Math.PI * 2);
  ctx.fill();
  if (P.haunch) {
    ctx.beginPath();
    ctx.arc(...P.haunch, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const l of P.legs) if (l.near) drawLeg(l);
  if (P.tailLow) drawTail();
  const [hx, hy, hr] = P.head, back = P.ear;
  ctx.fillStyle = fur;
  if (P.neck) {
    // 探头喝水、露头游泳时身子在水面下，脖子要把露出来的头和背脊连上
    const [n1, n2, n3, n4, nw] = P.neck;
    ctx.strokeStyle = fur;
    ctx.lineWidth = nw;
    ctx.beginPath();
    ctx.moveTo(n1, n2);
    ctx.lineTo(n3, n4);
    ctx.stroke();
  }
  for (const [ex, lean] of [[-0.55, -0.25 - back * 0.4], [0.42, 0.18 - back * 0.3]]) {
    const x = hx + ex * hr, y = hy - hr * 0.62;
    ctx.beginPath();
    ctx.moveTo(x - hr * 0.36, y + 4);
    ctx.quadraticCurveTo(x + lean * hr * 0.6, y - hr * 0.95, x + lean * hr * 0.9 + 2, y - hr * 0.78);
    ctx.quadraticCurveTo(x + hr * 0.28, y - hr * 0.3, x + hr * 0.4, y + 4);
    ctx.fill();
    if (white) {
      ctx.fillStyle = "#e8b8ae";
      ctx.beginPath();
      ctx.ellipse(x + lean * 4, y - hr * 0.3, hr * 0.12, hr * 0.25, lean, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = fur;
    }
  }
  ctx.beginPath();
  ctx.ellipse(hx, hy, hr * 1.08, hr * 0.94, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(hx + hr * 0.52, hy + hr * 0.38, hr * 0.52, hr * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
  if (P.tongue) {
    ctx.fillStyle = "#f29aa6";
    ctx.beginPath();
    ctx.ellipse(hx + hr * 1.0, hy + hr * 0.5, hr * 0.15, hr * 0.2, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = fur;
  }
  if (P.closed) {
    ctx.strokeStyle = white ? "#4b463c" : "#e7d46a";
    ctx.lineWidth = 2.2;
    for (const ex of [0.28, 0.74]) {
      ctx.beginPath();
      ctx.arc(hx + ex * hr, hy + hr * 0.06, hr * 0.14, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    }
    ctx.fillStyle = white ? "#e8a59a" : "#8a6c86";
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.ellipse(hx + hr * 0.55, hy + hr * 0.34, hr * 0.16, hr * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = white ? "#d99a8e" : "#3a3f56";
    ctx.beginPath();
    ctx.ellipse(hx + hr * 0.98, hy + hr * 0.26, 2.2, 1.6, 0, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.fillStyle = white ? "#4b463c" : "#e7d46a";
  for (const ex of [0.28, 0.74]) {
    ctx.beginPath();
    ctx.ellipse(hx + ex * hr, hy - hr * 0.02, hr * (ex > 0.5 ? 0.14 : 0.11), hr * 0.19, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (!white) {
    ctx.fillStyle = "#14150c";
    for (const ex of [0.28, 0.74]) {
      ctx.beginPath();
      ctx.ellipse(hx + ex * hr + 1, hy, hr * 0.05, hr * 0.14, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = white ? "#d99a8e" : "#3a3f56";
  ctx.beginPath();
  ctx.ellipse(hx + hr * 0.98, hy + hr * 0.26, 2.2, 1.6, 0, 0, Math.PI * 2);
  ctx.fill();
}
// 每一列最下面的不透明像素在第几行：精灵绕底边中点旋转时，据此算出要抬多高爪子才不会沉到地面以下
function lowestRows(o) {
  const d = o.getImageData(0, 0, CW, CH).data;
  const rows = new Int16Array(CW).fill(-1);
  for (let x = 0; x < CW; x++)
    for (let y = CH - 1; y >= 0; y--)
      if (d[(y * CW + x) * 4 + 3] > 26) {
        rows[x] = y;
        break;
      }
  return rows;
}
function frameTex(action, ph, white, sink) {
  const off = document.createElement("canvas");
  off.width = CW;
  off.height = CH;
  const o = off.getContext("2d");
  paintCat(o, pose(action, ph), white);
  if (sink) sink[action][Math.round((ph / (Math.PI * 2)) * FRAMES[action]) % FRAMES[action]] = lowestRows(o);
  return canvasTex(CW, CH, (ctx) => {
    const rim = white ? "rgba(196,150,96,.95)" : "rgba(150,195,255,1)";
    const halo = white ? "rgba(255,196,120,.85)" : "rgba(90,140,255,.75)";
    ctx.shadowColor = halo;
    ctx.shadowBlur = 10;
    ctx.drawImage(off, 0, 0);
    ctx.shadowColor = rim;
    ctx.shadowBlur = 2.5;
    ctx.drawImage(off, 0, 0);
    ctx.shadowBlur = 0;
    ctx.drawImage(off, 0, 0);
  });
}
var shadowTexture;
function getShadowTexture() {
  return shadowTexture ??= canvasTex(64, 64, (ctx, size) => {
    const g2 = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g2.addColorStop(0, "rgba(0,0,0,.62)");
    g2.addColorStop(0.55, "rgba(0,0,0,.28)");
    g2.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, size, size);
  });
}
export function clampToDial(x, z, minR = 1.44, maxStep = Infinity) {
  const r = Math.hypot(x, z);
  const maxR = 5.62;
  if (r < 1e-4) return [0, minR];
  if (r < minR) {
    // 已经在禁入圈里（比如刚从潭沿下来）：每帧最多往外走 maxStep，而不是一步弹到圈上
    const k = Math.min(minR, r + maxStep) / r;
    return [x * k, z * k];
  }
  if (r > maxR) return [x / r * maxR, z / r * maxR];
  return [x, z];
}
function stepOnDial(x, z, tx, tz, maxStep) {
  const dx = tx - x, dz = tz - z;
  const dist = Math.hypot(dx, dz);
  if (dist < 1e-4) return [x, z];
  const mv = Math.min(dist, maxStep);
  let [nx, nz] = clampToDial(x + dx / dist * mv, z + dz / dist * mv, 1.44, mv);
  if (Math.hypot(nx - x, nz - z) < mv * 0.35 && dist > 0.2) {
    const r = Math.hypot(x, z) || 1;
    const dir = x * dz - z * dx >= 0 ? 1 : -1;
    [nx, nz] = clampToDial(x + (-z / r) * dir * mv, z + (x / r) * dir * mv, 1.44, mv);
  }
  return [nx, nz];
}
export function makeCat(scene, white, surfaceHeight) {
  const tex = {}, low = {};
  for (const [action, n] of Object.entries(FRAMES)) {
    low[action] = new Array(n);
    if (!POND_ACTIONS[action]) {
      tex[action] = Array.from({ length: n }, (_, i) => frameTex(action, i / n * Math.PI * 2, white, low));
      continue;
    }
    tex[action] = new Array(n);
    for (let i = 0; i < n; i++) {
      bakeQueue.push(() => {
        tex[action][i] ??= frameTex(action, i / n * Math.PI * 2, white, low);
      });
    }
  }
  scheduleBake();
  function frameOf(action, idx) {
    const list = tex[action];
    const map = list[idx % list.length];
    if (map) return map;
    // 还没轮到闲时烘焙就要用：现在同步补齐这一组
    const n = FRAMES[action];
    for (let i = 0; i < n; i++) list[i] ??= frameTex(action, i / n * Math.PI * 2, white, low);
    return list[idx % n];
  }
  const material2 = new THREE.SpriteMaterial({ map: tex.sit[0], alphaTest: 0.1, transparent: true, depthWrite: false });
  // 单朝向纹理 + UV 水平翻转，避免为每个动作再烘一份镜像贴图
  function setFacingMap(face) {
    const flip = face < 0;
    material2.map.repeat.x = flip ? -1 : 1;
    material2.map.offset.x = flip ? 1 : 0;
  }
  const cat = new THREE.Sprite(material2);
  const W = 1.55, H = W * CH / CW;
  cat.scale.set(W, H, 1);
  cat.center.set(0.5, (CH - GROUND) / CH);
  cat.renderOrder = 3;
  const shadowMat = new THREE.MeshBasicMaterial({ map: getShadowTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.44), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  scene.add(shadow, cat);
  const seed = white ? 0 : 0.37;
  const init = catState(white, 0);
  const st = {
    x: init.x, z: init.z, face: init.face, action: init.action, air: 0, lean: 0,
    mode: "roam", timer: 0, blend: 1, phase: 0,
    petCombo: 0, lastPetAt: -10, lastCuriousAt: -10, lastPairAt: -10,
    leapFrom: [init.x, init.z], leapTo: [init.x, init.z], leapT: 0, leapDur: 0.5, leapH: 0.48,
    roamGoal: [init.x, init.z], roamPhase: "sit", roamTimer: 1.5 + (white ? 0 : 1.2),
    summonGoal: [init.x, init.z],
    dragTarget: [init.x, init.z],
    groomRole: "rest", tagC: [0, 0], tagR: 1, tagAng: 0, tagDir: 1, tagSpd: 2.4,
    vx: 0, vz: 0, vAir: 0, swing: 0, swingV: 0, pickupBoost: 0, landSquash: 0,
    pond: null, soaking: false, visitKind: "", visitGoal: [init.x, init.z], visitHold: 0, visitTick: 0, lastPondVisitAt: -60,
    tilt: 0
  };
  let lastAnimT = 0;
  let introPose = null;
  const _pos = [0, 0, 0];
  // 镜头可以环绕，猫的“朝左 / 朝右”得按屏幕上的左右算：记下镜头右方向在世界 xz 平面上的向量和俯角正弦
  let camRx = 1, camRz = 0, camTilt = 0.44;
  const screenX = (dx, dz) => dx * camRx + dz * camRz;
  const faceX = (dx, dz = 0) => (screenX(dx, dz) >= 0 ? 1 : -1);
  // 精灵绕底边中点转过 rot 后，最低的不透明像素比不转时又低了多少（世界单位）
  function sunkBy(rows, rot, face, sx, sy) {
    const s = Math.sin(rot), c = Math.cos(rot);
    let now = Infinity, flat = Infinity;
    for (let x = 0; x < CW; x += 2) {
      if (rows[x] < 0) continue;
      const py = (GROUND - rows[x] - 1) * sy;
      const y = face * (x + 0.5 - CW / 2) * sx * s + py * c;
      if (y < now) now = y;
      if (py < flat) flat = py;
    }
    return now < flat ? (flat - now) * (W / CW) : 0;
  }
  const held = () => st.mode === "drag" || st.mode === "drop";
  // 真的泡在水里：落水、划水、爬上岸，这几步谁都不能打断
  const inWater = () => st.mode === "pond_fall" || st.mode === "pond_swim" || st.mode === "pond_climb";
  const pondBusy = () => inWater() || st.mode === "pond_shake";
  function startLeap(tx, tz, h = 0.48, dur = 0.48) {
    const [cx, cz] = clampToDial(tx, tz);
    st.mode = "pounce";
    st.leapFrom = [st.x, st.z];
    st.leapTo = [cx, cz];
    st.leapT = 0;
    st.leapDur = dur;
    st.leapH = h;
    st.face = faceX(cx - st.x, cz - st.z);
    st.blend = 1;
  }
  // 水潭边的自发行为：走到潭沿上喝水 / 看鱼 / 取暖（可以被呼唤、逗猫打断）
  function startVisit(kind, tx, tz) {
    if (held() || pondBusy()) return false;
    st.visitKind = kind;
    st.visitGoal[0] = tx;
    st.visitGoal[1] = tz;
    st.visitHold = 0;
    st.mode = "pond_visit";
    // 时限按路程给，还要留出绕开潭沿水面多走的余量
    st.timer = 3.5 + Math.hypot(tx - st.x, tz - st.z) / 1.2;
    st.face = faceX(tx - st.x, tz - st.z);
    st.blend = 1;
    st.lastPondVisitAt = lastAnimT;
    return true;
  }
  return {
    white,
    pet(nowAnim) {
      // 泡在水里时被点：不打断游泳，交给场景去扑腾水花
      if (inWater()) {
        return { x: cat.position.x, y: cat.position.y + 0.3, z: cat.position.z, wet: true, ecstatic: false, combo: 0 };
      }
      st.petCombo = nowAnim - st.lastPetAt < 2.6 ? st.petCombo + 1 : 1;
      const combo = st.petCombo;
      st.lastPetAt = nowAnim;
      st.blend = 1;
      if (st.petCombo >= 3) {
        st.petCombo = 0;
        const hopX = st.x + st.face * 0.28;
        startLeap(hopX, st.z, 0.62, 0.52);
        return { x: cat.position.x, y: cat.position.y + 0.65, z: cat.position.z, ecstatic: true, combo };
      }
      st.mode = "pet";
      st.timer = 1.9;
      st.action = "cuddle";
      st.lean = 0.75;
      return { x: cat.position.x, y: cat.position.y + 0.65, z: cat.position.z, ecstatic: false, combo };
    },
    nuzzleWith(otherX, dur = 2.9) {
      if (held() || pondBusy()) return;
      st.mode = "pair_nuzzle";
      st.timer = dur;
      st.face = faceX(otherX - st.x);
      st.action = "cuddle";
      st.blend = 1;
      st.lastPairAt = lastAnimT;
    },
    napWith(otherX, dur = 5.5) {
      if (held() || pondBusy()) return;
      st.mode = "pair_nap";
      st.timer = dur;
      st.face = faceX(otherX - st.x);
      st.action = "cuddle";
      st.blend = 1;
      st.lastPairAt = lastAnimT;
    },
    groomWith(otherX, role = "lick", dur = 3.8) {
      if (held() || pondBusy()) return;
      st.mode = "pair_groom";
      st.timer = dur;
      st.groomRole = role;
      st.face = faceX(otherX - st.x);
      st.action = role === "lick" ? "groom" : "sit";
      st.blend = 1;
      st.lastPairAt = lastAnimT;
    },
    tagAround(cx, cz, radius = 1.2, dir = 1, dur = 4.2) {
      if (held() || pondBusy()) return;
      st.mode = "pair_tag";
      st.timer = dur;
      st.tagC = [cx, cz];
      st.tagR = radius;
      st.tagAng = Math.atan2(st.z - cz, st.x - cx);
      st.tagDir = dir;
      st.tagSpd = 2.35 + Math.random() * 0.35;
      st.blend = 1;
      st.lastPairAt = lastAnimT;
    },
    followWith(dur = 5) {
      if (held() || pondBusy()) return;
      st.mode = "follow";
      st.timer = dur;
      st.blend = 1;
      st.lastPairAt = lastAnimT;
    },
    summonTo(tx, tz) {
      if (held() || pondBusy()) return;
      const [cx, cz] = clampToDial(tx, tz);
      st.summonGoal = [cx, cz];
      st.mode = "summon";
      st.timer = 4.2;
      st.face = faceX(cx - st.x, cz - st.z);
      st.blend = 1;
    },
    startDrag(tx, tz) {
      // 拖拽目标允许越过潭沿：猫可以一直拎到水面上方再松手
      const [cx, cz] = clampToDial(tx, tz, 0.2);
      st.mode = "drag";
      st.blend = 1;
      st.dragTarget = [cx, cz];
      st.vx = 0;
      st.vz = 0;
      st.vAir = 0;
      st.swing = 0;
      st.swingV = 0;
      st.pickupBoost = 1;
      st.landSquash = 0;
      st.action = "dangle";
    },
    moveDrag(tx, tz) {
      if (st.mode !== "drag") return;
      const [cx, cz] = clampToDial(tx, tz, 0.2);
      st.dragTarget = [cx, cz];
    },
    endDrag() {
      if (st.mode !== "drag") return false;
      st.mode = "drop";
      const spd = Math.hypot(st.vx, st.vz);
      const maxThrow = 4.2;
      if (spd > maxThrow) {
        const s = maxThrow / spd;
        st.vx *= s;
        st.vz *= s;
      }
      st.vx *= 0.52;
      st.vz *= 0.52;
      st.vAir = Math.min(0.85, Math.hypot(st.vx, st.vz) * 0.18);
      return true;
    },
    isDragged() {
      return st.mode === "drag";
    },
    reactWind() {
      if (held() || pondBusy() || st.mode === "pet" || st.mode === "pair_nuzzle" || st.mode === "pair_nap" || st.mode === "pair_groom" || st.mode === "pair_tag" || st.mode === "follow" || st.mode === "pounce") return;
      if (Math.random() < 0.55) {
        const hopX = st.x + (Math.random() - 0.5) * 0.45;
        const hopZ = st.z + (Math.random() - 0.5) * 0.35;
        startLeap(hopX, hopZ, 0.34, 0.42);
      } else {
        st.roamPhase = "crouch";
        st.roamTimer = 1.4;
      }
    },
    noticeLure(tx, tz) {
      if (held() || pondBusy()) return;
      if (st.mode === "pet" && st.timer > 0.8) return;
      st.mode = "stalk";
      st.timer = 0.22 + (white ? 0 : 0.12);
      st.face = faceX(tx - st.x, tz - st.z);
      st.blend = 1;
    },
    resetScript(t) {
      const s = catState(white, t);
      st.x = s.x; st.z = s.z; st.face = faceX(s.face); st.action = s.action; st.air = s.air; st.lean = s.lean || 0;
      st.mode = "roam"; st.timer = 0; st.blend = 1;
      st.vx = 0; st.vz = 0; st.vAir = 0; st.swing = 0; st.swingV = 0; st.pickupBoost = 0; st.landSquash = 0;
      st.soaking = false; st.visitHold = 0; st.pond = null; st.tilt = 0;
    },
    softBlend() {
      st.blend = 1;
    },
    setIntroPose(pose) {
      introPose = pose;
    },
    endIntro() {
      introPose = null;
      cat.visible = true;
      material2.opacity = 1;
      material2.alphaTest = 0.1;
      shadow.visible = true;
      st.mode = "roam";
      st.roamPhase = "sit";
      st.roamTimer = 1.6 + (white ? 0 : 0.9);
      st.air = 0;
      st.lean = 0;
      st.tilt = 0;
      st.vx = 0; st.vz = 0; st.vAir = 0; st.swing = 0; st.swingV = 0; st.pickupBoost = 0; st.landSquash = 0;
    },
    getWorldPos() {
      _pos[0] = cat.position.x;
      _pos[1] = cat.position.y;
      _pos[2] = cat.position.z;
      return _pos;
    },
    isAirborne() {
      return st.air > 0.04;
    },
    getMode() {
      return st.mode;
    },
    isInPond: inWater,
    isPondBusy: pondBusy,
    visitPond: startVisit,
    // 松手时悬在水潭上方：落进水里，扑通一声后自己划水、再爬上岸（半径由场景判断）
    dropInWater() {
      if (st.mode !== "drag") return false;
      st.mode = "pond_fall";
      st.vx *= 0.25;
      st.vz *= 0.25;
      st.vAir = 0;
      st.swingV = 0;
      st.soaking = false;
      // 之后绕着落点内侧慢慢打转，整圈都留在水里
      const r = Math.hypot(st.x, st.z) || 1;
      const k = Math.min(1, 0.42 / r);
      if (!st.pond) st.pond = { cx: 0, cz: 0, ang: 0, dir: 1, tick: 0 };
      st.pond.cx = st.x * k;
      st.pond.cz = st.z * k;
      st.pond.ang = Math.atan2(st.z - st.pond.cz, st.x - st.pond.cx);
      st.pond.dir = white ? 1 : -1;
      st.pond.tick = 0;
      return true;
    },
    // 同伴落水时跑到潭边围观（只在闲逛时才会过来）
    peekPond(tx, tz) {
      if (st.mode !== "roam") return false;
      if (!startVisit("watch", tx, tz)) return false;
      st.mode = "pond_peek";
      return true;
    },
    // 被同伴甩了一身水：往后跳开
    splashAway(fromX, fromZ) {
      if (held() || pondBusy() || st.mode === "pet") return false;
      const ang = Math.atan2(st.z - fromZ, st.x - fromX) + (Math.random() - 0.5) * 0.7;
      startLeap(st.x + Math.cos(ang) * 0.62, st.z + Math.sin(ang) * 0.62, 0.42, 0.46);
      return true;
    },
    update(t, dt = 0.016, animT = t, env = null) {
      lastAnimT = animT;
      const stepDt = Math.min(0.08, Math.max(0.001, dt));
      if (introPose) {
        const p = introPose;
        st.x = p.x;
        st.z = p.z;
        st.face = p.face ?? 1;
        st.action = p.action ?? "sit";
        st.air = p.air ?? 0;
        st.lean = p.lean ?? 0;
        const opacity = p.opacity ?? 1;
        const visible = p.visible !== false && opacity > 0.005;
        const shadowOp = p.shadowOpacity ?? opacity;
        const introAct = tex[st.action] ? st.action : "sit";
        const introFrames = FRAMES[introAct];
        st.phase += stepDt * (RATE[introAct] || 1);
        const introFrame = Math.floor((st.phase + seed) * introFrames) % introFrames;
        material2.map = frameOf(introAct, Math.max(0, introFrame));
        setFacingMap(st.face);
        material2.rotation = p.rot ?? (st.action === "cuddle" ? -st.face * 0.12 * st.lean : 0);
        material2.opacity = opacity;
        material2.alphaTest = opacity < 0.98 ? 0.02 : 0.1;
        cat.visible = visible;
        const sx = p.squashX ?? 1;
        const sy = p.squashY ?? 1;
        cat.scale.set(W * sx, H * sy, 1);
        const ground = p.flatGround ? 0 : surfaceHeight(st.x, st.z, t);
        cat.position.set(st.x, ground + 0.03 + st.air, st.z);
        const k = (1 - Math.min(1, st.air / 0.6) * 0.55) * shadowOp;
        shadow.visible = visible && k > 0.005;
        shadow.scale.set(1 - Math.min(1, st.air / 0.6) * 0.55, 1 - Math.min(1, st.air / 0.6) * 0.55, 1);
        shadowMat.opacity = k;
        shadow.position.set(st.x, ground + 0.02, st.z);
        return visible && opacity > 0.25 ? [st.x, st.z] : [99, 99];
      }
      cat.visible = true;
      material2.opacity = 1;
      material2.alphaTest = 0.1;
      shadow.visible = true;
      const script = catState(white, t);
      const target = env && (env.wand || env.lure);
      const locked = !!(env && env.locked);
      const thawing = !!(env && env.thaw > 0.15);
      const heartFinale = !thawing && t >= HEART.t0;
      const idleMode = locked ? (heartFinale ? "heart_cuddle" : "roam") : "script";
      const finaleNear = !locked && t >= HEART.t0 - 0.6 && !target;
      let rot = 0;
      let squashX = 1, squashY = 1;
      const cam = env && env.cam;
      if (cam) {
        camRx = cam[0];
        camRz = cam[1];
        camTilt = cam[2];
      }
      const wasX = st.x, wasZ = st.z, wasFace = st.face;

      if (finaleNear && (st.mode === "roam" || st.mode === "celebrate")) {
        st.mode = "script";
      }
      if (heartFinale && (st.mode === "pair_nuzzle" || st.mode === "pair_nap" || st.mode === "pair_groom" || st.mode === "pair_tag" || st.mode === "follow")) {
        st.mode = "roam";
        st.lean = 0;
        st.air = 0;
      }
      if (locked && heartFinale && !target && st.mode === "roam") {
        st.mode = "heart_cuddle";
      }

      cat.renderOrder = st.mode === "drag" || st.mode === "drop" ? 5 : 3;

      if (st.mode === "drag") {
        const [tx, tz] = st.dragTarget;
        const follow = 1 - Math.exp(-stepDt * 18);
        const prevX = st.x, prevZ = st.z;
        const [nx, nz] = clampToDial(st.x + (tx - st.x) * follow, st.z + (tz - st.z) * follow, 0.2);
        st.x = nx;
        st.z = nz;
        const instVx = (st.x - prevX) / stepDt;
        const instVz = (st.z - prevZ) / stepDt;
        const velLerp = Math.min(1, stepDt * 14);
        st.vx += (instVx - st.vx) * velLerp;
        st.vz += (instVz - st.vz) * velLerp;
        if (Math.hypot(st.vx, st.vz) > 0.35) st.face = faceX(st.vx, st.vz);
        else if (Math.hypot(tx - st.x, tz - st.z) > 0.18) st.face = faceX(tx - st.x, tz - st.z);
        const targetAir = 0.78 + Math.sin(animT * 5.2 + seed * 6) * 0.045;
        st.air += (targetAir - st.air) * Math.min(1, stepDt * 14);
        const targetSwing = Math.max(-0.42, Math.min(0.42, -st.vx * 0.085));
        st.swingV += (targetSwing - st.swing) * 34 * stepDt;
        st.swingV *= Math.exp(-stepDt * 7.5);
        st.swing = Math.max(-0.52, Math.min(0.52, st.swing + st.swingV * stepDt));
        st.pickupBoost = Math.max(0, st.pickupBoost - stepDt * 3.8);
        squashX = 1 - st.pickupBoost * 0.09;
        squashY = 1 + st.pickupBoost * 0.12;
        st.action = "dangle";
        rot = st.swing;
      } else if (st.mode === "drop") {
        const nextX = st.x + st.vx * stepDt;
        const nextZ = st.z + st.vz * stepDt;
        const [cx, cz] = clampToDial(nextX, nextZ);
        if (Math.hypot(cx - nextX, cz - nextZ) > 0.001) {
          st.vx *= -0.35;
          st.vz *= -0.35;
        }
        st.x = cx;
        st.z = cz;
        const dampAir = Math.exp(-stepDt * 1.8);
        st.vx *= dampAir;
        st.vz *= dampAir;
        st.vAir -= 9.8 * stepDt;
        st.air += st.vAir * stepDt;
        st.swing *= Math.exp(-stepDt * 9);
        st.action = "dangle";
        rot = st.swing;
        if (st.air <= 0) {
          st.air = 0;
          st.vx = 0;
          st.vz = 0;
          st.vAir = 0;
          st.swing = 0;
          st.swingV = 0;
          st.landSquash = 1;
          if (locked && !heartFinale) {
            st.mode = "roam";
            st.roamPhase = "sit";
            st.roamTimer = 2.6 + Math.random() * 1.8;
            st.action = "sit";
            st.lean = 0;
          } else {
            st.mode = "celebrate";
            st.timer = 0.85;
            st.action = "sit";
          }
          if (env && env.onDragLand) env.onDragLand(white, st.x, st.z);
        }
      } else if (st.mode === "pond_fall") {
        // 松手后从半空落进水潭，入水那一刻溅起水花
        st.x += st.vx * stepDt;
        st.z += st.vz * stepDt;
        st.vAir -= 9.8 * stepDt;
        st.air += st.vAir * stepDt;
        st.swing *= Math.exp(-stepDt * 6);
        st.action = "dangle";
        rot = st.swing;
        if (st.air <= 0) {
          st.air = 0;
          st.vx = 0;
          st.vz = 0;
          st.vAir = 0;
          st.swing = 0;
          st.mode = "pond_swim";
          // 落进去的已经是温泉：改成泡汤，多待一会儿
          const hot = env && env.pondHeat ? env.pondHeat(st.x, st.z) : 0;
          st.soaking = hot > 0.5;
          st.timer = st.soaking ? 8 + Math.random() * 3 : 2.4 + Math.random() * 1.6;
          st.pond.tick = 0;
          if (env && env.onPondSplash) env.onPondSplash(white, st.x, st.z, st.soaking);
        }
      } else if (st.mode === "pond_swim") {
        st.timer -= stepDt;
        const pd = st.pond;
        pd.ang += pd.dir * stepDt * 0.55;
        // 划着划着冬季前沿扫过来，水变热了：就地改泡温泉
        const hot = env && env.pondHeat ? env.pondHeat(st.x, st.z) : 0;
        if (!st.soaking && hot > 0.5) {
          st.soaking = true;
          st.timer = Math.max(st.timer, 7 + Math.random() * 3);
          if (env && env.onPondSoak) env.onPondSoak(white, st.x, st.z);
        }
        const rad = 0.16 + 0.1 * Math.sin(animT * 0.8 + seed * 9);
        const follow = Math.min(1, stepDt * (st.soaking ? 1.6 : 2.6));
        st.face = faceX(-Math.sin(pd.ang) * pd.dir, Math.cos(pd.ang) * pd.dir);
        st.x += (pd.cx + Math.cos(pd.ang) * rad - st.x) * follow;
        st.z += (pd.cz + Math.sin(pd.ang) * rad - st.z) * follow;
        st.action = st.soaking ? "soak" : "swim";
        st.air = Math.sin(animT * (st.soaking ? 2.2 : 4.6) + seed * 5) * 0.012;
        rot = Math.sin(animT * 2.3 + seed * 4) * 0.05;
        pd.tick -= stepDt;
        if (pd.tick <= 0) {
          pd.tick = st.soaking ? 1.1 : 0.5;
          if (env && env.onPondPaddle) env.onPondPaddle(white, st.x, st.z, st.soaking);
        }
        if (st.timer <= 0) {
          // 爬上岸：有同伴在潭边围观就朝它那边上去，否则顺着离自己最近的潭沿
          const ex = env && env.pondExit;
          const ox = ex ? ex[0] : st.x;
          const oz = ex ? ex[1] : st.z;
          const rr = Math.hypot(ox, oz) || 1;
          st.mode = "pond_climb";
          st.leapFrom = [st.x, st.z];
          st.leapTo = [(ox / rr) * 1.56, (oz / rr) * 1.56];
          st.leapT = 0;
          st.leapDur = st.soaking ? 0.95 : 0.78;
          st.leapH = 0.36;
          st.face = faceX(ox, oz);
          st.air = 0;
          if (env && env.onPondClimb) env.onPondClimb(white, st.soaking);
        }
      } else if (st.mode === "pond_climb") {
        st.leapT += stepDt / st.leapDur;
        const u = Math.min(1, st.leapT);
        // 前三成：前爪搭上潭沿、身子渐渐拔高（划水的姿势朝上抬）；之后一跃蹿上岸
        const v = Math.max(0, (u - 0.3) / 0.7);
        const hoist = u < 0.3 ? smooth(u / 0.3) : 1;
        const k = smooth(v);
        st.x = st.leapFrom[0] + (st.leapTo[0] - st.leapFrom[0]) * k;
        st.z = st.leapFrom[1] + (st.leapTo[1] - st.leapFrom[1]) * k;
        st.air = (0.16 * hoist + st.leapH * 4 * v) * (1 - v);
        st.action = u < 0.3 ? "swim" : "leap";
        rot = u < 0.3 ? st.face * 0.45 * hoist : st.face * (0.45 - 0.9 * v);
        if (u >= 1) {
          st.air = 0;
          st.mode = "pond_shake";
          st.timer = 1.15;
          if (env && env.onPondOut) env.onPondOut(white, st.x, st.z, st.soaking);
          st.soaking = false;
        }
      } else if (st.mode === "pond_shake") {
        // 上岸后原地甩干，水珠四溅
        st.timer -= stepDt;
        st.action = "shake";
        st.air = 0;
        const wob = Math.sin(animT * 36);
        rot = wob * 0.07;
        squashX = 1 + Math.abs(wob) * 0.05;
        squashY = 1 - Math.abs(wob) * 0.045;
        if (st.timer <= 0) st.mode = idleMode;
      } else if (st.mode === "pet") {
        st.timer -= stepDt;
        st.action = "cuddle";
        const bounce = Math.abs(Math.sin(st.timer * 7.5)) * Math.min(1, st.timer * 1.4);
        st.air = bounce * 0.12;
        st.lean = 0.85 * Math.min(1, st.timer * 1.6);
        squashX = 1 + bounce * 0.06;
        squashY = 1 - bounce * 0.04;
        rot = -st.face * 0.11 * st.lean + Math.sin(animT * 26) * 0.025 * Math.min(1, st.timer);
        if (st.timer <= 0) st.mode = idleMode;
      } else if (st.mode === "pair_nuzzle") {
        st.timer -= stepDt;
        st.action = "cuddle";
        st.air = 0;
        const bump = Math.max(0, Math.sin(animT * 3.4 + seed * 5));
        st.lean = 0.3 + bump * 0.55;
        rot = -st.face * 0.11 * st.lean;
        squashX = 1 + bump * 0.02;
        if (st.timer <= 0) st.mode = idleMode;
      } else if (st.mode === "pair_nap") {
        st.timer -= stepDt;
        st.action = "cuddle";
        st.air = 0;
        const breath = 0.5 + 0.5 * Math.sin(animT * 1.5 + seed * 4);
        st.lean = 0.34;
        rot = -st.face * 0.17;
        squashY = 1 - breath * 0.022;
        if (st.timer <= 0) st.mode = idleMode;
      } else if (st.mode === "pair_groom") {
        st.timer -= stepDt;
        st.air = 0;
        if (st.groomRole === "lick") {
          st.action = "groom";
          rot = -st.face * 0.04;
        } else {
          st.action = "sit";
          st.lean = 0.24;
          rot = -st.face * 0.06;
        }
        if (st.timer <= 0) st.mode = idleMode;
      } else if (st.mode === "pair_tag") {
        st.timer -= stepDt;
        st.tagAng += st.tagDir * st.tagSpd * stepDt;
        const px = st.tagC[0] + Math.cos(st.tagAng) * st.tagR;
        const pz = st.tagC[1] + Math.sin(st.tagAng) * st.tagR;
        const [nx, nz] = clampToDial(px, pz);
        st.x = nx;
        st.z = nz;
        const tangentX = -Math.sin(st.tagAng) * st.tagDir;
        st.face = faceX(tangentX, Math.cos(st.tagAng) * st.tagDir);
        const hop = (st.timer % 1.7);
        const inHop = hop < 0.45;
        st.air = inHop ? 0.26 * Math.sin((hop / 0.45) * Math.PI) : 0;
        st.action = st.air > 0.02 ? "leap" : "run";
        if (st.timer <= 0) {
          st.mode = "celebrate";
          st.timer = 0.6;
          st.air = 0;
          st.action = "sit";
          if (env && env.onPairDone) env.onPairDone(white, "tag");
        }
      } else if (st.mode === "follow") {
        st.timer -= stepDt;
        const other = env && env.otherPos;
        if (other) {
          const dx = other[0] - st.x, dz = other[1] - st.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.95) {
            const spd = dist > 1.8 ? 2.5 : 1.55;
            const mv = Math.min(dist - 0.9, spd * stepDt);
            const [nx, nz] = stepOnDial(st.x, st.z, other[0], other[1], mv);
            st.x = nx;
            st.z = nz;
            st.face = faceX(dx, dz);
            st.action = dist > 1.7 ? "run" : "walk";
            st.air = 0;
          } else {
            st.face = faceX(dx, dz);
            st.action = "sit";
            st.air = 0;
          }
        }
        if (st.timer <= 0) st.mode = idleMode;
      } else if (st.mode === "pounce") {
        st.leapT += stepDt / st.leapDur;
        const u = Math.min(1, st.leapT);
        const k = smooth(u) * 0.3 + u * 0.7;
        st.x = st.leapFrom[0] + (st.leapTo[0] - st.leapFrom[0]) * k;
        st.z = st.leapFrom[1] + (st.leapTo[1] - st.leapFrom[1]) * k;
        st.action = "leap";
        st.air = st.leapH * 4 * u * (1 - u);
        rot = st.face * (0.38 - 0.76 * u);
        if (u >= 1) {
          st.air = 0;
          if (env && env.onLand) env.onLand(st.x, st.z);
          if (env && env.lure && Math.hypot(env.lure.x - st.x, env.lure.z - st.z) < 0.85) {
            const res = env.onTouchLure ? env.onTouchLure(white, st.x, st.z) : (env.onCatch?.(white, st.x, st.z), "catch");
            if (res === "bat") {
              st.mode = "stalk";
              st.timer = 0.2;
            } else {
              st.mode = "celebrate";
              st.timer = 1.45;
            }
          } else {
            st.mode = target ? "chase" : idleMode;
          }
        }
      } else if (target) {
        const [tx, tz] = clampToDial(target.x + (env.wand ? (white ? -0.35 : 0.35) : (white ? -0.16 : 0.16)), target.z + (white ? 0.08 : -0.12));
        const dx = tx - st.x, dz = tz - st.z;
        const dist = Math.hypot(dx, dz);
        if (st.mode === "stalk") {
          st.timer -= stepDt;
          st.action = "crouch";
          st.air = 0;
          st.face = faceX(dx, dz);
          if (st.timer <= 0) st.mode = "chase";
        } else {
          st.mode = "chase";
          st.blend = 1;
          if (dist < 1.15 && dist > 0.38 && !env.wand && (!env.lure || env.lure.air < 0.35)) {
            startLeap(target.x, target.z, 0.44, 0.4);
          } else if (dist > 0.26) {
            const spd = dist > 1.35 ? 2.95 : 1.85;
            const mv = Math.min(dist, spd * stepDt);
            const [nx, nz] = clampToDial(st.x + dx / dist * mv, st.z + dz / dist * mv, 1.44, mv);
            st.x = nx; st.z = nz;
            st.face = faceX(dx, dz);
            st.action = dist > 1.2 ? "run" : "walk";
            st.air = 0;
          } else {
            if (env.lure && env.lure.air < 0.35) {
              const res = env.onTouchLure ? env.onTouchLure(white, st.x, st.z) : (env.onCatch?.(white, st.x, st.z), "catch");
              if (res === "bat") {
                st.mode = "stalk";
                st.timer = 0.22;
              } else {
                st.mode = "celebrate";
                st.timer = 1.45;
              }
            } else {
              st.action = "crouch";
              st.air = 0;
            }
          }
        }
      } else if (st.mode === "pond_visit" || st.mode === "pond_peek") {
        const peek = st.mode === "pond_peek";
        // 围观的那只：等水里的同伴上了岸就散
        if (peek && !(env && env.otherInPond)) {
          st.mode = idleMode;
        } else {
          const dx = st.visitGoal[0] - st.x;
          const dz = st.visitGoal[1] - st.z;
          const dist = Math.hypot(dx, dz);
          if (st.visitHold > 0) {
            // 已经站上潭沿：面朝水面，按此行的目的做动作
            st.visitHold -= stepDt;
            st.visitTick -= stepDt;
            st.air = 0;
            st.face = faceX(-st.x, -st.z);
            if (st.visitKind === "drink") {
              st.action = "drink";
              if (st.visitTick <= 0) {
                st.visitTick = 0.46;
                if (env && env.onPondSip) env.onPondSip(white, st.x, st.z);
              }
            } else if (st.visitKind === "warm") {
              st.action = "cuddle";
              st.lean = 0.34;
              rot = -st.face * 0.15;
              squashY = 1 - 0.02 * (0.5 + 0.5 * Math.sin(animT * 1.4 + seed * 4));
              if (st.visitTick <= 0) {
                st.visitTick = 1.6;
                if (env && env.onPondWarm) env.onPondWarm(white, st.x, st.z);
              }
            } else {
              // 看鱼：脑袋跟着水里的鱼一点一点，偶尔伸出爪子拍一下水面
              st.action = "crouch";
              rot = 0.05 * Math.sin(animT * 2.4 + seed * 6) + 0.03 * Math.sin(animT * 7.3);
              if (st.visitTick <= 0) {
                st.visitTick = 1.5 + Math.random();
                if (peek && env && env.onPondPaw) env.onPondPaw(white, st.x, st.z);
              }
            }
            if (st.visitHold <= 0) {
              st.lean = 0;
              st.mode = idleMode;
            }
          } else {
            st.timer -= stepDt;
            if (dist < 0.05) {
              st.visitHold = peek ? 30 : 2.6 + Math.random() * 1.4;
              st.visitTick = 0.6 + Math.random() * 0.8;
              st.action = "sit";
              if (!peek && env && env.onPondVisit) env.onPondVisit(white, st.visitKind, st.x, st.z);
            } else if (st.timer <= 0) {
              // 绕了太久还没到就不去了
              st.mode = idleMode;
            } else {
              // 绕着潭沿走过去，不抄近路踩进水里：先沿外圈挪到目标所在的角度，再径直走上潭沿
              let mx = dx;
              let mz = dz;
              const here = Math.hypot(st.x, st.z);
              if (here < 2.2) {
                let da = Math.atan2(st.visitGoal[1], st.visitGoal[0]) - Math.atan2(st.z, st.x);
                da = Math.atan2(Math.sin(da), Math.cos(da));
                if (Math.abs(da) > 0.08) {
                  const wa = Math.atan2(st.z, st.x) + Math.sign(da) * 0.45;
                  const wr = Math.max(1.5, here);
                  mx = Math.cos(wa) * wr - st.x;
                  mz = Math.sin(wa) * wr - st.z;
                }
              }
              const md = Math.hypot(mx, mz) || 1;
              // 离得远就小跑过来，近了放慢脚步走上潭沿
              const spd = here > 2.2 ? 1.9 : 1.25;
              const mv = Math.min(md, spd * stepDt);
              st.x += (mx / md) * mv;
              st.z += (mz / md) * mv;
              st.face = faceX(mx, mz);
              st.action = spd > 1.5 ? "run" : "walk";
              st.air = 0;
            }
          }
        }
      } else if (st.mode === "summon") {
        st.timer -= stepDt;
        const dx = st.summonGoal[0] - st.x;
        const dz = st.summonGoal[1] - st.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.28 || st.timer <= 0) {
          st.mode = "celebrate";
          st.timer = 1.2;
          st.air = 0;
          if (env && env.onSummonArrive) env.onSummonArrive(white, st.x, st.z);
        } else {
          const spd = dist > 1.2 ? 2.8 : 1.7;
          const mv = Math.min(dist, spd * stepDt);
          const [nx, nz] = clampToDial(st.x + (dx / dist) * mv, st.z + (dz / dist) * mv, 1.44, mv);
          st.x = nx;
          st.z = nz;
          st.face = faceX(dx, dz);
          st.action = dist > 1.1 ? "run" : "walk";
          st.air = 0;
        }
      } else if (st.mode === "celebrate") {
        st.timer -= stepDt;
        st.action = "sit";
        st.air = Math.abs(Math.sin(st.timer * 8)) * 0.07 * Math.min(1, st.timer);
        if (st.timer <= 0) st.mode = idleMode;
      } else if (locked && heartFinale) {
        st.mode = "heart_cuddle";
        st.blend = 1;
        const side = white ? -1 : 1;
        const gx = HEART_CENTER.x + side * (0.34 - 0.09);
        const gz = HEART_CENTER.z;
        const dx = gx - st.x, dz = gz - st.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.06) {
          const spd = dist > 1.25 ? 2.55 : dist > 0.45 ? 1.45 : 0.95;
          const [nx, nz] = stepOnDial(st.x, st.z, gx, gz, spd * stepDt);
          st.x = nx;
          st.z = nz;
          st.face = faceX(dx, dz);
          st.action = dist > 1.25 ? "run" : "walk";
          st.air = 0;
          st.lean = Math.max(0, st.lean - stepDt * 4);
        } else {
          const settle = Math.min(1, stepDt * 8);
          st.x += dx * settle;
          st.z += dz * settle;
          st.face = faceX(-side);
          st.air = 0;
          const other = env && env.otherPos;
          const otherNear = !other || Math.hypot(other[0] - st.x, other[1] - st.z) < 0.85;
          if (otherNear) {
            st.action = "cuddle";
            st.lean = Math.min(1, st.lean + stepDt * 1.1);
            rot = -st.face * 0.13 * st.lean;
          } else {
            st.action = "sit";
            st.lean = Math.max(0, st.lean - stepDt * 4);
          }
        }
      } else if (locked) {
        if (st.mode !== "roam") {
          st.mode = "roam";
          st.roamPhase = "sit";
          st.roamTimer = 1.0 + Math.random() * 1.6;
          st.lean = 0;
        }
        st.blend = 1;
        st.roamTimer -= stepDt;

        // 指针好奇反应：鼠标轻轻靠近时转头看你，偶尔撒娇
        const hoverPt = env && env.hover;
        const hoverDist = hoverPt ? Math.hypot(hoverPt.x - st.x, hoverPt.z - st.z) : 99;
        if (hoverPt && hoverDist < 2.15 && (st.roamPhase === "sit" || st.roamPhase === "crouch")) {
          st.face = faceX(hoverPt.x - st.x, hoverPt.z - st.z);
          if (hoverDist < 1.25 && animT - st.lastCuriousAt > 7.5) {
            st.lastCuriousAt = animT;
            st.roamPhase = "crouch";
            st.roamTimer = Math.max(st.roamTimer, 1.3);
            if (env && env.onCurious) env.onCurious(white);
          }
        }

        // 双猫偶遇贴贴：漫游时走到一起会自发贴贴一会儿
        const other = env && env.otherPos;
        if (
          other &&
          white &&
          animT - st.lastPairAt > 15 &&
          Math.hypot(other[0] - st.x, other[1] - st.z) < 0.88 &&
          Math.random() < stepDt * 0.55
        ) {
          st.lastPairAt = animT;
          if (env.onSpontaneousCuddle) env.onSpontaneousCuddle();
        }

        if (st.roamPhase === "sit" || st.roamPhase === "crouch") {
          st.action = st.roamPhase;
          st.air = 0;
          if (st.roamTimer <= 0) {
            // 偶尔自己溜达到水潭边：喝口水、看看鱼，冬天在温泉沿上暖暖爪子
            const spot =
              animT - st.lastPondVisitAt > 26 && Math.random() < 0.16 && env && env.pickPondVisit
                ? env.pickPondVisit(white)
                : null;
            if (spot && startVisit(spot.kind, spot.x, spot.z)) {
              st.roamPhase = "sit";
            } else if (hoverPt && hoverDist < 3.4 && hoverDist > 0.9 && Math.random() < 0.45) {
              // 偶尔好奇走近指针所在处
              st.roamGoal = clampToDial(hoverPt.x + (white ? -0.35 : 0.35), hoverPt.z + (white ? 0.2 : -0.2));
              st.roamPhase = "walk";
              st.roamTimer = 3.0;
            } else {
              const a = Math.random() * Math.PI * 2;
              const r = 1.9 + Math.random() * 2.9;
              st.roamGoal = clampToDial(Math.cos(a) * r, Math.sin(a) * r);
              st.roamPhase = Math.random() < 0.26 ? "run" : "walk";
              st.roamTimer = 3.2 + Math.random() * 2.5;
            }
          }
        } else {
          const dx = st.roamGoal[0] - st.x, dz = st.roamGoal[1] - st.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.22 || st.roamTimer <= 0) {
            st.roamPhase = Math.random() < 0.25 ? "crouch" : "sit";
            st.roamTimer = 1.8 + Math.random() * 2.4;
            st.action = st.roamPhase;
            st.air = 0;
          } else {
            const spd = st.roamPhase === "run" ? 2.25 : 1.08;
            const mv = Math.min(dist, spd * stepDt);
            const [nx, nz] = clampToDial(st.x + dx / dist * mv, st.z + dz / dist * mv, 1.44, mv);
            st.x = nx; st.z = nz;
            st.face = faceX(dx, dz);
            st.action = st.roamPhase;
            st.air = 0;
          }
        }
      } else {
        st.mode = "script";
        const dx = script.x - st.x, dz = script.z - st.z;
        const dist = Math.hypot(dx, dz);
        if (st.blend > 0.01 || dist > 0.08) {
          const spd = dist > 1.2 ? 2.8 : 1.55;
          const [nx, nz] = stepOnDial(st.x, st.z, script.x, script.z, spd * stepDt);
          st.x = nx;
          st.z = nz;
          if (dist <= 0.12) st.blend = Math.max(0, st.blend - stepDt * 3);
          if (dist > 0.25) {
            st.face = faceX(dx, dz);
            st.action = dist > 1.2 ? "run" : "walk";
            st.air = 0;
            st.lean = Math.max(0, st.lean - stepDt * 4);
          } else {
            st.face = faceX(script.face);
            st.action = script.action;
            st.air = script.air;
            st.lean += ((script.lean || 0) - st.lean) * Math.min(1, stepDt * 5);
          }
        } else {
          st.x = script.x;
          st.z = script.z;
          st.face = faceX(script.face);
          st.action = script.action;
          st.air = script.air;
          st.lean = script.lean || 0;
        }
        rot = st.action === "leap" ? st.face * (0.38 - 0.76 * script.u) : st.action === "cuddle" ? -st.face * 0.13 * (st.lean || 0) : 0;
      }

      // 朝向跟实际位移走，而不是目标方位：贴着潭沿 / 边界滑行、被裁掉一步时，目标可能在反方向。左右一律按镜头看到的算
      const moveX = st.x - wasX, moveZ = st.z - wasZ;
      const moveLen = Math.hypot(moveX, moveZ);
      const scrX = screenX(moveX, moveZ);
      // 屏幕上的竖直分量：俯视角下，纵深方向的位移在屏幕上要短一截
      const scrY = (moveX * camRz - moveZ * camRx) * camTilt; // 远离镜头为正，即屏幕上向上
      if (st.action === "walk" || st.action === "run" || st.action === "leap") {
        // 左右分量不够明确（屏幕上几乎正对 / 背对镜头）时保持上一帧的朝向，免得符号在噪声里逐帧翻面
        if (st.mode !== "drag" && moveLen > 1e-6) {
          st.face = Math.abs(scrX) > Math.hypot(scrX, scrY) * 0.25 ? (scrX >= 0 ? 1 : -1) : wasFace;
        }
      } else if (env && moveLen < 1e-6) {
        // 原地贴贴时脸朝同伴（接口只传了 x，这里用同伴的完整位置）
        const other = env.otherPos;
        if (other && (st.mode === "pair_nuzzle" || st.mode === "pair_nap" || st.mode === "pair_groom")) {
          st.face = faceX(other[0] - st.x, other[1] - st.z);
        }
      }
      // 朝屏幕纵深方向走时，侧面的猫看着像横着挪：让身体朝行进方向倾一点
      let tilt = 0;
      if ((st.action === "walk" || st.action === "run") && moveLen > stepDt * 0.25) {
        const ang = Math.abs(Math.atan2(scrY, Math.abs(scrX)));
        tilt = Math.sign(scrY) * TILT.max * smooth((ang - TILT.from) / (TILT.full - TILT.from));
      }
      st.tilt += (tilt - st.tilt) * Math.min(1, stepDt * 9);
      rot += st.face * st.tilt;

      if (st.landSquash > 0.001) {
        st.landSquash = Math.max(0, st.landSquash - stepDt * 4.5);
        const bump = Math.sin(st.landSquash * Math.PI);
        squashX *= 1 + bump * 0.13;
        squashY *= 1 - bump * 0.12;
      }

      const act = tex[st.action] ? st.action : "sit";
      const rate = RATE[act] || 1;
      const frames = FRAMES[act];
      st.phase += stepDt * rate;
      const frame = st.mode === "script" && st.blend <= 0.01
        ? Math.floor(((t - script.t0) * rate + seed) * frames) % frames
        : Math.floor((st.phase + seed) * frames) % frames;
      const idx = Math.max(0, frame);
      material2.map = frameOf(act, idx);
      setFacingMap(st.face);
      material2.rotation = rot;
      cat.scale.set(W * squashX, H * squashY, 1);
      // 起跳、落地、依偎时精灵绕底边中点转，一侧爪子会沉到地面以下被裁掉：抬高刚好补回这一截。
      // 在水里时不补：水面以下本来就该被挡住
      const sink = rot && !inWater() ? sunkBy(low[act][idx % frames], rot, st.face, squashX, squashY) : 0;
      const ground = surfaceHeight(st.x, st.z, t);
      cat.position.set(st.x, ground + 0.03 + st.air + Math.max(0, sink - st.air), st.z);
      const k = 1 - Math.min(1, st.air / 0.95) * 0.58;
      shadow.scale.set(k, k, 1);
      shadowMat.opacity = k;
      shadow.position.set(st.x, ground + 0.02, st.z);
      return [st.x, st.z];
    }
  };
}
