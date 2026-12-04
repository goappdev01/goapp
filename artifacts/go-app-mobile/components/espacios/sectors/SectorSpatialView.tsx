import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import SpaceScene from "../SpaceScene.dom";
import { SpacePlan2D } from "../SpacePlan2D";
import { SpaceLoadingState } from "../SpaceLoadingState";
import {
  type SpaceIncident,
  type SurfaceAnchor,
  type RoomId,
  type SpatialSelectionEvent,
} from "../spatialTypes";
import { ROOM_SPAWNS, ROOM_VIEW_YAW } from "../rooms";
import { SectorButton, ui } from "./SectorUI";
import { beginSpaceTiming, endSpaceTiming } from "./spacePerformance";
export default function SectorSpatialView({
  mode,
  incidents,
  focus,
  onPoint,
  onIncident,
  onModeChange,
}: {
  mode: "2d" | "3d";
  incidents: SpaceIncident[];
  focus?: SurfaceAnchor | null;
  onPoint: (anchor: SurfaceAnchor) => void;
  onIncident: (id: string) => void;
  onModeChange: (mode: "2d" | "3d") => void;
}) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(
      null,
    ),
    [status, setStatus] = useState("loading"),
    [retry, setRetry] = useState(0),
    [requested, setRequested] = useState(mode === "3d"),
    [room, setRoom] = useState<RoomId | null>(focus?.roomId ?? null);
  const [roomFocus, setRoomFocus] = useState<{
    key: number;
    camera: SurfaceAnchor["camera"];
  } | null>(null);
  const focused = useMemo(
    () => (focus ? { key: Date.now(), camera: focus.camera } : null),
    [focus],
  );
  useEffect(() => {
    if (mode === "3d") setRequested(true);
  }, [mode]);
  useEffect(() => {
    if (focus) {
      setRoom(focus.roomId);
      setRoomFocus(null);
    }
  }, [focus]);
  useEffect(() => {
    if (mode === "3d" && status === "ready")
      endSpaceTiming("model-load", "ui-layout");
  }, [mode, status]);
  const onMessage = useCallback(
    (event: { nativeEvent: { data: string } }) => {
      try {
        const packet = JSON.parse(event.nativeEvent.data);
        if (packet.type !== "GO_ESPACIOS") return;
        const d = packet.data;
        if (
          d?.kind === "status" &&
          ["ready", "error"].includes(d.value?.kind)
        ) {
          setStatus(d.value.kind);
          if (d.value.kind === "ready")
            endSpaceTiming("model-load", "ui-layout");
        }
        if (
          d?.kind === "location" &&
          typeof d.value?.roomId === "string" &&
          d.value.roomId in ROOM_SPAWNS
        )
          setRoom(d.value.roomId);
        if (d?.kind === "event") {
          const selection = d.value as SpatialSelectionEvent;
          if (selection.kind === "surface") onPoint(selection.anchor);
          if (selection.kind === "incident") onIncident(selection.id);
        }
      } catch {
        console.info("GO_ESPACIOS_VIEWER_MESSAGE_INVALID");
      }
    },
    [onPoint, onIncident],
  );
  const scene = useMemo(
    () =>
      size && requested ? (
        <SpaceScene
          key={retry}
          active={mode === "3d"}
          incidents={incidents}
          provisionalAnchor={null}
          focusRequest={roomFocus ?? focused}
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
    [size, requested, mode, incidents, focused, roomFocus, onMessage, retry],
  );
  return (
    <View
      testID="space-sector-spatial"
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
      {/* Keep this same DOM instance and camera while the plan is displayed; pause its rendering. */}
      <View
        testID="space-retained-3d"
        pointerEvents={mode === "3d" ? "auto" : "none"}
        accessibilityElementsHidden={mode !== "3d"}
        importantForAccessibility={
          mode === "3d" ? "auto" : "no-hide-descendants"
        }
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          left: 0,
          right: 0,
          opacity: mode === "3d" ? 1 : 0,
        }}
      >
        {scene}
      </View>
      {mode === "2d" && (
        <View
          style={{ flex: 1 }}
          onLayout={() => endSpaceTiming("plan-load", "ui-layout")}
        >
          <SpacePlan2D
            title="Plano ilustrativo · Vivienda de prueba"
            incidents={incidents}
            selectedRoom={room}
            onRoom={(id) => {
              setRoom(id);
              setRoomFocus({
                key: Date.now(),
                camera: {
                  position: ROOM_SPAWNS[id],
                  yaw: ROOM_VIEW_YAW[id],
                  pitch: 0,
                },
              });
              onModeChange("3d");
            }}
            onIncident={(item) => onIncident(item.id)}
          />
        </View>
      )}
      {mode === "3d" && status === "loading" && (
        <View
          testID="space-model-loading"
          style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0 }}
        >
          <SpaceLoadingState />
        </View>
      )}
      {mode === "3d" && status === "error" && (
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
