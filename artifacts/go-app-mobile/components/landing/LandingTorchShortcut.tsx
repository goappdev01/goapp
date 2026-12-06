import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Camera, CameraView } from "expo-camera";
import { useIsFocused } from "expo-router";
import { AppState, Platform, StyleSheet, View } from "react-native";
import { createGoTorchController, deviceTorchPort } from "@/lib/goDeviceTools";
import { LandingQuickTool } from "./LandingQuickTool";

type Props = Omit<React.ComponentProps<typeof LandingQuickTool>, "kind" | "active" | "busy" | "onPress"> & {
  onError: (message: string) => void;
};

const cameraStartTimeoutMs = 8000;

export function LandingTorchShortcut(props: Props) {
  return useIsFocused() ? <TorchSession {...props} /> : null;
}

function TorchSession({ onError, ...shortcut }: Props) {
  const [hardware] = useState(() => {
    const port = deviceTorchPort();
    return { controller: createGoTorchController(port), useCamera: Platform.OS === "ios" && !port };
  });
  const [confirmed, setConfirmed] = useState(false);
  const [camera, setCamera] = useState<{ id: number; ready: boolean } | null>(null);
  const epoch = useRef(0);
  const permissionPrompt = useRef(false);
  const report = useRef(onError);

  useEffect(() => { report.current = onError; }, [onError]);

  useLayoutEffect(() => {
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active" || (state === "inactive" && permissionPrompt.current)) return;
      const id = ++epoch.current;
      setCamera(null);
      if (hardware.useCamera) return;
      void hardware.controller.stop().then(() => {
        if (epoch.current === id) setConfirmed(false);
      }).catch(() => {
        if (epoch.current === id) report.current("Comprueba la linterna en los controles del dispositivo.");
      });
    });
    return () => {
      ++epoch.current;
      subscription.remove();
      if (!hardware.useCamera) void hardware.controller.stop().catch(() => {});
    };
  }, [hardware]);

  useEffect(() => {
    if (!camera || camera.ready) return;
    const timeout = setTimeout(() => {
      if (epoch.current !== camera.id) return;
      ++epoch.current;
      setCamera(null);
      report.current("La cámara no está disponible para la linterna. Vuelve a intentarlo.");
    }, cameraStartTimeoutMs);
    return () => clearTimeout(timeout);
  }, [camera]);

  const toggle = async () => {
    if (AppState.currentState !== "active") return;
    const id = ++epoch.current;
    if (camera) {
      setCamera(null);
      return;
    }

    try {
      if (!hardware.useCamera) {
        const active = await hardware.controller.toggle();
        if (epoch.current === id) setConfirmed(active);
        return;
      }

      let permission = await Camera.getCameraPermissionsAsync();
      if (epoch.current !== id) return;
      if (!permission.granted && permission.canAskAgain) {
        permissionPrompt.current = true;
        try {
          permission = await Camera.requestCameraPermissionsAsync();
        } finally {
          permissionPrompt.current = false;
        }
      }
      if (epoch.current !== id) return;
      if (!permission.granted) {
        report.current("Concede a la app permiso de cámara en Ajustes para usar la linterna.");
        return;
      }
      if (AppState.currentState !== "active") {
        report.current("Permiso de cámara concedido. Pulsa Linterna para encenderla.");
        return;
      }
      setCamera({ id, ready: false });
    } catch (error) {
      if (epoch.current !== id) return;
      setConfirmed(hardware.controller.active);
      report.current(error instanceof Error ? error.message : "No se pudo iniciar la linterna.");
    }
  };

  return <>
    <LandingQuickTool {...shortcut} kind="torch" active={confirmed} busy={camera?.ready === false} onPress={toggle} />
    {camera && <View pointerEvents="none" accessibilityElementsHidden style={styles.cameraHost}>
      <CameraView key={camera.id} style={styles.camera} facing="back" mode="picture"
        // Expo exposes camera readiness, but cannot confirm the physical LED state.
        enableTorch={camera.ready}
        onCameraReady={() => {
          if (epoch.current === camera.id && AppState.currentState === "active") {
            setCamera(current => current?.id === camera.id && !current.ready ? { ...current, ready: true } : current);
          }
        }}
        onMountError={() => {
          if (epoch.current !== camera.id) return;
          ++epoch.current;
          setCamera(null);
          report.current("No se pudo abrir la cámara trasera para la linterna.");
        }}
      />
    </View>}
  </>;
}

const styles = StyleSheet.create({
  cameraHost: { position: "absolute", width: 1, height: 1, opacity: 0 },
  camera: { flex: 1 },
});
