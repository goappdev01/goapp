import {GoScreenCloseSurface} from "@/components/ui/GoScreenCloseSurface";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, AppState, ScrollView, Text, View, useWindowDimensions } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useGoView } from "@/contexts/GoViewContext";
import { useAdminAccess } from "@/contexts/GoAdminAccessContext";
import { useOwnerBusinessDemo } from "@/contexts/OwnerBusinessDemoContext";
import { GoPressable } from "@/components/ui/GoPressable";
import { GoCloseButton } from "@/components/ui/GoCloseButton";
import { CatalogUniversalEditorScreen } from "@/components/empresa/CatalogUniversalEditor";
import { getAdminAccess } from "@/data/adminAccess";
import { createCatalogueGenerationRepository, type CatalogueGenerationJob, type CatalogueTarget } from "@/data/catalogGeneration";
import { simulateNailCatalogue } from "@/data/catalogGenerationDemo";
import { goVisualExamplePreview, type GoVisualExample } from "@/data/goVisualExamples";
import { GoVisualCanvas } from "./GoVisualCanvas";
import { GoVisualExampleSurface } from "./GoVisualExampleSurface";
import type { GoVisualDocument, GoVisualSelection } from "@workspace/api-zod";

const ink = "#172B4D";
const text = { color: ink, fontSize: 16 } as const;
const button = { backgroundColor: "#FFF1BD", borderRadius: 12, padding: 14, minHeight: 48, justifyContent: "center" as const };
const phases = { research: "Leyendo las referencias verificadas", generation: "Preparando catálogo, ofertas y zonas", validation: "Comprobando referencias y combinaciones", storage: "Guardando el borrador privado" };
const back = () => { if (router.canGoBack()) router.back(); else router.replace("/"); };
const message = (error: unknown) => error instanceof Error ? error.message : "No se pudo completar la operación.";

export function CatalogueGenerationScreen() {
  const view = useGoView(), admin = useAdminAccess(), owner = useOwnerBusinessDemo(), insets = useSafeAreaInsets();
  const store = owner.demo, config = owner.config, account = admin.userId;
  const [pickedNails, setPickedNails] = useState("");
  const authorized = !!account && admin.isOwner && !admin.checking && !admin.unavailable && view.isAdminView
    && owner.loaded && store?.ownerUserId === account && !!config;
  const identity = useRef({ store, config, authorized, account });
  identity.current = { store, config, authorized, account };
  const activity = config?.subId ?? (pickedNails && pickedNails === store?.businessId ? "unas" : "");
  if (!authorized || !store || !config || !account || activity !== "unas") {
    return <GoScreenCloseSurface automatic onClose={back} style={{ flex: 1, backgroundColor: "#FFFFFF", padding: 20, paddingTop: insets.top + 16, gap: 14 }}>
      <Text accessibilityRole="header" style={[text, { fontSize: 24, fontWeight: "800" }]}>Generar catálogo</Text>
      <Text style={text}>{!authorized ? "Esta prueba necesita una empresa DEMO seleccionada y acceso ADMIN propietario."
        : activity ? "El ensayo disponible corresponde a GO UÑAS. Selecciona esa actividad en tu empresa DEMO."
        : "Elige la actividad del borrador de prueba."}</Text>
      {authorized && !activity && store && <GoPressable style={button} onPress={() => setPickedNails(store.businessId)}><Text style={text}>Uñas</Text></GoPressable>}
      <GoCloseButton level="panel" accessibilityLabel="Atrás" onPress={back}/>
    </GoScreenCloseSurface>;
  }
  const target: CatalogueTarget = {
    scope: { kind: "owner-document", ownerUserId: account, businessId: store.businessId, documentKey: store.documentKey },
    activity, businessName: config.businessName.trim() || "GO UÑAS · DEMO",
  };
  return <Workspace key={account + ":" + store.businessId} target={target} hasCatalogue={config.services.length > 0}
    authorize={async requireEmpty => {
      const current = () => {
        const scope = identity.current;
        if (!scope.authorized || scope.account !== account || scope.store !== store || AppState.currentState !== "active")
          throw Error("La sesión o empresa seleccionada ha cambiado.");
        const live = store.getSnapshot().config;
        if (live.subId && live.subId !== "unas") throw Error("Cambió la actividad de la empresa DEMO.");
        if (requireEmpty && live.services.length) throw Error("La empresa DEMO ya tiene catálogo. Se conserva sin sobrescribir.");
      };
      current();
      const access = await getAdminAccess();
      if (!access.allowed || access.level !== "owner" || access.userId !== account)
        throw Error("La generación requiere autorización ADMIN del propietario.");
      current();
    }}/>;
}

