export const GUSTS = [
  [1.8, 0.35],
  [5.4, 0.45],
  [7.9, 0.42],
  [10.8, 0.45],
  [12.3, 0.65],
  [13.4, 0.85],
  [14.4, 0.82],
  [15.4, 0.88],
  [16.5, 0.58],
  [18.4, 0.65],
  [19.6, 0.48],
  [20.8, 0.3]
];

const gustExpr = GUSTS.map(([t, a]) => `exp(-pow((t-${t.toFixed(2)})/.75,2.))*${a.toFixed(2)}`).join("+");

// 与 GLSL windDir 保持同一风向，供 CPU 侧微粒顺风飘散
export function windDirAt(t) {
  const a = 0.4 + 0.22 * Math.sin(t * 0.13 + 0.6) + 0.12 * Math.sin(t * 0.37 + 2.1);
  return [Math.cos(a), Math.sin(a)];
}

export const WIND_GLSL = /* glsl */ `
  uniform float uAnimTime, uGustBoost;
  // 季节底风：春微风 / 夏较静 / 秋渐起清风 / 冬转弱
  float windBase(float t){
    float s = .55;
    s = mix(s, .45, smoothstep(2.6, 4.2, t));
    s = mix(s, 1.05, smoothstep(9.6, 13.4, t));
    s = mix(s, .48, smoothstep(15.6, 17.6, t));
    return s;
  }
  float windGust(float t){ return ${gustExpr}; }
  vec2 windDir(float t){
    float a = .40 + .22 * sin(t * .13 + .6) + .12 * sin(t * .37 + 2.1);
    return vec2(cos(a), sin(a));
  }
  // 返回水平风向量：长度约 0..1.2，叠加互动阵风 uGustBoost
  vec2 windAt(vec2 p, float tAnim){
    vec2 d = windDir(tAnim), n = vec2(-d.y, d.x);
    float S = windBase(uTime) * (1. + windGust(uTime)) + uGustBoost * 1.45;
    float travel = tAnim * 1.55 + 1.2 * sin(tAnim * .21) + .6 * sin(tAnim * .53 + 1.);
    vec2 q = vec2(dot(p, d) - travel, dot(p, n));
    float pt = a_fbm(q * vec2(.34, .46) + vec2(3.1, 7.7));
    float gustPatch = smoothstep(.42, .80, pt);
    float fine = a_noise(q * vec2(1.4, 1.8) + vec2(tAnim * .7, -tAnim * .4));
    float w = S * (.10 + .62 * gustPatch + .16 * fine + uGustBoost * .35);
    return d * w + n * S * .10 * (fine - .5);
  }
`;
