import * as THREE from "three";
import { GLSL_NOISE } from "../engine/gl.js";
import { SEASON_GLSL } from "./constants.js";

// 中心水潭：替换原先金轴的实心圆台，金环留下当潭沿
export const POND = {
  waterY: 0.105, // 水面高度
  bankY: 0.19, // 潭沿台面高度，猫能站上去
  waterR: 1.034, // 水面半径
  footR: 1.23 // 潭沿外坡落回表盘的位置
};
const RIPPLES = 6;
const STEAM = 26;

const WATER_VERT = /* glsl */ `
  varying vec2 vXZ;
  varying vec3 vWorld;
  void main(){
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    vXZ = wp.xz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

// 水面、池底、锦鲤与漂浮物全在一个片元着色器里完成：逐帧零 JS 开销
const WATER_FRAG = /* glsl */ `
  varying vec2 vXZ;
  varying vec3 vWorld;
  uniform float uAnimTime, uDialReveal;
  uniform vec4 uStart, uPeriods, uCats, uTouch;
  uniform vec4 uRipples[${RIPPLES}];
  uniform vec2 uSwim;
  ${GLSL_NOISE}
  ${SEASON_GLSL}

  const float R = ${POND.waterR.toFixed(4)};
  const float TAU = 6.2831853;

  mat2 rot2(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

  // 波高函数统一返回 x = 高度、yz = 梯度，法线直接由梯度得到，省掉逐项三次采样
  vec3 swellH(vec2 p){
    vec2 q1 = p * 2.6 + vec2(uAnimTime * 0.11, -uAnimTime * 0.08);
    vec2 q2 = p * 5.3 - vec2(uAnimTime * 0.07, uAnimTime * 0.12);
    float h  = a_noise(q1) * 0.6 + a_noise(q2) * 0.4;
    float hx = a_noise(q1 + vec2(0.09, 0.0)) * 0.6 + a_noise(q2 + vec2(0.19, 0.0)) * 0.4;
    float hz = a_noise(q1 + vec2(0.0, 0.09)) * 0.6 + a_noise(q2 + vec2(0.0, 0.19)) * 0.4;
    return vec3(h, (hx - h) / 0.035, (hz - h) / 0.035);
  }

  // 环境水纹：水面划成格子，每格按各自节奏落一滴水；温泉换成又慢又大的涌泉圈
  vec3 dropH(vec2 p, float hot){
    float scale = mix(3.4, 1.9, hot);
    float period = mix(2.3, 3.6, hot);
    float speed = mix(0.30, 0.17, hot);
    float k = mix(95.0, 46.0, hot);
    float sharp = mix(1400.0, 520.0, hot);
    vec2 g = p * scale;
    vec2 id = floor(g);
    vec3 acc = vec3(0.0);
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 cid = id + vec2(float(i), float(j));
        float h1 = a_hash(cid), h2 = a_hash(cid + 17.3), h3 = a_hash(cid + 41.7), h4 = a_hash(cid + 73.1);
        vec2 c = (cid + vec2(0.2 + 0.6 * h2, 0.2 + 0.6 * h3)) / scale;
        float age = mod(uAnimTime + h1 * 19.0, period);
        vec2 dv = p - c;
        float d = length(dv) + 1e-4;
        float w = d - age * speed;
        float amp = exp(-w * w * sharp) * exp(-age * mix(2.6, 1.5, hot)) * smoothstep(0.0, 0.05, age)
          * mix(0.5, 0.9, hot) * (0.6 + 0.4 * h4);
        acc.x += sin(w * k) * amp;
        acc.yz += (dv / d) * (k * cos(w * k)) * amp;
      }
    }
    return acc;
  }

  // 互动涟漪：落水、划水、指尖点水都往这里塞一圈
  vec3 ringH(vec2 p, vec4 rp){
    float age = uAnimTime - rp.z;
    if (rp.w <= 0.0 || age < 0.0 || age > 2.6) return vec3(0.0);
    vec2 dv = p - rp.xy;
    float d = length(dv) + 1e-4;
    float w = d - age * 0.62;
    float amp = exp(-w * w * 260.0) * exp(-age * 1.7) * smoothstep(0.0, 0.06, age) * rp.w;
    return vec3(sin(w * 78.0), (dv / d) * (78.0 * cos(w * 78.0))) * amp;
  }

  // 指尖悬在水面时按出的小凹坑
  vec3 touchH(vec2 p){
    vec2 dv = p - uTouch.xy;
    float amp = uTouch.z * exp(-dot(dv, dv) * 220.0);
    return vec3(-1.0, dv * 60.0) * amp;
  }

  // 锦鲤：三尾在水下绕圈，温泉太烫就不出来
  vec3 koi(vec3 col, vec2 p, float vis, float t){
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float a = t * (0.40 + fi * 0.08) + fi * 2.1;
      float rad = 0.33 + fi * 0.16 + 0.08 * sin(a * 1.7 + fi);
      vec2 c = vec2(cos(a), sin(a)) * rad + 0.13 * vec2(cos(a * 0.53 + fi), sin(a * 0.71 + fi * 2.0));
      // 怕猫：猫一下水就往远处躲
      for (int k = 0; k < 2; k++) {
        vec2 dc = c - (k == 0 ? uCats.xy : uCats.zw);
        float dd = max(length(dc), 1e-3);
        c += (dc / dd) * exp(-dd * dd * 3.0) * 0.55 * (k == 0 ? uSwim.x : uSwim.y);
      }
      vec2 dir = vec2(-sin(a), cos(a));
      vec2 q = p - c;
      vec2 lq = vec2(dot(q, dir), dot(q, vec2(-dir.y, dir.x)));
      // 尾鳍在身体后方左右摆
      if (lq.x < 0.0) lq.y -= 0.035 * sin(t * 7.5 + fi * 2.0) * clamp(-lq.x / 0.14, 0.0, 1.0);
      float u = lq.x / 0.12;
      float wProf = 0.045 * (1.0 - u * u) * (0.70 + 0.45 * smoothstep(-0.5, 0.6, u));
      float body = step(abs(u), 1.0) * (1.0 - smoothstep(0.72, 1.0, abs(lq.y) / max(wProf, 1e-3)));
      float tu = (-lq.x - 0.115) / 0.085;
      float tail = step(0.0, tu) * step(tu, 1.0) * (1.0 - smoothstep(0.55, 1.0, abs(lq.y) / (0.012 + 0.05 * tu)));
      float cov = max(body, tail) * vis;
      vec3 base = fi < 0.5 ? vec3(0.95, 0.34, 0.05) : (fi < 1.5 ? vec3(0.92, 0.90, 0.86) : vec3(0.98, 0.70, 0.12));
      // 注意：GLSL ES 3.0 里 patch 是保留字，斑纹变量不能叫这个名字
      vec3 spot = fi < 1.5 ? vec3(0.95, 0.12, 0.06) : vec3(0.30, 0.16, 0.05);
      float m = smoothstep(0.40, 0.52, a_noise(lq * 30.0 + fi * 7.0) + u * 0.15);
      vec3 kc = mix(base, spot, m) * (0.75 + 0.25 * (1.0 - abs(lq.y) / 0.06));
      col = mix(col, kc, cov * 0.78);
    }
    return col;
  }

  // 猫下水后，漂在水面的花瓣落叶被推开
  vec2 awayFromCats(vec2 c){
    vec2 o = vec2(0.0);
    for (int k = 0; k < 2; k++) {
      vec2 d = c - (k == 0 ? uCats.xy : uCats.zw);
      float dd = max(length(d), 1e-3);
      o += (d / dd) * exp(-dd * dd * 6.0) * 0.42 * (k == 0 ? uSwim.x : uSwim.y);
    }
    return o;
  }

  // 当季漂浮物：春落樱、夏荷叶莲花、秋红叶，随冬季前沿一起切换
  vec3 floaters(vec3 col, vec2 p, vec4 s, float t){
    for (int i = 0; i < 10; i++) {
      if (s.x < 0.01) break;
      float fi = float(i);
      float h1 = a_hash(vec2(fi, 1.7)), h2 = a_hash(vec2(fi, 4.3)), h3 = a_hash(vec2(fi, 9.1)), h4 = a_hash(vec2(fi, 12.9));
      float a = h1 * TAU + t * (0.05 + h2 * 0.06);
      vec2 c = vec2(cos(a), sin(a)) * (0.14 + h3 * 0.76);
      c += awayFromCats(c);
      vec2 q = rot2(h2 * TAU + t * 0.12 * (h1 - 0.5)) * (p - c);
      float cov = (1.0 - smoothstep(0.80, 1.0, length(q / vec2(0.058, 0.034)))) * s.x;
      col = mix(col, h4 < 0.5 ? vec3(1.0, 0.80, 0.86) : vec3(1.0, 0.93, 0.94), cov * 0.92);
    }
    for (int i = 0; i < 8; i++) {
      if (s.z < 0.01) break;
      float fi = float(i);
      float h1 = a_hash(vec2(fi, 2.9)), h2 = a_hash(vec2(fi, 5.6)), h3 = a_hash(vec2(fi, 8.2)), h4 = a_hash(vec2(fi, 15.4));
      float a = h1 * TAU + t * (0.04 + h2 * 0.05) * (h3 > 0.5 ? 1.0 : -1.0);
      vec2 c = vec2(cos(a), sin(a)) * (0.16 + h3 * 0.72);
      c += awayFromCats(c);
      vec2 q = rot2(h2 * TAU + t * 0.25 * (h1 - 0.5)) * (p - c);
      float cov = (1.0 - smoothstep(0.82, 1.0, length(q / vec2(0.078, 0.034)))) * s.z;
      vec3 lc = h4 < 0.34 ? vec3(0.86, 0.26, 0.04) : (h4 < 0.67 ? vec3(0.72, 0.09, 0.05) : vec3(0.92, 0.60, 0.07));
      lc *= 1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.012, abs(q.y)));
      col = mix(col, lc, cov * 0.94);
    }
    for (int i = 0; i < 3; i++) {
      if (s.y < 0.01) break;
      float fi = float(i);
      float a0 = fi * 2.2 + 0.6;
      vec2 c = vec2(cos(a0), sin(a0)) * (0.42 + fi * 0.08) + 0.025 * vec2(sin(t * 0.5 + fi), cos(t * 0.43 + fi * 2.0));
      float Rl = 0.24 - fi * 0.03;
      vec2 q = p - c;
      float d = length(q);
      float ang = atan(q.y, q.x) + t * (0.03 + fi * 0.01);
      // 叶柄处开一道缺口
      float notch = smoothstep(0.18, 0.30, abs(atan(sin(ang - fi), cos(ang - fi))));
      float leaf = (1.0 - smoothstep(Rl - 0.012, Rl, d)) * notch * s.y;
      float veins = 0.5 + 0.5 * cos(ang * 14.0);
      vec3 lc = mix(vec3(0.055, 0.26, 0.08), vec3(0.12, 0.44, 0.13), d / Rl + 0.12 * veins);
      lc = mix(lc, vec3(0.16, 0.50, 0.16), smoothstep(Rl - 0.035, Rl - 0.01, d) * 0.6);
      lc = mix(lc, vec3(0.04, 0.17, 0.05), 1.0 - smoothstep(0.012, 0.03, d));
      // 叶面上滚来滚去的水珠
      vec2 drop = Rl * 0.5 * vec2(cos(t * 0.4 + fi), sin(t * 0.4 + fi));
      lc += vec3(0.9, 1.0, 0.95) * exp(-dot(q - drop, q - drop) * 900.0) * 0.6;
      col = mix(col, lc, leaf * 0.96);
    }
    for (int i = 0; i < 2; i++) {
      if (s.y < 0.01) break;
      float fi = float(i);
      float a0 = 1.4 + fi * 3.0;
      vec2 c = vec2(cos(a0), sin(a0)) * (0.55 + fi * 0.12);
      vec2 q = p - c;
      float d = length(q);
      float ang = atan(q.y, q.x) + fi + t * 0.02;
      float petal = 0.55 + 0.45 * pow(abs(cos(ang * 4.0)), 0.5);
      float outer = (1.0 - smoothstep(0.085 * petal - 0.008, 0.085 * petal + 0.004, d)) * s.y;
      float petal2 = 0.6 + 0.4 * pow(abs(cos(ang * 4.0 + 0.39)), 0.5);
      float inner = (1.0 - smoothstep(0.05 * petal2 - 0.006, 0.05 * petal2 + 0.003, d)) * s.y;
      col = mix(col, mix(vec3(1.0, 0.86, 0.90), vec3(0.95, 0.45, 0.60), smoothstep(0.02, 0.085, d)), outer * 0.95);
      col = mix(col, vec3(0.98, 0.62, 0.74), inner * 0.95);
      col = mix(col, vec3(1.0, 0.85, 0.30), (1.0 - smoothstep(0.012, 0.02, d)) * s.y);
    }
    return col;
  }

  void main(){
    float r = length(vXZ);
    float rr = clamp(r / R, 0.0, 1.0);
    float phase = mod(atan(vXZ.y, vXZ.x) + TAU, TAU) / TAU;
    // 与表盘共用同一道季节前沿：指针扫到哪，水色就变到哪
    vec4 s = seasons(uStart + phase * uPeriods, phase, (a_noise(vXZ * 0.9) - 0.5) * 1.2);
    float thaw = thawMask(phase);
    s = mix(s, vec4(1.0, 0.0, 0.0, 0.0), thaw);
    float hot = s.w;

    vec3 H = swellH(vXZ) * vec3(0.5, 1.0, 1.0) + dropH(vXZ, hot);
    for (int i = 0; i < ${RIPPLES}; i++) H += ringH(vXZ, uRipples[i]);
    H += touchH(vXZ);
    vec3 N = normalize(vec3(-H.y * 0.022, 1.0, -H.z * 0.022));

    vec3 V = normalize(cameraPosition - vWorld);
    float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
    vec3 L = normalize(vec3(-4.2, 8.5, 6.0));
    vec3 Hv = normalize(L + V);

    // 池底：被水波折射的鹅卵石与光斑（温泉是不透明的乳白，看不到底）
    vec2 buv = vXZ + N.xz * 0.16;
    float pebble = a_fbm(buv * 3.4);
    float caust = pow(a_fbm(buv * 2.3 + vec2(uAnimTime * 0.05, -uAnimTime * 0.04)), 3.0) * 2.4;
    vec3 bottom = vec3(0.045, 0.150, 0.120) * s.x + vec3(0.025, 0.105, 0.140) * s.y + vec3(0.190, 0.082, 0.012) * s.z;
    bottom *= (0.55 + 0.95 * pebble) * mix(0.55, 1.15, rr);
    bottom += vec3(0.85, 1.0, 0.95) * caust * 0.30 * (1.0 - hot);

    // 夜空的倒影，越掠射越亮；秋天染上一层金草的暖色，乳白的温泉几乎不反光
    vec3 refl = mix(vec3(0.20, 0.25, 0.40), vec3(0.07, 0.10, 0.24), pow(clamp(reflect(-V, N).y, 0.0, 1.0), 0.6));
    refl = mix(refl, vec3(0.50, 0.30, 0.07), s.z * 0.62);
    vec3 col = mix(bottom, refl, clamp(fres * 1.25, 0.0, 1.0) * (0.9 - 0.72 * hot));
    vec3 body = vec3(0.060, 0.290, 0.250) * s.x + vec3(0.030, 0.220, 0.320) * s.y + vec3(0.360, 0.140, 0.022) * s.z;
    col = mix(col, body, 0.32);
    col = mix(col, vec3(0.90, 0.48, 0.56) * 0.42, s.x * 0.16 * smoothstep(0.55, 1.0, rr));

    // 温泉：青碧偏乳白，矿物纹慢慢打旋，中心透出一点暖光
    float milky = a_fbm(vXZ * 2.1 + vec2(uAnimTime * 0.04, uAnimTime * 0.03));
    vec3 hotCol = vec3(0.090, 0.370, 0.360) * (0.80 + 0.60 * milky)
      + vec3(0.55, 0.30, 0.10) * (1.0 - smoothstep(0.0, 0.95, rr)) * 0.22;
    col = mix(col, hotCol, hot);

    float spec = pow(max(dot(N, Hv), 0.0), 240.0);
    col += vec3(1.0, 0.94, 0.80) * spec * (1.2 + 1.2 * s.y) * (1.0 - 0.75 * hot);
    // 夏夜萤火落在水面的碎光
    float tw = smoothstep(0.80, 0.94, a_noise(vXZ * 6.5 + uAnimTime * 0.45))
      * (0.55 + 0.45 * sin(uAnimTime * 5.0 + vXZ.x * 21.0 + vXZ.y * 17.0));
    col += vec3(0.75, 1.0, 0.45) * tw * s.y * 0.55;

    float fish = clamp(1.0 - hot * 1.8, 0.0, 1.0);
    if (fish > 0.01) col = koi(col, vXZ + N.xz * 0.10, fish, uAnimTime);
    col = floaters(col, vXZ, s, uAnimTime);

    // 波峰提亮、波谷压暗，一圈圈水纹才看得见
    col += vec3(0.55, 0.78, 0.74) * max(H.x, 0.0) * 0.26;
    col *= 1.0 - clamp(-H.x, 0.0, 1.0) * 0.16;
    col = mix(col, col * 1.22 + vec3(0.02, 0.05, 0.05) * (1.0 - hot), smoothstep(0.80, 1.0, rr) * 0.55 * (1.0 - hot * 0.6));

    gl_FragColor = vec4(col, smoothstep(0.02, 0.30, uDialReveal));
  }
