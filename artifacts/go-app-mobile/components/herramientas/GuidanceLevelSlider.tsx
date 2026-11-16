import React, { useRef } from "react";
import { PanResponder, Platform, StyleSheet, View, type ViewProps } from "react-native";

interface GuidanceLevelSliderProps {
  value: number;
  label: string;
  valueText: string;
  onChange: (value: number) => void;
}

const THUMB_SIZE = 24;
const clampLevel = (value: number) => Math.max(1, Math.min(9, Math.round(value)));

export function GuidanceLevelSlider(props: GuidanceLevelSliderProps) {
  const width = useRef(0);
  const current = useRef(props);
  const gestureStart = useRef({ pageX: 0, localX: 0 });
  current.current = props;

  const update = (value: number) => {
    const next = clampLevel(value);
    if (next !== current.current.value) {
      // Keep consecutive gesture/accessibility events current before React renders.
      current.current = { ...current.current, value: next };
      current.current.onChange(next);
    }
  };
  const updateFromX = (x: number) => {
    if (width.current > THUMB_SIZE) {
      update(1 + 8 * (x - THUMB_SIZE / 2) / (width.current - THUMB_SIZE));
    }
  };
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_event, gesture) => Math.abs(gesture.dx) > Math.abs(gesture.dy),
    onPanResponderGrant: event => {
      gestureStart.current = { pageX: event.nativeEvent.pageX, localX: event.nativeEvent.locationX };
      updateFromX(gestureStart.current.localX);
    },
    onPanResponderMove: event => {
      // locationX can change origin when the touch crosses a child or the thumb.
      updateFromX(gestureStart.current.localX + event.nativeEvent.pageX - gestureStart.current.pageX);
    },
    onPanResponderTerminationRequest: () => false,
  })).current;

  const keyboardProps: Pick<ViewProps, "onKeyDown"> = Platform.OS === "web" ? {
    onKeyDown: event => {
      const key = event.nativeEvent.key;
      const delta = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[key];
      if (delta !== undefined || key === "Home" || key === "End") {
        event.preventDefault();
        update(key === "Home" ? 1 : key === "End" ? 9 : current.current.value + delta!);
      }
    },
  } : {};
  const progress = (props.value - 1) / 8;

  return (
    <View
      testID="guidance-level-slider"
      accessible
      focusable
      accessibilityRole="adjustable"
      accessibilityLabel={props.label}
      accessibilityValue={{ min: 1, max: 9, now: props.value, text: props.valueText }}
      aria-valuemin={1}
      aria-valuemax={9}
      aria-valuenow={props.value}
      aria-valuetext={props.valueText}
      aria-orientation="horizontal"
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={event => {
        const action = event.nativeEvent.actionName;
        if (action === "increment" || action === "decrement") {
          update(current.current.value + (action === "increment" ? 1 : -1));
        }
      }}
      onLayout={event => { width.current = event.nativeEvent.layout.width; }}
      {...keyboardProps}
      {...pan.panHandlers}
      style={s.slider}
    >
      <View pointerEvents="none" accessible={false} style={s.rail}>
        <View style={[s.fill, { width: `${progress * 100}%` }]} />
      </View>
      <View pointerEvents="none" accessible={false} style={s.thumbPosition}>
        <View style={[s.thumb, { left: `${progress * 100}%` }]} />
      </View>
    </View>
  );
}

// Herramientas keeps its white/beige surface in both system appearances.
const s = StyleSheet.create({
  slider: { height: 44, marginTop: 4, justifyContent: "center" },
  rail: { height: 4, marginHorizontal: THUMB_SIZE / 2, borderRadius: 2, backgroundColor: "#737E8B" },
  fill: { height: 4, borderRadius: 2, backgroundColor: "#245A8A" },
  thumbPosition: { position: "absolute", left: THUMB_SIZE / 2, right: THUMB_SIZE / 2, height: THUMB_SIZE },
  thumb: { position: "absolute", marginLeft: -THUMB_SIZE / 2, width: THUMB_SIZE, height: THUMB_SIZE, borderRadius: THUMB_SIZE / 2, backgroundColor: "#245A8A" },
});
