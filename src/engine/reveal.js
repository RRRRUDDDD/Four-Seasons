export function angleFront({ t0, startAngle = 0, turnsPerSecond }) {
  const TAU = Math.PI * 2;
  return (x, z) => {
    let a = Math.atan2(z, x) - startAngle;
    if (turnsPerSecond < 0) a = -a;
    a = ((a % TAU) + TAU) % TAU;
    return t0 + a / (TAU * Math.abs(turnsPerSecond));
  };
}
