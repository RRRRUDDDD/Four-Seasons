import * as THREE from "three";
import { GLSL_NOISE, addObj } from "../engine/gl.js";
import { SEASON_GLSL } from "./constants.js";
import { WIND_GLSL } from "./wind.js";
import { HEART, heartPoint } from "./cats.js";
import { MYLOVE } from "./data/mylovePoints.js";

const END = { m0: 20.2, m1: 23.2, a: [0.99, 0.96], b: [-0.02, 0.55] };
const PERMANENT_UNLOCK_T = 26.8;

const PATH_GLSL = /* glsl */ `
  vec2 meteorUV(float u){
    vec2 a = vec2(${END.a.join(",")}), b = vec2(${END.b.join(",")});
    return mix(a, b, u);
  }
`;

const meteorUV = (u) => {
  const [ax, ay] = END.a;
  const [bx, by] = END.b;
  return [ax + (bx - ax) * u, ay + (by - ay) * u];
};

export function makeEnding(scene, uniforms, rand, { groundY, camera }) {
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();

  const toScreen = (x, y, z) => {
    const v = new THREE.Vector3(x, y, z).project(camera);
    return [(v.x + 1) / 2, (v.y + 1) / 2];
  };
  const fromScreen = (sx, sy, dist) => {
    const v = new THREE.Vector3(sx * 2 - 1, sy * 2 - 1, 0.5)
      .unproject(camera)
      .sub(camera.position)
      .normalize();
    return camera.position.clone().add(v.multiplyScalar(dist));
  };
  const passU = (sx) => Math.min(1, Math.max(0, (END.a[0] - sx) / (END.a[0] - END.b[0])));

  const P = [];
  const SRC = [];
  const A = [];
  const S = [];

  const add = (x, z, kind, u) => {
    const y = groundY(x, z) + 6e-3;
    const [sx] = toScreen(x, y, z);
    const pu = Math.min(1, passU(sx + 0.1 + (rand() - 0.5) * 0.03));
    const te = END.m0 + pu * (END.m1 - END.m0) + 0.3 + rand() * 0.5;
    const [mx, my] = meteorUV(pu);
    const d = camera.position.distanceTo(new THREE.Vector3(x, y, z));
    const src = fromScreen(mx + (rand() - 0.5) * 0.01, my - 4e-3 - rand() * 0.012, d * (0.7 + rand() * 0.06));
    P.push(x, y, z);
    SRC.push(src.x, src.y, src.z);
    A.push(kind, u, te);
    S.push(rand(), rand(), rand(), rand());
  };

  const n = MYLOVE.length / 2;
  for (let i = 0; i < n; i++) add(MYLOVE[i * 2], MYLOVE[i * 2 + 1], 0, 0);

  for (const side of [-1, 1]) {
    for (let i = 0; i < 300; i++) {
      const u = i / 299;
      const [x, z] = heartPoint(u, side);
      const [x2, z2] = heartPoint(Math.min(1, u + 0.01), side);
      const nx = -(z2 - z);
      const nz = x2 - x;
      const L = Math.hypot(nx, nz) || 1;
      const off = (rand() - 0.5) * 0.1;
      add(x + (nx / L) * off, z + (nz / L) * off, 1, u);
    }
  }
  for (let i = 0; i < 600; i++) add(-3.6 + rand() * 7.6, 2.2 + rand() * 3, 2, 0);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute("aSrc", new THREE.Float32BufferAttribute(SRC, 3));
  geo.setAttribute("aInfo", new THREE.Float32BufferAttribute(A, 3));
  geo.setAttribute("aSeed", new THREE.Float32BufferAttribute(S, 4));

  const uGlow = { value: 0 };
  const uPermanent = { value: 0 };
  const uPermMix = { value: 0 };
  const dotM = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uGlow, uPermanent, uPermMix },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float uScale, uGlow, uPermanent, uPermMix;
      uniform vec4 uStart, uPeriods, uBurst;
      uniform vec3 uCursor;
      attribute vec3 aSrc, aInfo; attribute vec4 aSeed;
      varying vec3 vCol; varying float vA, vRot, vSparkle; varying vec4 vSeason;
      ${GLSL_NOISE}
      ${SEASON_GLSL}
      ${WIND_GLSL}
      float snowRipple(vec2 p) {
        return .56 + .20 * sin(p.x * 1.92 + p.y * 1.31)
          + .13 * sin(p.y * 2.97 - p.x * 1.36 + 1.9) + .09 * sin(p.x * 4.13 + p.y * 3.23 + .5);
      }
      void main(){
        float kind = aInfo.x;
        float fall = 2.2 + .6 * aSeed.z;
        float age = uTime - aInfo.z;
        float u = clamp(age / fall, 0., 1.);
        bool isPermanentLove = (uPermanent > 0.5) && (kind < 1.5);
        float isHeart = smoothstep(0.5, 1.0, kind) * (1. - step(1.5, kind));

        float phase = mod(atan(position.z, position.x) + 6.2831853, 6.2831853) / 6.2831853;
        vec4 arr = uStart + phase * uPeriods;
        float snowJitter = (snowRipple(position.xz) - .56) * 1.8;
        float seasonJitter = ((a_noise(position.xz * .72) * .68 + a_noise(position.xz * 2.0) * .32) - .5) * 2.;
        vec4 s = seasons(arr, phase, seasonJitter);
        vec2 wi = winter(arr.w, phase, snowJitter);
        float thaw = thawMask(phase);
        s = mix(s, vec4(1., 0., 0., 0.), thaw);
        float snowW = wi.y * (1. - thaw);
        float curSnowY = snowW * (position.y - 0.006);

        vec3 p = position;
        float size = .030 + .024 * aSeed.x * aSeed.x;
        vec3 rose = mix(vec3(.40, .05, .10), vec3(.52, .10, .15), aSeed.y);
        vec3 glowRose = mix(vec3(1., .30, .42), vec3(1., .42, .52), aSeed.y);
        vec3 col = rose;
        float a = 0.;
        float activeGlow = uGlow;
        vec4 seasonWeights = vec4(0., 0., 0., 1.);
        float rot = aSeed.y * 6.2831853;

        if (isPermanentLove) {
          seasonWeights = s;
          float snowBlend = smoothstep(0.15, 0.85, snowW);
          vec2 wind = windAt(position.xz, uAnimTime);
          wind /= 1. + .45 * length(wind);

          float springY = 0.35 + 0.024 * aSeed.x + sin(uAnimTime * 1.9 + aSeed.x * 14.) * 0.012;
          float summerY = 0.45 + 0.065 * aSeed.x + sin(uAnimTime * (1.35 + aSeed.z) + aSeed.w * 30.) * 0.032;
          float autumnY = 0.34 + 0.020 * aSeed.x + sin(uAnimTime * 2.3 + aSeed.y * 16.) * 0.010;
          float grassBaseY = 0.35 + 0.022 * aSeed.x;
          float seasonRestY = springY * s.x + summerY * s.y + autumnY * s.z + grassBaseY * s.w;
          p.y = max(mix(seasonRestY, curSnowY + 0.006, snowBlend), curSnowY + 0.006);

          vec2 ffDrift = vec2(
            sin(uAnimTime * (1.15 + .8 * aSeed.x) + aSeed.w * 24.),
            cos(uAnimTime * (0.95 + .7 * aSeed.y) + aSeed.z * 24.)
          ) * 0.026;
          p.xz += wind * (0.045 + 0.030 * aSeed.z) * s.x
                + ffDrift * s.y
                + wind * (0.085 + 0.050 * aSeed.x) * s.z;

          rot += sin(uAnimTime * 1.4 + aSeed.x * 18.) * 0.25 * s.x
               + (sin(uAnimTime * (2.6 + 2.0 * aSeed.z) + aSeed.w * 20.) * 0.45 + length(wind) * 0.65) * s.z;

          // 春：樱粉与奶白五瓣繁花（花蕊在片元着色器中点缀暖金）
          vec3 springCol = mix(vec3(1.0, .54, .72), vec3(1.0, .78, .87), aSeed.y);
          springCol = mix(springCol, vec3(1.0, .95, .94), step(.78, aSeed.z) * .85);
          springCol = mix(springCol, vec3(1.0, .44, .64), isHeart * .22);

          // 夏：仲夏萤火金绿微光（异步呼吸闪烁 + 沿爱心轮廓流动光波）
          float heartWave = isHeart * (.5 + .5 * sin(uAnimTime * 2.1 - aInfo.y * 12.56637));
          float ffPulse = .58 + .42 * pow(.5 + .5 * sin(uAnimTime * (1.5 + 2.4 * aSeed.z) + aSeed.w * 48.), 1.5);
          vec3 summerCol = mix(vec3(.78, 1.0, .44), vec3(1.0, .92, .46), aSeed.y);
          summerCol = mix(summerCol, vec3(1.0, .76, .44), step(.82, aSeed.z) * .65);
          summerCol *= .84 + .32 * ffPulse + .14 * heartWave;

          // 秋：红枫与柿红秋叶（在金色秋草上鲜明立体）
          vec3 autumnCol = mix(vec3(.84, .14, .10), vec3(.98, .32, .12), aSeed.y);
          autumnCol = mix(autumnCol, vec3(1.0, .58, .16), step(.74, aSeed.z) * .82);
          autumnCol = mix(autumnCol, vec3(.92, .18, .12), isHeart * .18);

          // 冬：雪上深玫瑰星尘（初霜薄雪期柔亮，积雪厚时沉入经典深玫瑰红）
          vec3 frostRose = mix(vec3(.82, .22, .34), vec3(.96, .38, .48), aSeed.y);
          vec3 winterCol = mix(frostRose, rose, snowBlend);

          col = springCol * s.x + summerCol * s.y + autumnCol * s.z + winterCol * s.w;

          float springSz = 1.34 + 0.16 * step(.72, aSeed.z);
          float summerSz = 1.32 + 0.20 * ffPulse;
          float autumnSz = 1.36 + 0.14 * aSeed.y;
          size *= springSz * s.x + summerSz * s.y + autumnSz * s.z + 1.0 * s.w;

          vec2 cDiff = position.xz - uCursor.xz;
          float cPush = uCursor.y * exp(-dot(cDiff, cDiff) * 1.45);
          vec2 bDiff = position.xz - uBurst.xy;
          float bDist = length(bDiff);
          float bRing = uBurst.w * exp(-pow((bDist - uBurst.z) * 3.0, 2.)) * (1. - smoothstep(0., 3.4, bDist));
          float interact = clamp(cPush * .65 + bRing * .85, 0., 1.2);
          p.y += interact * .055 * (1. - snowBlend * .55);
          col *= 1. + interact * .24;

          float handSeam = seam(position.xz);
          col += vec3(.28, .22, .12) * handSeam * .45;
          size *= 1. + handSeam * .14;

          if (age >= fall) {
            float flash = exp(-(age - fall) * 4.5);
            col = mix(col, glowRose, flash * 0.55) * (1. + flash * 0.35);
          }
          if (uThaw > 0.0001) {
            float relPhase = mod(phase - uThawStart + 1.0, 1.0);
            float th = max(smoothstep(-0.02, 0.14, uThaw * 0.98 - relPhase), smoothstep(0.86, 1.0, uThaw))
              * smoothstep(0.0, 0.06, uThaw);
            col = mix(col, vec3(1.0, .78, .88) * 1.15, sin(th * 3.14159265) * 0.42);
          }
          float seasonAmbient = 0.22 * s.x + 0.44 * s.y + 0.20 * s.z + mix(0.32, 0.16, snowBlend) * s.w;
          float permAmbient = seasonAmbient * uPermMix * (0.85 + 0.15 * sin(uAnimTime * 1.9));
          activeGlow = max(uGlow, permAmbient);
          a = .92;
        } else if (age >= 0. && u < 1.) {
          vec3 q = mix(aSrc, p, u);
          float w = 1. - u;
          q.x += sin(u * 8. + aSeed.x * 20.) * .07 * w;
          q.z += cos(u * 6. + aSeed.y * 20.) * .05 * w;
          p = q;
          a = smoothstep(0., .08, u) * (.75 + .2 * sin(uAnimTime * 16. + aSeed.w * 50.));
          if (kind > 1.5) a *= 1. - smoothstep(.30, .75, u + aSeed.x * .2);
          size *= .58;
          col = mix(glowRose * 1.3, rose * .85, smoothstep(.15, .55, u));
        } else if (age >= 0. && kind < 1.5) {
          float land = age - fall;
          float flash = exp(-land * 6.);
          col = mix(glowRose, rose, smoothstep(0., .4, land)) * (1. + flash * .5);
          size *= mix(.58, 1., smoothstep(0., .4, land));
          a = .92;
        }
        float tw = .78 + .22 * sin(uAnimTime * (2. + 3. * aSeed.z) + aSeed.w * 40.);
        float sparkle = pow(max(0., sin(uAnimTime * (1.3 + aSeed.x) + aSeed.y * 50.)), 24.) * step(.8, aSeed.z);
        col *= tw * (1. + .55 * activeGlow) + sparkle * .5;
        if (activeGlow > 0. && aSeed.w > .9 && kind < 1.5) {
          float k2 = fract(uAnimTime * .22 + aSeed.x);
          float riseH = .58 * seasonWeights.x + .88 * seasonWeights.y + .48 * seasonWeights.z + .50 * seasonWeights.w;
          p.y += k2 * riseH * (isPermanentLove ? max(activeGlow, 0.44) : activeGlow);
          vec2 wDrift = windAt(position.xz, uAnimTime);
          wDrift /= 1. + .45 * length(wDrift);
          p.xz += wDrift * k2 * (.36 * seasonWeights.x + .62 * seasonWeights.z);
          p.x += sin(k2 * 6. + aSeed.y * 9.) * (.04 + .05 * seasonWeights.y);
          p.z += cos(k2 * 5. + aSeed.x * 9.) * (.04 * seasonWeights.y);
          rot += k2 * (5.5 * seasonWeights.x + 8.5 * seasonWeights.z);
          a *= 1. - k2; size *= .74;
        }
        if (!isPermanentLove && uThaw > 0.0001 && a > 0.001) {
          float relPhase = mod(phase - uThawStart + 1.0, 1.0);
          float th = max(smoothstep(-0.02, 0.14, uThaw * 0.98 - relPhase), smoothstep(0.86, 1.0, uThaw))
            * smoothstep(0.0, 0.06, uThaw);
          p.y += th * (0.42 + 0.35 * aSeed.z);
          p.x += sin(th * 5.0 + aSeed.x * 18.0) * 0.08 * th;
          p.z += cos(th * 4.5 + aSeed.y * 18.0) * 0.06 * th;
          col = mix(col, glowRose * 1.4, th * 0.85);
          a *= 1.0 - smoothstep(0.05, 0.94, th);
        }
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        gl_PointSize = clamp(size * uScale / -mv.z, 0., 16.);
        vCol = col; vA = a; vSeason = seasonWeights; vRot = rot; vSparkle = sparkle;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vCol; varying float vA, vRot, vSparkle; varying vec4 vSeason;
      void main(){
        vec2 q = gl_PointCoord * 2. - 1.;
        float r2 = dot(q, q);
        if (r2 > 1.05) discard;
        float r = sqrt(r2);

        // 春：五瓣樱花 + 暖金花蕊
        float ang = atan(q.y, q.x) + vRot;
        float petalEdge = .66 + .32 * abs(cos(ang * 2.5));
        float springShape = 1. - smoothstep(petalEdge - .26, petalEdge, r);
        float stamen = 1. - smoothstep(.14, .32, r);
        vec3 springCol = mix(vCol, vec3(1., .88, .40), stamen * .78);

        // 夏：萤火虫亮核 + 柔和萤光光晕
        float ffCore = exp(-r2 * 7.5);
        float ffHalo = exp(-r2 * 2.1);
        float summerShape = clamp(ffCore * .85 + ffHalo * .58, 0., 1.) * (1. - smoothstep(.72, 1., r));
        vec3 summerCol = mix(vCol, vec3(1., 1., .88), ffCore * .68);

        // 秋：旋转红枫叶形 + 暖色叶脉微光
        float cs = cos(vRot), sn = sin(vRot);
        vec2 rq = mat2(cs, -sn, sn, cs) * q;
        float leafHalfW = .48 * max(0., 1. - rq.x * rq.x) * (1. + .18 * cos(rq.x * 5.2));
        float autumnShape = (1. - smoothstep(-.07, .11, abs(rq.y) - leafHalfW)) * (1. - smoothstep(.78, 1., abs(rq.x)));
        float vein = (1. - smoothstep(.0, .14, abs(rq.y))) * (1. - abs(rq.x)) * .22;
        vec3 autumnCol = vCol + vec3(.32, .18, .04) * vein;

        // 冬：玫瑰星尘晶粒 + 闪烁时十字星芒
        float winterDot = (1. - smoothstep(.45, 1., r2)) * .8 + exp(-r2 * 3.) * .2;
        float starCross = max(
          exp(-abs(q.y) * 9.5 - abs(q.x) * 2.2),
          exp(-abs(q.x) * 9.5 - abs(q.y) * 2.2)
        ) * vSparkle * .65;
        float winterShape = clamp(winterDot + starCross, 0., 1.);
        vec3 winterCol = mix(vCol, vec3(1., .78, .86), clamp(starCross * 1.1, 0., .75));

        float shape = springShape * vSeason.x
                    + summerShape * vSeason.y
                    + autumnShape * vSeason.z
                    + winterShape * vSeason.w;
        vec3 finalCol = springCol * vSeason.x
                      + summerCol * vSeason.y
                      + autumnCol * vSeason.z
                      + winterCol * vSeason.w;

        float al = shape * vA;
        if (al < .02) discard;
        gl_FragColor = vec4(finalCol, al);
      }
    `
  });
  const dotsPts = addObj(scene, new THREE.Points(geo, dotM), 2);

  const TRAIL2 = 1600;
  const TP = [];
  const TS = [];
  for (let i = 0; i <= TRAIL2; i++) {
    TP.push(i === TRAIL2 ? 1 : i / TRAIL2, i === TRAIL2 ? 1 : 0, 0);
    TS.push(rand(), rand(), rand(), rand());
  }
  const tg = new THREE.BufferGeometry();
  tg.setAttribute("position", new THREE.Float32BufferAttribute(TP, 3));
  tg.setAttribute("aSeed", new THREE.Float32BufferAttribute(TS, 4));

  const H = { value: 1080 };
  const meteorShader = (pass) =>
    new THREE.ShaderMaterial({
      uniforms: { uTime: uniforms.uTime, uH: H, uThaw: uniforms.uThaw },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: pass === "shade" ? THREE.NormalBlending : THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        uniform float uTime, uH, uThaw;
        attribute vec4 aSeed;
        varying float vA, vHead;
        const float M0 = ${END.m0.toFixed(2)}, M1 = ${END.m1.toFixed(2)};
        ${PATH_GLSL}
        void main(){
          float f = position.x, head = position.y;
          float prog = (uTime - M0) / (M1 - M0);
          vec2 p; float a = 0., size = 0.;
          if (head > .5) {
            p = meteorUV(clamp(prog, 0., 1.));
            a = step(0., prog) * step(prog, 1.) * smoothstep(0., .05, prog) * (1. - smoothstep(.9, 1., prog));
            size = 18.;
          } else {
            float age0 = uTime - (M0 + f * (M1 - M0));
            float age = max(age0, 0.);
            float life = 1.4 + 1.0 * aSeed.x;
            a = exp(-age * 1.6) * (1. - smoothstep(life * .6, life, age));
            a *= .65 + .35 * sin(uTime * (20. + 18. * aSeed.z) + aSeed.w * 40.);
            a *= 1. + 2.2 * exp(-age * 12.);
            float drop = max(0., age - .3);
            p = meteorUV(f) + (vec2(aSeed.z, aSeed.w) - .5) * (.006 + .02 * drop)
              + vec2(-.035, -.11 - .05 * aSeed.x) * drop;
            size = mix(2.6, 1.1, clamp(age / life, 0., 1.)) * (.7 + .6 * aSeed.y);
            if (age0 < 0. || age > life) a = 0.;
          }
          ${pass === "shade" ? "size *= 2.6; a *= .22;" : ""}
          a *= 1.0 - smoothstep(0.0, 0.25, uThaw);
          vA = a; vHead = head;
          gl_PointSize = size * uH / 1080.;
          gl_Position = vec4(p * 2. - 1., 0., 1.);
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vA, vHead;
        void main(){
          vec2 q = gl_PointCoord * 2. - 1.;
          float d = dot(q, q);
          ${
            pass === "shade"
              ? `float a = exp(-d * 2.5) * vA; if (a < .004) discard; gl_FragColor = vec4(.12, .03, .06, a);`
              : `float s = vHead > .5 ? exp(-d * 2.6) * .7 + exp(-d * 12.) : exp(-d * 4.);
                 float a = s * vA; if (a < .004) discard;
                 vec3 c = vHead > .5 ? vec3(1., .80, .84) : vec3(1., .36, .48);
                 gl_FragColor = vec4(c * a * (vHead > .5 ? 3.4 : 2.4), 1.);`
          }
        }
      `
    });
  const shadePts = addObj(scene, new THREE.Points(tg, meteorShader("shade")), 50);
  const glowPts = addObj(scene, new THREE.Points(tg, meteorShader("glow")), 51);

  const TW = 512;
  const TH = 256;
  const X0 = -3;
  const X1 = 1.2;
  const Z0 = 2.5;
  const Z1 = 4.8;
  const data = new Uint8Array(TW * TH * 4);
  const acc = new Float32Array(TW * TH);

  for (let i = 0; i < n; i++) {
    const cx = ((MYLOVE[i * 2] - X0) / (X1 - X0)) * TW;
    const cy = ((MYLOVE[i * 2 + 1] - Z0) / (Z1 - Z0)) * TH;
    for (let y = Math.floor(cy - 4); y <= cy + 4; y++) {
      for (let x = Math.floor(cx - 4); x <= cx + 4; x++) {
        if (x < 0 || y < 0 || x >= TW || y >= TH) continue;
        acc[y * TW + x] = Math.max(acc[y * TW + x], Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / 5));
      }
    }
  }
  for (let i = 0; i < TW * TH; i++) {
    data[i * 4] = Math.round(Math.min(1, acc[i]) * 255);
    data[i * 4 + 3] = 255;
  }

  const mask = new THREE.DataTexture(data, TW, TH, THREE.RGBAFormat);
  mask.magFilter = mask.minFilter = THREE.LinearFilter;
  mask.needsUpdate = true;
  uniforms.uTextMask.value = mask;
  uniforms.uTextBox.value.set(X0, Z0, X1 - X0, Z1 - Z0);

  const sxR = toScreen(0.6, 0.5, 3.6)[0];
  const sxL = toScreen(-2.55, 0.5, 3.6)[0];

  let permanent = false;

  return {
    count: P.length / 3 + TRAIL2,
    isPermanent() {
      return permanent;
    },
    setVisible(vis) {
      dotsPts.visible = vis;
      shadePts.visible = vis;
      glowPts.visible = vis;
    },
    setHeight(h) {
      H.value = h;
    },
    update(t, animT = t, dt = 0.016, canUnlock = true) {
      if (canUnlock && !permanent && t >= PERMANENT_UNLOCK_T) {
        permanent = true;
        uPermanent.value = 1;
      }
      if (permanent && uPermMix.value < 1) {
        uPermMix.value = Math.min(1, uPermMix.value + Math.max(0, dt) * 1.1);
      }

      if (permanent) {
        uniforms.uPenX.value = -99;
      } else {
        const tl = t - 3.3;
        const pu = (tl - END.m0) / (END.m1 - END.m0);
        const sx = END.a[0] + (END.b[0] - END.a[0]) * Math.min(1, Math.max(0, pu));
        const k = (sx - sxL) / (sxR - sxL);
        uniforms.uPenX.value = tl < END.m0 ? 99 : -2.55 + 3.15 * k;
      }
      uGlow.value =
        Math.min(1, Math.max(0, (t - HEART.t1 - 0.1) / 0.9)) *
        (0.85 + 0.15 * Math.sin(animT * 2.2));
    }
  };
}
