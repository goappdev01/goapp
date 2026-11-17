import React, { useState } from "react";
import { Text, View } from "react-native";
import type { AccountProfile } from "@/data/accountProfile";
import { useLanguage } from "@/contexts/LanguageContext";
import { GoAlertModePicker } from "@/contexts/GoNotificationContext";
import { GoNavigationAppearanceControl } from "@/components/ui/GoNavigationAppearanceControl";
import { accountCopy } from "@/i18n/account";
import { IMPLEMENTED_LANGS, LANG_META } from "@/i18n/translations";
import { AccountNotice, AccountRow } from "./AccountRows";

export function AccountSettings({ profile, onResetTutorial }: {
  profile: AccountProfile | null; onResetTutorial?: () => Promise<void>;
}) {
  const { lang, t, setLang, languageSaveState } = useLanguage();
  const copy = accountCopy[lang];
  const [tutorial, setTutorial] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const contact = (value: string | null | undefined, verified: boolean | undefined) => value
    ? `${value} · ${verified ? copy.confirmed : copy.pendingVerification} · ${copy.readOnly}` : `${copy.unavailable} · ${copy.readOnly}`;
  return <>
    <AccountRow icon="user" title={t("settings_name_photo")} detail={`${profile?.name ?? copy.unavailable} · ${copy.readOnly}`} />
    <AccountRow icon="mail" title={t("settings_email_label")} detail={contact(profile?.email, profile?.emailVerified)} />
    <AccountRow icon="phone" title={t("settings_phone_item")} detail={contact(profile?.phone, profile?.phoneVerified)} />
    <AccountNotice title={t("settings_language_label")} detail={copy.devicePreferences} />
    {IMPLEMENTED_LANGS.map(code => <AccountRow key={code} icon={lang === code ? "check-circle" : "globe"}
      testID={`account-language-${code}`} title={LANG_META.find(item => item.code === code)!.nativeLabel}
      detail={lang === code ? copy.selected : t("settings_language_label")}
      disabled={languageSaveState === "saving"} onPress={() => setLang(code)} />)}
    {languageSaveState !== "idle" && <Text accessibilityRole={languageSaveState === "error" || languageSaveState === "read-error" ? "alert" : undefined}
      accessibilityLiveRegion="polite" style={{ color: "#6B7280", marginBottom: 12 }}>
      {languageSaveState === "saving" ? copy.saving : languageSaveState === "saved" ? copy.languageSaved
        : languageSaveState === "read-error" ? copy.languageLoadError : copy.saveError}
    </Text>}
    <AccountNotice title={t("settings_appearance")} detail={copy.appearanceDetail} />
    <GoNavigationAppearanceControl />
    <AccountNotice title={t("settings_notifs_label")} detail={copy.notificationScope} />
    <GoAlertModePicker />
    {onResetTutorial && <View style={{ marginTop: 16 }}>
      <AccountRow icon="help-circle" testID="account-reset-tutorial" title={copy.tutorial}
        detail={tutorial === "saving" ? copy.saving : copy.tutorialDetail} disabled={tutorial === "saving"}
        onPress={() => {
          setTutorial("saving");
          void onResetTutorial().then(() => setTutorial("saved")).catch(() => setTutorial("error"));
        }} />
      {(tutorial === "error" || tutorial === "saved") && <Text accessibilityRole={tutorial === "error" ? "alert" : undefined}>
        {tutorial === "error" ? copy.tutorialError : copy.tutorialDone}
      </Text>}
    </View>}
  </>;
}
