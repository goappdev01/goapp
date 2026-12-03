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

/** Keep long text inside the existing fixed card, with its header and borders outside the body. */
export function LandingCardContents({ overflowing, onHeight, contentContainerStyle, children }: {
  overflowing: boolean; onHeight: (height: number) => void;
  contentContainerStyle: ScrollViewProps["contentContainerStyle"]; children: React.ReactNode;
}) {
  if (overflowing) return <View style={contentContainerStyle}
    onLayout={(e) => onHeight(e.nativeEvent.layout.height)}>{children}</View>;
  return <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={contentContainerStyle}
    directionalLockEnabled showsVerticalScrollIndicator={false}
    onContentSizeChange={(_width, height) => onHeight(height)}>{children}</ScrollView>;
}
