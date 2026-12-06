import { createContext } from "react";
/** The native presenter owns visibility; a layer never grants itself foreground access. */
export const GoScreenLayerActive = createContext(true);
export const GoScreenPresentationEpoch = createContext(0);
import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
const nativeLayers = new Set<symbol>(),
  listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());
const top = () => Array.from(nativeLayers).at(-1) ?? null;
/** Visibility only: does not present, dismiss or reorder a native window. */
export function useGoNativePresentation(visible: boolean) {
  const id = useRef(Symbol("native-presentation"));
  const current = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    top,
    () => null,
  );
  useLayoutEffect(() => {
    if (!visible) return;
    nativeLayers.add(id.current);
    changed();
    return () => {
      nativeLayers.delete(id.current);
      changed();
    };
  }, [visible]);
  return visible && current === id.current;
}
