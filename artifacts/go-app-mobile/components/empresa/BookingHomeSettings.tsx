import React, { useEffect, useRef, useState } from "react";
import { StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useLanguage } from "@/contexts/LanguageContext";
import { captureAuthIdentity, isAuthIdentityCurrent, type AuthIdentity } from "@/lib/authSession";
import { onSessionChanged } from "@/lib/sessionEvents";
import { parseHomeNumber, readHomeSettings, saveHomeSettings, type HomeBand, type HomeOrigin, type HomeRules, type HomeSettings } from "@/data/bookingHomeService";

type BandDraft = { from: string; to: string; general: string; rates: Record<string, string> };
type Draft = Omit<HomeRules, "bands"> & { bands: BandDraft[] };
const emptyBand = (): BandDraft => ({ from: "", to: "", general: "", rates: {} });
function draftFrom(rules: HomeRules | null): Draft {
  return {
    enabled: rules?.enabled ?? false, origin: rules?.origin ?? null,
    serviceIds: rules?.serviceIds ?? [], staffIds: rules?.staffIds ?? [],
    bands: (rules?.bands ?? []).map(band => ({
      from: String(band.fromMeters / 1000), to: String(band.toMeters / 1000), general: String(band.basisPoints / 100),
      rates: Object.fromEntries(Object.entries(band.serviceRates).map(([id, value]) => [id, String(value / 100)])),
    })),
  };
}
function prepare(draft: Draft): HomeRules | null {
  const bands: HomeBand[] = [];
  if (draft.enabled && (!draft.origin || !draft.serviceIds.length || !draft.staffIds.length || !draft.bands.length)) return null;
  for (const item of draft.bands) {
    const from = parseHomeNumber(item.from, 3, 5000000);
    const to = parseHomeNumber(item.to, 3, 5000000);
    const general = parseHomeNumber(item.general, 2, 999999);
    if (from === null || to === null || general === null || from >= to) return null;
    const serviceRates: Record<string, number> = {};
    for (const [id, raw] of Object.entries(item.rates)) {
      if (!raw.trim() || !draft.serviceIds.includes(id)) continue;
      const rate = parseHomeNumber(raw, 2, 999999);
      if (rate === null) return null;
      serviceRates[id] = rate;
    }
    bands.push({ fromMeters: from, toMeters: to, basisPoints: general, serviceRates });
  }
  bands.sort((a, b) => a.fromMeters - b.fromMeters);
  if (bands.some((band, i) => i > 0 && bands[i - 1].toMeters > band.fromMeters)) return null;
  return { ...draft, bands };
}