`;

const STEAM_VERT = /* glsl */ `
  attribute vec4 aSeed;
  uniform float uAnimTime, uDialReveal, uGustBoost;
  uniform vec2 uWindDir;
  uniform vec4 uStart, uPeriods;
  varying vec2 vUv;
  varying float vAlpha, vSeed;
  ${SEASON_GLSL}
  void main(){
    float life = 4.6 + aSeed.x * 2.0;
    float u = fract(uAnimTime / life + aSeed.y * 7.0);
    float ang = aSeed.z * 6.2831853;
    vec2 base = vec2(cos(ang), sin(ang)) * (0.10 + aSeed.w * 0.74);
    // 只有被冬季前沿扫过的那一片水潭在冒热气
    float phase = aSeed.z;
    float hot = seasons(uStart + phase * uPeriods, phase, 0.0).w * (1.0 - thawMask(phase));
    float size = (0.16 + 0.46 * u) * (0.8 + 0.5 * aSeed.y);
    vec2 sway = vec2(sin(uAnimTime * 0.6 + aSeed.x * 9.0 + u * 3.0), cos(uAnimTime * 0.47 + aSeed.y * 8.0 + u * 2.0))
      * (0.04 + 0.26 * u) + uWindDir * (0.10 + uGustBoost * 0.45) * u;
    vec4 mv = modelViewMatrix * vec4(base.x + sway.x, 0.10 + u * (1.35 + aSeed.x * 0.6), base.y + sway.y, 1.0);
    mv.xy += position.xy * size;
    vAlpha = hot * smoothstep(0.0, 0.18, u) * (1.0 - smoothstep(0.5, 1.0, u)) * smoothstep(0.25, 0.8, uDialReveal);
    vUv = uv;
    vSeed = aSeed.x;
    gl_Position = projectionMatrix * mv;
  }
