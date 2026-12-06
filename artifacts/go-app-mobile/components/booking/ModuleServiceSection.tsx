import React, { useEffect, useRef, useState } from "react";
import { Keyboard, Text, TextInput, View } from "react-native";
import { GoPressable } from "../ui/GoPressable";
import type {
  ModuleEconomics,
  ModuleEconomicsController,
} from "@/data/moduleEconomics";
import { emptyModuleEconomics } from "@/data/moduleEconomics";
import type { RealisticBookingDocument } from "@/data/realisticBookingContract";
import type { RealisticBookingStore } from "@/data/realisticBookingStore";
import { demoMoney } from "../espacios/commercialDemo";
import { RealisticContractSection } from "./RealisticContractSection";
const units = {
  surface: "m²",
  establishment: "establecimiento",
  user: "usuario",
  operation: "operación",
  consumption: "consumo",
  other: "unidad",
};
const periods = {
  once: "pago único",
  monthly: "mensual",
  annual: "anual",
  consumption: "por consumo",
};
export function ModuleServiceSection({
  controller,
  store,
  document,
}: {
  controller: ModuleEconomicsController;
  store: RealisticBookingStore;
  document: RealisticBookingDocument;
}) {
  const [catalog, setCatalog] = useState<ModuleEconomics>(emptyModuleEconomics),
    [id, setId] = useState(""),
    [quantity, setQuantity] = useState(""),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [legacy, setLegacy] = useState(false),
    [advanced, setAdvanced] = useState(false),
    [loading, setLoading] = useState(false);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    setCatalog(emptyModuleEconomics());
    setId("");
    setError("");
    setMessage("");
    setLoading(true);
    void controller
      .load()
      .then((d) => {
        if (live.current) setCatalog(d);
      })
      .catch((e) => {
        if (live.current) setError(e.message);
      })
      .finally(() => {
        if (live.current) setLoading(false);
      });
    return () => {
      live.current = false;
    };
  }, [controller]);
  const selected = catalog.offers.find(
      (p) => p.id === id && p.moduleKey === "espacios" && p.active,
    ),
    agreement = document.moduleAgreement;
  const button = (
    label: string,
    action: () => void | Promise<unknown>,
    active = false,
  ) => (
    <GoPressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={action}
      style={{
        padding: 12,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: active ? "#087deb" : "#bacbdc",
        backgroundColor: active ? "#e7f2ff" : "#fff",
        minHeight: 44,
      }}
    >
      <Text style={{ fontSize: 14, fontWeight: "600", color: "#204a6d" }}>
        {label}
      </Text>
    </GoPressable>
  );
  return (
    <View style={{ gap: 10, padding: 12 }}>
      <Text style={{ fontWeight: "700", fontSize: 17, color: "#15334c" }}>
        Servicio
      </Text>
      <Text style={{ fontSize: 12, color: "#526779" }}>
        DEV · Contratación simulada, sin cargos.
      </Text>
      {loading && <Text>Cargando modalidades…</Text>}
      {agreement && (
        <View
          style={{ padding: 10, borderRadius: 10, backgroundColor: "#eef7f1" }}
        >
          <Text>
            {agreement.offer.name} · {agreement.quantity}{" "}
            {agreement.offer.unit === "other"
              ? agreement.offer.unitLabel
              : units[agreement.offer.unit]}{" "}
            · {demoMoney(agreement.totalCents)} ·{" "}
            {periods[agreement.offer.period]}
          </Text>
          <Text>{agreement.offer.conditions}</Text>
        </View>
      )}
      {catalog.offers
        .filter((p) => p.moduleKey === "espacios" && p.active)
        .map((p) => (
          <View key={p.id} style={{ gap: 6 }}>
            {button(
              p.name,
              () => {
                setId(p.id);
                setQuantity("");
                setMessage("");
                setError("");
              },
              p.id === id,
            )}
            <Text style={{ color: "#526779" }}>
              {demoMoney(p.priceCents)} /{" "}
              {p.unit === "other" ? p.unitLabel : units[p.unit]} ·{" "}
              {periods[p.period]}
            </Text>
          </View>
        ))}
      {!loading &&
        !catalog.offers.some((p) => p.moduleKey === "espacios" && p.active) &&
        !catalog.advancedPlans.some((p) => p.published) && (
          <Text style={{ color: "#526779" }}>
            No hay modalidades activas. Se configuran en ADMIN → Zonas y tarifas
            → Módulos.
          </Text>
        )}
      {selected && (
        <>
          <Text>{selected.conditions}</Text>
          <TextInput
            accessibilityLabel="Cantidad de contratación"
            value={quantity}
            onChangeText={setQuantity}
            placeholder={
              "Cantidad · " +
              (selected.unit === "other"
                ? selected.unitLabel
                : units[selected.unit])
            }
            keyboardType="decimal-pad"
            style={{
              borderWidth: 1,
              borderColor: "#b7cbdc",
              borderRadius: 10,
              minHeight: 44,
              padding: 10,
              maxWidth: 260,
            }}
          />
          {/^\d+(?:[.,]\d+)?$/.test(quantity.trim()) && (
            <Text>
              {demoMoney(
                Math.round(
                  Number(quantity.replace(",", ".")) * selected.priceCents!,
                ),
              )}{" "}
              · {periods[selected.period]}
            </Text>
          )}
          {button("Confirmar modalidad sin cargo", async () => {
            setError("");
            setMessage("");
            try {
              const amount = /^\d+(?:[.,]\d+)?$/.test(quantity.trim())
                ? Number(quantity.replace(",", "."))
                : NaN;
              await store.confirmModuleContract(
                {
                  offerId: selected.id,
                  quantity: amount,
                  catalogRevision: catalog.revision,
                },
                document.revision,
              );
              if (live.current) {
                setMessage("Modalidad confirmada sin cargo.");
                Keyboard.dismiss();
              }
            } catch (e) {
              if (live.current)
                setError(
                  e instanceof Error ? e.message : "No se pudo confirmar.",
                );
            }
          })}
        </>
      )}
      {catalog.advancedPlans.some((p) => p.published) && (
        <>
          {button(
            advanced ? "Cerrar modalidades avanzadas" : "Modalidades avanzadas",
            () => setAdvanced(!advanced),
          )}
          {advanced && (
            <RealisticContractSection
              document={{ ...document, plans: catalog.advancedPlans }}
              store={{
                ...store,
                confirmContract: (input, revision) =>
                  store.confirmAdvancedContract(
                    { ...input, catalogRevision: catalog.revision },
                    revision,
                  ),
              }}
            />
          )}
        </>
      )}
      {(document.plans.length > 0 || document.contract) && (
        <>
          {button(
            legacy
              ? "Cerrar configuración anterior"
              : "Configuración anterior conservada",
            () => setLegacy(!legacy),
          )}
          {legacy && (
            <RealisticContractSection document={document} store={store} />
          )}
        </>
      )}
      {!!error && (
        <View accessibilityRole="alert">
          <Text style={{ color: "#be3040" }}>{error}</Text>
          {button("Actualizar modalidades", async () => {
            try {
              const d = await controller.load();
              if (live.current) {
                setCatalog(d);
                setError("");
              }
            } catch (e) {
              if (live.current)
                setError(
                  e instanceof Error ? e.message : "No se pudo actualizar.",
                );
            }
          })}
        </View>
      )}
      {!!message && (
        <Text accessibilityLiveRegion="polite" style={{ color: "#24704c" }}>
          {message}
        </Text>
      )}
    </View>
  );
}
