import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Keyboard,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { ADMIN_BUSINESS_MODULES } from "@workspace/api-zod";
import { useAdminAccess } from "@/contexts/GoAdminAccessContext";
import { useGoView } from "@/contexts/GoViewContext";
import { GoPressable } from "@/components/ui/GoPressable";
import { localModuleEconomics } from "@/data/moduleEconomicsStorage";
import {
  emptyModuleEconomics,
  MODULE_PERIODS,
  MODULE_UNITS,
  type ModuleEconomics,
  type ModuleOffer,
  type ModulePeriod,
  type ModuleUnit,
} from "@/data/moduleEconomics";
import { demoMoney, parseDemoMoney } from "../espacios/commercialDemo";
import { RealisticTariffAdmin } from "../booking/RealisticTariffAdmin";
export const PERIOD_LABELS: Record<ModulePeriod, string> = {
  once: "Pago único",
  monthly: "Mensual",
  annual: "Anual",
  consumption: "Por consumo",
};
export const UNIT_LABELS: Record<ModuleUnit, string> = {
  surface: "m²",
  establishment: "Establecimiento",
  user: "Usuario",
  operation: "Operación",
  consumption: "Consumo",
  other: "Otra unidad",
};
export function ModuleTariffsAdmin({ dark = false }: { dark?: boolean }) {
  const admin = useAdminAccess(),
    view = useGoView();
  const allowed =
    __DEV__ &&
    admin.allowed &&
    admin.isOwner &&
    !admin.checking &&
    !admin.unavailable &&
    view.isAdminView &&
    !!admin.userId;
  const live = useRef({ allowed, userId: admin.userId });
  live.current = { allowed, userId: admin.userId };
  const mounted = useRef(true);
  const controller = useMemo(
    () =>
      localModuleEconomics(
        admin.userId ?? "",
        () =>
          mounted.current &&
          live.current.allowed &&
          live.current.userId === admin.userId,
        () =>
          mounted.current &&
          live.current.allowed &&
          live.current.userId === admin.userId,
      ),
    [admin.userId],
  );
  const [catalog, setCatalog] = useState<ModuleEconomics>(emptyModuleEconomics),
    [key, setKey] = useState<string | null>(null),
    [draft, setDraft] = useState<ModuleOffer | null>(null),
    [price, setPrice] = useState(""),
    [advanced, setAdvanced] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [loading, setLoading] = useState(false),
    [keyboard, setKeyboard] = useState(false);
  useEffect(() => {
    mounted.current = true;
    setCatalog(emptyModuleEconomics());
    setDraft(null);
    setKey(null);
    setAdvanced(false);
    setError("");
    setMessage("");
    if (allowed) {
      setLoading(true);
      void controller
        .load()
        .then((d) => {
          if (
            mounted.current &&
            live.current.allowed &&
            live.current.userId === admin.userId
          )
            setCatalog(d);
        })
        .catch((e) => {
          if (
            mounted.current &&
            live.current.allowed &&
            live.current.userId === admin.userId
          )
            setError(e.message);
        })
        .finally(() => {
          if (
            mounted.current &&
            live.current.allowed &&
            live.current.userId === admin.userId
          )
            setLoading(false);
        });
    }
    return () => {
      mounted.current = false;
    };
  }, [controller, allowed]);
  useEffect(() => {
    const a = Keyboard.addListener("keyboardDidShow", () => setKeyboard(true)),
      b = Keyboard.addListener("keyboardDidHide", () => setKeyboard(false));
    return () => {
      a.remove();
      b.remove();
    };
  }, []);
  if (!allowed) return <Text>Acceso ADMIN requerido.</Text>;
  const text = { color: dark ? "#fff" : "#15334c" },
    muted = { color: dark ? "#b8c2d1" : "#526779" },
    box = {
      backgroundColor: dark ? "#1a1b1f" : "#fff",
      borderColor: dark ? "#464b57" : "#cbd7e3",
    };
  const button = (
    label: string,
    action: () => void | Promise<unknown>,
    selected = false,
  ) => (
    <GoPressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={action}
      style={[s.button, box, selected && s.selected]}
    >
      <Text style={[s.buttonText, text]}>{label}</Text>
    </GoPressable>
  );
  const run = async (action: () => Promise<ModuleEconomics>) => {
    setError("");
    setMessage("");
    try {
      const next = await action();
      if (
        mounted.current &&
        live.current.allowed &&
        live.current.userId === admin.userId
      ) {
        setCatalog(next);
        return next;
      }
    } catch (e) {
      if (
        mounted.current &&
        live.current.allowed &&
        live.current.userId === admin.userId
      )
        setError(e instanceof Error ? e.message : "No se pudo guardar.");
    }
    return undefined;
  };
  const open = (offer: ModuleOffer) => {
    setDraft({ ...offer });
    setPrice(
      offer.priceCents === null
        ? ""
        : (offer.priceCents / 100).toFixed(2).replace(".", ","),
    );
    setError("");
    setMessage("");
  };
  const module = ADMIN_BUSINESS_MODULES.find((m) => m.key === key);
  return (
    <View style={s.page}>
      <Text style={[s.help, muted]}>
        Configuración DEV · Sin cobros. Guardada en esta cuenta y dispositivo.
      </Text>
      {loading && <Text style={muted}>Cargando modalidades…</Text>}
      {!!error && (
        <View accessibilityRole="alert">
          <Text style={{ color: "#e85666" }}>{error}</Text>
          {button("Actualizar", () => run(() => controller.load()))}
        </View>
      )}
      {!module ? (
        ADMIN_BUSINESS_MODULES.map((m) => (
          <GoPressable
            key={m.key}
            accessibilityRole="button"
            accessibilityLabel={"Tarifas de " + m.label}
            onPress={() => {
              setKey(m.key);
              setDraft(null);
              setAdvanced(false);
              setError("");
              setMessage("");
            }}
            style={[s.card, box]}
          >
            <View style={s.line}>
              <Text style={[s.title, text]}>
                {m.emoji} {m.label}
              </Text>
              <Text style={muted}>›</Text>
            </View>
            <Text style={[s.help, muted]}>
              {catalog.offers.filter((p) => p.moduleKey === m.key).length}{" "}
              modalidades
            </Text>
          </GoPressable>
        ))
      ) : (
        <>
          {button("Todos los módulos", () => {
            setKey(null);
            setDraft(null);
            setAdvanced(false);
            Keyboard.dismiss();
          })}
          <Text style={[s.title, text]}>{module.label}</Text>
          {!draft && (
            <>
              {catalog.offers
                .filter((p) => p.moduleKey === key)
                .map((p) => (
                  <View key={p.id} style={[s.card, box]}>
                    <Text style={[s.title, text]}>{p.name}</Text>
                    <Text style={muted}>
                      {demoMoney(p.priceCents)} /{" "}
                      {p.unit === "other" ? p.unitLabel : UNIT_LABELS[p.unit]} ·{" "}
                      {PERIOD_LABELS[p.period]} ·{" "}
                      {p.active ? "Activa" : "Inactiva"}
                    </Text>
                    <View style={s.line}>
                      {button("Editar " + p.name, () => open(p))}
                      {button(
                        p.active ? "Desactivar " + p.name : "Activar " + p.name,
                        () =>
                          run(() =>
                            controller.saveOffer(
                              { ...p, active: !p.active },
                              catalog.revision,
                            ),
                          ),
                      )}
                    </View>
                  </View>
                ))}
              {button("Crear modalidad", () =>
                open({
                  id:
                    "offer:" +
                    Date.now() +
                    ":" +
                    Math.random().toString(36).slice(2),
                  moduleKey: key!,
                  name: "",
                  priceCents: null,
                  unit: "establishment",
                  unitLabel: "",
                  period: "monthly",
                  active: false,
                  conditions: "",
                }),
              )}
            </>
          )}
          {draft && (
            <View style={[s.card, box]}>
              <Text style={[s.label, text]}>Nombre</Text>
              <TextInput
                accessibilityLabel="Nombre de modalidad"
                value={draft.name}
                onChangeText={(name) => setDraft({ ...draft, name })}
                style={[s.input, box, text]}
                returnKeyType="next"
              />
              <Text style={[s.label, text]}>Precio · € por unidad</Text>
              <TextInput
                accessibilityLabel="Precio por unidad"
                value={price}
                onChangeText={setPrice}
                keyboardType="decimal-pad"
                placeholder="Sin definir"
                placeholderTextColor="#8c98a9"
                style={[s.input, box, text]}
              />
              <Text style={[s.label, text]}>Unidad de contratación</Text>
              <View style={s.line}>
                {MODULE_UNITS.map((unit) => (
                  <React.Fragment key={unit}>
                    {button(
                      UNIT_LABELS[unit],
                      () => setDraft({ ...draft, unit }),
                      draft.unit === unit,
                    )}
                  </React.Fragment>
                ))}
              </View>
              {draft.unit === "other" && (
                <TextInput
                  accessibilityLabel="Otra unidad de contratación"
                  value={draft.unitLabel}
                  onChangeText={(unitLabel) =>
                    setDraft({ ...draft, unitLabel })
                  }
                  placeholder="Nombre de la unidad"
                  placeholderTextColor="#8c98a9"
                  style={[s.input, box, text]}
                />
              )}
              <Text style={[s.label, text]}>Periodicidad</Text>
              <View style={s.line}>
                {MODULE_PERIODS.map((period) => (
                  <React.Fragment key={period}>
                    {button(
                      PERIOD_LABELS[period],
                      () => setDraft({ ...draft, period }),
                      draft.period === period,
                    )}
                  </React.Fragment>
                ))}
              </View>
              <Text style={[s.label, text]}>Condiciones · opcional</Text>
              <TextInput
                accessibilityLabel="Condiciones de modalidad"
                value={draft.conditions}
                onChangeText={(conditions) =>
                  setDraft({ ...draft, conditions })
                }
                multiline
                style={[s.input, box, text]}
              />
              <View style={s.line}>
                <Text style={text}>Activa</Text>
                <Switch
                  accessibilityLabel="Modalidad activa"
                  value={draft.active}
                  onValueChange={(active) => setDraft({ ...draft, active })}
                />
              </View>
              <View style={s.line}>
                {button("Guardar modalidad", async () => {
                  if (price.trim() && parseDemoMoney(price) === null) {
                    setError("El precio debe tener como máximo dos decimales.");
                    return;
                  }
                  const saved = await run(() =>
                    controller.saveOffer(
                      { ...draft, priceCents: parseDemoMoney(price) },
                      catalog.revision,
                    ),
                  );
                  if (saved) {
                    setDraft(null);
                    setMessage("Modalidad guardada. Sin cobros.");
                    Keyboard.dismiss();
                  }
                })}
                {button("Cancelar", () => {
                  setDraft(null);
                  Keyboard.dismiss();
                })}
              </View>
            </View>
          )}
          {key === "espacios" && !draft && (
            <>
              {button(
                advanced
                  ? "Cerrar configuración avanzada"
                  : "Configuración avanzada",
                () => setAdvanced(!advanced),
                advanced,
              )}
              {advanced && (
                <RealisticTariffAdmin
                  controller={controller}
                  catalog={catalog}
                  onChanged={setCatalog}
                />
              )}
            </>
          )}
        </>
      )}
      {!!message && (
        <Text accessibilityLiveRegion="polite" style={muted}>
          {message}
        </Text>
      )}
      {keyboard && button("Ocultar teclado", Keyboard.dismiss)}
    </View>
  );
}
const s = StyleSheet.create({
  page: { padding: 16, gap: 10 },
  card: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 8 },
  line: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
  },
  title: { fontSize: 16, fontWeight: "700", flexShrink: 1 },
  help: { fontSize: 12, lineHeight: 18 },
  label: { fontSize: 13, fontWeight: "600" },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    minHeight: 44,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 15,
  },
  button: {
    borderWidth: 1,
    borderRadius: 10,
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 10,
    justifyContent: "center",
  },
  buttonText: { fontSize: 13, fontWeight: "600" },
  selected: { borderColor: "#1682db", borderWidth: 2 },
});
