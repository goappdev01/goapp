import React, { useEffect, useRef, useState } from "react";
import { Alert, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useBusinessConfig, type BusinessConfig } from "@/contexts/GoBusinessConfigContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { captureAuthIdentity, isAuthIdentityCurrent } from "@/lib/authSession";
import { resolveCalendarExceptionBusiness, setCalendarBusinessTimezone } from "@/data/calendarExceptions";
import { businessLocationKey, businessTimezonePatch, businessTimezoneState, deviceTimezone, ianaTimezone, sameTimezone, type LocationTimezone } from "@/data/businessTimezone";
import { lookupBusinessTimezone } from "@/lib/businessTimezoneLocation";

/** Optional timezone details never gate the rest of the eight-step wizard. */
export function BusinessTimezoneSection({ color }: { color: string }) {
  const { config, updateConfig, demo } = useBusinessConfig();
  const { lang } = useLanguage();
  const en = lang === "en";
  const [location, setLocation] = useState<LocationTimezone>();
  const [lookupError, setLookupError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [custom, setCustom] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [recoveredScope, setRecoveredScope] = useState("");
  const mounted = useRef(false), busy = useRef(false), autoAttempt = useRef("");
  const current = useRef({ config, demo }); current.current = { config, demo };
  const locationKey = businessLocationKey(config.coordinates);
  const scope = `${config.businessId ?? "draft"}:${locationKey ?? ""}`;
  const currentScope = useRef(scope); currentScope.current = scope;
  const state = businessTimezoneState(config, location, deviceTimezone());
  const remote = !demo || demo.serverBookings;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const stillCurrent = (expected: BusinessConfig) => mounted.current && currentScope.current === scope
    && current.current.demo === demo && current.current.config.timezone === expected.timezone;

  // Only coordinates already assigned to this business go to the native geocoder.
  // No current-position API, country inference, or foreground permission request.
  useEffect(() => {
    let active = true;
    setLocation(undefined); setLookupError("");
    if (!locationKey || !config.coordinates) { setLoading(false); return; }
    setLoading(true);
    void lookupBusinessTimezone(config.coordinates).then(value => {
      if (active) setLocation(value);
    }).catch(error => {
      if (active) setLookupError(error instanceof Error ? error.message : "No se pudo determinar la zona de la ubicación.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [scope, attempt]);

  // Existing remote zones take precedence over an automatic proposal. Preview
  // businesses without server bookings stay in their existing local repository.
  useEffect(() => {
    let active = true;
    setRecoveredScope("");
    if (state.saved || !remote || !config.businessId) { setRecoveredScope(scope); return; }
    const expected = config, source = config.businessId;
    void (async () => {
      try {
        const who = await captureAuthIdentity();
        if (!who) throw new Error("Inicia sesión para consultar la empresa.");
        const result = await resolveCalendarExceptionBusiness(source, who.userId);
        if (!active || !stillCurrent(expected) || !await isAuthIdentityCurrent(who)) return;
        const timezone = ianaTimezone(result.timezone);
        if (!timezone) throw new Error("La empresa no devuelve una zona horaria válida. Reintenta; sus reservas se conservan.");
        if (demo) await demo.updateConfig({ timezone }, expected.timezone ?? null); else updateConfig({ timezone }, source);
        if (active) setRecoveredScope(scope);
      } catch (error) {
        if (active) setSaveError(error instanceof Error ? error.message : "No se pudo consultar la empresa sincronizada.");
      }
    })();
    return () => { active = false; };
  }, [scope, !!state.saved, remote, attempt]);

  const persist = async (wanted: string, source: "location" | "manual", expected = config) => {
    if (busy.current || !stillCurrent(expected)) return;
    busy.current = true; setSaving(true); setSaveError("");
    try {
      const patch = businessTimezonePatch(expected, wanted, source, locationKey ?? "");
      if (remote && expected.businessId) {
        const who = await captureAuthIdentity();
        if (!who) throw new Error("Inicia sesión para guardar la zona horaria.");
        if (!stillCurrent(expected) || !await isAuthIdentityCurrent(who)) throw new Error("La cuenta o la empresa ha cambiado. Vuelve a cargarla.");
        await setCalendarBusinessTimezone(expected.businessId, patch.timezone, who.userId, expected.timezone);
        if (!stillCurrent(expected) || !await isAuthIdentityCurrent(who)) return;
      }
      if (!stillCurrent(expected)) return;
      if (demo) await demo.updateConfig(patch, expected.timezone ?? null); else updateConfig(patch, expected.businessId);
      if (mounted.current && currentScope.current === scope) { setExpanded(false); setCustom(""); }
    } catch (error) {
      if (mounted.current && currentScope.current === scope) setSaveError(error instanceof Error ? error.message : "No se pudo guardar la zona horaria. Se conserva la anterior.");
    } finally { busy.current = false; if (mounted.current) setSaving(false); }
  };

  useEffect(() => {
    const key = `${scope}:${attempt}`;
    if (recoveredScope !== scope || state.saved || !state.suggested || busy.current || autoAttempt.current === key) return;
    autoAttempt.current = key;
    void persist(state.suggested, "location");
  }, [scope, attempt, recoveredScope, state.saved, state.suggested]);

  const confirm = (wanted: string) => {
    setSaveError("");
    try { businessTimezonePatch(config, wanted, "manual", locationKey ?? ""); }
    catch (error) { setSaveError(error instanceof Error ? error.message : "Zona no válida."); return; }
    if (sameTimezone(state.saved, wanted)) { setExpanded(false); return; }
    const expected = config;
    Alert.alert(en ? "Confirm business time zone" : "Confirmar zona del negocio",
      `${state.saved ? `${state.saved} → ` : ""}${wanted}\n${en ? "Existing bookings keep their dates and times. A change with saved commitments will be rejected." : "Las reservas existentes conservan sus fechas y horas. Si hay compromisos guardados, se rechazará el cambio."}`,
      [{ text: en ? "Cancel" : "Cancelar", style: "cancel" },
        { text: en ? "Confirm correction" : "Confirmar corrección", onPress: () => { void persist(wanted, "manual", expected); } }]);
  };
  const options = [...new Set([...state.zones, state.saved, deviceTimezone()].filter((zone): zone is string => !!zone))];
  const adjustment = state.needsAdjustment || !locationKey || !!lookupError;
  return <View testID="business-timezone-section" style={{ marginBottom: 12, gap: 6 }}>
    <Text testID="business-timezone-summary" style={{ color: "#374151", fontSize: 13 }}>
      {state.saved ? `${en ? "Business time zone" : "Zona del negocio"}: ${state.saved}`
        : state.suggested ? `${en ? "Detected time zone" : "Zona detectada"}: ${state.suggested}`
        : state.provisional ? `${en ? "Device proposal" : "Propuesta del dispositivo"}: ${state.provisional}`
        : (en ? "Time zone pending business location" : "Zona pendiente de la ubicación del negocio")}
    </Text>
    {!state.saved && <Text style={{ color: "#6b7280", fontSize: 12 }}>{!locationKey
      ? (en ? "The device proposal is provisional. Confirm the business location in Location; you can continue configuring." : "La propuesta del dispositivo es provisional. Confirma la ubicación comercial en Ubicación; puedes continuar configurando.")
      : (en ? "This zone has not been saved yet. You can continue configuring." : "La zona aún no está guardada. Puedes continuar configurando.")}</Text>}
    {(loading || saving) && <Text accessibilityRole="progressbar" style={{ color }}>{saving ? (en ? "Saving time zone…" : "Guardando zona…") : (en ? "Checking business location…" : "Comprobando ubicación comercial…")}</Text>}
    {state.conflict && <Text testID="business-timezone-conflict" accessibilityRole="alert" style={{ color: "#92400e", fontSize: 13 }}>{en ? `The location suggests ${state.suggested}. The saved zone is preserved; review it in Advanced adjustment.` : `La ubicación indica ${state.suggested}. Se conserva la zona guardada; revísala en Ajuste avanzado.`}</Text>}
    {state.ambiguous && <Text accessibilityRole="alert" style={{ color: "#92400e", fontSize: 13 }}>{en ? "This location returned several time zones. Review Advanced adjustment." : "Esta ubicación devuelve varias zonas. Revísalas en Ajuste avanzado."}</Text>}
    {!!(lookupError || saveError) && <>
      {!!lookupError && <Text accessibilityRole="alert" style={{ color: "#b91c1c", fontSize: 13 }}>{lookupError}</Text>}
      {!!saveError && <Text accessibilityRole="alert" style={{ color: "#b91c1c", fontSize: 13 }}>{saveError}</Text>}
      <TouchableOpacity testID="business-timezone-retry" accessibilityRole="button" disabled={saving || loading} onPress={() => { setSaveError(""); setAttempt(value => value + 1); }} style={{ minHeight: 44, justifyContent: "center" }}><Text style={{ color }}>{en ? "Retry" : "Reintentar"}</Text></TouchableOpacity>
    </>}
    {adjustment && <TouchableOpacity testID="business-timezone-advanced" accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)} style={{ minHeight: 44, justifyContent: "center" }}><Text style={{ color, fontSize: 13 }}>{en ? "Advanced adjustment" : "Ajuste avanzado"}</Text></TouchableOpacity>}
    {adjustment && expanded && <View testID="business-timezone-options" style={{ gap: 8 }}>
      {!locationKey && <Text style={{ color: "#6b7280" }}>{en ? "Confirm the business coordinates in Location before saving a definitive zone." : "Confirma las coordenadas del negocio en Ubicación antes de guardar una zona definitiva."}</Text>}
      {options.map(zone => <TouchableOpacity key={zone} testID={`business-timezone-option-${zone}`} accessibilityRole="button" accessibilityState={{ disabled: saving || !locationKey }} disabled={saving || !locationKey} onPress={() => confirm(zone)} style={{ minHeight: 44, justifyContent: "center" }}><Text style={{ color }}>{zone}</Text></TouchableOpacity>)}
      <TextInput testID="business-timezone-custom" accessibilityLabel={en ? "IANA time zone" : "Zona horaria IANA"} value={custom} onChangeText={setCustom} placeholder="America/New_York" autoCapitalize="none" autoCorrect={false} maxLength={120} style={{ minHeight: 44, borderWidth: 1, borderColor: "#d1d5db", borderRadius: 8, padding: 10, color: "#111827" }} />
      <TouchableOpacity testID="business-timezone-apply" accessibilityRole="button" disabled={saving || !locationKey} accessibilityState={{ disabled: saving || !locationKey }} onPress={() => confirm(custom.trim())} style={{ minHeight: 44, justifyContent: "center" }}><Text style={{ color }}>{en ? "Review correction" : "Revisar corrección"}</Text></TouchableOpacity>
    </View>}
  </View>;
}
