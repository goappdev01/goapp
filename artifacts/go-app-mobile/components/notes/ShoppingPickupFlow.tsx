import React, { useCallback, useMemo, useRef, useState } from "react";
import { ScrollView, Text, TextInput, View, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GoPressable } from "@/components/ui/GoPressable";
import { GoNavigationFloating } from "@/components/ui/GoNavigationFloating";
import { GoCloseButton } from "@/components/ui/GoCloseButton";
import { GoNavigationHand } from "@/components/ui/GoNavigationHand";
import { PickupScreen } from "@/components/booking/PickupScreen";
import {
  pickupPreviewItems,
  pickupPreviewSnapshot,
} from "@/data/pickupPreview";
import { newPickupId, pickupErrorMessage } from "@/data/pickup";
import {
  prepareShoppingPickup,
  shoppingPickupSubmission,
  type ShoppingPickupSource,
  type ShoppingPickupPrepared,
} from "@/lib/shoppingPickup";
import type {
  PickupBusiness,
  PickupDraft,
  PickupLine,
} from "@workspace/api-zod";

type Navigation = { back: () => void; close: () => void };
export function ShoppingPickupFlow({
  getSource,
  onBack,
  onClose,
  handedness,
  allowSyntheticPreview = false,
  navigationRef,
}: {
  getSource: () => ShoppingPickupSource | null;
  onBack: () => void;
  onClose: () => void;
  handedness: "left" | "right";
  allowSyntheticPreview?: boolean;
  navigationRef?: React.MutableRefObject<Navigation | null>;
}) {
  const insets = useSafeAreaInsets(),
    initial = useRef(getSource()).current;
  const [selection, setSelection] = useState<string[]>([]),
    [stage, setStage] = useState<"selection" | "business">("selection"),
    [error, setError] = useState("");
  const [synthetic, setSynthetic] = useState(allowSyntheticPreview),
    [sampleItems, setSampleItems] = useState(false),
    [shareNotes, setShareNotes] = useState(false);
  const samples = useMemo(pickupPreviewItems, []),
    preview = useMemo(() => ({ snapshot: pickupPreviewSnapshot() }), []);
  const [measurements, setMeasurements] = useState<
    Record<
      string,
      { quantity: string; unit?: PickupLine["unit"]; approximate: boolean }
    >
  >({});
  const prepared = useRef(new Map<string, ShoppingPickupPrepared>()),
    childNavigation = useRef<Navigation | null>(null);
  const current = useCallback(() => {
    const live = getSource();
    if (
      !live ||
      !initial ||
      live.userId !== initial.userId ||
      live.listId !== initial.listId
    )
      throw Error("La cuenta o lista ha cambiado. Vuelve a abrir el encargo.");
    return sampleItems
      ? { userId: live.userId, listId: "preview-shopping-list", items: samples }
      : live;
  }, [getSource, initial, sampleItems, samples]);
  let source: ShoppingPickupSource | null = null;
  try {
    source = current();
  } catch {
    /* Leave the view read-only after an identity change. */
  }
  const prepareDraft = useCallback(
    (business: PickupBusiness) => {
      const key = business.id + ":" + business.branchId;
      let plan = prepared.current.get(key);
      if (!plan) {
        const reviewed = Object.fromEntries(
          Object.entries(measurements).filter(([, value]) => !!value.unit),
        ) as Record<
          string,
          { quantity: string; unit: PickupLine["unit"]; approximate: boolean }
        >;
        plan = prepareShoppingPickup(current(), business, {
          selectedItemIds: selection,
          newLineId: newPickupId,
          reviewedMeasurements: reviewed,
          sharePreparationNotes: shareNotes,
        });
        if (!plan.draft)
          throw Error(plan.issues.map((issue) => issue.message).join("\n"));
        prepared.current.set(key, plan);
      }
      return plan.draft!;
    },
    [current, selection, measurements, shareNotes],
  );
  const validate = useCallback(
    (draft: PickupDraft) => {
      const plan = prepared.current.get(
        draft.businessId + ":" + draft.branchId,
      );
      if (!plan) throw Error("Vuelve a elegir el establecimiento.");
      shoppingPickupSubmission(
        plan,
        current(),
        draft.window,
        {
          confirmed: true,
          businessId: draft.businessId,
          branchId: draft.branchId,
          requestId: "review-only",
          orderId: "review-only",
        },
        draft,
      );
    },
    [current],
  );
  const back = () =>
    stage === "business" ? childNavigation.current?.back() : onBack();
  React.useEffect(() => {
    if (!navigationRef) return;
    navigationRef.current = { back, close: onClose };
    return () => {
      navigationRef.current = null;
    };
  });
  const button = (
    label: string,
    id: string,
    run: () => void | Promise<void>,
    disabled = false,
  ) => (
    <GoPressable
      key={id}
      testID={id}
      accessibilityRole="button"
      disabled={disabled}
      onPress={run}
      style={[s.button, disabled && { opacity: 0.5 }]}
    >
      <Text style={s.buttonText}>{label}</Text>
    </GoPressable>
  );
  return (
    <GoNavigationHand.Provider value={handedness}>
      {stage === "business" ? (
        <PickupScreen
          userId={source?.userId}
          preview={synthetic ? preview : undefined}
          prepareOnly
          prepareDraft={prepareDraft}
          validatePreparedDraft={validate}
          navigationRef={childNavigation}
          onBack={() => setStage("selection")}
          onClose={onClose}
        />
      ) : (
        <View
          style={[
            s.screen,
            {
              paddingTop: insets.top,
              paddingLeft: insets.left,
              paddingRight: insets.right,
            },
          ]}
        >
          <View style={s.header}>
            <Text accessibilityRole="header" style={s.heading}>
              Encargar para recoger
            </Text>
            <Text style={s.text}>Selecciona los productos</Text>
          </View>
          {synthetic && (
            <Text testID="shopping-pickup-preview" style={s.notice}>
              PRUEBA SINTÉTICA · Comercios ficticios · Sin envío
            </Text>
          )}
          {!!error && (
            <Text accessibilityRole="alert" style={s.error}>
              {error}
            </Text>
          )}
          <ScrollView
            testID="shopping-pickup-selection"
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[
              s.content,
              {
                paddingBottom: insets.bottom + 120,
                flexGrow: 1,
                justifyContent: "flex-end",
              },
            ]}
          >
            {(!source || !source.items.length) && (
              <Text style={s.text}>
                No hay productos en esta lista. Puedes volver a Compras o usar
                productos de prueba.
              </Text>
            )}
            {source?.items.map((item) => {
              const selected = selection.includes(item.id),
                needsReview = !["unidades", "kg", "g", "litros"].includes(
                  item.unit,
                ),
                measurement = measurements[item.id];
              return (
                <View key={item.id} style={s.card}>
                  <GoPressable
                    testID={"shopping-pickup-select-" + item.id}
                    accessibilityRole="checkbox"
                    accessibilityLabel={item.name}
                    accessibilityState={{ checked: selected }}
                    onPress={() =>
                      setSelection((old) =>
                        old.includes(item.id)
                          ? old.filter((id) => id !== item.id)
                          : [...old, item.id],
                      )
                    }
                    style={s.row}
                  >
                    <Text style={s.text}>
                      {selected ? "☑" : "☐"} {item.name}
                    </Text>
                    <Text style={s.hint}>
                      {item.quantity} {item.unit}
                    </Text>
                  </GoPressable>
                  {selected && needsReview && (
                    <>
                      <Text style={s.notice}>
                        Revisa cantidad y unidad para el encargo. No se
                        convierten automáticamente.
                      </Text>
                      <TextInput
                        testID={"shopping-pickup-measure-" + item.id}
                        accessibilityLabel={
                          "Cantidad para encargar " + item.name
                        }
                        style={s.input}
                        keyboardType="decimal-pad"
                        value={measurement?.quantity ?? String(item.quantity)}
                        onChangeText={(quantity) =>
                          setMeasurements((old) => ({
                            ...old,
                            [item.id]: {
                              ...old[item.id],
                              quantity,
                              approximate: old[item.id]?.approximate ?? false,
                            },
                          }))
                        }
                      />
                      <View style={s.wrap}>
                        {(["unit", "kg", "g", "litre"] as const).map((unit) =>
                          button(
                            (measurement?.unit === unit ? "✓ " : "") +
                              {
                                unit: "Unidades",
                                kg: "kg",
                                g: "g",
                                litre: "Litros",
                              }[unit],
                            "shopping-pickup-unit-" + item.id + "-" + unit,
                            () =>
                              setMeasurements((old) => ({
                                ...old,
                                [item.id]: {
                                  quantity:
                                    old[item.id]?.quantity ??
                                    String(item.quantity),
                                  approximate: false,
                                  unit,
                                },
                              })),
                          ),
                        )}
                      </View>
                    </>
                  )}
                </View>
              );
            })}
            {button(
              "Seleccionar todos",
              "shopping-pickup-select-all",
              () => setSelection(source?.items.map((item) => item.id) ?? []),
              !source?.items.length,
            )}
            {button(
              shareNotes
                ? "Incluir mis notas de preparación ✓"
                : "Incluir mis notas de preparación",
              "shopping-pickup-share-notes",
              () => setShareNotes(!shareNotes),
            )}
            {allowSyntheticPreview && (
              <View style={s.wrap}>
                {button(
                  sampleItems
                    ? "Volver a mi lista"
                    : "Usar productos de prueba",
                  "shopping-pickup-sample-items",
                  () => {
                    setSampleItems(!sampleItems);
                    setSelection([]);
                    setMeasurements({});
                  },
                )}
                {button(
                  synthetic
                    ? "Usar comercios reales"
                    : "Prueba con comercios ficticios",
                  "shopping-pickup-preview-mode",
                  () => {
                    setSynthetic(!synthetic);
                    setSampleItems(false);
                    setSelection([]);
                  },
                )}
              </View>
            )}
            <Text style={s.hint}>
              Tu lista original se conserva. El envío real aún no está
              habilitado.
            </Text>
          </ScrollView>
          <View
            style={[
              s.footer,
              {
                bottom: insets.bottom + 8,
                ...(handedness === "left"
                  ? { left: 92, right: 12 }
                  : { left: 12, right: 92 }),
              },
            ]}
          >
            {button(
              "Elegir establecimiento",
              "shopping-pickup-continue",
              async () => {
                try {
                  const live = current();
                  if (
                    !selection.length ||
                    selection.some(
                      (id) => !live.items.some((item) => item.id === id),
                    )
                  )
                    throw Error(
                      "Selecciona los productos que quieres encargar.",
                    );
                  prepared.current.clear();
                  setError("");
                  setStage("business");
                } catch (value) {
                  setError(pickupErrorMessage(value));
                }
              },
              !selection.length,
            )}
          </View>
          <GoNavigationFloating
            screenKey="food-pickup"
            vertical
            height={136}
            width={64}
            initialBottom={8}
          >
            <GoCloseButton
              testID="shopping-pickup-back"
              level="panel"
              accessibilityLabel="Volver a Compras"
              onPress={onBack}
            />
            <GoCloseButton
              testID="shopping-pickup-close"
              level="container"
              accessibilityLabel="Cerrar Compras"
              onPress={onClose}
            />
          </GoNavigationFloating>
        </View>
      )}
    </GoNavigationHand.Provider>
  );
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#101826" },
  header: { padding: 16, gap: 6 },
  heading: { fontSize: 24, color: "#FFF", fontWeight: "700" },
  text: { fontSize: 17, color: "#FFF", flexShrink: 1 },
  hint: { fontSize: 14, color: "#CBD5E1" },
  notice: {
    fontSize: 14,
    color: "#FDE68A",
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  error: { fontSize: 16, color: "#FCA5A5", padding: 12 },
  content: {
    padding: 12,
    gap: 10,
    width: "100%",
    maxWidth: 820,
    alignSelf: "center",
  },
  card: {
    borderWidth: 1,
    borderColor: "#92A3B8",
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  row: { minHeight: 48, gap: 6, justifyContent: "center" },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: "#94A3B8",
    borderRadius: 10,
    padding: 10,
    color: "#FFF",
    fontSize: 17,
  },
  button: {
    minHeight: 48,
    padding: 12,
    borderRadius: 12,
    borderColor: "#82D3A3",
    borderWidth: 1,
    backgroundColor: "#176B49",
    justifyContent: "center",
    flexShrink: 1,
  },
  buttonText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#FFF",
    textAlign: "center",
  },
  footer: { position: "absolute" },
});
