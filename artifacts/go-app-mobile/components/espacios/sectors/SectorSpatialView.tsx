import React, { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import SpaceScene from "../SpaceScene.dom";
import { SpacePlan2D, PLAN_ROOMS } from "../SpacePlan2D";
import {
  DEMO_MODEL_VERSION,
  type SpaceIncident,
  type SurfaceAnchor,
  type CameraPose,
  type SpatialSelectionEvent,
} from "../spatialTypes";
import { ROOM_SPAWNS, ROOM_VIEW_YAW } from "../rooms";
import { exampleAnchor } from "./horizonData";
import { SectorButton, ui } from "./SectorUI";
import { beginSpaceTiming, endSpaceTiming } from "./spacePerformance";
export default function SectorSpatialView({
  mode,
  incidents,
  focus,
  onPoint,
  onIncident,
}: {
  mode: "2d" | "3d";
  incidents: SpaceIncident[];
  focus?: SurfaceAnchor | null;
  onPoint: (anchor: SurfaceAnchor) => void;
  onIncident: (id: string) => void;
}) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(
      null,
    ),
    [status, setStatus] = useState("loading"),
    [retry, setRetry] = useState(0);
  const onMessage = useCallback(
    (event: { nativeEvent: { data: string } }) => {
      try {
        const packet = JSON.parse(event.nativeEvent.data);
        if (packet.type !== "GO_ESPACIOS") return;
        const d = packet.data;
        if (d?.kind === "status") {
          setStatus(d.value.kind);
          if (d.value.kind === "ready")
            endSpaceTiming("model-load", "ui-layout");
        }
        if (d?.kind === "event") {
          const selection = d.value as SpatialSelectionEvent;
          if (selection.kind === "surface") onPoint(selection.anchor);
          if (selection.kind === "incident") onIncident(selection.id);
        }
      } catch {
        setStatus("error");
      }
    },
    [onPoint, onIncident],
  );
  const focused = useMemo(
    () => (focus ? { key: Date.now(), camera: focus.camera } : null),
    [focus],
  );
  const scene = useMemo(
    () =>
      size ? (
        <SpaceScene
          key={retry}
          active
          incidents={incidents}
          provisionalAnchor={null}
          focusRequest={focused}
          overviewToken={0}
          dom={{
            useExpoDOMWebView: false,
            scrollEnabled: false,
            bounces: false,
            onMessage,
            style: size,
            containerStyle: size,
          }}
        />
      ) : null,
    [size, incidents, focused, onMessage, retry],
  );
  if (mode === "2d")
    return (
      <View
        onLayout={() => endSpaceTiming("plan-load", "ui-layout")}
        style={{ flex: 1, minHeight: 1 }}
      >
        <SpacePlan2D
          title="Plano ilustrativo · Vivienda de prueba"
          incidents={incidents}
          onRoom={(room) => {
            const r = PLAN_ROOMS.find((x) => x.id === room)!;
            const a = exampleAnchor(room);
            onPoint({
              ...a,
              surfaceId: room + ".suelo",
              point: { x: r.x + r.width / 2, y: 0, z: r.z + r.depth / 2 },
              normal: { x: 0, y: 1, z: 0 },
              camera: {
                position: ROOM_SPAWNS[room],
                yaw: ROOM_VIEW_YAW[room],
                pitch: -0.5,
              },
            });
          }}
          onIncident={(item) => onIncident(item.id)}
        />
      </View>
    );
  return (
    <View
      style={{ flex: 1, minHeight: 1 }}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (width > 0 && height > 0)
          setSize((old) =>
            old?.width === width && old.height === height
              ? old
              : { width, height },
          );
      }}
    >
      {scene}
      {status === "loading" && (
        <View
          pointerEvents="none"
          style={{ position: "absolute", top: 20, left: 20 }}
        >
          <ActivityIndicator />
          <Text style={ui.muted}>Abriendo modelo…</Text>
        </View>
      )}
      {status === "error" && (
        <View
          style={{
            position: "absolute",
            top: 20,
            left: 16,
            right: 16,
            backgroundColor: "#fff",
            padding: 12,
          }}
        >
          <Text style={ui.error}>El visor no pudo abrirse.</Text>
          <SectorButton
            label="Reintentar"
            onPress={() => {
              beginSpaceTiming("model-load");
              setStatus("loading");
              setRetry((x) => x + 1);
            }}
          />
        </View>
      )}
    </View>
  );
}
