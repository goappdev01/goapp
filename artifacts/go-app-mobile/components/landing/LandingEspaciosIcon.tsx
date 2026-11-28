import React from "react";
import Svg, { Circle, Path } from "react-native-svg";

/** The three stacked planes match the approved white-on-black secondary button. */
export function LandingEspaciosIcon({ size }: { size: number }) {
  return <Svg width={size} height={size} viewBox="0 0 64 64" accessible={false}>
    <Circle cx="32" cy="32" r="29" fill="none" stroke="#FFFFFF" strokeWidth="2.3" />
    <Path d="M8 25 32 11 56 25 32 39 8 25Z" fill="none" stroke="#FFFFFF" strokeWidth="3.5" strokeLinejoin="round" />
    <Path d="m8 34 24 14 24-14M8 43l24 14 24-14" fill="none" stroke="#FFFFFF" strokeWidth="3.3" strokeLinejoin="round" strokeLinecap="round" />
  </Svg>;
}
