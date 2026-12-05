import React, { useState } from "react";
import { Text, View } from "react-native";
import Svg, { Circle, Line, Rect, Text as SvgText } from "react-native-svg";
import { ROOM_LABELS } from "./rooms";
import { incidentPresentation, INCIDENT_MARKER_SCALE } from './incidentPresentation';
import type { RoomId, SpaceIncident } from "./spatialTypes";

type Props = { selectedRoom?: RoomId | null; title?: string; incidents: SpaceIncident[]; onRoom: (room: RoomId) => void; onIncident: (incident: SpaceIncident) => void };
type RoomRect = { id: RoomId; x: number; z: number; width: number; depth: number; area: number; fill: string };

/** Coordinates use the same metre-based X/Z axes as the DEMO 3D geometry. */
export const PLAN_ROOMS: readonly RoomRect[] = [
  { id: "pasillo", x: 0, z: 0, width: 12, depth: 2, area: 24, fill: "#183552" },
  { id: "salon", x: 0, z: 2, width: 4, depth: 5, area: 20, fill: "#254569" },
  { id: "cocina", x: 4, z: 2, width: 4, depth: 5, area: 20, fill: "#28515b" },
  { id: "bano_principal", x: 8, z: 2, width: 2, depth: 3, area: 6, fill: "#38536f" },
  { id: "bano_secundario", x: 10, z: 2, width: 2, depth: 3, area: 6, fill: "#38536f" },
  { id: "terraza", x: 0, z: 7, width: 4, depth: 3, area: 12, fill: "#215954" },
] as const;

export function SpacePlan2D({ title = "Plano DEMO · Casa 88 m²", incidents, onRoom, onIncident, selectedRoom }: Props) {
  const [pressedRoom, setPressedRoom] = useState<RoomId | null>(null);
  const [pressedIncident, setPressedIncident] = useState<string | null>(null);
  const roomPress = (room: RoomId) => ({
    onPressIn: () => setPressedRoom(room), onPressOut: () => setPressedRoom(null),
    onPress: () => onRoom(room),
  });
  return <View style={{ flex: 1, backgroundColor: "#132235", padding: 10 }}>
    <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 14 }}>{title}</Text>
    <View style={{ flex: 1, marginTop: 10 }}>
      <Svg width="100%" height="100%" viewBox="-0.55 -0.55 13.1 11.1" preserveAspectRatio="xMidYMid meet">
        {PLAN_ROOMS.map(room => <React.Fragment key={room.id}>
          <Rect x={room.x} y={room.z} width={room.width} height={room.depth}
            fill={pressedRoom === room.id || selectedRoom === room.id ? "#4e8fc3" : room.fill}
            stroke="#CEE8FF" strokeWidth={0.085} {...roomPress(room.id)} />
          <SvgText x={room.x + room.width / 2} y={room.z + room.depth / 2 - 0.08}
            textAnchor="middle" fill="#FFFFFF" fontSize={room.width < 3 ? 0.25 : 0.34} fontWeight="bold"
            {...roomPress(room.id)}>{ROOM_LABELS[room.id]}</SvgText>
          <SvgText x={room.x + room.width / 2} y={room.z + room.depth / 2 + 0.36}
            textAnchor="middle" fill="#C5E2F5" fontSize={0.28} {...roomPress(room.id)}>{room.area} m²</SvgText>
        </React.Fragment>)}
        {/* Openings in the north partition and the salon/terrace threshold. */}
        {[[1.35, 2], [5.4, 2], [8.5, 2], [10.5, 2], [1.45, 7]].map(([x, z]) =>
          <Line key={`${x}-${z}`} x1={x} y1={z} x2={x + 1} y2={z} stroke="#132235" strokeWidth={0.15} />)}
        {incidents.map(item => <Circle key={item.id} cx={item.anchor.point.x} cy={item.anchor.point.z}
          r={0.14 * INCIDENT_MARKER_SCALE} fill={incidentPresentation(item.status).color} opacity={pressedIncident === item.id ? .65 : 1}
          stroke="#FFFFFF" strokeWidth={0.05}
          onPressIn={() => setPressedIncident(item.id)} onPressOut={() => setPressedIncident(null)}
          onPress={() => onIncident(item)} />)}
      </Svg>
    </View>
    <Text style={{ color: "#B9D3EA", fontSize: 11, textAlign: "center" }}>Esquema orientativo</Text>
  </View>;
}
