import React, { useRef, useState } from "react";
import { Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAdminAccess } from "@/contexts/GoAdminAccessContext";
import { useGoView } from "@/contexts/GoViewContext";
import { useOwnerBusinessDemo } from "@/contexts/OwnerBusinessDemoContext";
import { GoPressable } from "@/components/ui/GoPressable";
import { createRealisticBookingStore } from "@/data/realisticBookingStore";
import { emptyRealisticBookingDocument } from "@/data/realisticBookingContract";
import type {
  ModuleEconomics,
  ModuleEconomicsController,
} from "@/data/moduleEconomics";
import { RealisticContractSection } from "./RealisticContractSection";
/** Adapter for the original advanced editor. All new tariff writes go to the common commercial document. */
export function RealisticTariffAdmin({
  controller,
  catalog,
  onChanged,
}: {
  controller: ModuleEconomicsController;
  catalog: ModuleEconomics;
  onChanged: (d: ModuleEconomics) => void;
}) {
  const admin = useAdminAccess(),
    view = useGoView(),
    owner = useOwnerBusinessDemo();
  const [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const valid =
    __DEV__ &&
    admin.allowed &&
    admin.isOwner &&
    !admin.checking &&
    !admin.unavailable &&
    view.isAdminView &&
    !!admin.userId;
  const live = useRef({ valid, userId: admin.userId, demo: owner.demo });
  live.current = { valid, userId: admin.userId, demo: owner.demo };
  if (!valid) return null;
  const projection = (d: ModuleEconomics) => ({
    ...emptyRealisticBookingDocument({
      ownerUserId: admin.userId!,
      businessId: "admin-module:espacios",
    }),
    revision: d.revision,
    plans: d.advancedPlans,
  });
  const store = {
    load: async () => {
      const d = await controller.load();
      onChanged(d);
      return projection(d);
    },
    savePlan: async (
      plan: ModuleEconomics["advancedPlans"][number],
      revision: number,
    ) => {
      const d = await controller.saveAdvanced(plan, revision);
      onChanged(d);
      return projection(d);
    },
    confirmContract: async () => {
      throw Error("La contratación se realiza desde Empresa.");
    },
  };
  const importPrevious = async () => {
    setError("");
    setMessage("");
    const demo = owner.demo,
      userId = admin.userId;
    if (!demo || demo.ownerUserId !== userId) return;
    try {
      const source = createRealisticBookingStore({
        scope: { ownerUserId: demo.ownerUserId, businessId: demo.businessId },
        storage: AsyncStorage,
        canUse: () =>
          live.current.valid &&
          live.current.userId === userId &&
          live.current.demo === demo,
        isAdmin: () => false,
      });
      const old = await source.load();
      if (
        live.current.demo !== demo ||
        !live.current.valid ||
        live.current.userId !== userId
      )
        return;
      const next = await controller.importAdvanced(
        old.plans,
        demo.businessId,
        catalog.revision,
      );
      onChanged(next);
      setMessage(
        "Tarifas conservadas e importadas como inactivas. Revisa antes de activar.",
      );
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "No se pudo importar. Los originales se conservan.",
      );
    }
  };
  return (
    <View style={{ gap: 10 }}>
      <RealisticContractSection
        document={projection(catalog)}
        store={store}
        isAdmin
        mode="admin"
      />
      <GoPressable
        onPress={async () => {
          setError("");
          try {
            const d = await controller.importCommercial(catalog.revision);
            onChanged(d);
            setMessage(
              "Modalidades anteriores importadas como inactivas. Originales conservados.",
            );
          } catch (e) {
            setError(e instanceof Error ? e.message : "No se pudo importar.");
          }
        }}
        style={{ padding: 12, borderRadius: 10, backgroundColor: "#eaf2fa" }}
      >
        <Text>Importar modalidades anteriores de GO Espacios</Text>
      </GoPressable>
      <Text style={{ fontSize: 13, color: "#64748b" }}>
        Configuración anterior · importar sin modificar su original
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {owner.catalog?.ownerUserId === admin.userId &&
          owner.catalog
            .getCompanies()
            .filter((c) => !c.archived && !c.placeholder)
            .map((c) => (
              <GoPressable
                key={c.id}
                onPress={() => owner.catalog!.select(c.id)}
                style={{
                  padding: 12,
                  borderWidth: 1,
                  borderColor: "#9aa9bc",
                  borderRadius: 10,
                }}
              >
                <Text style={{ color: "#7189a7" }}>{c.name}</Text>
              </GoPressable>
            ))}
      </View>
      {owner.demo?.ownerUserId === admin.userId && (
        <GoPressable
          onPress={importPrevious}
          style={{
            minHeight: 44,
            padding: 12,
            borderRadius: 10,
            backgroundColor: "#eaf2fa",
          }}
        >
          <Text>
            Importar tarifas conservadas de{" "}
            {owner.demo.getSnapshot().config.businessName}
          </Text>
        </GoPressable>
      )}
      {!!error && (
        <Text accessibilityRole="alert" style={{ color: "#be3040" }}>
          {error}
        </Text>
      )}
      {!!message && <Text style={{ color: "#64748b" }}>{message}</Text>}
    </View>
  );
}
