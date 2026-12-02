import * as THREE from "three";
import { smooth } from "../engine/util.js";
import { canvasTex } from "../engine/gl.js";

const START = 0.3;
const LEAVE = 11.2;

function wingTex() {
  return canvasTex(64, 64, (g) => {
    const grad = g.createLinearGradient(0, 32, 60, 32);
    grad.addColorStop(0, "rgba(255,246,220,1)");
    grad.addColorStop(1, "rgba(255,255,250,.92)");
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(2, 30);
    g.bezierCurveTo(12, 0, 52, -4, 60, 14);
    g.bezierCurveTo(62, 26, 40, 32, 2, 33);
    g.fill();
    g.beginPath();
    g.moveTo(2, 34);
    g.bezierCurveTo(26, 36, 44, 44, 40, 56);
    g.bezierCurveTo(30, 64, 12, 52, 2, 38);
    g.fill();
    g.strokeStyle = "rgba(200,180,140,.5)";
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(2, 31);
    g.lineTo(52, 12);
    g.moveTo(2, 33);
    g.lineTo(34, 52);
    g.stroke();
  });
}

export function makeButterflies(scene) {
  const tex = wingTex();
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    alphaTest: 0.05
  });
  const wingGeo = new THREE.PlaneGeometry(0.24, 0.24).translate(0.12, 0, 0);

  const flies = [0, 1].map((i) => {
    const root = new THREE.Group();
    const pivot = new THREE.Group();
    const L = new THREE.Mesh(wingGeo, mat.clone());
    const R = new THREE.Mesh(wingGeo, mat.clone());
    R.scale.x = -1;
    for (const w of [L, R]) {
      w.rotation.x = -Math.PI / 2;
      const h = new THREE.Group();
      h.add(w);
      pivot.add(h);
    }
    root.add(pivot);
    scene.add(root);
    root.renderOrder = 4;
    return {
      root,
      hinges: pivot.children,
      wings: [L, R],
      i,
      boost: 0,
      scatterOff: new THREE.Vector3(),
      scatterVel: new THREE.Vector3()
    };
  });

  const posOf = (i, t, animT, mid, attract) => {
    const anchor =
      attract
        ? i === 0
          ? [mid[0] * 0.2 + attract[0] * 0.8, mid[1] * 0.2 + attract[1] * 0.8]
          : [mid[0] * 0.55 + attract[0] * 0.45, mid[1] * 0.55 + attract[1] * 0.45]
        : mid;
    const a = animT * (0.9 + 0.25 * i) + i * 2.1;
    const r = (i === 0 && attract ? 0.44 : 0.78) + 0.25 * Math.sin(animT * 0.7 + i);
    let x = anchor[0] + Math.cos(a) * r + 0.3 * Math.sin(animT * 1.7 + i * 3);
    let z = anchor[1] + Math.sin(a) * r * 0.7;
    let y = 0.48 + 0.22 * Math.sin(animT * 2.3 + i * 1.7) + 0.08 * Math.sin(animT * 5.1 + i);
    const away = smooth((t - LEAVE - i * 0.35) / 2.2);
    x += away * 4.5;
    y += away * 3.2;
    z -= away * 2.5;
    return [x, y, z, away];
  };

  return {
    getWorldPositions() {
      return flies.map((f) =>
        f.root.visible ? [f.root.position.x, f.root.position.y, f.root.position.z] : null
      );
    },
    scatter(idx) {
      const list = typeof idx === "number" ? [flies[idx]].filter(Boolean) : flies;
      for (const f of list) {
        if (!f.root.visible) continue;
        const a = Math.random() * Math.PI * 2;
        f.boost = 1.0;
        f.scatterVel.set(Math.cos(a) * 2.1, 1.85 + Math.random() * 0.8, Math.sin(a) * 2.1);
      }
    },
    update(t, mid, animT = t, attract = null, dt = 0.016, thaw = 0) {
      const stepDt = Math.min(0.06, Math.max(0.001, dt));
      const useThawSpring = thaw > 0.001;
      const tEff = useThawSpring ? 2.85 : t;
      const alreadyPresent = t >= START && t < LEAVE ? 1 : 0;
      const thawVis = useThawSpring ? Math.max(alreadyPresent, smooth((thaw - 0.38) / 0.52)) : 1;
      for (const f of flies) {
        f.scatterOff.addScaledVector(f.scatterVel, stepDt);
        f.scatterVel.multiplyScalar(Math.exp(-stepDt * 3.4));
        f.scatterOff.multiplyScalar(Math.exp(-stepDt * 1.55));
        f.boost = Math.max(0, f.boost - stepDt * 0.9);

        const [bx, by, bz, away] = posOf(f.i, tEff, animT, mid, attract);
        const [nx, , nz] = posOf(f.i, tEff, animT + 0.05, mid, attract);
        const x = bx + f.scatterOff.x;
        const y = Math.max(0.32, by + f.scatterOff.y);
        const z = bz + f.scatterOff.z;

        f.root.position.set(x, y, z);
        f.root.rotation.y = Math.atan2(nx + f.scatterOff.x + f.scatterVel.x * 0.12 - x, nz + f.scatterOff.z + f.scatterVel.z * 0.12 - z);
        const freq = 15 + f.boost * 14;
        const flap = 0.15 + 0.95 * (0.5 + 0.5 * Math.sin(animT * freq + f.i * 1.9));
        f.hinges[0].rotation.z = flap;
        f.hinges[1].rotation.z = -flap;
        const on = smooth((tEff - START - f.i * 0.4) / 0.8) * (1 - smooth((away - 0.6) / 0.4)) * thawVis;
        f.root.visible = on > 0.01;
        for (const w of f.wings) w.material.opacity = on;
      }
    }
  };
}
