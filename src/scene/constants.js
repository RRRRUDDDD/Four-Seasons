import { angleFront } from "../engine/reveal.js";
import { cameraPath } from "../engine/timing.js";

export const TAU = Math.PI * 2;
export const RADIUS = 6.1;
export const HUB = 1.08;
export const DURATION = 30;
export const HEIGHT = 0;

export const SWEEPS = [-3.13, 3.12, 9.35, 15.63, 22.03];

// 各季的停驻时刻：取在该季扫盘即将完成处，指针与盘面同步且不残留上一季
export const SEASON_TARGETS = {
  spring: 2.85,
  summer: 9.31,
  autumn: 15.59,
  winter: 28.1
};

export const TL = {
  spring: SWEEPS[0],
  summer: SWEEPS[1],
  autumn: SWEEPS[2],
  winter: SWEEPS[3],
  fade: 28.9
};

export const palette = { label: "银河四季" };

export const fronts = SWEEPS.slice(0, -1).map((start, i) =>
  angleFront({
    t0: start,
    turnsPerSecond: 1 / (SWEEPS[i + 1] - start)
  })
);

export const camAt = cameraPath([
  [0, -0.045, 16.9, 9.7, 1.35],
  [11.5, -0.038, 16.85, 9.78, 1.36],
  [23.8, -0.031, 16.9, 9.75, 1.35],
  [30, -0.03, 16.9, 9.75, 1.35]
]);

export function sampleDisc(rand, inner, outer) {
  const theta = TAU * rand();
  const r = Math.sqrt(inner * inner + (outer * outer - inner * inner) * rand());
  return [r * Math.cos(theta), r * Math.sin(theta)];
}

export function getSeasonName(t) {
  if (t >= TL.winter) return "winter";
  if (t >= TL.autumn) return "autumn";
  if (t >= TL.summer) return "summer";
  return "spring";
}

export function getHandAngle(t) {
  if (t >= SWEEPS[SWEEPS.length - 1]) {
    const extra = (t - SWEEPS[SWEEPS.length - 1]) / 6.2;
    return TAU * (1 + extra);
  }
  const pass = Math.max(
    0,
    Math.min(
      SWEEPS.length - 2,
      SWEEPS.findLastIndex((start) => t >= start)
    )
  );
  const phase = Math.max(0, Math.min(1, (t - SWEEPS[pass]) / (SWEEPS[pass + 1] - SWEEPS[pass])));
  return TAU * phase;
}

export function getHandPhase(t) {
  return (((getHandAngle(t) / TAU) % 1) + 1) % 1;
}

export function computeForwardTurns(fromPhase, toPhase, minTurns = 0.85) {
  const rem = (((toPhase - fromPhase) % 1) + 1) % 1;
  return rem >= minTurns ? rem : 1 + rem;
}

export const SEASON_GLSL = /* glsl */ `
  uniform float uTime, uAngle, uThaw, uThawStart, uWinterMix;
  // 与雪面高度场共用的漂移波纹：让霜线、雪线、雪堆与脚印落在同一道起伏上
  float driftRipple(vec2 p){
    return .56 + .20 * sin(p.x * 1.92 + p.y * 1.31)
      + .13 * sin(p.y * 2.97 - p.x * 1.36 + 1.9)
      + .09 * sin(p.x * 4.13 + p.y * 3.23 + .5);
  }
  float sweepMask(float arrival, float tStart, float tEnd, float phase, float pre, float post, float jitter, float jScale) {
    float p = clamp(phase, 0., 1.);
    // 前沿必须与指针角度严格同步：指针扫到哪，季节就变到哪
    float front = smoothstep(-pre, post, uTime - (arrival + jitter * jScale));
    float wave = 0.5 + 0.5 * clamp(jitter, -1., 1.);
    float edgeStart = 0.008 + wave * 0.036;
    float edgeEnd = edgeStart + 0.082 + (1.0 - wave) * 0.028;
    float startEdge = smoothstep(edgeStart, edgeEnd, p);
    float closing = smoothstep(tEnd - 0.95, tEnd - 0.06, uTime);
    return front * mix(startEdge, 1., closing);
  }
  vec4 seasons(vec4 arrival, float phase, float jitter) {
    float g = sweepMask(arrival.y, ${SWEEPS[1].toFixed(2)}, ${SWEEPS[2].toFixed(2)}, phase, .08, .26, jitter, .12);
    float b = sweepMask(arrival.z, ${SWEEPS[2].toFixed(2)}, ${SWEEPS[3].toFixed(2)}, phase, .07, .24, jitter, .12);
    float w = sweepMask(arrival.w, ${SWEEPS[3].toFixed(2)}, ${SWEEPS[4].toFixed(2)}, phase, .08, .22, jitter, .12);
    return vec4(1. - g, max(0., g - b), max(0., b - w), w);
  }
  float thawMask(float phase) {
    if (uThaw <= 0.0001) return 0.0;
    float relPhase = mod(phase - uThawStart + 1.0, 1.0);
    float head = uThaw * 0.98;
    float edge = smoothstep(-0.02, 0.12, head - relPhase);
    float startEdge = smoothstep(0.0, 0.045, relPhase);
    float finish = smoothstep(0.86, 1.0, uThaw);
    return max(edge * mix(startEdge, 1.0, finish), finish) * smoothstep(0.0, 0.06, uThaw);
  }
  float trail(vec2 p){
    float d=mod(uAngle-atan(p.y,p.x)+12.5663706,6.2831853);
    return exp(-d*2.6)*smoothstep(0.,.05,d);
  }
  // 冬天：x = 落薄雪(0..1)，y = 积雪厚度(0..1)
  vec2 winter(float a, float phase, float jitter){
    float d = uTime - (a + jitter * .18);
    float wave = 0.5 + 0.5 * clamp(jitter, -1., 1.);
    float edgeStart = 0.008 + wave * 0.032;
    float edgeEnd = edgeStart + 0.078 + (1.0 - wave) * 0.026;
    float startEdge = smoothstep(edgeStart, edgeEnd, clamp(phase, 0., 1.));
    float closing = smoothstep(${(SWEEPS[4] - 0.95).toFixed(2)}, ${(SWEEPS[4] - 0.06).toFixed(2)}, uTime);
    float m = mix(startEdge, 1., closing);
    return vec2(smoothstep(0., .9, d), smoothstep(.12, .8, d)) * m;
  }
  float seam(vec2 p){
    float a=atan(p.y,p.x)-uAngle;
    return exp(-pow(sin(a)*10.,2.))*smoothstep(.1,.55,cos(a));
  }
`;
