/** Local measurements only. Expo/network/physical-device times are never inferred from HTTP status. */
export type SpaceTiming = {
  name: string;
  ms: number;
  at: string;
  kind: "first-in-session" | "warm";
  source: "ui-layout" | "storage" | "module";
};
const starts = new Map<string, number>(),
  seen = new Set<string>(),
  samples: SpaceTiming[] = [];
const now = () => globalThis.performance?.now?.() ?? Date.now();
export function beginSpaceTiming(name: string) {
  starts.set(name, now());
}
export function endSpaceTiming(name: string, source: SpaceTiming["source"]) {
  const start = starts.get(name);
  if (start === undefined) return;
  starts.delete(name);
  samples.push({
    name,
    ms: Math.round((now() - start) * 10) / 10,
    at: new Date().toISOString(),
    kind: seen.has(name) ? "warm" : "first-in-session",
    source,
  });
  seen.add(name);
  if (samples.length > 80) samples.shift();
}
export function spaceTimingReport() {
  return samples.map((s) => ({ ...s }));
}

export function measureNextSpaceFrame(...names: string[]) {
  const measure = () => names.forEach((n) => endSpaceTiming(n, "ui-layout"));
  if (typeof globalThis.requestAnimationFrame === "function") {
    const id = globalThis.requestAnimationFrame(measure);
    return () => globalThis.cancelAnimationFrame(id);
  }
  const id = setTimeout(measure, 0);
  return () => clearTimeout(id);
}

let timingOwner: string | null = null;
export function setSpaceTimingOwner(userId: string | null) {
  if (timingOwner === userId) return false;
  timingOwner = userId;
  starts.clear();
  seen.clear();
  samples.length = 0;
  return true;
}
