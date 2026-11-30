import React from "react";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { PHYSICAL_ELEMENT_ICONS, type PhysicalSeatType } from "@/data/floorPlan";
/** One physical glyph in configuration and the shared business/customer floor. */
export function PhysicalElementIcon({ type, size, color }: { type: PhysicalSeatType; size: number; color: string }) {
  return <MaterialCommunityIcons name={PHYSICAL_ELEMENT_ICONS[type]} size={size} color={color} />;
}
