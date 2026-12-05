import React, { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { AccessibilityInfo, Animated, type ViewProps } from "react-native";
import { createGoPageTurn, type GoPageTurn, type PageTurnOptions } from "./goPageTurnMotion";
export function useGoPageTurn(options: PageTurnOptions): GoPageTurn {
  const live = useRef(options); live.current = options;
  const turn = useRef<GoPageTurn | null>(null);
  if (!turn.current) turn.current = createGoPageTurn(() => live.current);
  const motion = turn.current;
  useLayoutEffect(() => { motion.sync(); });
  useEffect(() => {
    motion.mount(); let alive = true, receivedSettingEvent = false;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (alive && !receivedSettingEvent) motion.setReduced(value); }).catch(() => {});
    const listener = AccessibilityInfo.addEventListener("reduceMotionChanged", value => { receivedSettingEvent = true; if (alive) motion.setReduced(value); });
    return () => { alive = false; listener.remove(); motion.dispose(); };
  }, [motion]);
  return motion;
}
/** Replaces a View, never adds a layout container. Only this small layer rerenders on motion changes. */
export function GoPageTurnFrame({ turn, style, onLayout, motionActive = true, ...props }: ViewProps & { turn: GoPageTurn; motionActive?: boolean }) {
  const state = useSyncExternalStore(turn.subscribe, turn.snapshot, turn.snapshot);
  const measured = useRef(0);
  useLayoutEffect(() => { if (motionActive && measured.current > 0) turn.setWidth(measured.current); }, [motionActive, turn]);
  const animatedStyle = motionActive && state.active && !state.reduced ? {
    transform: [{ perspective: 900 }, { translateX: turn.offset.interpolate({ inputRange: [-1, 1], outputRange: [-state.width, state.width] }) },
      { rotateY: turn.offset.interpolate({ inputRange: [-1, 0, 1], outputRange: ["-5deg", "0deg", "5deg"] }) }],
    opacity: turn.offset.interpolate({ inputRange: [-1, 0, 1], outputRange: [0.45, 1, 0.45] }),
    shadowColor: "#000000", shadowOpacity: 0.14, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 3,
  } : undefined;
  return <Animated.View {...props} style={[style, animatedStyle]} onLayout={event => { measured.current = event.nativeEvent.layout.width; if (motionActive) turn.setWidth(measured.current); onLayout?.(event); }} />;
}
