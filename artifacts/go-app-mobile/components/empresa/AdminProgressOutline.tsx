import React from "react";
import { Text, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { adminCardPerimeter } from "./adminProgressGeometry";

export function AdminProgressOutline({ width, height, percent, color }: { width: number; height: number; percent: number | null; color: string }) {
  const geometry = adminCardPerimeter(width, height, percent);
  if (!geometry) return null;
  return <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: "absolute", left: 0, top: 0, width, height }}>
    <Svg width={width} height={height}>
      <Path d={geometry.path} fill="none" stroke="#626776" strokeWidth={2}/>
      {geometry.fraction !== null && geometry.fraction > 0 && <Path testID="admin-card-progress-path" d={geometry.path} fill="none" stroke={color} strokeWidth={2}
        strokeLinecap="butt" strokeDasharray={geometry.fraction === 1 ? undefined : `${geometry.perimeter} ${geometry.perimeter}`}
        strokeDashoffset={geometry.fraction === 1 ? undefined : geometry.dashOffset}/>}
    </Svg>
  </View>;
}

export function AdminProgressBadge({ percent, color, label }: { percent: number | null; color: string; label: string }) {
  const radius = 27, length = 2 * Math.PI * radius;
  return <View accessibilityLabel={label} accessible style={{ width: 64, height: 64, alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
    <Svg width={64} height={64} style={{ position: "absolute", left: 0, top: 0 }} accessible={false}>
      <Circle cx={32} cy={32} r={radius} fill="none" stroke="#626776" strokeWidth={3}/>
      {percent !== null && percent > 0 && <Circle cx={32} cy={32} r={radius} fill="none" stroke={color} strokeWidth={3} rotation={-90} origin="32,32"
        strokeDasharray={`${length} ${length}`} strokeDashoffset={length * (1 - percent / 100)} strokeLinecap="butt"/>}
    </Svg>
    <Text maxFontSizeMultiplier={1.4} style={{ color: "#FFFFFF", fontSize: 14, fontWeight: "700", textAlign: "center" }}>{percent === null ? "—" : `${percent}%`}</Text>
  </View>;
}