`;

const STEAM_FRAG = /* glsl */ `
  varying vec2 vUv;
  varying float vAlpha, vSeed;
  uniform float uAnimTime;
  ${GLSL_NOISE}
  void main(){
    if (vAlpha < 0.004) discard;
    vec2 q = vUv * 2.0 - 1.0;
    float soft = exp(-dot(q, q) * 2.8);
    float n = a_fbm(vUv * 2.6 + vec2(vSeed * 11.0, vSeed * 3.0 - uAnimTime * 0.14));
    float a = soft * (0.45 + n) * vAlpha * 0.52;
    if (a < 0.004) discard;
    // 偏青灰的雾：落在白雪上是淡淡的蓝影子，落在夜色里是亮雾，两边都看得见
    gl_FragColor = vec4(vec3(0.66, 0.76, 0.90), a);
  }
`;

export function makePond(uniforms, rand) {
  const u = {
    ...uniforms,
    uRipples: { value: Array.from({ length: RIPPLES }, () => new THREE.Vector4(0, 0, -99, 0)) },
    uTouch: { value: new THREE.Vector4(99, 99, 0, 0) },
    uSwim: { value: new THREE.Vector2() }
  };
  const group = new THREE.Group();

  // 潭沿：从水下内壁升到沿口，再沿外坡落回表盘
  const { waterR, bankY, footR } = POND;
  const profile = [
    [waterR - 0.004, -0.06],
    [waterR - 0.004, bankY - 0.05],
    [waterR + 0.012, bankY + 0.004],
    [waterR + 0.04, bankY + 0.004],
    [waterR + 0.09, bankY + 0.002],
    [waterR + 0.125, bankY - 0.075],
    [footR, 0]
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const bankMat = new THREE.MeshStandardMaterial({
    color: "#3b3e44",
    roughness: 0.92,
    metalness: 0,
    side: THREE.DoubleSide
  });
  group.add(new THREE.Mesh(new THREE.LatheGeometry(profile, 96), bankMat));

  const waterMat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: WATER_VERT, fragmentShader: WATER_FRAG });
  const water = new THREE.Mesh(new THREE.CircleGeometry(waterR, 96), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.y = POND.waterY;
  group.add(water);

  // 温泉蒸汽：一组实例化公告板，升不升起由各自所在位置的冬季权重决定
  const steamGeo = new THREE.InstancedBufferGeometry();
  steamGeo.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  steamGeo.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  steamGeo.setIndex([0, 1, 2, 0, 2, 3]);
  const seeds = new Float32Array(STEAM * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = rand();
  steamGeo.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds, 4));
  steamGeo.instanceCount = STEAM;
  const steam = new THREE.Mesh(
    steamGeo,
    new THREE.ShaderMaterial({
      uniforms: u,
      vertexShader: STEAM_VERT,
      fragmentShader: STEAM_FRAG,
      transparent: true,
      depthWrite: false
    })
  );
  steam.frustumCulled = false;
  steam.renderOrder = 6; // 画在双猫之后，泡在温泉里的猫才会被热气蒙住
  group.add(steam);

  let rippleIdx = 0;
  let faded = false;
  return {
    group,
    bankMat,
    ripple(x, z, strength = 1) {
      const v = u.uRipples.value[rippleIdx];
      rippleIdx = (rippleIdx + 1) % RIPPLES;
      v.set(x, z, u.uAnimTime.value, strength);
    },
    touch(x, z, strength) {
      u.uTouch.value.set(x, z, strength, 1);
    },
    clearTouch() {
      u.uTouch.value.z = 0;
    },
    setSwim(whiteInWater, blackInWater) {
      u.uSwim.value.set(whiteInWater ? 1 : 0, blackInWater ? 1 : 0);
    },
    setReveal(amount) {
      const want = amount < 0.995;
      if (want === faded) return;
      faded = want;
      waterMat.transparent = want;
      waterMat.needsUpdate = true;
    }
  };
}
