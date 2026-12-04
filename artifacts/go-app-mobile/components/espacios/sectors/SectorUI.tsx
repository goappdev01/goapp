import React from "react";
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  useWindowDimensions,
  type ViewStyle,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { GoPressable } from "@/components/ui/GoPressable";
export const ink = "#17365f";
export function SectorButton({
  label,
  onPress,
  icon = "arrow-right",
  disabled = false,
  selected = false,
  compact = false,
}: {
  label: string;
  onPress: () => void | Promise<unknown>;
  icon?: React.ComponentProps<typeof Feather>["name"];
  disabled?: boolean;
  selected?: boolean;
  compact?: boolean;
}) {
  return (
    <GoPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={[
        ui.button,
        compact && {
          width: 44,
          height: 44,
          minHeight: 44,
          paddingHorizontal: 8,
          paddingVertical: 8,
          flexShrink: 0,
        },
        selected && { backgroundColor: "#e0efff", borderColor: "#087deb" },
      ]}
    >
      <Feather name={icon} size={19} color={ink} />
      {!compact && <Text style={ui.buttonText}>{label}</Text>}
    </GoPressable>
  );
}
export function SectorCard({
  title,
  subtitle,
  children,
  onPress,
  color,
}: {
  title: string;
  subtitle?: string;
  children?: React.ReactNode;
  onPress?: () => void;
  color?: string;
}) {
  const content = (
    <>
      <Text style={ui.title}>{title}</Text>
      {!!subtitle && <Text style={ui.muted}>{subtitle}</Text>}
      {children}
    </>
  );
  const style = [
    ui.card,
    color ? { borderLeftWidth: 5, borderLeftColor: color } : null,
  ];
  return onPress ? (
    <GoPressable
      style={style}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
    >
      {content}
    </GoPressable>
  ) : (
    <View style={style}>{content}</View>
  );
}
export function SectorGrid({
  entries,
  onSelect,
}: {
  entries: readonly {
    id: string;
    label: string;
    icon: string;
    color?: string;
  }[];
  onSelect: (id: string) => void | Promise<unknown>;
}) {
  const { width, fontScale } = useWindowDimensions();
  const longest = Math.max(
    0,
    ...entries.flatMap((e) => e.label.split(/\s+/).map((w) => w.length)),
  );
  const columns =
    longest * 6.2 * Math.max(1, fontScale) > (width - 42) / 3 - 6 ? 2 : 3;
  return (
    <View style={ui.grid}>
      {entries.map((e) => (
        <GoPressable
          key={e.id}
          accessibilityRole="button"
          accessibilityLabel={e.label}
          onPress={() => onSelect(e.id)}
          style={[
            ui.tile,
            {
              width: columns === 3 ? "31%" : "48%",
              paddingHorizontal: 3,
              borderTopColor: e.color ?? "#bf9630",
            },
          ]}
        >
          <Feather
            name={e.icon as React.ComponentProps<typeof Feather>["name"]}
            size={28}
            color={e.color ?? ink}
          />
          <Text style={ui.tileText}>{e.label}</Text>
        </GoPressable>
      ))}
    </View>
  );
}
export function SectorInput({
  value,
  onChangeText,
  placeholder,
  multiline = false,
}: {
  value: string;
  onChangeText: (v: string) => void;
  placeholder: string;
  multiline?: boolean;
}) {
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      accessibilityLabel={placeholder}
      placeholderTextColor="#697d91"
      multiline={multiline}
      maxLength={1000}
      style={[
        ui.input,
        multiline && { minHeight: 80, textAlignVertical: "top" },
      ]}
    />
  );
}
export const ui = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#fff" },
  header: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 10, gap: 5 },
  heading: { fontSize: 24, fontWeight: "800", color: ink },
  title: { fontSize: 16, fontWeight: "700", color: ink },
  muted: { fontSize: 13, color: "#556e85", lineHeight: 19 },
  badge: { fontSize: 12, color: "#826210", fontWeight: "700" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 9, padding: 12 },
  tile: {
    width: "31%",
    minHeight: 100,
    backgroundColor: "#f6faff",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#dce8f3",
    borderTopWidth: 4,
    padding: 8,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  tileText: {
    fontSize: 13,
    fontWeight: "700",
    color: ink,
    textAlign: "center",
  },
  button: {
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: "#cbddea",
    borderRadius: 13,
    backgroundColor: "#f5faff",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    flexShrink: 1,
  },
  buttonText: {
    color: ink,
    fontSize: 14,
    fontWeight: "700",
    flexShrink: 1,
    textAlign: "center",
  },
  card: {
    padding: 14,
    borderWidth: 1,
    borderColor: "#dce8f1",
    backgroundColor: "#fff",
    borderRadius: 15,
    gap: 8,
  },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  list: { flexGrow: 1, justifyContent: "flex-end", padding: 14, gap: 10 },
  footer: {
    gap: 8,
    padding: 14,
    borderTopWidth: 1,
    borderTopColor: "#e7eef5",
    backgroundColor: "#fff",
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: "#cbddea",
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: ink,
    backgroundColor: "#fff",
    fontSize: 15,
  },
  error: { color: "#aa2532", padding: 12, fontSize: 14 },
  sheet: { flex: 1, padding: 18, gap: 14, backgroundColor: "#fff" },
  tag: {
    color: ink,
    fontSize: 12,
    fontWeight: "700",
    backgroundColor: "#e8f3fd",
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
  },
});