function Workspace({ target, authorize, hasCatalogue }: {
  target: CatalogueTarget; authorize: (empty: boolean) => Promise<void>; hasCatalogue: boolean;
}) {
  const guard = useRef(authorize); guard.current = authorize;
  const repository = useMemo(() => createCatalogueGenerationRepository(AsyncStorage, target, empty => guard.current(empty), simulateNailCatalogue),
    [target.scope.businessId, target.scope.ownerUserId, target.businessName, target.activity]);
  const insets = useSafeAreaInsets(), window = useWindowDimensions();
  const [job, setJob] = useState<CatalogueGenerationJob>(null);
  const [error, setError] = useState(""), [loading, setLoading] = useState(true), [phase, setPhase] = useState("");
  const [busy, setBusy] = useState(false), [editCatalogue, setEditCatalogue] = useState(false);
  const [mode, setMode] = useState<"editor" | "client">("client"), [showSources, setShowSources] = useState(false);
  const flight = useRef<AbortController | null>(null);
  const latest = useRef(job); latest.current = job;
  const readEpoch = useRef(0);

  const reload = async () => {
    const turn = ++readEpoch.current;
    setLoading(true); setError("");
    try {
      const value = await repository.load();
      if (turn === readEpoch.current) { latest.current = value; setJob(value); }
    } catch (failure) { if (turn === readEpoch.current) setError(message(failure)); }
    finally { if (turn === readEpoch.current) setLoading(false); }
  };
  useEffect(() => {
    void reload();
    return () => { readEpoch.current++; flight.current?.abort(); flight.current = null; };
  }, [repository]);
  const generate = async () => {
    if (flight.current) return;
    const controller = new AbortController(); flight.current = controller;
    setBusy(true); setError(""); setPhase("Comprobando empresa");
    try {
      const result = await repository.generate(controller.signal, next => {
        if (flight.current === controller) setPhase(phases[next]);
      });
      if (flight.current === controller) { latest.current = result; setJob(result); }
    } catch (failure) {
      if (flight.current !== controller) return;
      await reload();
      if (flight.current === controller && !controller.signal.aborted) setError(message(failure));
    } finally { if (flight.current === controller) { flight.current = null; setBusy(false); setPhase(""); } }
  };
  const saveVisual = async (document: GoVisualDocument, selection: GoVisualSelection) => {
    const current = latest.current;
    if (!current) throw Error("Abre el borrador para continuar.");
    const ack = await repository.saveVisual(current.revision, document, selection);
    latest.current = ack; setJob(ack);
    if (!ack.selection) throw Error("No se confirmó la selección.");
    return ack.selection;
  };
  const draft = job?.draft, selection = job?.selection;
  const example: GoVisualExample | undefined = draft && {
    id: draft.illustration, demo: true, templateRevision: 1, label: target.businessName, document: draft.document, catalog: draft.catalog,
    items: draft.items.map(item => ({ ...item, businessId: target.scope.businessId })), resources: new Set<string>(),
  };
  const preview = example && selection ? goVisualExamplePreview(example, selection) : undefined;
  return <GoScreenCloseSurface automatic onClose={back} enabled={!busy} style={{ flex: 1, paddingTop: insets.top, backgroundColor: "#fff" }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 14 }}>
      <GoCloseButton level="panel" accessibilityLabel="Atrás" onPress={back}/>
      <View style={{ flex: 1, gap: 4 }}>
        <Text accessibilityRole="header" style={[text, { fontSize: 22, fontWeight: "800" }]}>Catálogo y ventas</Text>
        <Text style={text}>{target.businessName} · Uñas</Text>
      </View>
    </View>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 16 + insets.bottom, gap: 14 }}>
      <Text style={text}>Ensayo simulado. Precios y duraciones orientativos. Borrador privado en este dispositivo.</Text>
      {loading && <ActivityIndicator accessibilityLabel="Recuperando borrador" color={ink}/>}
      {!!error && <><Text accessibilityRole="alert" style={text}>{error}</Text>
        {!busy && <GoPressable onPress={reload} style={button}><Text style={text}>Recargar borrador</Text></GoPressable>}</>}
      {busy && <><Text accessibilityLiveRegion="polite" style={text}>{phase}</Text>
        <GoPressable disabled={phase === phases.storage} onPress={() => flight.current?.abort()} style={button}><Text style={text}>Cancelar generación</Text></GoPressable></>}
      {!draft && !loading && !busy && <>
        {job?.status && <Text style={text}>{job.status === "cancelled" ? "Generación cancelada." : "La generación se puede reanudar con la misma referencia."}</Text>}
        {hasCatalogue ? <Text style={text}>Esta empresa ya tiene catálogo. Se conserva íntegro.</Text>
          : <GoPressable testID="generate-local-catalogue" onPress={generate} style={button}>
            <Text style={text}>{job ? "Reintentar generación" : "Generar borrador completo"}</Text>
          </GoPressable>}
      </>}
      {draft && example && selection && <>
        <Text style={text}>{draft.items.length} fichas · {draft.catalog.groups.length} grupos · {draft.document.zones.length} zonas</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <GoPressable onPress={() => setEditCatalogue(true)} style={button}><Text style={text}>Editar fichas y grupos</Text></GoPressable>
          <GoPressable onPress={() => setMode(mode === "client" ? "editor" : "client")} style={button}><Text style={text}>{mode === "client" ? "Editar zonas" : "Vista cliente"}</Text></GoPressable>
        </View>
        <GoVisualCanvas document={draft.document} catalog={draft.catalog} items={example.items} selection={selection} mode={mode}
          height={Math.max(300, Math.min(540, window.height * .52))}
          renderSurface={() => <GoVisualExampleSurface example={example} selection={selection}/>}
          onSelectionChange={next => saveVisual(draft.document, next)}
          onDocumentChange={mode === "editor" ? async next => { await saveVisual(next, latest.current?.selection ?? selection); } : undefined}/>
        {preview?.selectedTargets ? <Text style={text}>Estimación de acabados por uña · {(preview.totalCents / 100).toFixed(2)} EUR</Text> : null}
        {mode === "editor" && draft.document.rules.map(rule => <GoPressable key={rule.offerMembershipId} style={button}
          onPress={() => saveVisual({ ...draft.document, rules: draft.document.rules.filter(row => row.offerMembershipId !== rule.offerMembershipId) }, selection)}>
          <Text style={text}>Retirar regla de {draft.items.find(item => draft.catalog.memberships.some(member => member.id === rule.offerMembershipId && member.itemId === item.id))?.name ?? rule.offerMembershipId}</Text>
        </GoPressable>)}
        <Text style={text}>{draft.salesModes.join(" · ")}</Text>
        <Text style={text}>Recursos propuestos · {draft.resourceIdeas.join(", ")}</Text>
        <Text style={text}>Pendiente de revisar · {draft.pending.join(" · ")}</Text>
        <GoPressable onPress={() => setShowSources(value => !value)} style={button} accessibilityState={{ expanded: showSources }}><Text style={text}>Fuentes y medición</Text></GoPressable>
        {showSources && <>
          {draft.sources.map(source => <Text key={source.url} selectable style={text}>{source.title} · {source.verifiedOn}{"\n"}{source.evidence}{"\n"}{source.url}</Text>)}
          <Text selectable style={text}>Trabajo {job.id} · {job.elapsedMs} ms antes del guardado final.</Text>
          {Object.entries(job.phases).map(([name, time]) => <Text key={name} style={text}>{phases[name as keyof typeof phases]} · {time} ms</Text>)}
          <Text style={text}>Inferencias y fotografías generadas: 0. Tokens no aplicables. Coste externo: 0 en este ensayo. Volumen del borrador: {JSON.stringify(draft).length} caracteres.</Text>
        </>}
      </>}
    </ScrollView>
    {editCatalogue && draft && <CatalogUniversalEditorScreen scope={target.scope} account={target.scope.ownerUserId} localReview
      repository={repository.editor} onCancel={() => setEditCatalogue(false)} onSaved={reload}/>}
  </GoScreenCloseSurface>;
}
