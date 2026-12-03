import React from "react";
import { ScrollView, StyleSheet, View, type ScrollViewProps } from "react-native";
import type { PanGesture } from "react-native-gesture-handler";
import type { LandingFrame } from "./landingResponsiveLayout";

/** Fixed layers preserve card and transport coordinates and never capture vertical scrolling. */
export function LandingContentViewport({ frame, children }: {
  frame: LandingFrame; closingGesture: PanGesture; children: React.ReactNode;
}) {
  if (!frame.virtual) return <View testID="landing-content-static" pointerEvents="box-none"
    style={StyleSheet.absoluteFill}>{children}</View>;
  return <View testID="landing-content-column" pointerEvents="box-none"
    style={{ position: "absolute", left: frame.left, top: frame.top,
      width: frame.width, height: frame.height, zIndex: 7 }}>
    <View pointerEvents="box-none" style={{ height: frame.height, width: frame.width }}>{children}</View>
  </View>;
}

/** One fixed header and one bounded scrolling body, shared by every Landing context. */
export function LandingCardContents({ header, headerGap = 0, overflowing, onHeight, contentContainerStyle, children }: {
  header?: React.ReactNode;
  headerGap?: number;
  overflowing: boolean; onHeight: (height: number) => void;
  contentContainerStyle: ScrollViewProps["contentContainerStyle"]; children: React.ReactNode;
}) {
  const renderBody = () => {
    if (overflowing) return <View style={contentContainerStyle}
      onLayout={(e) => onHeight(e.nativeEvent.layout.height)}>{children}</View>;
    return <ScrollView testID="landing-card-body"
      style={{ flexGrow: 0, flexShrink: 1, overflow: "hidden" }} contentContainerStyle={contentContainerStyle}
      bounces={false} alwaysBounceVertical={false} overScrollMode="never"
      directionalLockEnabled showsVerticalScrollIndicator={false}
      onContentSizeChange={(_width, height) => onHeight(height)}>{children}</ScrollView>;
  };
  // Preserve the existing body-only contract for callers without a header.
  if (header == null) return renderBody();
  return <View testID="landing-card-fixed-frame" pointerEvents="box-none" style={{ flexShrink: 1, minHeight: 0, gap: headerGap }}>
    <View testID="landing-card-header" style={{ flexShrink: 0 }}>{header}</View>
    {renderBody()}
  </View>;
}