export function BookingHomeSettings({ businessId, coordinates }: { businessId: string; coordinates?: HomeOrigin }) {
  const { lang } = useLanguage();
  const en = lang === "en";
  const l = (es: string, eng: string) => en ? eng : es;
  const [settings, setSettings] = useState<HomeSettings>();
  const [draft, setDraft] = useState<Draft>();
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState("");
  const [refresh, setRefresh] = useState(0);
  const identity = useRef<AuthIdentity | null>(null);
  const saving = useRef(false);

  useEffect(() => onSessionChanged(() => {
    identity.current = null;
    setSettings(undefined);
    setDraft(undefined);
    setRefresh(value => value + 1);
  }), []);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setStatus("");
    void (async () => {
      try {
        const actor = await captureAuthIdentity();
        if (!actor || !active) return;
        const result = await readHomeSettings(businessId, actor.userId);
        if (!active || !await isAuthIdentityCurrent(actor) || !active) return;
        identity.current = actor;
        setSettings(result);
        setDraft(draftFrom(result.rules));
      } catch {
        if (active) setStatus(l("La configuración de domicilio todavía no está disponible.", "Home service settings are currently unavailable."));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; identity.current = null; };
  }, [businessId, refresh, en]);

  const save = async () => {
    const actor = identity.current;
    if (!actor || !draft || !settings || saving.current) return;
    const rules = prepare(draft);
    if (!rules) {
      setStatus(l("Revisa el origen, los servicios, los profesionales y los tramos sin solapamientos.", "Check the origin, services, professionals and non-overlapping bands."));
      return;
    }
    saving.current = true;
    setLoading(true);
    setStatus("");
    try {
      const result = await saveHomeSettings(businessId, actor.userId, settings.revision, rules);
      if (identity.current !== actor || !await isAuthIdentityCurrent(actor) || identity.current !== actor) return;
      setSettings(result);
      setDraft(draftFrom(result.rules));
      setStatus(l("Reglas guardadas.", "Rules saved."));
    } catch (error) {
      if (identity.current === actor) setStatus(error instanceof Error ? error.message : l("No se pudieron guardar las reglas.", "Could not save the rules."));
    } finally {
      saving.current = false;
      if (identity.current === actor) setLoading(false);
    }
  };
  const button = (label: string, onPress: () => void, disabled = loading) =>
    <TouchableOpacity accessibilityRole="button" disabled={disabled} onPress={onPress} style={[s.button, disabled && s.disabled]}>
      <Text style={s.text}>{label}</Text>
    </TouchableOpacity>;
  const editBand = (index: number, patch: Partial<BandDraft>) => setDraft(current => current && ({
    ...current, bands: current.bands.map((item, i) => i === index ? { ...item, ...patch } : item),
  }));
  const toggle = (key: "serviceIds" | "staffIds", id: string, selected: boolean) => setDraft(current => current && ({
    ...current, [key]: selected ? [...current[key], id] : current[key].filter(value => value !== id),
    bands: selected || key !== "serviceIds" ? current.bands : current.bands.map(band => ({
      ...band, rates: Object.fromEntries(Object.entries(band.rates).filter(([service]) => service !== id)),
    })),
  }));
  const input = (label: string, value: string, onChangeText: (text: string) => void) =>
    <View style={s.field}>
      <Text style={s.text}>{label}</Text>
      <TextInput accessibilityLabel={label} value={value} onChangeText={onChangeText}
        keyboardType="decimal-pad" editable={!loading} maxLength={10} style={s.input} />
    </View>;

  return <View style={s.panel} testID="booking-home-settings">
    <Text style={s.text}>{l("Las reglas se guardan por empresa. La reserva a domicilio requiere una conexión de rutas autorizada. Se reutilizan los horarios de empresa y profesional.",
      "Rules are saved per business. Home booking requires an authorised routing connection and uses existing business and professional hours.")}</Text>
    {!!status && <Text accessibilityLiveRegion="polite" style={s.text}>{status}</Text>}
    {!loading && !settings && button(l("Volver a cargar", "Reload"), () => setRefresh(i => i + 1))}
    {draft && settings && <>
      <View style={s.row}>
        <Text style={s.title}>{l("Habilitar en las reglas", "Enable in settings")}</Text>
        <Switch accessibilityLabel={l("Habilitar servicio a domicilio", "Enable home service")} disabled={loading}
          value={draft.enabled} onValueChange={enabled => setDraft({ ...draft, enabled })} />
      </View>
      <Text style={s.title}>{l("Origen del desplazamiento", "Travel origin")}</Text>
      {draft.origin && <Text style={s.text}>{draft.origin.latitude.toFixed(5)}, {draft.origin.longitude.toFixed(5)}</Text>}
      {button(l("Usar coordenadas de Ubicación", "Use coordinates from Location"),
        () => { if (coordinates) setDraft({ ...draft, origin: coordinates }); }, loading || !coordinates)}
      {!coordinates && <Text style={s.text}>{l("Guarda primero el punto del negocio en Ubicación.", "Save the business position in Location first.")}</Text>}
      <Text style={s.title}>{l("Servicios a domicilio", "Home services")}</Text>
      {settings.services.map(service => <View key={service.id} style={s.row}>
        <Text style={s.text}>{service.label}</Text><Switch disabled={loading} accessibilityLabel={service.label}
          value={draft.serviceIds.includes(service.id)} onValueChange={value => toggle("serviceIds", service.id, value)} />
      </View>)}
      {draft.serviceIds.filter(id => !settings.services.some(service => service.id === id)).map(id =>
        <View key={id}>{button(l("Quitar servicio que ya no está disponible", "Remove unavailable service"),
          () => toggle("serviceIds", id, false))}</View>)}
      <Text style={s.title}>{l("Profesionales disponibles", "Available professionals")}</Text>
      {settings.professionals.map(staff => <View key={staff.id} style={s.row}>
        <Text style={s.text}>{staff.label}</Text><Switch disabled={loading} accessibilityLabel={staff.label}
          value={draft.staffIds.includes(staff.id)} onValueChange={value => toggle("staffIds", staff.id, value)} />
      </View>)}
      {draft.staffIds.filter(id => !settings.professionals.some(staff => staff.id === id)).map(id =>
        <View key={id}>{button(l("Quitar profesional que ya no está disponible", "Remove unavailable professional"),
          () => toggle("staffIds", id, false))}</View>)}
      <Text style={s.title}>{l("Tramos de distancia", "Distance bands")}</Text>
      <Text style={s.text}>{l("El límite superior se incluye. Deja un porcentaje particular vacío para usar el general.",
        "The upper limit is included. Leave a service rate blank to use the general rate.")}</Text>
      {draft.bands.map((band, index) => <View key={index} style={s.band}>
        <Text style={s.title}>{l("Tramo", "Band")} {index + 1}</Text>
        {input(l("Desde (km)", "From (km)"), band.from, from => editBand(index, { from }))}
        {input(l("Hasta (km)", "To (km)"), band.to, to => editBand(index, { to }))}
        {input(l("Recargo general (%)", "General surcharge (%)"), band.general, general => editBand(index, { general }))}
        {settings.services.filter(service => draft.serviceIds.includes(service.id)).map(service =>
          <View key={service.id}>{input(`${service.label} (%)`, band.rates[service.id] ?? "",
            rate => editBand(index, { rates: { ...band.rates, [service.id]: rate } }))}</View>)}
        {button(l("Eliminar tramo", "Remove band"), () => setDraft({ ...draft, bands: draft.bands.filter((_, i) => i !== index) }))}
      </View>)}
      {button(l("Añadir tramo", "Add band"), () => setDraft({ ...draft, bands: [...draft.bands, emptyBand()] }), loading || draft.bands.length >= 24)}
      {button(l("Guardar reglas de domicilio", "Save home service rules"), () => void save())}
    </>}
  </View>;
}

const s = StyleSheet.create({
  panel: { padding: 12, gap: 10, borderRadius: 14, borderWidth: 1, borderColor: "#bf9a4a", backgroundColor: "#fff" },
  band: { padding: 10, gap: 8, borderRadius: 10, borderWidth: 1, borderColor: "#d9dfeb" },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 },
  field: { gap: 4 }, text: { color: "#27344a", fontSize: 14 }, title: { color: "#182033", fontSize: 15, fontWeight: "700" },
  button: { minHeight: 44, justifyContent: "center", paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: "#bf9a4a" },
  input: { minHeight: 44, paddingHorizontal: 8, borderRadius: 8, borderWidth: 1, borderColor: "#64748b", color: "#182033" },
  disabled: { opacity: .5 },
});
