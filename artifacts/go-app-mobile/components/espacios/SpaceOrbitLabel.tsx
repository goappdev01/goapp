import React, { useEffect, useState } from "react";
import { Platform, Text, View } from "react-native";
import { spaceOrbitLabelLines } from "./spaceOrbit";

/** One measured type size for the entire wheel, including its longest reference words. */
export function useSpaceOrbitTypography(
  diameter: number,
  labels: readonly string[],
) {
  const base = diameter >= 95 ? 24 : 22,
    words = [...new Set(labels.flatMap(spaceOrbitLabelLines))];
  const signature = words.join("|");
  const [widths, setWidths] = useState<Record<string, number>>({});
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const context = document.createElement("canvas").getContext("2d");
    if (!context) return;
    context.font = `800 ${base}px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif`;
    setWidths(
      Object.fromEntries(
        words.map((word) => [word, context.measureText(word).width]),
      ),
    );
  }, [signature, base]);
  const measured = Math.max(0, ...words.map((word) => widths[word] ?? 0));
  // The text lives inside the circle border and padding: reserve those 8 px plus a 4 px safety inset.
  const usableWidth = Math.max(1, diameter - 12);
  const fontSize = measured
    ? Math.min(base, (base * usableWidth) / measured)
    : Math.min(base, usableWidth / 5.5);
  return {
    base,
    fontSize,
    onMeasure: (word: string, width: number) => {
      if (width > 0)
        setWidths((current) =>
          current[word] === width ? current : { ...current, [word]: width },
        );
    },
  };
}

export function SpaceOrbitLabel({
  label,
  base,
  fontSize,
  onMeasure,
}: {
  label: string;
  base: number;
  fontSize: number;
  onMeasure: (word: string, width: number) => void;
}) {
  const lines = spaceOrbitLabelLines(label);
  return (
    <View pointerEvents="none" style={{ width: "100%", alignItems: "center" }}>
      {lines.map((line) => (
        <React.Fragment key={line}>
          {Platform.OS !== "web" && (
            <Text
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              onTextLayout={(event) =>
                onMeasure(line, event.nativeEvent.lines[0]?.width ?? 0)
              }
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                width: 1000,
                opacity: 0,
                fontSize: base,
                fontWeight: "800",
              }}
            >
              {line}
            </Text>
          )}
          <Text
            numberOfLines={1}
            style={{
              width: "100%",
              color: "#17365f",
              fontSize,
              lineHeight: Math.ceil(fontSize * 1.15),
              fontWeight: "800",
              textAlign: "center",
            }}
          >
            {line}
          </Text>
        </React.Fragment>
      ))}
    </View>
  );
}
