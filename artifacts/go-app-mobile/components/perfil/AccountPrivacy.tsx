import React, { useEffect, useState } from "react";
import { AppState, Linking, Platform, Text } from "react-native";
import * as Location from "expo-location";
import { useLanguage } from "@/contexts/LanguageContext";
import { accountCopy } from "@/i18n/account";
import { AccountNotice, AccountRow } from "./AccountRows";

export function AccountPrivacy({ userId }: { userId: string | null }) {
  const { lang, t } = useLanguage();
  const copy = accountCopy[lang];
  const [permission, setPermission] = useState<string | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let disposed = false, revision = 0;
    setPermission(null); setError(false);
    const load = async () => {
      const request = ++revision;
      try {
        // Read-only: never request permission, GPS, last position or reverse geocoding here.
        const result = await Location.getForegroundPermissionsAsync();
        if (!disposed && request === revision) setPermission(result.status);
      } catch { if (!disposed && request === revision) setPermission(null); }
    };
    if (userId) void load();
    const activity = AppState.addEventListener("change", state => { if (state === "active" && userId) void load(); });
    return () => { disposed = true; revision++; activity.remove(); };
  }, [userId]);
  const osState = permission === "granted" ? copy.granted : permission === "denied" ? copy.denied
    : permission === "undetermined" ? copy.undetermined : copy.unavailable;

  return <>
    <AccountNotice title={copy.unavailable} detail={copy.privacyDetail} />
    <AccountRow icon="eye-off" title={t("privacy_visibility")} detail={`${copy.unavailable}. ${copy.visibilityDetail}`} />
    <AccountRow icon="map-pin" title={t("privacy_location")} detail={copy.locationDetail} />
    <AccountRow testID="account-location-permission" icon="map-pin" title={copy.osPermission} detail={osState} />
    {Platform.OS !== "web" && <AccountRow testID="account-system-settings" icon="settings" title={copy.osSettings} detail={copy.osPermission}
      onPress={() => { setError(false); void Linking.openSettings().catch(() => setError(true)); }} />}
    {error && <Text accessibilityRole="alert">{copy.osError}</Text>}
    <AccountRow icon="bell-off" title={t("privacy_analytics")} detail={`${copy.unavailable}. ${copy.analyticsDetail}`} />
    <AccountRow icon="lock" title={t("privacy_data")} detail={copy.exportDetail} />
    <AccountRow icon="trash-2" title={t("privacy_delete_acct")} detail={copy.deleteDetail} danger />
  </>;
}
