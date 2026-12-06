import {GoScreenModal as Modal} from "@/components/ui/GoScreenModal";
import React, {
  Suspense,
  lazy,
  useCallback,
  useContext,
  useTransition,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {Image, KeyboardAvoidingView, Platform, ScrollView, Text, View} from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GoNavigationHand } from "@/components/ui/GoNavigationHand";
import { GoAiIdentity } from "@/components/ai/GoAiIdentity";
import { GoPressable } from "@/components/ui/GoPressable";
import {
  stageGoModuleRequest,
  configureGoModuleSession,
} from "@/lib/goModuleHandoff";
import { useAdminAccess } from "@/contexts/GoAdminAccessContext";
import { SpaceAsyncBoundary } from "./SpaceAsyncBoundary";
import { SpaceLoadingState } from "../SpaceLoadingState";
import { SpaceRepresentationSwitch } from "../SpaceRepresentationSwitch";
import { SpaceFloatingNavigation } from "../SpaceFloatingNavigation";
import { SpaceDateControl } from "../SpaceDateControl";
import { SpaceChoicePicker } from "../SpaceChoicePicker";
import { incidentPresentation } from "../incidentPresentation";
import { copySpaceMedia, spaceMediaUri } from "../localMediaStore";
import type { SurfaceAnchor, SpaceAttachment } from "../spatialTypes";
import { spaceSector } from "./sectorConfig";
import { publishWorkCalendar } from "./operationCalendar";
import { spaceOperationRepository as repository } from "./operationStore";
import { createHorizonWorkspace } from "./horizonData";
import {
  visibleWorkspace,
  canSeeNode,
  isDescendant,
  operationEventLabel,
  type OperationScope,
} from "./spaceOperations";
import { SectorOrbit } from "./SectorOrbit";
import { sectorAreaActions, SPACE_WORKSPACE_TOOLS } from "./sectorAreaActions";
import { PromoterSections } from "./PromoterSections";
import { SectorButton, SectorCard, SectorInput, ui } from "./SectorUI";
import {
  beginSpaceTiming,
  endSpaceTiming,
  spaceTimingReport,
  measureNextSpaceFrame,
} from "./spacePerformance";
const loadFinishes = () => import("./SectorFinishes");
const loadSpatial = () => import("./SectorSpatialView");
const viewCache = new Map<
  string,
  {
    capability: string;
    unitId: string;
    nodeId: string;
    actorId: string;
    areaView?: boolean;
    areaSection?: string;
  }
