export function allocatePort(used: number[], min: number, max: number): number {
  const set = new Set(used);
  for (let p = min; p <= max; p++) if (!set.has(p)) return p;
  throw new Error("no free port in range");
}
