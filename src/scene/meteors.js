import * as THREE from "three";
import { addObj } from "../engine/gl.js";

const METEORS = [
  [2.2, 1.02, 0.93, 0.5, 17, 1.2],
  [6, 0.98, 0.97, 0.46, 20, 1.1],
  [9.6, 0.72, 0.92, 0.38, 15, 1],
  [13, 0.96, 0.95, 0.48, 22, 1.1],
  [16.4, 0.64, 0.96, 0.36, 18, 0.95],
  [28, 0.7, 0.95, 0.38, 17, 1.1]
];
const TRAIL = 420;

export function makeMeteors(scene, shared, rand) {
  const P = [];
  const M = [];
  const S = [];

  METEORS.forEach((m) => {
    for (let i = 0; i <= TRAIL; i++) {
      const head = i === TRAIL;
      P.push(head ? 1 : i / TRAIL, head ? 1 : 0, 0);
      M.push(...m.slice(0, 4), (m[4] * Math.PI) / 180, m[5]);
      S.push(rand(), rand(), rand(), rand());
    }
  });

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute("aM0", new THREE.Float32BufferAttribute(M.filter((_, i) => i % 6 < 3), 3));
  geo.setAttribute("aM1", new THREE.Float32BufferAttribute(M.filter((_, i) => i % 6 >= 3), 3));
  geo.setAttribute("aSeed", new THREE.Float32BufferAttribute(S, 4));

  const aspect = { value: 16 / 9 };
  const height = { value: 1080 };

  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime, uAspect: aspect, uH: height },
    transparent: false,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uTime, uAspect, uH;
      attribute vec3 aM0, aM1; attribute vec4 aSeed;
      varying float vA, vHead;
      vec2 path(float f){
        vec2 a = vec2(aM0.y * uAspect, aM0.z);
        vec2 d = vec2(-cos(aM1.y), -sin(aM1.y)) * aM1.x * uAspect;
        return a + d * f + vec2(0., -.03) * f * f;
      }
      void main(){
        float f = position.x, head = position.y;
        float prog = (uTime - aM0.x) / aM1.z;
        vec2 p; float a = 0., size = 0.;
        if (head > .5) {
          float on = step(0., prog) * step(prog, 1.);
          p = path(clamp(prog, 0., 1.));
          a = on * smoothstep(0., .08, prog) * (1. - smoothstep(.85, 1., prog));
          size = 5.5;
        } else {
          float te = aM0.x + f * aM1.z;
          float age0 = uTime - te;
          float age = max(age0, 0.);
          float life = .9 + 1.3 * aSeed.x;
          a = step(0., age0) * exp(-age * (2.4 - 1.2 * aSeed.y)) * (1. - smoothstep(life * .7, life, age));
          a *= smoothstep(0., .06, f) * (1. - smoothstep(.9, 1., f) * .5);
          a *= .7 + .3 * sin(uTime * (18. + 20. * aSeed.z) + aSeed.w * 40.);
          vec2 drift = (vec2(aSeed.z, aSeed.w) - .5) * .018 + vec2(.004, -.012 - .01 * aSeed.x);
          p = path(f) + drift * age + vec2(0., -.006) * age * age;
          p += (vec2(aSeed.y, aSeed.x) - .5) * .004;
          size = mix(2.6, 1.1, clamp(age / life, 0., 1.)) * (.7 + .6 * aSeed.y);
          a *= 1. + 2.5 * exp(-age * 14.);
          if (age0 < 0. || age > life) a = 0.;
        }
        vA = a; vHead = head;
        gl_PointSize = size * uH / 1080.;
        gl_Position = vec4(p.x / uAspect * 2. - 1., p.y * 2. - 1., .9995, 1.);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vA, vHead;
      void main(){
        vec2 q = gl_PointCoord * 2. - 1.;
        float d = dot(q, q);
        float s = vHead > .5 ? exp(-d * 3.) + exp(-d * 18.) : exp(-d * 4.);
        float a = s * vA;
        if (a < .004) discard;
        vec3 c = vHead > .5 ? vec3(1.) : mix(vec3(.75, .85, 1.), vec3(1., .92, .78), .4);
        gl_FragColor = vec4(c * a * (vHead > .5 ? 3.0 : 1.8), 1.);
      }
    `
  });

  const pts = addObj(scene, new THREE.Points(geo, mat), -19);
  return {
    aspect,
    height,
    setVisible(vis) {
      pts.visible = vis;
    }
  };
}
