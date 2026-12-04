import React, { useContext, useState } from "react";
import { ScrollView, View, useWindowDimensions } from "react-native";
import { GoNavigationHand } from "@/components/ui/GoNavigationHand";
import { SpaceOrbitWheel, type OrbitAction } from "../SpaceOrbitWheel";
/** Adapter only: sectors and all functional menus use the existing GO wheel and navigation callbacks. */
export function SectorOrbit({
  entries,
  onSelect,
  onGoAi,
  busy = false,
  testPrefix = "sector-orbit",
  navigationBottomOffset = 48,
}: {
  entries: readonly {
    id: string;
    label: string;
    icon?: string;
    color?: string;
  }[];
  onSelect: (id: string) => void | Promise<unknown>;
  onGoAi: () => void;
  busy?: boolean;
  testPrefix?: string;
  navigationBottomOffset?: number;
}) {
  const window = useWindowDimensions(),
    hand = useContext(GoNavigationHand);
  const [height, setHeight] = useState(Math.max(320, window.height - 180));
  return (
    <View
      style={{ flex: 1, minHeight: 0 }}
      onLayout={(e) => {
        const h = e.nativeEvent.layout.height;
        if (h > 0) setHeight((old) => (old === h ? old : h));
      }}
    >
      <ScrollView
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ minHeight: height }}
      >
        <SpaceOrbitWheel
          variant="sector"
          availableHeight={height}
          navigationSide={hand}
          navigationBottomOffset={navigationBottomOffset}
          actions={entries as readonly OrbitAction[]}
          onAction={onSelect}
          onGoAi={onGoAi}
          busy={busy}
          testPrefix={testPrefix}
        />
      </ScrollView>
    </View>
  );
}
