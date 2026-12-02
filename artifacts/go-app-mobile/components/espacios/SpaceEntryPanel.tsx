import React from "react";
import { ScrollView, Text, View } from "react-native";
import { GoPressable as Pressable } from "@/components/ui/GoPressable";
import { Feather } from "@expo/vector-icons";

type Props = {
  section: "spaces" | "plans";
  onCapture: () => void;
  onHouse: () => void;
  onPlan: () => void;
  onModel: () => void;
  onRealistic: () => void;
  onDocuments?: () => void; onPhotos?: () => void; onIncidents?: () => void; onNotices?: () => void;
};

/** Only an entry surface: the existing capture, plan and model retain their own data and logic. */
export function SpaceEntryPanel({ section, onCapture, onHouse, onPlan, onModel, onRealistic,
  onDocuments, onPhotos, onIncidents, onNotices }: Props) {
  const card = (id: string, icon: React.ComponentProps<typeof Feather>["name"], title: string,
    detail: string, onPress: () => void) =>
    <Pressable key={id} testID={`space-entry-${id}`} accessibilityRole="button" onPress={onPress}
      style={{ minHeight: 94, borderRadius: 20, borderWidth: 1, borderColor: "#dce7f2",
        backgroundColor: "#fff", padding: 17, flexDirection: "row", alignItems: "center", gap: 14,
        shadowColor: "#2776b0", shadowOpacity: 0.1, shadowRadius: 7,
        shadowOffset: { width: 0, height: 3 }, elevation: 2 }}>
      <View style={{ width: 50, height: 50, borderRadius: 25, backgroundColor: "#e9f4ff",
        alignItems: "center", justifyContent: "center" }}>
        <Feather name={icon} size={25} color="#17365f" />
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={{ fontSize: 17, fontWeight: "800", color: "#17365f" }}>{title}</Text>
        <Text style={{ fontSize: 13, lineHeight: 18, color: "#416b8d" }}>{detail}</Text>
      </View>
      <Feather name="chevron-right" size={22} color="#316b9a" />
    </Pressable>;
  return <ScrollView testID={`space-${section}-entry`} style={{ flex: 1, backgroundColor: "#fff" }}
    contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 16, paddingTop: 22, paddingBottom: 150, gap: 16 }}>
    <Text accessibilityRole="header" style={{ fontSize: 25, fontWeight: "800", color: "#17365f" }}>
      {section === "spaces" ? "Espacios" : "Vivienda ilustrativa · 88 m²"}
    </Text>
    <View style={{ flexGrow: 1, justifyContent: "flex-end", gap: 16 }}>
    {section === "spaces" ? <>
      {card("my-spaces", "home", "Mis espacios", "Seleccionar, crear o importar un espacio privado", onCapture)}
      {card("demo-house", "layers", "Casa · 88 m²", "Explorar la vivienda de muestra", onHouse)}
    </> : <>
      {card("plan-2d", "map", "Plano 2D", "Ver estancias, referencias e incidencias", onPlan)}
      {card("model-3d", "box", "Representación 3D ilustrativa", "Vivienda de muestra · no es una reconstrucción de tu espacio", onModel)}
      {onPhotos && card('photos', 'image', 'Fotografías de muestra', 'Archivos de la vivienda ilustrativa', onPhotos)}
      {onDocuments && card('documents', 'file-text', 'Documentación de muestra', 'Manuales, certificados y garantías existentes', onDocuments)}
      {onIncidents && card('incidents', 'alert-circle', 'Incidencias de muestra', 'Registros y anclajes de la vivienda ilustrativa', onIncidents)}
      {onNotices && card('notices', 'bell', 'Avisos de muestra', 'Vencimientos e incidencias de la vivienda ilustrativa', onNotices)}
    </>}
    </View>
  </ScrollView>;
}
