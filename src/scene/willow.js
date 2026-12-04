import * as THREE from "three";
import { GLSL_NOISE, addObj } from "../engine/gl.js";
import { GUSTS, WIND_GLSL } from "./wind.js";
export const TREE = [-4.55, -3.55];
const TREE_PHASE = ((((Math.atan2(TREE[1], TREE[0]) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2));
var SWAY_GLSL = `
uniform float uTime;
${GLSL_NOISE}
${WIND_GLSL}
vec3 swayAt(vec3 p, vec4 w, vec3 ph){
  vec3 o = vec3(0.);
  vec2 a = windAt(p.xz, uAnimTime);
  o.xz += a * w.x * .05;
  vec2 b = windAt(p.xz, uAnimTime - .25);
  o.xz += b * w.y * (.85 + .25 * sin(uAnimTime * 1.7 + ph.x)) * 1.1;
  o.y  -= w.y * .12 * length(b);
  // 柳丝：风从挂点往梢传（越往梢越晚），梢摆得大还带一点横向打旋；风越大甩得越开
  float lag = w.w * 1.1;
  vec2 c = windAt(p.xz, uAnimTime - lag);
  float S = length(c);
  vec2 d = c / max(S, 1e-3);
  float flutter = (sin(uAnimTime * 2.3 - w.w * 3.2 + ph.y) * .30 + sin(uAnimTime * 3.9 - w.w * 5. + ph.z) * .12) * (.5 + S);
  o.xz += (c * 1.35 + vec2(-d.y, d.x) * flutter * .6) * w.z;
  o.y  += w.z * .22 * S * w.w;
  return p + o;
}
`;
function buildTree(rand) {
  const [tx, tz] = TREE;
  const lines = [];
  const leaves = [];
  const H = 4.7;
  const trunkW = (y) => Math.pow(Math.max(0, y) / H, 2);
  const trunk = [];
  for (let i = 0; i <= 18; i++) {
    const u = i / 18;
    trunk.push([tx + 0.32 * u + 0.1 * Math.sin(u * 3.2), -0.05 + H * u, tz - 0.15 * u]);
  }
  lines.push({ pts: trunk, w: trunk.map((p) => [trunkW(p[1]), 0, 0, 0]), ph: [0, 0, 0], width: 3, alpha: 0.92 });
  function limb(base, baseW, dir, len, rise, droop, level, ph) {
    const n = Math.max(6, Math.round(len * 7));
    const pts = [], ws = [];
    const own = level === 1 ? 0.1 : level === 2 ? 0.16 : 0.22;
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const wob = 0.025 * Math.sin(u * 5 + ph * 3) * len;
      pts.push([
        base[0] + dir[0] * len * u + wob,
        base[1] + rise * len * Math.sin(u * Math.PI * 0.55) - droop * len * u * u,
        base[2] + dir[1] * len * u + wob * 0.6
      ]);
      ws.push([baseW[0], baseW[1] + own * Math.pow(u, 1.5) * len, 0, 0]);
    }
    lines.push({ pts, w: ws, ph: [ph, 0, 0], width: level === 1 ? 1.5 : level === 2 ? 0.85 : 0.5, alpha: level === 1 ? 0.8 : level === 2 ? 0.65 : 0.5 });
    return { pts, ws, ph };
  }
  function strand(at2, atW, ph, len) {
    const n = 16, pts = [], ws = [];
    const out = [(rand() - 0.5) * 0.3, (rand() - 0.5) * 0.3];
    const ph2 = rand() * 6.28, ph3 = rand() * 6.28;
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      pts.push([at2[0] + out[0] * u * len * 0.3, at2[1] - len * u, at2[2] + out[1] * u * len * 0.3]);
      ws.push([atW[0], atW[1], Math.pow(u, 1.4) * len * 0.3, u]);
    }
    lines.push({ pts, w: ws, ph: [ph, ph2, ph3], width: 0.38, alpha: 0.34 });
    const dots = Math.round(len * 10);
    for (let k = 0; k < dots; k++) {
      const u = 0.08 + 0.92 * rand();
      const i = Math.min(n - 1, Math.floor(u * n)), f = u * n - i;
      const p = pts[i].map((v, j) => v + (pts[i + 1][j] - v) * f);
      const w = ws[i].map((v, j) => v + (ws[i + 1][j] - v) * f);
      leaves.push({ p, w, ph: [ph, ph2, ph3], kind: 0 });
    }
  }
  const at = (L, u) => {
    const n = L.pts.length - 1, i = Math.min(n - 1, Math.floor(u * n)), f = u * n - i;
    return [L.pts[i].map((v, j) => v + (L.pts[i + 1][j] - v) * f), L.ws[i].map((v, j) => v + (L.ws[i + 1][j] - v) * f)];
  };
  const L1 = [];
  const limbs = 7;
  for (let k = 0; k < limbs; k++) {
    const u = 0.5 + 0.45 * (k / (limbs - 1)) + (rand() - 0.5) * 0.05;
    const i = Math.round(u * 18), base = trunk[i];
    const a = k / limbs * Math.PI * 2 + rand() * 0.6;
    const dir = [Math.cos(a) * 1.25 + 0.25, Math.sin(a) * 0.8];
    const len = 1.5 + rand() * 1 - u * 0.4;
    L1.push(limb(base, [trunkW(base[1]), 0], dir, len, 0.55 + rand() * 0.35, 0.35 + rand() * 0.2, 1, rand() * 6.28));
  }
  L1.push(limb(trunk[18], [trunkW(H), 0], [0.25, 0.05], 1, 0.9, 0.4, 1, rand() * 6.28));
  const L2 = [];
  for (const P of L1) {
    const n = 3 + Math.floor(rand() * 3);
    for (let k = 0; k < n; k++) {
      const [p, w] = at(P, 0.3 + 0.6 * rand());
      const a = rand() * Math.PI * 2;
      L2.push(limb(p, [w[0], w[1]], [Math.cos(a) * 0.7 + 0.15, Math.sin(a) * 0.6], 0.5 + rand() * 0.7, 0.35 + rand() * 0.4, 0.45, 2, P.ph));
    }
  }
  for (const P of [...L1, ...L2]) {
    const n = 3 + Math.floor(rand() * 4);
    for (let k = 0; k < n; k++) {
      const [p, w] = at(P, 0.35 + 0.65 * rand());
      const a = rand() * Math.PI * 2;
      const T = limb(p, [w[0], w[1]], [Math.cos(a) * 0.7, Math.sin(a) * 0.5], 0.2 + rand() * 0.3, 0.35 + rand() * 0.3, 0.15, 3, P.ph);
      leaves.push({ p: T.pts[T.pts.length - 1], w: [...T.ws[T.ws.length - 1]], ph: [P.ph, 0, 0], kind: 1 });
    }
  }
  for (const P of [...L1, ...L2]) {
    const n = 2 + Math.floor(rand() * 3);
    for (let k = 0; k < n; k++) {
      const [p, w] = at(P, 0.4 + 0.6 * rand());
      const len = Math.min(p[1] - 0.35, 1.2 + rand() * 2.4);
      if (len > 0.4) strand(p, [w[0], w[1]], P.ph, len);
    }
  }
  const SC = 1, sc = (p) => [tx + (p[0] - tx) * SC, p[1] * SC, tz + (p[2] - tz) * SC];
  for (const L of lines) L.pts = L.pts.map(sc);
  for (const f of leaves) f.p = sc(f.p);
  const perches = L1.slice(0, 3).map((P) => {
    const i = Math.round(P.pts.length * 0.42);
    return sc(P.pts[i]);
  });
  return { lines, leaves, perches };
}
export function makeWillow(scene, uniforms, rand, { release, fadeAt }) {
  const { lines, leaves, perches } = buildTree(rand);
  const R = release;
  const seasonGLSL = `
  const vec4 REL = vec4(${R.map((v2) => v2.toFixed(3)).join(",")});
  float after(float t0, float d){ return smoothstep(t0, t0 + d, uTime); }
  float willowThaw(float thaw, float thawStart) {
    if (thaw <= 0.0001) return 0.0;
    float rel = mod(${TREE_PHASE.toFixed(4)} - thawStart + 1.0, 1.0);
    float sweep = smoothstep(rel - 0.18, rel + 0.22, thaw * 0.98);
    float finish = smoothstep(0.84, 1.0, thaw);
    return max(sweep, finish) * smoothstep(0.0, 0.08, thaw);
  }
`;
  const A = [], B = [], WA = [], WB = [], PH = [], SIDE = [], WID = [], idx = [];
  let v = 0;
  for (const L of lines) for (let i = 0; i < L.pts.length - 1; i++) {
    for (const [end, side] of [[0, -1], [0, 1], [1, -1], [1, 1]]) {
      A.push(...L.pts[i]);
      B.push(...L.pts[i + 1]);
      WA.push(...L.w[i]);
      WB.push(...L.w[i + 1]);
      PH.push(...L.ph);
      SIDE.push(end, side);
      const taper = L.width > 2 ? 1 - 0.55 * (i + end) / (L.pts.length - 1) : 1 - 0.35 * (i + end) / (L.pts.length - 1);
      WID.push(L.width * taper, L.alpha);
    }
    idx.push(v, v + 1, v + 2, v + 2, v + 1, v + 3);
    v += 4;
  }
  const g2 = new THREE.BufferGeometry();
  const set = (name, arr, n) => g2.setAttribute(name, new THREE.Float32BufferAttribute(arr, n));
  set("position", A, 3);
  set("aB", B, 3);
  set("aWA", WA, 4);
  set("aWB", WB, 4);
  set("aPh", PH, 3);
  set("aSide", SIDE, 2);
  set("aWid", WID, 2);
  g2.setIndex(idx);
  const viewport = { value: new THREE.Vector2(1920, 1080) };
  const lineM = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uViewport: viewport },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
    uniform vec2 uViewport;
    attribute vec3 aB; attribute vec4 aWA, aWB; attribute vec3 aPh; attribute vec2 aSide, aWid;
    varying float vD, vAlpha, vY;
    ${SWAY_GLSL}
    void main(){
      vec3 pa = swayAt(position, aWA, aPh), pb = swayAt(aB, aWB, aPh);
      vec4 ca = projectionMatrix * modelViewMatrix * vec4(pa, 1.);
      vec4 cb = projectionMatrix * modelViewMatrix * vec4(pb, 1.);
      vec2 sa = ca.xy / ca.w * uViewport, sb = cb.xy / cb.w * uViewport;
      vec2 dir = normalize(sb - sa + 1e-5), nrm = vec2(-dir.y, dir.x);
      float px = uViewport.y / 1080.;            // 线宽按 1080p 的像素算
      float w = (aWid.x * 3.2 + 2.) * px;         // 加宽一圈给光晕
      vec4 c = aSide.x < .5 ? ca : cb;
      c.xy += nrm * aSide.y * w / uViewport * c.w;
      gl_Position = c;
      vD = aSide.y * (aWid.x * 3.2 + 2.) / max(aWid.x, .3);
      vAlpha = aWid.y;
      vY = (aSide.x < .5 ? pa : pb).y;
    }`,
    fragmentShader: `
    uniform float uTime, uWillowReveal, uThaw, uThawStart, uWinterMix;
    varying float vD, vAlpha, vY;
    ${seasonGLSL}
    void main(){
      float d = abs(vD);
      float core = smoothstep(1.1, .35, d);
      float halo = exp(-d * d * .15) * .07;
      // 暖白线条；入冬先整体转冷，春回扫盘时平滑回暖
      float winterTint = max(uWinterMix * .92, after(REL.w, 2.) * (1. - willowThaw(uThaw, uThawStart)));
      vec3 col = mix(vec3(1., .93, .80), vec3(.88, .93, 1.), winterTint);
      float grow = smoothstep(0.0, 0.34, uWillowReveal * 1.34 - vY / 5.1);
      float a = (core + halo) * vAlpha * grow * smoothstep(0.0, 0.12, uWillowReveal);
      if (vY < .02) a = 0.;                        // 埋在地下/雪下的部分不画
      if (a < .01) discard;
      gl_FragColor = vec4(col * (.85 + core * .2), a);
    }`
  });
  const lineMesh = addObj(scene, new THREE.Mesh(g2, lineM), 3);
  const P = [], W = [], PH2 = [], S = [];
  const DROP = [];
  const fallStart = R[2] + 0.12;
  const fallEnd = R[3] - 0.55;
  const gusts = GUSTS.filter(([t]) => t > fallStart && t < fallEnd);
  for (const L of leaves) {
    P.push(...L.p);
    W.push(...L.w);
    PH2.push(...L.ph);
    S.push(rand(), rand(), rand(), L.kind);
    let t = fallStart + Math.pow(rand(), 0.92) * (fallEnd - fallStart);
    if (gusts.length && rand() < 0.55) {
      const gg = gusts[Math.floor(rand() * gusts.length)];
      t = Math.max(fallStart, gg[0] - 0.2 + rand() * 0.65);
    }
    DROP.push(t);
  }
  const dg = new THREE.BufferGeometry();
  dg.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  dg.setAttribute("aW", new THREE.Float32BufferAttribute(W, 4));
  dg.setAttribute("aPh", new THREE.Float32BufferAttribute(PH2, 3));
  dg.setAttribute("aSeed", new THREE.Float32BufferAttribute(S, 4));
  dg.setAttribute("aDrop", new THREE.Float32BufferAttribute(DROP, 1));
  const dotM = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
    uniform float uScale, uWillowReveal, uThaw, uThawStart, uWinterMix;
    attribute vec4 aW, aSeed; attribute vec3 aPh; attribute float aDrop;
    varying vec3 vCol; varying float vA, vRot, vLeaf;
    ${SWAY_GLSL}
    ${seasonGLSL}
    void main(){
      vec3 rest = position;
      vec3 restSway = swayAt(position, aW, aPh);
      vec3 p = restSway;
      float bud = smoothstep(-1. + aW.w * 1.4, 1.4 + aW.w * 1.4, uTime);
      float summer = smoothstep(REL.y - 1.1 + aSeed.x * .5, REL.y + .65 + aSeed.x * .5, uTime);
      float yellow = smoothstep(REL.z - .55 + aSeed.x * .65, REL.z + .45 + aSeed.x * .75, uTime);
      vec3 spring = mix(vec3(.50, .86, .26), vec3(.70, .95, .40), aSeed.z);
      vec3 green  = mix(vec3(.18, .55, .14), vec3(.30, .68, .20), aSeed.z);
      vec3 gold   = mix(vec3(.98, .72, .18), vec3(1., .86, .36), aSeed.z);
      vec3 warmAutumn = mix(gold, vec3(.92, .48, .14), step(.8, aSeed.y));
      vec3 c = mix(mix(spring, green, summer), warmAutumn, yellow);
      // 秋叶遇寒先褪成枯色，再等积雪盖上一层白
      vec3 straw = mix(vec3(.60,.50,.28), vec3(.78,.70,.48), aSeed.z);
      c = mix(c, mix(c, straw, .70), uWinterMix * yellow * .85);
      float alive = bud;
      vLeaf = 1.;
      float spin = 0.;
      // 落叶：顺着风飘过圆盘，翻转着落到草地上，躺一会儿再消失；飘出表盘外平滑淡出
      float fa = uTime - aDrop;
      if (fa > 0. && aSeed.w < .5 || fa > 0. && aSeed.z >= .5) {
        vec2 d = windDir(aDrop + fa * .5);
        float fallV = .48 + .26 * aSeed.x;
        float land = max(.1, (p.y - .24) / fallV);
        float tf = min(fa, land);
        vec3 q = p;
        q.xz += d * (tf * (.92 + .62 * aSeed.y) + .20 * tf * tf * windBase(aDrop)) + vec2(-d.y, d.x) * .32 * sin(tf * 2.2 + aSeed.x * 9.);
        q.y = p.y - fallV * tf + .10 * sin(tf * 4.5 + aSeed.y * 20.);
        float r = length(q.xz);
        if (fa > land && r > 6.2) q.y -= (fa - land) * 1.6;
        p = q;
        spin = tf * (5. + 6. * aSeed.y);
        float lying = smoothstep(land, land + .2, fa);
        alive *= 1. - smoothstep(5.75, 6.75, r);
        alive *= 1. - smoothstep(land + 2.2, land + 4.0, fa) * lying;
        alive *= 1. - smoothstep(16.2, 18.8, uTime) * (.45 + .55 * lying);
      }
      float snow = smoothstep(REL.w + .2 + aSeed.z * 1.6, REL.w + 1.1 + aSeed.z * 1.6, uTime);
      if (snow > 0. && fa < 0.) {
        alive = max(alive * (1. - snow), snow * .9);
        c = mix(c, vec3(.92, .95, 1.), snow);
        vLeaf = 1. - snow;
      } else if (snow > 0. && (aSeed.w > .5 && aSeed.z < .5)) {
        alive = snow * .9; c = vec3(.92, .95, 1.); vLeaf = 0.; p = restSway;
      }
      float tThaw = willowThaw(uThaw, uThawStart);
      if (tThaw > .001) {
        p = mix(p, restSway, tThaw);
        c = mix(c, spring, tThaw);
        alive = mix(alive, 1., tThaw);
        vLeaf = mix(vLeaf, 1., tThaw);
        spin *= 1. - tThaw;
      }
      vec4 mv = modelViewMatrix * vec4(p, 1.);
      float fallBoost = vLeaf > .5 && fa > 0. ? mix(1.05, 1., tThaw) : 1.;
      float size = (aSeed.w > .5 ? .062 : .048) * (.7 + .6 * aSeed.x) * fallBoost;   // 飘落的叶子细巧，和枝上一样大
      gl_PointSize = clamp(size * uScale / -mv.z, 0., 10.);
      vCol = c * (.85 + .3 * aSeed.z);
      vA = alive * smoothstep(0.2, 0.9, uWillowReveal) * (.85 + .15 * cos(spin * 1.3)) * (1. - .4 * after(${fadeAt.toFixed(3)}, 1.1));   // 翻转时一明一暗
      vRot = 1.57 + (aSeed.x - .5) + spin;
      gl_Position = projectionMatrix * mv;
    }`,
    fragmentShader: `
    varying vec3 vCol; varying float vA, vRot, vLeaf;
    void main(){
      vec2 q = gl_PointCoord * 2. - 1.;
      float cs = cos(vRot), sn = sin(vRot);
      q = mat2(cs, -sn, sn, cs) * q;
      float leaf = smoothstep(.06, -.06, abs(q.y) - .26 * (1. - q.x * q.x));   // 细长柳叶
      float dot = exp(-dot(q, q) * 3.);
      float a = mix(dot, leaf, vLeaf) * vA;
      if (a < .02) discard;
      gl_FragColor = vec4(vCol, a);
    }`
  });
  const dotPoints = addObj(scene, new THREE.Points(dg, dotM), 4);
  return {
    counts: { treeLines: lines.length, treeDots: leaves.length },
    viewport,
    perches,
    crown: leaves.filter((_, i) => i % 3 === 0).map((f) => f.p),
    setVisible(vis) {
      lineMesh.visible = vis;
      dotPoints.visible = vis;
    }
  };
}
