import React, { useEffect, useState, useRef } from "react";
import { Text, TextInput, View, StyleSheet } from "react-native";
import {
  FOOD_PICKUP_CATEGORIES,
  validatePickupConfig,
  type PickupBusiness,
  type PickupConfig,
} from "@workspace/api-zod";
import { GoPressable } from "@/components/ui/GoPressable";
import { readAuthSession } from "@/lib/authSession";
import {
  pickupErrorMessage,
  pickupClient,
  newPickupId,
  type PickupClient,
  type PickupSnapshot,
} from "@/data/pickup";
import { PickupOrderCard } from "@/components/booking/PickupOrderCard";
import { useSupportRefresh } from "@/hooks/useSupportRefresh";
/** Uses the same registered business and opening-hours wizard; no duplicate business or catalogue. */
export function PickupBusinessPanel({
  businessId,
  color,
  activity = "food",
  mode = "all",
}: {
  businessId: string;
  color: string;
  activity?: "food" | "restaurant";
  mode?: "all" | "orders";
}) {
  const [api, setApi] = useState<PickupClient>(),
    [snapshot, setSnapshot] = useState<PickupSnapshot>({
      businesses: [],
      orders: [],
      usuals: [],
    });
  const [business, setBusiness] = useState<PickupBusiness>(),
    [config, setConfig] = useState<PickupConfig>(),
    [available, setAvailable] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const [lead, setLead] = useState(""),
    [windowDraft, setWindowDraft] = useState({
      weekday: 1,
      from: "",
      to: "",
      capacity: "",
    });
  const running = useRef(false);
  const generation = useRef(0);
  const invalidate = () => {
    generation.current++;
    running.current=false; setBusy(false);
    setApi(undefined); setBusiness(undefined); setConfig(undefined);
    setSnapshot({businesses:[],orders:[],usuals:[]}); setAvailable(false);
  };
  const run = async (work: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    const version=generation.current;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      if(version===generation.current)setError(pickupErrorMessage(e, "No se pudo completar la acción."));
    } finally {
      if(version===generation.current){running.current = false;setBusy(false);}
    }
  };
  const load = async () => {
    const version = generation.current;
    const session = await readAuthSession();
    if (!session) throw Error("Inicia sesión.");
    const client = pickupClient(session.user.id);
    const capability = await client.capabilities();
    if (version !== generation.current) return;
    setApi(client);
    setAvailable(capability.available);
    setMessage(capability.reason ?? "");
    if (!capability.available) { setConfig(undefined); setBusiness(undefined); setSnapshot({businesses:[],orders:[],usuals:[]}); return; }
    const data = await client.read();
    if (version !== generation.current || (await readAuthSession())?.user.id !== session.user.id) return;
    setSnapshot(data);
    const b = data.businesses.find((b) => b.id === businessId);
    setBusiness(b);
    setConfig(b?.config);
    setLead(String(b?.config.minimumLeadMinutes ?? ""));
    if (!b)
      throw Error(
        "El establecimiento no tiene configuración de recogida autorizada.",
      );
  };
  useEffect(() => {
    invalidate();
    void run(load);
    return () => { generation.current++; };
  }, [businessId]);
  // Reuse GO's foreground/session refresh; no background notification claim.
  useSupportRefresh(mode === "orders" && !busy, () => { void run(load); }, invalidate);
  const button = (
    label: string,
    action: () => void | Promise<void>,
    id: string,
  ) => (
    <GoPressable
      key={id}
      busy={busy}
      disabled={busy}
      testID={"pickup-config-" + id}
      onPress={action}
      style={[s.button, { borderColor: color }]}
    >
      <Text style={s.text}>{label}</Text>
    </GoPressable>
  );
  return (
    <View style={[s.card, { borderColor: color }]}>
      <Text accessibilityRole="header" style={s.title}>
        {activity==="restaurant"?"Pedidos para recoger":"Encargos para recoger"}
      </Text>
      {!!error && (
        <Text accessibilityRole="alert" style={s.error}>
          {error}
        </Text>
      )}
      {!!message && <Text style={s.hint}>{message}</Text>}
      {config && business && (
        <>
          {mode === "all" && <>
          {button(
            config.enabled ? "Activar recogida ✓" : "Activar recogida",
            () => setConfig({ ...config, enabled: !config.enabled }),
            "enabled",
          )}
          {activity!=="restaurant"&&<View style={s.row}>
            {FOOD_PICKUP_CATEGORIES.map((c) =>
              button(
                (config.categories.includes(c.id) ? "✓ " : "") + c.name,
                () =>
                  setConfig({
                    ...config,
                    categories: config.categories.includes(c.id)
                      ? config.categories.filter((id) => id !== c.id)
                      : [...config.categories, c.id],
                  }),
                c.id,
              ),
            )}
          </View>}
          <Text style={s.hint}>
            {activity==="restaurant"
              ? "Platos y precios del catálogo existente. Las franjas deben quedar dentro del horario de apertura."
              : "Se conservan los horarios y productos de este establecimiento. Las franjas deben quedar dentro de su horario de apertura."}
          </Text>
          {button(
            config.freeText ? "Texto libre permitido ✓" : "Solo catálogo",
            () => setConfig({ ...config, freeText: !config.freeText }),
            "free-text",
          )}
          {business.products.length > 0 && <View style={s.row}>
            {business.products.map(product => button(
              ((config.catalogIds ?? business.products.map(p => p.id)).includes(product.id) ? "✓ " : "") + product.title,
              () => {
                const ids = config.catalogIds ?? business.products.map(p => p.id);
                setConfig({...config,catalogIds:ids.includes(product.id)?ids.filter(id=>id!==product.id):[...ids,product.id]});
              }, "catalog-" + product.id,
            ))}
          </View>}
          <Text style={s.text}>Antelación mínima (minutos)</Text>
          <TextInput
            accessibilityLabel="Antelación mínima"
            keyboardType="number-pad"
            value={lead}
            onChangeText={setLead}
            style={s.input}
          />
          {config.windows.map((w, index) => (
            <View key={index} style={s.row}>
              <Text style={s.text}>
                {["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"][w.weekday]} ·{" "}
                {w.from}–{w.to} · {w.capacity} encargos
              </Text>
              {button(
                "Quitar",
                () =>
                  setConfig({
                    ...config,
                    windows: config.windows.filter((_, i) => i !== index),
                  }),
                "remove-" + index,
              )}
            </View>
          ))}
          <View style={s.row}>
            {["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"].map(
              (day, weekday) =>
                button(
                  (windowDraft.weekday === weekday ? "✓ " : "") + day,
                  () => setWindowDraft({ ...windowDraft, weekday }),
                  "day-" + weekday,
                ),
            )}
          </View>
          <View style={s.row}>
            {(["from", "to", "capacity"] as const).map((field) => (
              <TextInput
                key={field}
                accessibilityLabel={
                  {
                    from: "Inicio de franja",
                    to: "Fin de franja",
                    capacity: "Capacidad de preparación",
                  }[field]
                }
                placeholder={
                  {
                    from: "HH:MM desde",
                    to: "HH:MM hasta",
                    capacity: "Capacidad",
                  }[field]
                }
                keyboardType={field === "capacity" ? "number-pad" : "default"}
                value={windowDraft[field]}
                onChangeText={(value) =>
                  setWindowDraft({ ...windowDraft, [field]: value })
                }
                style={[s.input, { flex: 1, minWidth: 100 }]}
              />
            ))}
          </View>
          {button(
            "Añadir franja",
            () =>
              run(async () => {
                if (!/^\d+$/.test(windowDraft.capacity))
                  throw Error("Indica la capacidad de preparación.");
                const next = {
                  ...config,
                  windows: [
                    ...config.windows,
                    { ...windowDraft, capacity: Number(windowDraft.capacity) },
                  ],
                };
                validatePickupConfig({
                  ...next,
                  minimumLeadMinutes: Number(lead),
                });
                setConfig(next);
                setWindowDraft({
                  ...windowDraft,
                  from: "",
                  to: "",
                  capacity: "",
                });
              }),
            "add-window",
          )}
          {button(
            "Guardar configuración de recogida",
            () =>
              run(async () => {
                if (!/^\d+$/.test(lead))
                  throw Error("Indica la antelación mínima.");
                const next = validatePickupConfig({
                  ...config,
                  minimumLeadMinutes: Number(lead),
                });
                const version = generation.current;
                const saved = await api!.config(next, newPickupId());
                if (version !== generation.current) return;
                if (saved.revision !== next.revision + 1)
                  throw Error("No se pudo confirmar el guardado.");
                setConfig(saved);
                setMessage("Configuración de recogida guardada.");
              }),
            "save",
          )}
          </>}
          {mode === "orders" && !snapshot.orders.some(o=>o.businessId===businessId) &&
            <Text style={s.hint}>Todavía no hay pedidos para recoger.</Text>}
          {snapshot.orders
            .filter(
              (o) =>
                o.businessId === businessId && o.branchId === business.branchId,
            )
            .map((order) => (
              <PickupOrderCard
                key={order.id}
                order={order}
                merchant
                timezone={business.config.timezone}
                onAction={(command, key) =>
                  run(async () => {
                    const version = generation.current;
                    const result = await api!.action(order, command, key);
                    if (version !== generation.current) return;
                    if (
                      result.id !== order.id ||
                      result.revision <= order.revision
                    )
                      throw Error("No se ha confirmado el cambio.");
                    setSnapshot((old) => ({
                      ...old,
                      orders: old.orders.map((o) =>
                        o.id === result.id ? result : o,
                      ),
                    }));
                  })
                }
              />
            ))}
        </>
      )}
      {button(
        available ? "Actualizar encargos" : "Comprobar disponibilidad",
        () => run(load),
        "reload",
      )}
    </View>
  );
}
const s = StyleSheet.create({
  card: { padding: 12, borderWidth: 2, borderRadius: 14, gap: 10 },
  title: { color: "#17212B", fontSize: 20, fontWeight: "700" },
  text: { color: "#17212B", fontSize: 16 },
  hint: { color: "#334155", fontSize: 14 },
  error: { color: "#B91C1C", fontSize: 15 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  button: {
    minHeight: 48,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: "center",
  },
  input: {
    minHeight: 48,
    fontSize: 17,
    color: "#17212B",
    borderWidth: 1,
    borderColor: "#64748B",
    borderRadius: 10,
    padding: 10,
  },
});
