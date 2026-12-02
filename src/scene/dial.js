import * as THREE from "three";
import { GLSL_NOISE, geometry } from "../engine/gl.js";
import { HEIGHT, HUB, RADIUS, SEASON_GLSL, TAU } from "./constants.js";

export function makeDial(scene, uniforms) {
  const BEZEL = RADIUS + 0.52;
  const dialRoot = new THREE.Group();
  scene.add(dialRoot);
  const fadeMats = [];

  const baseMat = new THREE.MeshBasicMaterial({ color: "#0c0d11" });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(BEZEL, BEZEL * 0.995, 0.3, 180, 1), baseMat);
  base.position.y = -0.16;
  dialRoot.add(base);
  fadeMats.push(baseMat);

  const lipMat = new THREE.MeshBasicMaterial({ color: "#2a2a2c" });
  const lip = new THREE.Mesh(new THREE.TorusGeometry(BEZEL - 0.01, 0.012, 6, 220), lipMat);
  lip.rotation.x = -Math.PI / 2;
  lip.position.y = -0.01;
  dialRoot.add(lip);
  fadeMats.push(lipMat);

  const surface = new THREE.Mesh(
    new THREE.PlaneGeometry(RADIUS * 2.03, RADIUS * 2.03),
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: true,
      vertexShader: `varying vec2 vXZ; void main(){vXZ=vec2(position.x,-position.y);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: /* glsl */ `
        varying vec2 vXZ;
        uniform vec4 uStart, uPeriods;
        uniform float uDialReveal;
        ${GLSL_NOISE}
        ${SEASON_GLSL}
        void main(){
          vec2 p=vXZ;
          float r=length(p);
          if(r>${RADIUS.toFixed(2)}||r<${HUB.toFixed(2)}) discard;
          float radNorm=(r-${HUB.toFixed(2)})/${(RADIUS - HUB).toFixed(2)};
          float rev=smoothstep(0.0,0.24,uDialReveal*1.24-radNorm);
          if(rev<0.01) discard;
          float phase=mod(atan(p.y,p.x)+6.2831853,6.2831853)/6.2831853;
          float seasonJitter=((a_noise(p*.72)*.68+a_noise(p*2.0)*.32)-.5)*2.;
          vec4 s=seasons(uStart+phase*uPeriods,phase,seasonJitter);
          float thaw=thawMask(phase);
          s=mix(s,vec4(1.,0.,0.,0.),thaw);
          vec3 c=vec3(.0015,.0024,.0015);
          float saBand=clamp(4.*s.y*(s.z+s.w),0.,1.);
          vec3 seasonCol=s.x*vec3(.058,.116,.036)+s.y*vec3(.038,.087,.008)+(s.z+s.w)*vec3(.188,.092,.025);
          c+=mix(seasonCol,vec3(.156,.132,.026),saBand*.48);
          float bump=a_fbm(p*1.9)+a_noise(p*6.3)*.14;
          c*=.63+.60*bump+.31*a_noise(p*12.4);
          c*=.88+.12*smoothstep(0.,2.7,r);
          c+=vec3(.14,.11,.035)*(seam(p)*.6+trail(p)*.5)*smoothstep(.9,3.8,r)*(s.x+s.y+s.z);
          float edgeGlow=smoothstep(0.0,0.16,rev)*(1.0-smoothstep(0.16,0.92,rev))*(1.0-smoothstep(0.94,1.0,uDialReveal));
          c+=vec3(.45,.34,.15)*edgeGlow;
          c*=mix(.72,1.,1.-smoothstep(5.82,6.109,r));
          gl_FragColor=vec4(c,rev);
        }
      `
    })
  );
  surface.rotation.x = -Math.PI / 2;
  surface.position.y = HEIGHT;
  dialRoot.add(surface);

  const marker = new THREE.Object3D();
  const minMat = new THREE.MeshBasicMaterial({ color: "#8d8a80" });
  const hourMat = new THREE.MeshBasicMaterial({ color: "#d9d3bd" });
  const dotMat = new THREE.MeshBasicMaterial({ color: "#e9e1c4" });
  fadeMats.push(minMat, hourMat, dotMat);

  const minute = new THREE.InstancedMesh(new THREE.BoxGeometry(0.05, 0.012, 0.2), minMat, 48);
  const hour = new THREE.InstancedMesh(new THREE.BoxGeometry(0.075, 0.014, 0.34), hourMat, 12);
  const dots = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.045, 0.045, 0.014, 16), dotMat, 12);

  let mi = 0;
  let hi = 0;
  for (let i = 0; i < 60; i++) {
    const angle = (i / 60) * TAU;
    const isHour = i % 5 === 0;
    const r = isHour ? RADIUS + 0.24 : RADIUS + 0.27;
    marker.position.set(r * Math.sin(angle), 4e-3, r * Math.cos(angle));
    marker.rotation.set(0, angle, 0);
    marker.scale.set(1, 1, 1);
    marker.updateMatrix();
    if (isHour) {
      hour.setMatrixAt(hi, marker.matrix);
      marker.position.set((RADIUS + 0.45) * Math.sin(angle), 4e-3, (RADIUS + 0.45) * Math.cos(angle));
      marker.updateMatrix();
      dots.setMatrixAt(hi++, marker.matrix);
    } else {
      minute.setMatrixAt(mi++, marker.matrix);
    }
  }
  dialRoot.add(minute, hour, dots);

  const hubGroup = new THREE.Group();
  dialRoot.add(hubGroup);
  for (const [radius, height, y, hex] of [
    [HUB, 0.17, 0.08, "#08090b"],
    [HUB * 0.987, 0.021, 0.177, "#0a0b0d"]
  ]) {
    const mat = new THREE.MeshBasicMaterial({ color: hex });
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 100), mat);
    ring.position.y = y;
    hubGroup.add(ring);
    fadeMats.push(mat);
  }
  const hubRings = [];
  for (const [radius, thickness, hex] of [
    [HUB * 0.99, 0.02, "#b6a87e"],
    [HUB * 0.57, 0.014, "#565549"]
  ]) {
    const mat = new THREE.MeshBasicMaterial({ color: hex });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, thickness, 6, 100), mat);
    ring.position.y = 0.19;
    ring.rotation.x = -Math.PI / 2;
    hubGroup.add(ring);
    hubRings.push({ mat, base: new THREE.Color(hex), glow: new THREE.Color("#ffe7a6") });
    fadeMats.push(mat);
  }

  hubGroup.userData.setGlow = (amount) => {
    const k = Math.max(0, Math.min(1, amount));
    for (const r of hubRings) {
      r.mat.color.copy(r.base).lerp(r.glow, k * 0.78);
    }
  };

  hubGroup.userData.setReveal = (amount) => {
    const k = Math.max(0, Math.min(1, amount));
    dialRoot.visible = k > 0.004;
    const isTrans = k < 0.995;
    for (const m of fadeMats) {
      if (m.transparent !== isTrans) {
        m.transparent = isTrans;
        m.depthWrite = !isTrans;
        m.needsUpdate = true;
      }
      m.opacity = k;
    }
  };

  return hubGroup;
}

export function makeHand(scene) {
  const hand = new THREE.Group();
  scene.add(hand);

  const stemMat = new THREE.MeshStandardMaterial({
    color: "#dac778",
    roughness: 0.58,
    emissive: "#8d651f",
    emissiveIntensity: 0.31
  });
  const kernelMat = new THREE.MeshStandardMaterial({
    color: "#eccb65",
    roughness: 0.59,
    emissive: "#b88423",
    emissiveIntensity: 0.34
  });
  const awnMat = new THREE.LineBasicMaterial({ color: "#f1cf78", transparent: true, opacity: 0.83 });

  const point = (r) =>
    new THREE.Vector3(r, 0.24 + 0.24 * (r / RADIUS) ** 1.65, 0.036 * (r / RADIUS) ** 2);

  const curve = new THREE.CatmullRomCurve3([point(0.9), point(2.5), point(4.3), point(5.75), point(6.45)]);
  hand.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 56, 0.016, 7, false), stemMat));

  const sphere = new THREE.SphereGeometry(1, 12, 8);
  const awns = [];
  for (let i = 0; i < 13; i++) {
    const length = i / 12;
    const center = point(5.45 + length * 0.93);
    const width = 0.031 + 0.052 * Math.sin(length * Math.PI);
    for (const sign of [-1, 1]) {
      const b = new THREE.Mesh(sphere, kernelMat);
      b.position.copy(center);
      b.position.z += sign * width * 0.66;
      b.scale.set(0.122 + width * 0.49, 0.033, width * 0.63);
      b.rotation.y = sign * (-0.34 - (1 - length) * 0.17);
      hand.add(b);
      awns.push(
        center.x + 0.06,
        center.y,
        center.z + sign * width,
        center.x + 0.33 + length * 0.1,
        center.y + 0.039,
        center.z + sign * width * 1.53
      );
    }
  }
  hand.add(new THREE.LineSegments(geometry({ position: [awns, 3] }), awnMat));

  let curGlow = 0;
  let curReveal = 1;

  function syncHand() {
    const k = curGlow;
    const r = curReveal;
    hand.visible = r > 0.01;
    const isTrans = r < 0.995;
    if (stemMat.transparent !== isTrans) {
      stemMat.transparent = isTrans;
      kernelMat.transparent = isTrans;
      stemMat.needsUpdate = true;
      kernelMat.needsUpdate = true;
    }
    stemMat.opacity = r;
    kernelMat.opacity = r;
    stemMat.emissiveIntensity = 0.31 + k * 0.95 + (1 - r) * 0.6;
    kernelMat.emissiveIntensity = 0.34 + k * 1.15 + (1 - r) * 0.8;
    awnMat.opacity = Math.min(1, 0.83 + k * 0.17) * r;
    const sc = 0.68 + 0.32 * r;
    hand.scale.set(sc, sc, sc);
  }

  hand.userData.setGlow = (amount) => {
    curGlow = Math.max(0, Math.min(1, amount));
    syncHand();
  };

  hand.userData.setReveal = (amount) => {
    curReveal = Math.max(0, Math.min(1, amount));
    syncHand();
  };

  return hand;
}