>();
type Editor = { kind: string; [key: string]: unknown };
let commandSequence = 0;
export default function SectorWorkspace({
  userId,
  sectorId,
  onBack,
  onExit,
  onLegacy,
}: {
  userId: string;
  sectorId: string;
  onBack: () => void;
  onExit: () => void;
  onLegacy: () => void;
}) {
  const [chunkAttempt, setChunkAttempt] = useState(0),
    Finishes = useMemo(() => lazy(loadFinishes), [chunkAttempt]),
    Spatial = useMemo(() => lazy(loadSpatial), [chunkAttempt]);
  const insets = useSafeAreaInsets(),
    hand = useContext(GoNavigationHand),
    access = useAdminAccess(),
    sector = spaceSector(sectorId)!;
  const scope = useMemo<OperationScope>(
    () => ({
      userId,
      organizationId: "development-test-participants",
      workspaceId: "horizon",
    }),
    [userId],
  );
  const cacheKey = userId + ":" + sectorId,
    prior = viewCache.get(cacheKey);
  const [capability, updateCapability] = useState(prior?.capability ?? ""),
    [unitId, setUnitId] = useState(prior?.unitId ?? ""),
    [nodeId, setNodeId] = useState(prior?.nodeId ?? ""),
    [actorId, setActorId] = useState(prior?.actorId ?? "promoter");
  const [areaView, updateAreaView] = useState(prior?.areaView ?? false),
    [areaSection, setAreaSection] = useState(prior?.areaSection ?? "all");
  const [responsibleId, setResponsibleId] = useState("");
  const [childKind, setChildKind] = useState("unit");
  const [error, setError] = useState(""),
    [loadError, setLoadError] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const [editor, updateEditor] = useState<Editor | null>(null),
    [text, setText] = useState(""),
    [notes, setNotes] = useState(""),
    [date, setDate] = useState(""),
    [dateOpen, setDateOpen] = useState(false),
    [attachment, setAttachment] = useState<SpaceAttachment | null>(null);
  const [spatial, updateSpatial] = useState<"2d" | "3d" | null>(null),
    [focus, setFocus] = useState<SurfaceAnchor | null>(null);
  const [navigating, startNavigation] = useTransition();
  const setCapability = useCallback(
    (value: React.SetStateAction<string>) =>
      startNavigation(() => updateCapability(value)),
    [startNavigation],
  );
  const setAreaView = useCallback(
    (value: React.SetStateAction<boolean>) =>
      startNavigation(() => updateAreaView(value)),
    [startNavigation],
  );
  const setEditor = useCallback(
    (value: React.SetStateAction<Editor | null>) =>
      startNavigation(() => updateEditor(value)),
    [startNavigation],
  );
  const setSpatial = useCallback(
    (value: React.SetStateAction<"2d" | "3d" | null>) =>
      startNavigation(() => updateSpatial(value)),
    [startNavigation],
  );
  const editorRef = useRef(editor);
  editorRef.current = editor;
  const pendingCommands = useRef(new Map<string, string>());
  const account = useRef(userId);
  account.current = access.userId ?? "";
  const subscribe = useCallback(
    (f: () => void) => repository.subscribe(scope, f),
    [scope],
  );
  const snapshot = useCallback(() => repository.snapshot(scope), [scope]);
  const raw = useSyncExternalStore(subscribe, snapshot, snapshot);
  const load = useCallback(async () => {
    setLoadError(false);
    setError("");
    beginSpaceTiming("workspace-storage");
    try {
      await repository.initialize(scope, () => createHorizonWorkspace(scope));
      endSpaceTiming("workspace-storage", "storage");
    } catch {
      setLoadError(true);
      setError(
        "No se pudo abrir la información guardada. Se conserva sin cambios.",
      );
    }
  }, [scope]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    viewCache.set(cacheKey, {
      capability,
      unitId,
      nodeId,
      actorId,
      areaView,
      areaSection,
    });
  }, [cacheKey, capability, unitId, nodeId, actorId, areaView, areaSection]);
  useEffect(() => {
    if (raw && access.allowed) {
      return measureNextSpaceFrame("sector-navigation", "internal-navigation");
    }
  }, [raw, access.allowed, capability]);
  const actor = raw?.actors.find((a) => a.id === actorId) ?? raw?.actors[0];
  useEffect(() => {
    if (!raw || !actor) return;
    if (!raw.actors.some((a) => a.id === actorId)) setActorId(actor.id);
    if (!raw.nodes.some((n) => n.id === nodeId))
      setNodeId(raw.nodes.find((n) => n.parentId === null)?.id ?? "");
    if (!raw.nodes.some((n) => n.id === unitId))
      setUnitId(
        actor.unitIds[0] ?? raw.nodes.find((n) => n.kind === "unit")?.id ?? "",
      );
    if (!responsibleId)
      setResponsibleId(raw.actors.find((a) => a.role === "builder")?.id ?? "");
  }, [raw, actor, actorId, nodeId, unitId, responsibleId]);
  const w = useMemo(
    () => (raw && actor ? visibleWorkspace(raw, actor.id) : null),
    [raw, actor],
  );
  const authorized = access.allowed && !access.checking && !access.unavailable && access.userId === userId;
  const run = useCallback(
    async (
      type: string,
      payload: Record<string, unknown>,
    ): Promise<boolean> => {
      if (account.current !== userId || !access.allowed) {
        setError("Vuelve a comprobar tu sesión.");
        return false;
      }
      setBusy(true);
      setError("");
      setMessage("");
      try {
        const current = repository.snapshot(scope);
        if (!current) throw Error("Abre primero el espacio.");
        const fingerprint = JSON.stringify([
          scope,
          actor?.id ?? actorId,
          type,
          payload,
        ]);
        const commandId =
          pendingCommands.current.get(fingerprint) ??
          "op-" + Date.now().toString(36) + "-" + ++commandSequence;
        pendingCommands.current.set(fingerprint, commandId);
        const committed = await repository.dispatch(scope, {
          id: commandId,
          actorId: actor?.id ?? actorId,
          expectedRevision: current.revision,
          at: new Date().toISOString(),
          type,
          payload,
        });
        pendingCommands.current.delete(fingerprint);
        if (["work.schedule", "work.review"].includes(type)) {
          const linked = committed.works.find(
            (x) => x.id === payload.workId && x.calendarEntryId,
          );
          if (linked)
            await publishWorkCalendar(committed, linked, () => {
              if (account.current !== userId)
                throw Error("La sesión ha cambiado.");
            });
        }
        if (account.current === userId) setMessage("Guardado en desarrollo");
        return true;
      } catch (e) {
        if (account.current === userId)
          setError(
            e instanceof Error
              ? e.message
              : "No se pudo guardar. Conserva los datos y vuelve a intentarlo.",
          );
        return false;
      } finally {
        setBusy(false);
      }
    },
    [scope, userId, actorId, actor?.id, access.allowed],
  );
  const edit = useCallback(
    (kind: string, payload: Record<string, unknown> = {}) => {
      setError("");
      setText("");
      setNotes("");
      setDate("");
      setDateOpen(false);
      setAttachment(null);
      setEditor({ kind, ...payload });
    },
    [],
  );
  const onPoint = useCallback(
    (anchor: SurfaceAnchor) => edit("issue", { anchor }),
    [edit],
  );
  const onIncident = useCallback(
    (issueId: string) => edit("issueDetail", { issueId }),
    [edit],
  );
  const openSpatial = useCallback(
    (mode: "2d" | "3d", issueId?: string) => {
      beginSpaceTiming(mode === "2d" ? "plan-load" : "model-load");
      const issue = raw?.incidents.find((x) => x.id === issueId);
      if (issue && raw?.issueUnits[issue.id])
        setUnitId(raw.issueUnits[issue.id]);
      setFocus(issue?.anchor ?? null);
      setSpatial(mode);
    },
    [raw],
  );
  const calendarWork = async (workId: string) => {
    const current = repository.snapshot(scope);
    const work = current?.works.find((x) => x.id === workId);
    if (!current || !work) return;
    try {
      const id = await publishWorkCalendar(current, work, () => {
        if (account.current !== userId || !access.allowed)
          throw Error("La sesión ha cambiado.");
      });
      await run("work.linkCalendar", { workId, calendarEntryId: id });
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "La actuación sigue guardada. No se pudo actualizar el calendario.",
      );
    }
  };
  const goAi = () =>
    router.push({
      pathname: "/",
      params: { openSpaceAi: "espacios", spaceAiToken: String(Date.now()) },
    });
  const prepareGo = (id: string) => {
    const issue = w?.incidents.find((x) => x.id === id);
    if (!issue || !w) return;
    try {
      configureGoModuleSession(userId);
      const token = stageGoModuleRequest({
        userId,
        origin: {
          module: "spaces",
          spaceId: "horizon-" + w.issueUnits[id],
          incidentId: id,
          versionId: issue.anchor.modelVersion,
        },
        kind: "professional",
        problem: {
          title: (w.testData ? "[Prueba] " : "") + issue.title,
          description:
            issue.description +
            (w.testData
              ? " · Contexto ficticio de prueba. No hay encargo externo confirmado."
              : ""),
        },
        consent: { location: false, attachments: false },
      });
      router.push({ pathname: "/", params: { goModuleRequest: token } });
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo preparar el GO.");
    }
  };
  const pickPhoto = async () => {
    const expectedEditor = editor;
    const picker = await import("expo-image-picker");
    const permission = await picker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError("Permite acceso a la fotografía que quieras adjuntar.");
      return;
    }
    const selected = await picker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 1,
    });
    if (selected.canceled) return;
    const asset = selected.assets[0];
    const file = await copySpaceMedia(
      userId,
      asset.uri,
      asset.fileName ?? "Evidencia.jpg",
      asset.mimeType ?? "image/jpeg",
      "after",
      { width: asset.width, height: asset.height },
    );
    if (account.current === userId && editorRef.current === expectedEditor)
      setAttachment(file);
  };
  const submit = async () => {
    if (!editor) return;
    let ok = false;
    const { kind: _kind, ...payload } = editor;
    if (editor.kind === "evidence")
      ok = await run("work.complete", {
        ...payload,
        evidence: text,
        attachment: attachment ?? undefined,
      });
    if (editor.kind === "issue")
      ok = await run(
        capability === "P9" ? "aftersales.create" : "issue.create",
        {
          unitId,
          anchor: editor.anchor,
          title: text,
          description: notes,
          attachment: attachment ?? undefined,
        },
      );
    if (editor.kind === "node")
      ok = await run("node.create", {
        parentId: editor.parentId ?? nodeId,
        childKind,
        name: text,
      });
    if (editor.kind === "work")
      ok = await run("work.create", {
        unitId,
        title: text,
        responsibleId: actor?.role === "builder" ? actor.id : responsibleId,
      });
    if (editor.kind === "record")
      ok = await run("record.create", {
        sectorId,
        capabilityId: capability,
        title: text,
        notes,
        nodeId,
      });
    if (editor.kind === "visit")
      ok = await run("commercial.request", {
        unitId: editor.unitId ?? unitId,
        kind: "visit",
        date,
      });
    if (editor.kind === "schedule")
      ok = await run("work.schedule", { workId: editor.workId, date });
    if (editor.kind === "receive")
      ok = await run("delivery.receive", {
        deliveryId: editor.deliveryId,
        observations: notes,
      });
    if (ok) {
      setEditor(null);
      if (
        ["work", "record", "node", "visit", "receive"].includes(editor.kind)
      ) {
        setAreaView(true);
        setAreaSection(editor.kind === "visit" ? "requests" : "all");
      }
    }
  };
  const selectNode = (id: string) => {
    setNodeId(id);
    if (w?.nodes.find((n) => n.id === id)?.kind === "unit") setUnitId(id);
  };
  const bottomSide =
    hand === "left" ? { paddingLeft: 84 } : { paddingRight: 84 };
  const currentCap = sector.capabilities.find((c) => c.id === capability);
  const linkedIssue =
    editor?.kind === "issueDetail"
      ? w?.incidents.find((x) => x.id === editor.issueId)
      : null;
  const spatialIncidents = useMemo(
    () => w?.incidents.filter((i) => w.issueUnits[i.id] === unitId) ?? [],
    [w, unitId],
  );
  const navigate = (id: string) => {
    beginSpaceTiming("internal-navigation");
    setCapability(id);
    setAreaView(false);
    setAreaSection("all");
    setMessage("");
  };
  const back = () => {
    if (editor) {
      setEditor(null);
      return;
    }
    if (spatial) {
      setSpatial(null);
      return;
    }
    if (capability && areaView) {
      setAreaView(false);
      return;
    }
    if (capability) {
      setCapability("");
      return;
    }
    onBack();
  };
  const doc =
    editor?.kind === "document"
      ? w?.documents.find((x) => x.id === editor.documentId)
      : null;

  const chooseProfile = (id: string) => {
    if (!raw || busy || (!raw.testData && id !== actor?.id)) return;
    const next = raw.actors.find((x) => x.id === id);
    if (!next) return;
    setActorId(id);
    if (!canSeeNode(raw, next, nodeId))
      setNodeId(raw.nodes.find((n) => n.parentId === null)?.id ?? "");
    if (!canSeeNode(raw, next, unitId))
      setUnitId(
        next.unitIds[0] ??
          raw.nodes.find(
            (n) => n.kind === "unit" && canSeeNode(raw, next, n.id),
          )?.id ??
          "",
      );
    setEditor(null);
    setSpatial(null);
  };
  const chooseUnit = (id: string) => {
    setUnitId(id);
    setNodeId(id);
    setEditor(null);
  };
  const choosePromotion = (id: string) => {
    setNodeId(id);
    const units = w?.nodes.filter(
      (n) => n.kind === "unit" && isDescendant(w, n.id, id),
    );
    if (units && !units.some((n) => n.id === unitId))
      setUnitId(units[0]?.id ?? "");
    setEditor(null);
  };
  const routeTool = (id: string) => {
    if (id === "context") {
      edit("context", { returnTo: "navigation" });
      return;
    }
    if (id === "activity") {
      edit("events", { returnTo: "navigation" });
      return;
    }
    setEditor(null);
    if (id === "spaces") onLegacy();
    if (id === "calendar")
      router.push({
        pathname: "/",
        params: {
          openGoCalendar: "espacios",
          calendarToken: String(Date.now()),
        },
      });
  };
  const areaActions = useMemo(
    () => (actor ? sectorAreaActions(capability, actor.role) : []),
    [capability, actor?.role],
  );
  const selectAreaAction = async (id: string) => {
    if (id.startsWith("view-")) {
      setAreaSection(id.slice(5));
      setAreaView(true);
      beginSpaceTiming("internal-navigation");
      return;
    }
    if (id === "plan" || id === "new-issue") {
      openSpatial("2d");
      return;
    }
    if (id === "model") {
      openSpatial("3d");
      return;
    }
    if (id === "new-node") {
      edit("node", { parentId: nodeId });
      return;
    }
    if (id === "new-work") {
      edit("work");
      return;
    }
    if (id === "new-record") {
      edit("record");
      return;
    }
    if (id === "new-visit") {
      edit("visit", { unitId });
      return;
    }
    let saved = false;
    if (id === "new-inspection")
      saved = await run("inspection.create", { unitId });
    if (id === "prepare-delivery")
      saved = await run("delivery.prepare", { unitId });
    if (id === "reserve")
      saved = await run("commercial.request", { unitId, kind: "reservation" });
    if (saved) {
      setAreaView(true);
      setAreaSection(id === "reserve" ? "requests" : "all");
    }
  };
  const areaData = useMemo(() => {
    if (!w) return null;
    const result = { ...w };
    if (capability === "P4") {
      if (areaSection === "requests")
        result.nodes = w.nodes.filter((n) => n.kind !== "unit");
      if (areaSection === "inventory") result.commercial = [];
    }
    if (capability === "P5") {
      if (areaSection === "requests" || areaSection === "finishes")
        result.works = [];
      if (areaSection === "works" || areaSection === "finishes")
        result.finishRequests = [];
    }
    if (capability === "P7") {
      if (areaSection === "issues") result.inspections = [];
      if (areaSection === "inspections") result.incidents = [];
    }
    if (capability === "P9") {
      if (areaSection === "issues") result.works = [];
      if (areaSection === "works") result.incidents = [];
    }
    return result;
  }, [w, capability, areaSection]);
  const functionalContent = () =>
    w && actor && areaData ? (
      <>
        {capability === "P8" && areaSection === "documents" ? (
          w.documents
            .filter((d) => d.unitId === unitId)
            .map((d) => (
              <SectorCard
                key={d.id}
                title={d.title}
                subtitle={"Revisión " + d.revision}
                onPress={() => edit("document", { documentId: d.id })}
              />
            ))
        ) : sectorId === "promotoras" ? (
          <>
            {capability === "P5" &&
              areaSection === "finishes" &&
              ["promoter", "buyer"].includes(actor.role) && (
                <SpaceAsyncBoundary
                  key={chunkAttempt}
                  onRetry={() => setChunkAttempt((n) => n + 1)}
                  onBack={() => setAreaView(false)}
                >
                  <Suspense fallback={<SpaceLoadingState />}>
                    <Finishes
                      workspace={w}
                      unitId={unitId}
                      canSelect={
                        actor.role === "buyer" || actor.role === "promoter"
                      }
                      onSave={async (selection) => {
                        if (!(await run("visual.save", { unitId, selection })))
                          throw Error("La selección no pudo guardarse.");
                      }}
                      onPropose={(target, optionId) =>
                        run("finish.propose", { unitId, target, optionId })
                      }
                    />
                  </Suspense>
                </SpaceAsyncBoundary>
              )}
            <PromoterSections
              w={areaData}
              actor={actor}
              capability={capability}
              unitId={unitId}
              nodeId={nodeId}
              selectNode={selectNode}
              run={run}
              edit={edit}
              openSpatial={openSpatial}
              onGo={prepareGo}
              onCalendar={calendarWork}
              responsibleId={responsibleId}
            />
          </>
        ) : (
          <>
            {w.records
              .filter(
                (r) => r.sectorId === sectorId && r.capabilityId === capability,
              )
              .map((r) => (
                <SectorCard key={r.id} title={r.title} subtitle={r.notes} />
              ))}
            <SectorButton
              label="Añadir registro"
              icon="plus"
              onPress={() => edit("record")}
            />
          </>
        )}
      </>
    ) : null;

  if (!authorized)
    return (
      <View style={[ui.screen, { paddingTop: insets.top + 24 }]}>
        <Text style={ui.error}>Comprueba tu acceso administrativo.</Text>
        <SectorButton label="Volver" onPress={onBack} />
      </View>
    );
  return (
    <View
      style={[
        ui.screen,
        {
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
      onLayout={() => {
        if (raw && authorized) {
          endSpaceTiming("sector-navigation", "ui-layout");
          endSpaceTiming("internal-navigation", "ui-layout");
        }
      }}
    >
      <View style={[ui.header, { paddingTop: 8, paddingBottom: 5 }]}>
        <Text style={[ui.heading, { fontSize: 20, paddingLeft: 58 }]}>
          {spatial ? "Vivienda " + unitId : (currentCap?.label ?? sector.label)}
        </Text>
        <Text style={[ui.muted, { fontSize: 12 }]}>
          {actor?.name}
          {unitId
            ? " · " + (w?.nodes.find((n) => n.id === unitId)?.name ?? unitId)
            : ""}
        </Text>
        <Text style={[ui.badge, { fontSize: 11 }]}>
          {spatial
            ? "Representación ilustrativa · sin medición"
            : (raw?.name ?? "GO Espacios") + " · Datos de prueba"}
        </Text>
      </View>
      {!!error && (
        <Text accessibilityRole="alert" style={ui.error}>
          {error}
        </Text>
      )}
      {message && !editor && (
        <Text
          accessibilityLiveRegion="polite"
          style={[ui.muted, { paddingHorizontal: 16, fontSize: 12 }]}
        >
          {message}
        </Text>
      )}
      {!raw ? (
        <View
          style={{ flex: 1, justifyContent: "center", alignItems: "center" }}
        >
          {!loadError && <SpaceLoadingState />}
          {loadError && (
            <SectorButton label="Reintentar apertura" onPress={load} />
          )}
        </View>
      ) : (
        w &&
        actor && (
          <>
            {spatial ? (
              <SpaceAsyncBoundary
                key={chunkAttempt}
                onRetry={() => setChunkAttempt((n) => n + 1)}
                onBack={() => setSpatial(null)}
              >
                <Suspense fallback={<SpaceLoadingState />}>
                  <Spatial
                    mode={spatial}
                    onModeChange={(mode) => {
                      beginSpaceTiming(
                        mode === "2d" ? "plan-load" : "model-load",
                      );
                      setSpatial(mode);
                    }}
                    incidents={spatialIncidents}
                    focus={focus}
                    onPoint={onPoint}
                    onIncident={onIncident}
                  />
                </Suspense>
              </SpaceAsyncBoundary>
            ) : !capability ? (
              <SectorOrbit
                entries={sector.capabilities.map((c) => ({
                  ...c,
                  color: sector.color,
                }))}
                busy={navigating}
                testPrefix="space-sector-areas"
                onSelect={navigate}
                onGoAi={goAi}
              />
            ) : !areaView ? (
              <SectorOrbit
                entries={areaActions.map((a) => ({
                  ...a,
                  color: sector.color,
                }))}
                testPrefix="space-area-actions"
                onSelect={selectAreaAction}
                onGoAi={goAi}
                busy={busy || navigating}
              />
            ) : (
              <ScrollView
                style={{ flex: 1 }}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={ui.list}
                onContentSizeChange={() =>
                  endSpaceTiming("internal-navigation", "ui-layout")
                }
              >
                {functionalContent()}
              </ScrollView>
            )}
            <View
              testID="space-compact-tools"
              style={[
                {
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  paddingHorizontal: 12,
                  paddingVertical: 4,
                  height: 52,
                },
                bottomSide,
              ]}
            >
              {spatial ? (
                <>
                  <SpaceRepresentationSwitch
                    compact
                    mode={spatial}
                    onChange={(mode) => {
                      beginSpaceTiming(
                        mode === "2d" ? "plan-load" : "model-load",
                      );
                      setSpatial(mode);
                    }}
                  />
                  <SectorButton
                    compact
                    label="Elegir contexto"
                    icon="sliders"
                    onPress={() => edit("context")}
                  />
                  <SectorButton
                    compact
                    label="Más acciones GO"
                    icon="more-horizontal"
                    onPress={() => edit("navigation")}
                  />
                </>
              ) : (
                <>
                  {areaView && (
                    <GoPressable
                      accessibilityLabel="Abrir GO IA"
                      onPress={goAi}
                    >
                      <GoAiIdentity size={40} />
                    </GoPressable>
                  )}
                  <SectorButton
                    compact
                    label={
                      capability && areaView
                        ? "Volver a las órbitas"
                        : "Navegación GO"
                    }
                    icon="compass"
                    onPress={() => {
                      if (capability && areaView) {
                        setAreaView(false);
                        setSpatial(null);
                      } else edit("navigation");
                    }}
                  />
                  <SectorButton
                    compact
                    label="Elegir contexto"
                    icon="sliders"
                    onPress={() => edit("context")}
                  />
                  <SectorButton
                    compact
                    label="Más acciones GO"
                    icon="more-horizontal"
                    onPress={() => edit("navigation")}
                  />
                </>
              )}
            </View>
          </>
        )
      )}
      {navigating && !editor && (
        <View
          testID="space-navigation-pending"
          style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0 }}
        >
          <SpaceLoadingState />
        </View>
      )}
      <SpaceFloatingNavigation
        screenKey="sector-workspace"
        onBack={back}
        onExit={onExit}
      />
      <Modal
        visible={!!editor}
        animationType="slide"
        onRequestClose={() => setEditor(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={[
            ui.screen,
            { paddingTop: insets.top, paddingBottom: insets.bottom },
          ]}
        >
          <View style={ui.header}>
            <Text style={[ui.heading, { fontSize: 20, paddingLeft: 58 }]}>
              {editor?.kind === "navigation"
                ? "Navegación GO"
                : editor?.kind === "context"
                  ? "Contexto"
                  : editor?.kind === "issue"
                    ? "Identificar problema"
                    : editor?.kind === "evidence"
                      ? "Resultado del trabajo"
                      : (linkedIssue?.title ??
                        doc?.title ??
                        (editor?.kind === "events"
                          ? "Actividad"
                          : "Completar actuación"))}
            </Text>
          </View>
          {!!error && <Text style={ui.error}>{error}</Text>}
          {editor?.kind === "navigation" ? (
            <SectorOrbit
              entries={SPACE_WORKSPACE_TOOLS}
              testPrefix="space-workspace-tools"
              navigationBottomOffset={0}
              onSelect={routeTool}
              onGoAi={() => {
                setEditor(null);
                goAi();
              }}
            />
          ) : (
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={ui.list}
            >
              {editor?.kind === "context" && raw && w && actor && (
                <>
                  <SpaceChoicePicker
                    label="Perfil de prueba"
                    value={actor.id}
                    options={
                      raw.testData
                        ? raw.actors.map((x) => ({
                            value: x.id,
                            label: x.name,
                          }))
                        : [{ value: actor.id, label: actor.name }]
                    }
                    onChange={chooseProfile}
                  />
                  <SpaceChoicePicker
                    label="Promoción"
                    value={
                      w.nodes.find(
                        (n) =>
                          n.kind === "project" && isDescendant(w, unitId, n.id),
                      )?.id ??
                      w.nodes.find((n) => n.kind === "project")?.id ??
                      ""
                    }
                    options={w.nodes
                      .filter((n) => n.kind === "project")
                      .map((n) => ({ value: n.id, label: n.name }))}
                    onChange={choosePromotion}
                  />
                  <SpaceChoicePicker
                    label="Vivienda"
                    value={unitId}
                    options={w.nodes
                      .filter((n) => n.kind === "unit")
                      .map((n) => ({ value: n.id, label: n.name }))}
                    onChange={chooseUnit}
                  />
                  {actor.role === "promoter" && (
                    <SpaceChoicePicker
                      label="Responsable"
                      value={responsibleId}
                      options={raw.actors
                        .filter((a) => a.role === "builder")
                        .map((a) => ({ value: a.id, label: a.name }))}
                      onChange={(id) => {
                        setResponsibleId(id);
                        setEditor(null);
                      }}
                    />
                  )}
                </>
              )}
              {linkedIssue && (
                <>
                  <Text style={ui.tag}>
                    {incidentPresentation(linkedIssue.status).label}
                  </Text>
                  <Text style={ui.muted}>{linkedIssue.description}</Text>
                  {linkedIssue.attachments?.map((a) => (
                    <Image
                      key={a.id}
                      source={{ uri: spaceMediaUri(userId, a) ?? undefined }}
                      style={{ width: 160, height: 120, borderRadius: 12 }}
                    />
                  ))}
                  <Text style={ui.muted}>
                    Vivienda {w?.issueUnits[linkedIssue.id]} ·{" "}
                    {linkedIssue.anchor.roomId}
                  </Text>
                  <SectorButton
                    label="Ir al punto"
                    icon="map-pin"
                    onPress={() => {
                      setEditor(null);
                      openSpatial("3d", linkedIssue.id);
                    }}
                  />
                  {actor?.role === "promoter" &&
                    linkedIssue.status !== "resuelta" && (
                      <SectorButton
                        label="Encargar revisión"
                        onPress={() =>
                          run("issue.assign", {
                            issueId: linkedIssue.id,
                            responsibleId,
                          }).then(() => undefined)
                        }
                      />
                    )}
                  {["promoter", "buyer"].includes(actor?.role ?? "") &&
                    linkedIssue.status !== "resuelta" && (
                      <SectorButton
                        label="Confirmar resolución"
                        icon="check-circle"
                        onPress={() =>
                          run("issue.resolve", {
                            issueId: linkedIssue.id,
                            confirmed: true,
                          }).then((ok) => {
                            if (ok) setEditor(null);
                          })
                        }
                      />
                    )}
                  {["promoter", "buyer"].includes(actor?.role ?? "") &&
                    linkedIssue.status === "resuelta" && (
                      <SectorButton
                        label="Reabrir incidencia"
                        onPress={() =>
                          run("issue.reopen", { issueId: linkedIssue.id }).then(
                            (ok) => {
                              if (ok) setEditor(null);
                            },
                          )
                        }
                      />
                    )}
                  <SectorButton
                    label="Preparar GO"
                    onPress={() => prepareGo(linkedIssue.id)}
                  />
                  <Text style={ui.muted}>
                    Preparar no envía ni contrata. Revisa destinatario y
                    autorización en GO.
                  </Text>
                  {linkedIssue.history.map((h) => (
                    <Text key={h.id} style={ui.muted}>
                      {h.summary}
                    </Text>
                  ))}
                </>
              )}
              {doc && (
                <>
                  <Text style={ui.badge}>
                    Documento ficticio · revisión {doc.revision}
                  </Text>
                  <Text style={ui.muted}>{doc.content}</Text>
                </>
              )}
              {editor?.kind === "events" && (
                <>
                  {w?.events.map((e) => (
                    <SectorCard
                      key={e.id}
                      title={operationEventLabel(e.command)}
                      subtitle={e.at + " · registrado internamente"}
                    />
                  ))}
                  <SectorButton
                    label="Mediciones de navegación"
                    icon="activity"
                    onPress={() => edit("performance")}
                  />
                </>
              )}
              {editor?.kind === "performance" && (
                <>
                  <Text style={ui.muted}>
                    Mediciones de esta sesión. El intervalo empieza dentro de GO
                    Espacios; no incluye el arranque completo de Expo Go ni la
                    descarga anterior del código.
                  </Text>
                  {spaceTimingReport().map((t, i) => (
                    <Text key={i} style={ui.muted}>
                      {t.name}: {t.ms} ms · {t.kind}
                    </Text>
                  ))}
                </>
              )}
              {editor &&
                ["issue", "evidence", "record", "work", "node"].includes(
                  editor.kind,
                ) && (
                  <SectorInput
                    value={text}
                    onChangeText={setText}
                    placeholder={
                      editor.kind === "evidence"
                        ? "Trabajo realizado y evidencia"
                        : "Descripción breve"
                    }
                  />
                )}
              {editor &&
                ["issue", "record", "receive"].includes(editor.kind) && (
                  <SectorInput
                    value={notes}
                    onChangeText={setNotes}
                    placeholder="Observaciones opcionales"
                    multiline
                  />
                )}
              {editor?.kind === "node" && (
                <SpaceChoicePicker
                  label="Tipo de espacio"
                  value={childKind}
                  options={[
                    { value: "building", label: "Edificio o bloque" },
                    { value: "floor", label: "Planta" },
                    { value: "unit", label: "Vivienda o unidad" },
                    { value: "room", label: "Estancia" },
                    { value: "common", label: "Zona común" },
                    { value: "element", label: "Elemento" },
                  ]}
                  onChange={setChildKind}
                />
              )}
              {editor && ["visit", "schedule"].includes(editor.kind) && (
                <SpaceDateControl
                  label="Fecha prevista"
                  value={date}
                  onChange={setDate}
                  open={dateOpen}
                  onToggle={() => setDateOpen((x) => !x)}
                  onClose={() => setDateOpen(false)}
                />
              )}
              {editor && ["issue", "evidence"].includes(editor.kind) && (
                <>
                  <SectorButton
                    label={
                      attachment ? "Cambiar fotografía" : "Añadir fotografía"
                    }
                    icon="camera"
                    onPress={pickPhoto}
                  />
                  {attachment && (
                    <Image
                      source={{
                        uri: spaceMediaUri(userId, attachment) ?? undefined,
                      }}
                      style={{ width: 160, height: 120, borderRadius: 12 }}
                    />
                  )}
                </>
              )}
            </ScrollView>
          )}
          {editor &&
            ![
              "navigation",
              "context",
              "issueDetail",
              "document",
              "events",
              "performance",
            ].includes(editor.kind) && (
              <View style={[{ padding: 10, gap: 8 }, bottomSide]}>
                {actor?.role === "promoter" &&
                  editor.kind === "work" &&
                  raw && (
                    <SpaceChoicePicker
                      compact
                      fitContent
                      label="Responsable"
                      value={responsibleId}
                      options={raw.actors
                        .filter((a) => a.role === "builder")
                        .map((a) => ({ value: a.id, label: a.name }))}
                      onChange={setResponsibleId}
                    />
                  )}
                <SectorButton
                  label="Guardar"
                  disabled={busy}
                  icon="check"
                  onPress={submit}
                />
              </View>
            )}
          {navigating && (
            <View
              testID="space-navigation-pending"
              style={{
                position: "absolute",
                top: 0,
                bottom: 0,
                left: 0,
                right: 0,
              }}
            >
              <SpaceLoadingState />
            </View>
          )}
          <SpaceFloatingNavigation
            screenKey="sector-editor"
            onBack={() => {
              if (editor?.returnTo === "navigation") edit("navigation");
              else setEditor(null);
            }}
            onExit={onExit}
          />
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}
