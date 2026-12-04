import React, { useState, useMemo } from "react";
import { View, Text, useWindowDimensions } from "react-native";
import { GoPressable as Pressable } from "@/components/ui/GoPressable";
import { Feather } from "@expo/vector-icons";
import { GoAiIdentity } from "@/components/ai/GoAiIdentity";
import { SpaceOrbitLabel, useSpaceOrbitTypography } from "./SpaceOrbitLabel";
import {
  spaceCaptureOrbitLayout,
  spaceCaptureOrbitPositions,
  spaceSectorOrbitLayout,
  spaceContextOrbitLayout,
  spaceOrbitLayout,
  spaceOrbitPositions,
} from "./spaceOrbit";

export type OrbitAction = {
  id: string;
  label: string;
  icon: React.ComponentProps<typeof Feather>["name"];
  color?: string;
};
type Props = {
  actions: readonly OrbitAction[];
  variant: "landing" | "capture" | "context" | "sector";
  availableHeight?: number;
  navigationSide?: "left" | "right";
  navigationBottomOffset?: number;
  onAction: (id: string) => void | Promise<unknown>;
  onGoAi: () => void;
  badgeCounts?: Record<string, number>;
  busy?: boolean;
  testPrefix?: string;
};

/** Shared GO Espacios orbital wheel for the module landing and capture actions. */
export function SpaceOrbitWheel({
  actions,
  variant,
  onAction,
  onGoAi,
  badgeCounts = {},
  busy = false,
  testPrefix = "space-orbit",
  availableHeight,
  navigationSide = "right",
  navigationBottomOffset = 48,
}: Props) {
  const window = useWindowDimensions();
  const [size, setSize] = useState({
    width: window.width,
    height: window.height,
  });
  const width = size.width;
  const isSector = variant === "sector";
  const sectorLayout = useMemo(
    () =>
      isSector
        ? spaceSectorOrbitLayout(
            width,
            availableHeight ?? size.height,
            actions.length,
            navigationSide,
            navigationBottomOffset,
          )
        : null,
    [
      isSector,
      width,
      availableHeight,
      size.height,
      actions.length,
      navigationSide,
      navigationBottomOffset,
    ],
  );
  const isContext = variant === "context";
  const isCapture = variant === "capture" || isContext;
  const contextLayout = isContext
    ? spaceContextOrbitLayout(width, actions.length)
    : null;
  const visualScale = contextLayout?.scale ?? 1;
  const layout =
    sectorLayout ??
    contextLayout ??
    (isCapture
      ? spaceCaptureOrbitLayout(width)
      : spaceOrbitLayout(width, size.height));
  const stations = sectorLayout
    ? sectorLayout.positions
    : isContext
      ? actions.map((action, index) => {
          const a = -Math.PI / 2 + (index * 2 * Math.PI) / actions.length;
          return {
            ...action,
            x: layout.centerX + Math.cos(a) * layout.radius,
            y: layout.centerY + Math.sin(a) * layout.radius,
          };
        })
      : isCapture
        ? spaceCaptureOrbitPositions(width, actions.length)
        : spaceOrbitPositions(width, size.height);
  const diameter = layout.diameter;
  const typography = useSpaceOrbitTypography(
    diameter / visualScale,
    actions.map((action) => action.label),
  );
  const stageStyle = sectorLayout
    ? {
        width: "100%" as const,
        height: sectorLayout.stageHeight,
        position: "relative" as const,
      }
    : isCapture
      ? {
          width: "100%" as const,
          height: layout.minHeight,
          position: "relative" as const,
        }
      : {
          flexGrow: 1,
          minHeight: layout.minHeight,
          position: "relative" as const,
        };

  return (
    <View
      testID={`${testPrefix}-wheel`}
      onLayout={(event) => {
        const { width: nextWidth, height: nextHeight } =
          event.nativeEvent.layout;
        setSize((current) =>
          nextWidth > 0 &&
          (current.width !== nextWidth ||
            (!isCapture && current.height !== nextHeight))
            ? {
                width: nextWidth,
                height: isCapture ? current.height : nextHeight,
              }
            : current,
        );
      }}
      style={stageStyle}
    >
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          left: layout.centerX - layout.radius,
          top: layout.centerY - layout.radius,
          width: layout.radius * 2,
          height: layout.radius * 2,
          borderRadius: layout.radius,
          borderWidth: 3 * visualScale,
          borderColor: "#cfe8ff",
        }}
      />
      {actions.map((action, index) => {
        const station = stations[index];
        if (!station) return null;
        const count = badgeCounts[action.id] ?? 0;
        return (
          <Pressable
            key={action.id}
            testID={`${testPrefix}-${action.id}`}
            accessibilityRole="button"
            accessibilityLabel={`${action.label}${count ? `, ${count}` : ""}`}
            disabled={busy}
            onPress={() => onAction(action.id)}
            style={{
              position: "absolute",
              left: station.x - diameter / 2,
              top: station.y - diameter / 2,
              width: diameter,
              height: diameter,
              borderRadius: diameter / 2,
              borderWidth: 2 * visualScale,
              borderColor: isSector ? (action.color ?? "#dcebf6") : "#fff",
              backgroundColor: "#fff",
              shadowColor: "#2776b0",
              shadowOpacity: 0.22,
              shadowRadius: 8 * visualScale,
              shadowOffset: { width: 0, height: 4 * visualScale },
              elevation: 3,
              alignItems: "center",
              justifyContent: "center",
              paddingHorizontal: 3 * visualScale,
              paddingBottom: isSector ? 6 : 0,
              gap: 2 * visualScale,
            }}
          >
            <Feather
              name={action.icon}
              size={
                (isSector
                  ? diameter >= 80
                    ? 20
                    : 18
                  : isCapture
                    ? diameter / visualScale >= 70
                      ? 24
                      : 21
                    : diameter >= 80
                      ? 27
                      : 23) * visualScale
              }
              color={isSector ? (action.color ?? "#17365f") : "#17365f"}
            />
            <SpaceOrbitLabel
              label={action.label}
              {...typography}
              base={typography.base * visualScale}
              fontSize={
                typography.fontSize * visualScale * (isSector ? 0.96 : 1)
              }
              onMeasure={(word, width) =>
                typography.onMeasure(word, width / visualScale)
              }
            />
            {!!count && (
              <View
                style={{
                  position: "absolute",
                  right: -1,
                  top: -1,
                  minWidth: 21,
                  height: 21,
                  borderRadius: 11,
                  backgroundColor: "#087deb",
                  paddingHorizontal: 3,
                  justifyContent: "center",
                  alignItems: "center",
                }}
              >
                <Text
                  style={{ color: "#fff", fontSize: 10, fontWeight: "800" }}
                >
                  {count}
                </Text>
              </View>
            )}
          </Pressable>
        );
      })}
      <Pressable
        testID={`${testPrefix}-go`}
        accessibilityRole="button"
        accessibilityLabel="Hablar o escribir a GO IA"
        busy={busy}
        disabled={busy}
        onPress={onGoAi}
        style={{
          position: "absolute",
          left: layout.centerX - layout.goDiameter / 2,
          top: layout.centerY - layout.goDiameter / 2,
          width: layout.goDiameter,
          height: layout.goDiameter,
          borderRadius: layout.goDiameter / 2,
          backgroundColor: "#f9cb55",
          borderWidth: 5 * visualScale,
          borderColor: "#fff2ba",
          shadowColor: "#2875b3",
          shadowOpacity: 0.3,
          shadowRadius: 14 * visualScale,
          shadowOffset: { width: 0, height: 5 * visualScale },
          elevation: 4,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <GoAiIdentity
          testID={`${testPrefix}-go-identity`}
          size={layout.goDiameter - 8 * visualScale}
        />
      </Pressable>
    </View>
  );
}
