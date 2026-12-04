import { clamp01 } from "./util.js";

export function cameraPath(keys) {
  const n = keys[0].length - 1;
  const idx = Array.from({ length: n }, (_, c) => c + 1);
  const tangents = keys.map((k, i) => {
    if (i === 0 || i === keys.length - 1) return idx.map(() => 0);
    const a = keys[i - 1];
    const b = keys[i + 1];
    return idx.map((c) => (b[c] - a[c]) / (b[0] - a[0]));
  });
  return (t, out) => {
    const target = out || new Array(n);
    target.length = n;
    if (t >= keys[keys.length - 1][0]) {
      const k = keys[keys.length - 1];
      for (let j = 0; j < n; j++) target[j] = k[j + 1];
      return target;
    }
    let i = 0;
    while (t > keys[i + 1][0]) i++;
    const dt = keys[i + 1][0] - keys[i][0];
    const s = clamp01((t - keys[i][0]) / dt);
    const h00 = 2 * s ** 3 - 3 * s ** 2 + 1;
    const h10 = s ** 3 - 2 * s ** 2 + s;
    const h01 = -2 * s ** 3 + 3 * s ** 2;
    const h11 = s ** 3 - s ** 2;
    for (let j = 0; j < n; j++) {
      const c = idx[j];
      target[j] =
        h00 * keys[i][c] + h10 * dt * tangents[i][j] + h01 * keys[i + 1][c] + h11 * dt * tangents[i + 1][j];
    }
    return target;
  };
}

export function placeOrbitCamera(camera, [az, dist, camY, lookY], portrait, { pull = 1.22, lift = 1, lookLift = 0.8 } = {}) {
  const d = dist * (portrait ? pull : 1);
  camera.position.set(Math.sin(az) * d, camY + (portrait ? lift : 0), Math.cos(az) * d);
  camera.lookAt(0, lookY + (portrait ? lookLift : 0), 0);
}
