import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, View,
  type GestureResponderEvent, type PressableProps } from "react-native";
import { runGoPressAction } from "./goPressAction";

type Props = Omit<PressableProps, "onPress"> & {
  onPress?: (event: GestureResponderEvent) => void | Promise<unknown>;
  busy?: boolean;
  showActivity?: boolean;
  onActionError?: (error: unknown) => void;
};

/** Shared press feedback and an immediate, duplicate-safe wait state for async actions. */
export function GoPressable({ onPress, busy = false, showActivity = true, disabled, style, children, accessibilityState,
  onActionError, ...props }: Props) {
  const [running, setRunning] = useState(false);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const waiting = busy || running;

  const handlePress = (event: GestureResponderEvent) => {
    if (disabled || busy || inFlight.current || !onPress) return;
    runGoPressAction(inFlight, () => onPress(event), pending => {
      if (mounted.current) setRunning(pending);
    }, error => {
      if (!mounted.current) return;
      if (onActionError) onActionError(error);
      else Alert.alert("No se pudo completar", "Comprueba el estado antes de reintentar.");
    });
  };

  return <Pressable {...props} onPress={handlePress} disabled={disabled || waiting}
    accessibilityState={{ ...accessibilityState, disabled: !!disabled || waiting, busy: waiting }}
    style={state => [typeof style === "function" ? style(state) : style,
      state.pressed && styles.pressed, waiting && styles.waiting]}>
    {state => <>
      {typeof children === "function" ? children(state) : children}
      {waiting && showActivity && <View pointerEvents="none" style={styles.activity}>
        <ActivityIndicator size="small" color="#087deb" />
      </View>}
    </>}
  </Pressable>;
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.68 },
  waiting: { opacity: 0.78 },
  activity: { position: "absolute", top: 4, right: 4, borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.9)", padding: 2 },
});
