import * as THREE from "three";
import { addObj } from "../engine/gl.js";
import { SEASON_GLSL } from "./constants.js";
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
      uniform float uAnimTime, uScale, uGlow, uPermanent, uPermMix;
      uniform vec4 uStart, uPeriods;
      attribute vec3 aSrc, aInfo; attribute vec4 aSeed;
      varying vec3 vCol; varying float vA;
      ${SEASON_GLSL}
      float snowRipple(vec2 p) {
        return .56 + .20 * sin(p.x * 1.92 + p.y * 1.31)
          + .13 * sin(p.y * 2.97 - p.x * 1.36 + 1.9) + .09 * sin(p.x * 4.13 + p.y * 3.23 + .5);
      }
      void main(){
        float kind = aInfo.x;
        float fall = 2.2 + .6 * aSeed.z;
        float age = uTime - aInfo.z;
        float u = clamp(age / fall, 0., 1.);
        bool isPermanentLove = (uPermanent > 0.5) && (kind < 0.5);

        float phase = mod(atan(position.z, position.x) + 6.2831853, 6.2831853) / 6.2831853;
        vec4 arr = uStart + phase * uPeriods;
        float snowJitter = (snowRipple(position.xz) - .56) * 1.8;
        vec2 wi = winter(arr.w, phase, snowJitter);
        float thaw = thawMask(phase);
        float snowW = wi.y * (1. - thaw);
        float curSnowY = snowW * (position.y - 0.006);

        vec3 p = position;
        float size = .030 + .024 * aSeed.x * aSeed.x;
        vec3 rose = mix(vec3(.40, .05, .10), vec3(.52, .10, .15), aSeed.y);
        vec3 meadowRose = mix(vec3(.88, .28, .44), vec3(1., .46, .58), aSeed.y);
        vec3 glowRose = mix(vec3(1., .30, .42), vec3(1., .42, .52), aSeed.y);
        vec3 col = rose;
        float a = 0.;
        float activeGlow = uGlow;

        if (isPermanentLove) {
          float snowBlend = smoothstep(0.15, 0.85, snowW);
          float grassRestY = 0.36 + 0.02 * aSeed.x + sin(uAnimTime * 1.6 + aSeed.x * 12.) * 0.012 * (1. - snowBlend);
          p.y = max(grassRestY, curSnowY + 0.006);
          col = mix(meadowRose, rose, snowBlend);
          if (age >= fall) {
            float flash = exp(-(age - fall) * 4.5);
            col = mix(col, glowRose, flash * 0.55) * (1. + flash * 0.35);
          }
          if (uThaw > 0.0001) {
            float relPhase = mod(phase - uThawStart + 1.0, 1.0);
            float th = max(smoothstep(-0.02, 0.14, uThaw * 0.98 - relPhase), smoothstep(0.86, 1.0, uThaw))
              * smoothstep(0.0, 0.06, uThaw);
            col = mix(col, glowRose * 1.15, sin(th * 3.14159265) * 0.38);
          }
          float permAmbient = mix(0.48, 0.16, snowBlend) * uPermMix * (0.85 + 0.15 * sin(uAnimTime * 1.9));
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
          p.y += k2 * .5 * activeGlow; p.x += sin(k2 * 6. + aSeed.y * 9.) * .04;
          a *= 1. - k2; size *= .7;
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
        gl_PointSize = clamp(size * uScale / -mv.z, 0., 12.);
        vCol = col; vA = a;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vCol; varying float vA;
      void main(){
        vec2 q = gl_PointCoord * 2. - 1.;
        float r2 = dot(q, q);
        float al = (smoothstep(1., .45, r2) * .8 + exp(-r2 * 3.) * .2) * vA;
        if (al < .02) discard;
        gl_FragColor = vec4(vCol, al);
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
