import React, { createContext, useContext, useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { GO_NAVIGATION_SIZE } from "../ui/GoCloseButton";
import { GoNavigationFloating } from "../ui/GoNavigationFloating";
import { GoNavigationHand } from "../ui/GoNavigationHand";

// Extra scrollable content, never a reserved strip in the viewport.
export const AdminModuleScrollEndPaddingContext = createContext(GO_NAVIGATION_SIZE * 2 + 50);

export function adminModulesNavigationLayout(width: number, height: number) {
  const horizontal = height < GO_NAVIGATION_SIZE * 8;
  const navigationHeight = horizontal ? GO_NAVIGATION_SIZE : GO_NAVIGATION_SIZE * 2 + 10;
  const navigationWidth = horizontal ? GO_NAVIGATION_SIZE * 2 + 10 : GO_NAVIGATION_SIZE;
  return { navigationHeight, navigationWidth, horizontal, contentWidth: Math.max(0, width), contentHeight: Math.max(0, height),
    scrollEndPadding: navigationHeight + 40 };
}

/** Full local safe-area body. Existing controls overlay the scroll viewport without consuming it. */
export function AdminModulesFrame({ children, controls }: { children: React.ReactNode; controls: React.ReactNode }) {
  const window = useWindowDimensions(), hand = useContext(GoNavigationHand), [size, setSize] = useState({ width: window.width, height: window.height });
  const layout = adminModulesNavigationLayout(size.width, size.height);
  return <AdminModuleScrollEndPaddingContext.Provider value={layout.scrollEndPadding}><View testID="admin-modules-frame" style={{ flex: 1, minHeight: 0 }} onLayout={event => {
    const { width, height } = event.nativeEvent.layout;
    setSize(old => old.width === width && old.height === height ? old : { width, height });
  }}>
    <View testID="admin-modules-content" style={{ flex: 1, minHeight: 0 }}>{children}</View>
    <GoNavigationFloating screenKey="admin_dashboard" buttonKey="main" safeArea={false} width={layout.navigationWidth}
      height={layout.navigationHeight} initialRight={20} initialBottom={24} keyboardResponsive>
      <View style={{ gap: 10, flexDirection: layout.horizontal ? hand === "left" ? "row-reverse" : "row" : "column" }}>{controls}</View>
    </GoNavigationFloating>
  </View></AdminModuleScrollEndPaddingContext.Provider>;
}
