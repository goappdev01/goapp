import React, { useEffect, useId, useState, type ReactNode } from "react";
import { AccessibilityInfo, Platform, ScrollView, Text, View, useColorScheme, useWindowDimensions } from "react-native";
import { Feather } from "@expo/vector-icons";
import { GoPressable } from "@/components/ui/GoPressable";
import colors from "@/constants/colors";
import { useLanguage } from "@/contexts/LanguageContext";
import { useTesoThemeOptional } from "@/theme/TesoThemeContext";

type NoticeSlots = { indicator: ReactNode; notice: ReactNode };
type Props = {
  visible: boolean;
  appearance?: "light" | "dark";
  presentationKey?: string;
  uiScale?: "compacto" | "estandar" | "grande";
  /** Place the indicator in the header and the notice at the top of its body. */
  children: (slots: NoticeSlots) => ReactNode;
};

/** The passive preview overlays the body. The header toggle is always available to read it at your own pace. */
export function GoAiLimitNotice({ visible, appearance, presentationKey, uiScale = "estandar", children }: Props) {
  const { t, lang } = useLanguage();
  const theme = useTesoThemeOptional();
  const scheme = useColorScheme();
  const { height } = useWindowDimensions();
  const panelId = useId();
  const [mode, setMode] = useState<"preview" | "expanded" | "closed">(visible ? "preview" : "closed");

  useEffect(() => {
    setMode(visible ? "preview" : "closed");
    if (!visible) return;
    const timeout = setTimeout(() => setMode(current => current === "preview" ? "closed" : current), 2000);
    return () => clearTimeout(timeout);
  }, [visible, presentationKey]);

  const palette = colors[appearance ?? (scheme === "dark" ? "dark" : "light")];
  const themed = appearance === undefined ? theme : null;
  const foreground = themed?.colors.text.primary ?? palette.secondaryForeground;
  const background = themed?.colors.surface ?? palette.background;
  const fontSize = Math.round((uiScale === "grande" ? 15 : 13) * (themed?.typography.scale ?? 1));
  const expanded = mode === "expanded";
  const label = lang === "en" ? (expanded ? "Close AI limitations notice" : "Read AI limitations notice")
    : (expanded ? "Cerrar aviso de limitaciones de IA" : "Leer aviso de limitaciones de IA");
  const copy = t("go_ai_limit_notice");
  const indicator = visible ? (
    <GoPressable testID="go-ai-limit-notice-toggle" accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ expanded }} aria-expanded={expanded} aria-controls={expanded ? panelId : undefined}
      onPress={() => {
        setMode(expanded ? "closed" : "expanded");
        if (!expanded && Platform.OS === "ios") {
          AccessibilityInfo.announceForAccessibilityWithOptions(copy, { queue: true });
        } else if (!expanded && Platform.OS === "android") {
          AccessibilityInfo.announceForAccessibility(copy);
        }
      }}
      style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}>
      <Feather accessible={false} importantForAccessibility="no" name={expanded ? "chevron-up" : "chevron-down"} color={foreground} size={18} />
    </GoPressable>
  ) : null;
  const text = <Text testID="go-ai-limit-notice-text" accessible accessibilityRole="text" allowFontScaling maxFontSizeMultiplier={0}
    style={{ fontSize, lineHeight: Math.ceil(fontSize * 1.4), color: foreground }}>{copy}</Text>;
  const notice = visible && mode !== "closed" ? (
    <View testID="go-ai-limit-notice" pointerEvents={expanded ? "box-none" : "none"}
      aria-hidden={!expanded} accessibilityElementsHidden={!expanded} importantForAccessibility={expanded ? "auto" : "no-hide-descendants"}
      style={{ position: "absolute", top: 0, left: 12, right: 12, zIndex: 5, alignItems: "center" }}>
      <View nativeID={panelId}
        style={{ width: "100%", maxWidth: 480, borderRadius: 10, borderWidth: 1, borderColor: palette.border, backgroundColor: background }}>
        {expanded ? (
          <ScrollView keyboardShouldPersistTaps="always" style={{ maxHeight: Math.max(48, height * 0.32) }}
            contentContainerStyle={{ paddingHorizontal: 10, paddingVertical: 6 }}>{text}</ScrollView>
        ) : <View style={{ paddingHorizontal: 10, paddingVertical: 6 }}>{text}</View>}
      </View>
    </View>
  ) : null;

  return <>{children({ indicator, notice })}</>;
}
