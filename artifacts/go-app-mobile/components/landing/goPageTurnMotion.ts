import { Animated, Dimensions } from "react-native";
export type PageTurnState = { index: number; total: number; key: string; enabled: boolean };
export type PageTurnOptions = { state: () => PageTurnState; select: (index: number) => void; threshold: number };
/** Presentation only: selection remains owned by the existing carousel. No card copies or business writes. */
export function createGoPageTurn(read: () => PageTurnOptions) {
  const offset = new Animated.Value(0), listeners = new Set<() => void>();
  let view = { width: Math.max(1, Dimensions.get("window").width - 36), active: false, reduced: true };
  let phase: "idle" | "drag" | "awaiting" | "incoming" | "returning" = "idle";
  let revision = 0, alive = true, base = 0, dx = 0, ready = false;
  let origin: PageTurnState | null = null, pending: { index: number; key: string; direction: number } | null = null;
  let watchdog: ReturnType<typeof setTimeout> | null = null;
  const publish = (next: Partial<typeof view>) => {
    if (Object.entries(next).every(([key,value]) => view[key as keyof typeof view] === value)) return;
    view = { ...view, ...next }; listeners.forEach(listener => listener());
  };
  const clearWait = () => { if (watchdog !== null) clearTimeout(watchdog); watchdog = null; };
  const reset = () => { revision++; offset.stopAnimation(); offset.setValue(0); clearWait(); phase = "idle"; pending = null; origin = null; ready = false; publish({ active: false }); };
  const animateHome = (duration: number) => {
    const token = ++revision;
    Animated.timing(offset, { toValue: 0, duration, useNativeDriver: true }).start(result => {
      if (!alive || token !== revision || result?.finished === false) return;
      phase = "idle"; origin = null; publish({ active: false });
    });
  };
  const applyMove = () => {
    if (!ready || view.reduced || phase !== "drag" || !origin) return;
    const target = origin.index + (dx < 0 ? 1 : -1), resistance = target < 0 || target >= origin.total ? 0.15 : 0.85;
    offset.setValue(Math.max(-0.65, Math.min(0.65, base + dx / view.width * resistance)));
  };
  return {
    offset,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    snapshot: () => view,
    setWidth(width: number) { if (Number.isFinite(width) && width > 0) publish({ width }); },
    setReduced(reduced: boolean) {
      if (view.reduced === reduced) return;
      revision++; offset.stopAnimation(); offset.setValue(0); publish({ reduced, active: false });
      if (phase !== "drag") { phase = "idle"; pending = null; clearWait(); }
      base = 0; ready = true;
    },
    begin() {
      const current = read().state(); if (!alive || !current.enabled || current.total < 2) return;
      clearWait(); pending = null; const token = ++revision; origin = { ...current }; dx = 0; ready = false; phase = "drag";
      publish({ active: !view.reduced });
      offset.stopAnimation(value => {
        if (!alive || token !== revision || phase !== "drag") return;
        base = Number.isFinite(value) ? value : 0; ready = true; applyMove();
      });
    },
    move(distance: number) { if (phase === "drag" && Number.isFinite(distance)) { dx = distance; applyMove(); } },
    finish(distance: number) {
      if (phase !== "drag" || !origin) return;
      const options = read(), current = options.state(), start = origin;
      if (!current.enabled || current.key !== start.key || current.index !== start.index || current.total !== start.total) { reset(); return; }
      const direction = distance < -options.threshold ? 1 : distance > options.threshold ? -1 : 0;
      const target = current.index + direction;
      if (!direction || target < 0 || target >= current.total) {
        if (view.reduced) reset(); else { phase = "returning"; animateHome(140); }
        return;
      }
      if (view.reduced) { reset(); options.select(target); return; }
      // Commit the original selector once. Its real new card enters after React commits it.
      phase = "awaiting"; pending = { index: target, key: current.key, direction };
      watchdog = setTimeout(reset, 250); options.select(target);
    },
    sync() {
      const current = read().state();
      if (!current.enabled || origin && (current.key !== origin.key || current.total !== origin.total)) { if (phase !== "idle") reset(); return; }
      if (phase === "drag" && origin && current.index !== origin.index) { reset(); return; }
      if (phase !== "awaiting" || !pending) return;
      if (current.key !== pending.key) { reset(); return; }
      if (current.index !== pending.index) return;
      clearWait(); offset.setValue(pending.direction * 0.28); pending = null; phase = "incoming"; animateHome(180);
    },
    cancel: reset,
    mount() { alive = true; },
    dispose() { alive = false; listeners.clear(); reset(); },
  };
}
export type GoPageTurn = ReturnType<typeof createGoPageTurn>;
