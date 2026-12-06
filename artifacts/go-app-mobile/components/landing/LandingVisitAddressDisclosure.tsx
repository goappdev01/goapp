import AsyncStorage from "@react-native-async-storage/async-storage";
import { Feather } from "@expo/vector-icons";
import React, { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { GoPressable } from "@/components/ui/GoPressable";

export function landingVisitAddressPreferenceKey(userId: string | null | undefined) {
  return `go_landing_visit_address_v1:${encodeURIComponent(userId?.trim() || "guest")}`;
}

export function LandingVisitAddressDisclosure({ address, userId, lang = "es", scale = 1 }: {
  address: string; userId?: string | null; lang?: string; scale?: number;
}) {
  const key = landingVisitAddressPreferenceKey(userId);
  const [preference, setPreference] = useState<{ key: string; loaded: boolean; open: boolean }>({ key: "", loaded: false, open: false });
  const [error, setError] = useState("");
  const generation = useRef(0);

  useEffect(() => {
    const request = ++generation.current;
    setPreference({ key, loaded: false, open: false });
    setError("");
    AsyncStorage.getItem(key).then(value => {
      if (generation.current === request) setPreference({ key, loaded: true, open: value === "1" });
    }).catch(() => {
      if (generation.current === request) {
        setPreference({ key, loaded: true, open: false });
        setError(lang === "en" ? "Could not read the address preference." : "No se pudo leer la preferencia de dirección.");
      }
    });
    return () => { generation.current++; };
  }, [key, lang]);

  if (!address.trim()) return null;
  const current = preference.key === key && preference.loaded;
  const open = current && preference.open;
  const toggle = async () => {
    if (!current) return;
    const request = generation.current, next = !open;
    setError("");
    try {
      await AsyncStorage.setItem(key, next ? "1" : "0");
      if (generation.current === request) setPreference({ key, loaded: true, open: next });
    } catch (reason) {
      if (generation.current === request) setError(lang === "en" ? "Could not save this preference. Try again." : "No se pudo guardar esta preferencia. Inténtalo de nuevo.");
      throw reason;
    }
  };

  return <View testID="landing-visit-address" style={{ gap: 3, alignSelf: "stretch" }}>
    <GoPressable testID="landing-visit-address-toggle" accessibilityRole="button"
      accessibilityLabel={lang === "en" ? "Address" : "Dirección"}
      accessibilityState={{ expanded: open, disabled: !current }} disabled={!current}
      onPress={toggle} onActionError={() => {}}
      style={{ minHeight: 34, alignSelf: "flex-start", maxWidth: "100%", flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 2 }}>
      <Text style={{ color: "#cbd5e1", fontSize: Math.round(12 * scale), fontWeight: "700" }}>{lang === "en" ? "Address" : "Dirección"}</Text>
      <Feather name={open ? "chevron-up" : "chevron-down"} size={15} color="#cbd5e1" />
    </GoPressable>
    {open && <Text testID="landing-visit-address-full" selectable style={{ color: "#9a9a9a", fontSize: Math.round(12 * scale), fontWeight: "500", flexShrink: 1 }}>
      {address}
    </Text>}
    {!!error && <Text testID="landing-visit-address-error" accessibilityLiveRegion="polite" style={{ color: "#facc15", fontSize: 11 }}>{error}</Text>}
  </View>;
}
