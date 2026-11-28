import React, { useContext, useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { GO_NAVIGATION_SIZE } from "../ui/GoCloseButton";
import { GoNavigationFloating } from "../ui/GoNavigationFloating";
import { GoNavigationHand } from "../ui/GoNavigationHand";

export function adminModulesNavigationLayout(width: number, height: number) {
  const horizontal = height < GO_NAVIGATION_SIZE * 8;
  const navigationHeight = horizontal ? GO_NAVIGATION_SIZE : GO_NAVIGATION_SIZE * 2 + 10;
  const navigationWidth = horizontal ? GO_NAVIGATION_SIZE * 2 + 10 : GO_NAVIGATION_SIZE;
  const clearance = Math.min(height, navigationHeight + 32);
  return { navigationHeight, navigationWidth, horizontal, clearance, contentHeight: Math.max(0, height - clearance),
    avoidRects: [{ x: 0, y: 0, width, height: Math.max(0, height - clearance) }] };
}

/** Local safe-area body: reuse the existing movable controls, protecting the scroll viewport. */
export function AdminModulesFrame({ children, controls }: { children: React.ReactNode; controls: React.ReactNode }) {
  const window = useWindowDimensions(), hand = useContext(GoNavigationHand), [size, setSize] = useState({ width: window.width, height: window.height });
  const layout = adminModulesNavigationLayout(size.width, size.height);
  return <View testID="admin-modules-frame" style={{ flex: 1, minHeight: 0 }} onLayout={event => {
    const { width, height } = event.nativeEvent.layout;
    setSize(old => old.width === width && old.height === height ? old : { width, height });
  }}>
    <View style={{ flex: 1, minHeight: 0, paddingBottom: layout.clearance }}>{children}</View>
    <GoNavigationFloating screenKey="admin_dashboard" buttonKey="main" safeArea={false} width={layout.navigationWidth}
      height={layout.navigationHeight} initialRight={20} initialBottom={24} keyboardResponsive avoidRects={layout.avoidRects}>
      <View style={{ gap: 10, flexDirection: layout.horizontal ? hand === "left" ? "row-reverse" : "row" : "column" }}>{controls}</View>
    </GoNavigationFloating>
  </View>;
}
