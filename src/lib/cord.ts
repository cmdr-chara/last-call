export function coil(from: number, to: number, y: (x: number) => number, radius: (x: number) => number, pitch: number) {
  const points: string[] = [];
  const turns = Math.round((to - from) / pitch);
  const steps = turns * 20;
  for (let step = 0; step <= steps; step++) {
    const angle = (step / 20) * Math.PI * 2;
    const x = from + ((to - from) * step) / steps;
    const r = radius(x) * Math.min(1, step / 12, (steps - step) / 12);
    points.push(`${(x - Math.sin(angle) * r * 0.6).toFixed(1)} ${(y(x) - Math.cos(angle) * r).toFixed(1)}`);
  }
  return `M${points.join("L")}`;
}
