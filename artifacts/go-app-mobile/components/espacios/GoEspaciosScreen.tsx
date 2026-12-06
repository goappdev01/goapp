import {GoScreenModal as Modal} from "@/components/ui/GoScreenModal";
import { compatibleIncident } from './incidentCompatibility';
import {SpaceSolutionsHeading} from './SpaceSingleLineText';
import {useSpaceGoActivity} from '@/hooks/useSpaceGoActivity';
import {SpaceIncidentStages,incidentStage,type IncidentStage} from './SpaceIncidentStages';
import React, { useCallback, useEffect, useMemo, useRef, useState, useContext, useTransition } from "react";
import {Alert, Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View} from "react-native";
import { GoPressable as Pressable } from "@/components/ui/GoPressable";
import { Feather } from "@expo/vector-icons";
import { router, useLocalSearchParams, useFocusEffect } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import * as Sharing from "expo-sharing";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { formatISODate } from "@/lib/time";
import { useAdminAccess } from "@/contexts/GoAdminAccessContext";
import { useGoView } from "@/contexts/GoViewContext";
import { IncidentSolutionsPanel } from '../solutions/IncidentSolutionsPanel';
import { incidentPresentation } from './incidentPresentation';
import SpaceScene from "./SpaceScene.dom";
import { SpacePlan2D } from "./SpacePlan2D";
import { SpaceDateControl } from "./SpaceDateControl";
import { SpaceEntryPanel } from "./SpaceEntryPanel";
import { SpaceFloatingNavigation } from "./SpaceFloatingNavigation";
import { GoNavigationHand } from "@/components/ui/GoNavigationHand";
import { SpaceRepresentationSwitch } from "./SpaceRepresentationSwitch";
import { SpaceLoadingState } from "./SpaceLoadingState";
import { SpaceChoicePicker } from "./SpaceChoicePicker";
import { type SpaceViewMode } from "./spaceOrbit";
import { CommercialDemoPanel } from "./CommercialDemoPanel";
import { SectorTemplatesPanel } from "./SectorTemplatesPanel";
import { SpaceCapturePanel } from "./SpaceCapturePanel";
import { emptyTemplateState, validateCustomValues, type SectorTemplateState } from "./sectorTemplates";
import { loadSectorTemplates } from "./sectorTemplateStore";
import { updateCommercialDemo } from "./commercialDemoStore";
import { ROOM_LABELS, ROOM_SPAWNS, ROOM_VIEW_YAW } from "./rooms";
import { localSpaceIncidentRepository, nextIncidentNumber } from "./incidentRepository";
import { cacheHostedMedia, deleteHostedMedia, ensureHostedDemoSpace, loadHostedIncidents, loadHostedReferences,
  putHostedIncident, subscribeSpaceIncidentUpdates, uploadHostedMedia, enableHostedSpaceConfig, disableHostedSpaceConfig } from "./goSpaceGateway";
import { locateModelIncident } from "./goSpaceGateway";
import { copySpaceMedia, deleteSpaceMedia, spaceMediaExists, spaceMediaUri } from "./localMediaStore";
import { localSpaceReferenceStore } from "./spaceReferenceStore";
import type { SpaceReference } from "./spaceReferenceStoreCore";
import { changeIncidentStatus, createIncident, DEMO_RESPONSIBLES, deriveSpaceNotices,
  filterIncidents, incidentCounters, INCIDENT_STATUSES, responsibleName,
  STATUS_LABELS, updateIncident, validateIncidentDates, type IncidentFilter } from "./incidentWorkflow";
import type { DemoResponsibleId, IncidentCategory, IncidentPriority, IncidentStatus, RoomId,
  SpaceAttachment, SpaceComment, SpaceIncident, SpaceSceneMetrics, SpatialSelectionEvent, SurfaceAnchor } from "./spatialTypes";

const categories: IncidentCategory[] = ["acabados", "instalaciones", "mobiliario", "seguridad", "otra"];
const priorities: IncidentPriority[] = ["baja", "media", "alta"];
const documentLabels = { manual: "Manuales", certificate: "Certificados",
  warranty: "Garantías", other: "Otros documentos" } as const;
const upper = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
const todayLocal = () => {
  const date = new Date(), offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 10);
};
const goBack = () => { if (router.canGoBack()) router.back(); else router.replace("/"); };
const exitModule = () => router.replace("/");

export function GoEspaciosScreen({ onBack }: { onBack?: () => void } = {}) {
  const returnToEntry = onBack ?? goBack;
  const { incident: linkedIncidentId } = useLocalSearchParams<{ incident?: string }>();
  const access = useAdminAccess(), view = useGoView(), insets = useSafeAreaInsets();
  const openedCalendarIncident = useRef<string | null>(null);
  const [verified, setVerified] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [openingFailed, setOpeningFailed] = useState(false);
  const [stageFilter,setStageFilter]=useState<IncidentStage|null>(null);
  const [solutionIncidentId, setSolutionIncidentId] = useState<string | null>(null);
  const [incidents, setIncidents] = useState<SpaceIncident[]>([]);
  const [hostedSpaceId, setHostedSpaceId] = useState<string | null>(null);
  const [hostedError, setHostedError] = useState("");
  const hostedRevisions = useRef(new Map<string, number>());
  const hostedRequests = useRef(new Map<string, string>());
  const unresolvedHostedConflict = useRef(false);
  const hostedConflictIds = useRef(new Set<string>());
  const [listOpen, setListOpen] = useState(false);
  const [documentsOpen, setDocumentsOpen] = useState(false);
  const [documentType, setDocumentType] = useState<"manual" | "certificate" | "warranty" | "other">("manual");
  const [noticesOpen, setNoticesOpen] = useState(false);
  const [commercialOpen, setCommercialOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(true);
  const [focused, setFocused] = useState(true);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  const [capturePurpose, setCapturePurpose] = useState<"manage" | "visit">("manage");
  const [captureLocation, setCaptureLocation] = useState<{ spaceId: string; incidentId: string } | null>(null);
  const openCapture = (purpose: "manage" | "visit") => {
    setCaptureLocation(null); setCapturePurpose(purpose); setCaptureOpen(true);
  };
  const [templateState, setTemplateState] = useState<SectorTemplateState>(emptyTemplateState);
  const [incidentTemplate, setIncidentTemplate] = useState<{
    ref: SpaceIncident["templateRef"]; definition: SpaceIncident["templateDefinition"];
  } | null>(null);
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const [checklistDone, setChecklistDone] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<IncidentFilter>({ text: "", from: "", to: "", room: "todas",
    responsible: "todos", priority: "todas", status: "todas" });
  const [today, setToday] = useState(todayLocal);
  const [readNoticeIds, setReadNoticeIds] = useState<string[]>([]);
  const [anchor, setAnchor] = useState<SurfaceAnchor | null>(null);
  const [editing, setEditing] = useState<SpaceIncident | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [attachments, setAttachments] = useState<SpaceAttachment[]>([]);
  const [newAttachments, setNewAttachments] = useState<SpaceAttachment[]>([]);
  const [removedAttachments, setRemovedAttachments] = useState<SpaceAttachment[]>([]);
  const [comments, setComments] = useState<SpaceComment[]>([]);
  const [commentText, setCommentText] = useState("");
  const [mediaBusy, setMediaBusy] = useState(false);
  const [missingMediaIds, setMissingMediaIds] = useState<string[]>([]);
  const [category, setCategory] = useState<IncidentCategory>("acabados");
  const [priority, setPriority] = useState<IncidentPriority>("media");
  const [status, setStatus] = useState<IncidentStatus>("pendiente");
  const [responsibleId, setResponsibleId] = useState<DemoResponsibleId>(null);
  const [detectedOn, setDetectedOn] = useState(todayLocal);
  const [plannedFor, setPlannedFor] = useState("");
  const [dueOn, setDueOn] = useState("");
  const [datePicker, setDatePicker] = useState<"detected" | "planned" | "due" | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [filterDatePicker, setFilterDatePicker] = useState<"from" | "to" | null>(null);
  const [saving, setSaving] = useState(false);
  const [focusRequest, setFocusRequest] = useState<{ key: number; camera: SurfaceAnchor["camera"] } | null>(null);
  const [sceneSize, setSceneSize] = useState<{ width: number; height: number } | null>(null);
  const [sceneKey, setSceneKey] = useState(0);
  const [overviewToken, setOverviewToken] = useState(0);
  const [sceneStatus, setSceneStatus] = useState<"loading" | "ready" | "error">("loading");
  const [viewMode, updateViewMode] = useState<SpaceViewMode>("landing");
  const [navigating,startNavigation]=useTransition();
  const setViewMode=useCallback((value:React.SetStateAction<SpaceViewMode>)=>startNavigation(()=>updateViewMode(value)),[startNavigation]);
  const hand=useContext(GoNavigationHand);
  const [modelVisited,setModelVisited]=useState(false);
  useEffect(()=>{if(viewMode==="model")setModelVisited(true);},[viewMode]);
  const [illustrationTrail, setIllustrationTrail] = useState<SpaceViewMode[]>([]);
  const navigateIllustration = (next: SpaceViewMode) => {
    setIllustrationTrail(current => current.at(-1) === next ? current : [...current, next]); setViewMode(next);
  };
  const [references, setReferences] = useState<SpaceReference[]>([]);
  const [selectedReferenceId, setSelectedReferenceId] = useState<string | null>(null);
  const [referenceBusy, setReferenceBusy] = useState(false);
  const [sceneError, setSceneError] = useState("");
  const sceneKeyRef = useRef(sceneKey); sceneKeyRef.current = sceneKey;
  const accountRef = useRef(access.userId); accountRef.current = access.userId;
  const countedVisit = useRef<string | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setToday(todayLocal()), 60_000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (hostedError) console.info("GO_ESPACIOS_SYNC_ATTENTION", hostedSpaceId ? "hosted" : "offline");
  }, [hostedError, hostedSpaceId]);

  useEffect(() => {
    // A different authenticated account must never inherit a local DEMO draft or its file references.
    openedCalendarIncident.current = null;
    disableHostedSpaceConfig();
    setHostedSpaceId(null); setHostedError(""); hostedRevisions.current.clear(); hostedRequests.current.clear();
    unresolvedHostedConflict.current = false; hostedConflictIds.current.clear();
    setAnchor(null); setEditing(null); setAttachments([]); setComments([]); setReferences([]);
    setSelectedReferenceId(null);
    setNewAttachments([]); setRemovedAttachments([]); setMissingMediaIds([]);
    setListOpen(false); setDocumentsOpen(false); setNoticesOpen(false);
    setStageFilter(null); setFilter(previous => ({ ...previous, status: "todas" }));
    setViewMode('landing'); setCaptureOpen(true); setCaptureLocation(null);
  }, [access.userId]);

  useEffect(() => {
    let current = true; setVerified(false); setLoaded(false); setOpeningFailed(false); setIncidents([]); setReadNoticeIds([]);
    setTemplateState(emptyTemplateState());
    if (!access.userId || !access.allowed || access.checking || !view.isAdminView) return () => { current = false; };
    const userId = access.userId;
    void (async () => {
      if (!current || accountRef.current !== userId) return;
      const saved = await localSpaceIncidentRepository.load(userId);
      const read = await localSpaceIncidentRepository.loadReadNotices(userId);
      let templates = await loadSectorTemplates(userId);
      const savedReferences = await localSpaceReferenceStore.load(userId).catch(() => []);
      let effective = saved;
      let effectiveReferences = savedReferences;
      try {
        const spaceId = await ensureHostedDemoSpace(userId);
        const hosted = await loadHostedIncidents(userId, spaceId);
        const remoteReferences = await loadHostedReferences(userId, spaceId);
        const remoteReferenceById = new Map(remoteReferences.map(item => [item.attachment.id, item]));
        effectiveReferences = [...remoteReferences];
        let unsyncedReferences = 0, divergentReferences = false;
        const migrationKey = `go_espacios_references_migrated_v1:${userId}`;
        const migrationDone = await AsyncStorage.getItem(migrationKey) === "true";
        for (const reference of migrationDone ? [] : savedReferences) {
          const remoteReference = remoteReferenceById.get(reference.attachment.id);
          if (remoteReference) {
            if (remoteReference.usage !== reference.usage
              || remoteReference.attachment.name !== reference.attachment.name
              || remoteReference.attachment.mimeType !== reference.attachment.mimeType
              || remoteReference.attachment.bytes !== reference.attachment.bytes) divergentReferences = true;
            continue;
          }
          try {
            await uploadHostedMedia(userId, spaceId, reference.attachment, reference.usage, reference.documentType);
            effectiveReferences.push(reference);
          } catch { effectiveReferences.push(reference); unsyncedReferences++; }
        }
        if (!unsyncedReferences && !divergentReferences) {
          await localSpaceReferenceStore.save(userId, effectiveReferences).catch(() => {});
          await AsyncStorage.setItem(migrationKey, "true").catch(() => {});
        }
        enableHostedSpaceConfig(userId);
        try { templates = await loadSectorTemplates(userId); }
        catch (error) {
          if (current && accountRef.current === userId) setHostedError(error instanceof Error ? error.message :
            "No se pudo recuperar la configuración sectorial alojada.");
        }
        const revisionMap = new Map(hosted.map(row => [row.id, row.revision]));
        const hostedById = new Map(hosted.map(row => [row.id, row.record]));
        const merged = hosted.map(row => row.record);
        let divergent = false;
        for (const local of saved) {
          if (revisionMap.has(local.id)) {
            if (JSON.stringify(hostedById.get(local.id)) !== JSON.stringify(local)) {
              divergent = true; hostedConflictIds.current.add(local.id);
            }
            continue;
          }
          try {
            for (const attachment of local.attachments ?? []) await uploadHostedMedia(userId, spaceId, attachment);
            const requestId = globalThis.crypto?.randomUUID?.() ??
              "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
                const n = Math.random() * 16 | 0; return (c === "x" ? n : (n & 3) | 8).toString(16);
              });
            const result = await putHostedIncident(userId, spaceId, local, -1, requestId);
            revisionMap.set(local.id, result.revision); merged.push(result.record);
          } catch { merged.push(local); }
        }
        effective = merged;
        if (current && accountRef.current === userId) {
          hostedRevisions.current = revisionMap;
          unresolvedHostedConflict.current = divergent;
          setHostedSpaceId(spaceId);
          if (divergent) setHostedError("Hay cambios de incidencias pendientes de revisión.");
          else if (revisionMap.size !== merged.length) setHostedError("Hay incidencias locales pendientes de sincronizar; se conservaron en este dispositivo.");
          else if (divergentReferences || unsyncedReferences)
            setHostedError("Hay planos o fotos locales pendientes de reconciliar; se conservaron en este dispositivo.");
        }
      } catch (failure) {
        if (current && accountRef.current === userId) setHostedError(failure instanceof Error ? failure.message :
          "GO Espacios alojado no respondió. Los datos locales se conservaron.");
      }
      if (current && accountRef.current === userId) {
        setIncidents(effective); setReadNoticeIds(read); setTemplateState(templates);
        setReferences(effectiveReferences);
        setLoaded(true); setVerified(true);
      }
    })().catch(() => { if (current) { setVerified(false); setOpeningFailed(true); } });
    return () => { current = false; };
  }, [access.userId, access.allowed, access.checking, view.isAdminView]);

  const allowed = access.allowed && !access.checking && !access.unavailable && view.isAdminView && verified && loaded;
  useEffect(() => {
    if (!allowed || viewMode !== "model" || !sceneSize || sceneStatus !== "loading") return;
    const timer = setTimeout(() => {
      setSceneError("El visor 3D no respondió. Comprueba la conexión y vuelve a intentarlo.");
      setSceneStatus("error");
    }, 15_000);
    return () => clearTimeout(timer);
  }, [allowed, viewMode, sceneSize, sceneStatus, sceneKey]);
  useEffect(() => {
    if (!allowed || !access.userId || countedVisit.current === access.userId) return;
    countedVisit.current = access.userId;
    void updateCommercialDemo(access.userId, current => ({ ...current,
      usage: { ...current.usage, visits: current.usage.visits + 1 } })).catch(() => {});
  }, [allowed, access.userId]);
  useEffect(() => subscribeSpaceIncidentUpdates?.(update => {
    if (update.userId !== access.userId || update.spaceId !== hostedSpaceId) return;
    const record = update.incident.record as SpaceIncident;
    if (record?.anchor?.homeId !== 'go-espacios-demo-home' || !record.id) return;
    const previous = hostedRevisions.current.get(record.id) ?? -1;
    if (previous > update.incident.revision) return;
    hostedRevisions.current.set(record.id, update.incident.revision);
    setIncidents(current => [record, ...current.filter(row => row.id !== record.id)]);
  }), [access.userId, hostedSpaceId]);
  const filtered = useMemo(() => filterIncidents(incidents, { ...filter, text: search }), [incidents, filter, search]);
  const visibleIncidents = useMemo(() => filtered.filter(item => !stageFilter || incidentStage(item.status) === stageFilter), [filtered, stageFilter]);
  const notices = useMemo(() => deriveSpaceNotices(incidents, today), [incidents, today]);
  const unread = notices.filter(notice => !readNoticeIds.includes(notice.id)).length;
  const counters = incidentCounters(incidents, today);
  const planReferences = references.filter(item => item.usage === "plan");
  const photoReferences = references.filter(item => item.usage === "photo");
  const documentReferences = references.filter(item => item.usage === "document");
  const selectedPhoto = photoReferences.find(item => item.attachment.id === selectedReferenceId) ?? photoReferences[0];

  const begin = (nextAnchor: SurfaceAnchor, incident: SpaceIncident | null = null) => {
    incident = incident ? compatibleIncident(incident) : null;
    setAnchor(nextAnchor); setEditing(incident);
    setDetailsOpen(false);
    const active = templateState.templates.find(item =>
      item.id === templateState.activeTemplateId && item.published);
    const selected = incident ? (incident.templateDefinition
      ? { ref: incident.templateRef, definition: incident.templateDefinition } : null)
      : active ? { ref: { id: active.id, version: active.version, name: active.name },
        definition: JSON.parse(JSON.stringify(active.definition)) as typeof active.definition } : null;
    setIncidentTemplate(selected); setCustomValues(incident?.customValues ?? {});
    setChecklistDone(incident?.checklistDone ?? []);
    setTitle(incident?.title ?? ""); setDescription(incident?.description ?? "");
    setAttachments(incident?.attachments ?? []); setNewAttachments([]); setRemovedAttachments([]); setMissingMediaIds([]);
    setComments(incident?.comments ?? []); setCommentText("");
    setCategory(incident?.category ?? selected?.definition?.categories[0] ?? "acabados");
    setPriority(incident?.priority ?? "media");
    setStatus(incident?.status ?? "pendiente"); setResponsibleId(incident?.responsibleId ?? null);
    setDetectedOn(incident?.detectedOn ?? (incident ? formatISODate(new Date(incident.createdAt)) : todayLocal()));
    setPlannedFor(incident?.plannedFor ?? ""); setDatePicker(null);
    const resolutionDays = selected?.definition?.resolutionDays;
    const due = new Date(`${todayLocal()}T12:00:00Z`);
    if (resolutionDays !== null && resolutionDays !== undefined) due.setUTCDate(due.getUTCDate() + resolutionDays);
    setDueOn(incident?.dueOn ?? (resolutionDays !== null && resolutionDays !== undefined
      ? due.toISOString().slice(0, 10) : ""));
  };
  const cancel = () => {
    if (saving || mediaBusy) return;
    const userId = access.userId;
    if (userId) void Promise.all(newAttachments.map(item => deleteSpaceMedia(userId, item))).catch(() => {
      Alert.alert("Archivos temporales", "Algún archivo de un borrador cancelado no pudo retirarse del dispositivo.");
    });
    setAnchor(null); setEditing(null); setNewAttachments([]); setRemovedAttachments([]);
  };
  const onSpatialEvent = async (event: SpatialSelectionEvent) => {
    if (!allowed || saving) return;
    if (event.kind === "surface") begin(event.anchor);
    else {
      const found = incidents.find(item => item.id === event.id);
      if (found) { setSolutionIncidentId(found.id); setListOpen(true); }
    }
  };
  const persist = async (next: SpaceIncident[]) => {
    const userId = access.userId;
    if (!allowed || !userId) return false;
    setSaving(true);
    try {
      let cacheOk = true;
      if (!hostedSpaceId) throw Error("No se pudo conectar con GO. Reinténtalo; el formulario conserva tus datos.");
      if (hostedSpaceId) {
        const changed = next.filter(item => JSON.stringify(incidents.find(old => old.id === item.id)) !== JSON.stringify(item));
        if (changed.length !== 1) throw Error("Solo puede guardarse una incidencia por operación.");
        const item = changed[0], fingerprint = `${item.id}:${JSON.stringify(item)}`;
        if (hostedConflictIds.current.has(item.id))
          throw Error("Esta incidencia tiene cambios en otro dispositivo. Revísala antes de guardarla.");
        const requestId = hostedRequests.current.get(fingerprint) ?? globalThis.crypto?.randomUUID?.() ??
          "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
            const n = Math.random() * 16 | 0; return (c === "x" ? n : (n & 3) | 8).toString(16);
          });
        hostedRequests.current.set(fingerprint, requestId);
        for (const attachment of newAttachments) await uploadHostedMedia(userId, hostedSpaceId, attachment);
        const saved = await putHostedIncident(userId, hostedSpaceId, item,
          hostedRevisions.current.get(item.id) ?? -1, requestId);
        hostedRevisions.current.set(item.id, saved.revision);
        hostedRequests.current.delete(fingerprint);
      }
      try { await localSpaceIncidentRepository.save(userId, next); }
      catch (cacheFailure) {
        cacheOk = false;
        setHostedError("El cambio se guardó en GO, pero la caché de este dispositivo no pudo actualizarse.");
      }
      void updateCommercialDemo(userId, current => ({ ...current,
        usage: { ...current.usage, incidentBytes: JSON.stringify(next).length * 2 } })).catch(() => {});
      if (accountRef.current !== userId) return false;
      if (cacheOk && !unresolvedHostedConflict.current && hostedRevisions.current.size === next.length) setHostedError("");
      setIncidents(next); return true;
    } catch (cause) {
      Alert.alert("No se guardó la incidencia", cause instanceof Error ? cause.message :
        "No se confirmó el guardado. Reinténtalo sin perder el texto.");
      return false;
    } finally { setSaving(false); }
  };
  const attachFromDevice = async (kind: "photo" | "video" | "document", phase: SpaceAttachment["phase"], camera = false) => {
    if (!access.userId || mediaBusy || !anchor) return;
    if (Platform.OS === "web") { Alert.alert("No disponible", "Abre esta función desde GO en el móvil."); return; }
    if (attachments.length >= 12) { Alert.alert("Límite de archivos", "Máximo 12 archivos por incidencia."); return; }
    setMediaBusy(true);
    try {
      let assets: { uri: string; name: string; mimeType: string; width?: number; height?: number }[] = [];
      if (kind === "document") {
        const picked = await DocumentPicker.getDocumentAsync({ type: "application/pdf", multiple: true, copyToCacheDirectory: true });
        if (picked.canceled) return;
        assets = picked.assets.map(item => ({ uri: item.uri, name: item.name, mimeType: item.mimeType ?? "application/pdf" }));
      } else {
        const permission = camera ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) throw new Error("Se necesita permiso para acceder a la cámara o galería.");
        const options: ImagePicker.ImagePickerOptions = { mediaTypes: kind === "video" ? ["videos"] : ["images"],
          quality: 0.65, allowsMultipleSelection: !camera, selectionLimit: Math.max(1, 12 - attachments.length),
          videoMaxDuration: 30 };
        const picked = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
        if (picked.canceled) return;
        assets = picked.assets.map(item => ({ uri: item.uri, name: item.fileName ?? `captura-${Date.now()}`,
          mimeType: item.mimeType ?? (kind === "video" ? "video/mp4" : "image/jpeg"), width: item.width, height: item.height }));
      }
      let totalBytes = attachments.reduce((sum, item) => sum + item.bytes, 0);
      for (const asset of assets.slice(0, 12 - attachments.length)) {
        const saved = await copySpaceMedia(access.userId, asset.uri, asset.name, asset.mimeType, phase,
          asset.width && asset.height ? { width: asset.width, height: asset.height } : undefined);
        if (totalBytes + saved.bytes > 80_000_000) {
          await deleteSpaceMedia(access.userId, saved);
          throw new Error("Esta incidencia supera el límite de 80 MB de archivos.");
        }
        totalBytes += saved.bytes;
        setAttachments(previous => [...previous, saved]); setNewAttachments(previous => [...previous, saved]);
      }
    } catch (cause) {
      Alert.alert("No se adjuntó el archivo", cause instanceof Error ? cause.message : "Vuelve a intentarlo.");
    } finally { setMediaBusy(false); }
  };
  const offerPhoto = (phase: "before" | "after") => Alert.alert("Añadir fotografía", "Elige el origen.", [
      { text: "Cámara", onPress: () => { void attachFromDevice("photo", phase, true); } },
      { text: "Galería", onPress: () => { void attachFromDevice("photo", phase); } },
      { text: "Cancelar", style: "cancel" },
    ]);
  const removeAttachment = (item: SpaceAttachment) => {
    setAttachments(previous => previous.filter(value => value.id !== item.id));
    if (newAttachments.some(value => value.id === item.id)) {
      setNewAttachments(previous => previous.filter(value => value.id !== item.id));
      if (access.userId) void deleteSpaceMedia(access.userId, item).catch(() => {});
    } else setRemovedAttachments(previous => [...previous, item]);
  };
  const addComment = () => {
    const text = commentText.trim();
    if (!text) return;
    setComments(previous => [...previous, { id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
      at: new Date().toISOString(), text: text.slice(0, 500) }]);
    setCommentText("");
  };
  const openAttachment = async (item: SpaceAttachment) => {
    if (!access.userId) return;
    const uri = spaceMediaUri(access.userId, item);
    if (!uri) { Alert.alert("Archivo", "No pertenece a esta cuenta."); return; }
    try {
      if (!await spaceMediaExists(access.userId, item) && hostedSpaceId) {
        await cacheHostedMedia(access.userId, hostedSpaceId, item);
      }
      if (!await spaceMediaExists(access.userId, item)) {
        setMissingMediaIds(previous => [...new Set([...previous, item.id])]);
        Alert.alert("Archivo no disponible", "El registro existe, pero falta el archivo local en este dispositivo."); return;
      }
      if (!await Sharing.isAvailableAsync()) throw new Error("El visor de archivos no está disponible.");
      await Sharing.shareAsync(uri, { mimeType: item.mimeType, dialogTitle: item.name }); }
    catch (cause) { Alert.alert("Archivo", cause instanceof Error ? cause.message : "No se pudo abrir."); }
  };
  const importReference = async (usage: SpaceReference["usage"], fileType: "image" | "pdf",
    kind?: SpaceReference["documentType"]) => {
    if (!allowed || !access.userId || referenceBusy) return;
    if (!hostedSpaceId) { Alert.alert("No se pudo añadir", "Conéctate con GO e inténtalo de nuevo."); return; }
    if (Platform.OS === "web") { Alert.alert("No disponible", "Abre esta función desde GO en el móvil."); return; }
    if (references.filter(item => item.usage === usage).length >= 12) {
      Alert.alert("Límite de archivos", "Puedes añadir hasta 12 archivos de este tipo."); return;
    }
    setReferenceBusy(true);
    let copied: SpaceAttachment | null = null;
    let uploaded = false;
    try {
      let source: { uri: string; name: string; mimeType: string; width?: number; height?: number } | null = null;
      if (fileType === "pdf") {
        const picked = await DocumentPicker.getDocumentAsync({ type: "application/pdf", copyToCacheDirectory: true });
        if (picked.canceled) return;
        const item = picked.assets[0];
        source = { uri: item.uri, name: item.name, mimeType: item.mimeType ?? "application/pdf" };
      } else {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) throw new Error("Se necesita permiso para abrir la galería.");
        const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.7 });
        if (picked.canceled) return;
        const item = picked.assets[0];
        source = { uri: item.uri, name: item.fileName ?? `imagen-${Date.now()}`,
          mimeType: item.mimeType ?? "image/jpeg", width: item.width, height: item.height };
      }
      copied = await copySpaceMedia(access.userId, source.uri, source.name, source.mimeType, null,
        source.width && source.height ? { width: source.width, height: source.height } : undefined);
      await uploadHostedMedia(access.userId, hostedSpaceId, copied, usage, kind); uploaded = true;
      const next = [...references, { usage, ...(kind ? { documentType: kind } : {}), attachment: copied }];
      await localSpaceReferenceStore.save(access.userId, next);
      setReferences(next); setSelectedReferenceId(copied.id);
    } catch (cause) {
      if (copied && access.userId && !uploaded) await deleteSpaceMedia(access.userId, copied).catch(() => {});
      Alert.alert("No se importó", cause instanceof Error ? cause.message : "El archivo no se pudo conservar.");
    } finally { setReferenceBusy(false); }
  };
  const offerPlanImport = () => Alert.alert("Añadir plano", "Selecciona el formato del archivo.", [
    { text: "Imagen", onPress: () => { void importReference("plan", "image"); } },
    { text: "PDF", onPress: () => { void importReference("plan", "pdf"); } },
    { text: "Cancelar", style: "cancel" },
  ]);
  const openReference = async (item: SpaceReference) => {
    if (!access.userId) return;
    try {
      const uri = spaceMediaUri(access.userId, item.attachment);
      if (!uri) throw new Error("El archivo no corresponde a esta cuenta.");
      if (!await spaceMediaExists(access.userId, item.attachment) && hostedSpaceId)
        await cacheHostedMedia(access.userId, hostedSpaceId, item.attachment);
      if (!await spaceMediaExists(access.userId, item.attachment)) throw new Error("Falta el archivo local.");
      if (!await Sharing.isAvailableAsync()) throw new Error("No hay visor de archivos disponible.");
      await Sharing.shareAsync(uri, { mimeType: item.attachment.mimeType, dialogTitle: item.attachment.name });
    } catch (cause) { Alert.alert("Referencia", cause instanceof Error ? cause.message : "No se pudo abrir."); }
  };
  const removeReference = async (item: SpaceReference) => {
    if (!access.userId || referenceBusy) return;
    setReferenceBusy(true);
    try {
      if (hostedSpaceId) await deleteHostedMedia(access.userId, hostedSpaceId, item.attachment);
      const next = references.filter(row => row.attachment.id !== item.attachment.id);
      await localSpaceReferenceStore.save(access.userId, next);
      setReferences(next); setSelectedReferenceId(null);
      await deleteSpaceMedia(access.userId, item.attachment);
    } catch (cause) { Alert.alert("Referencia", cause instanceof Error ? cause.message : "No se pudo eliminar."); }
    finally { setReferenceBusy(false); }
  };
  const save = async () => {
    if (!anchor || !(title.trim() || description.trim()) || saving || mediaBusy) return;
    const fieldError = validateCustomValues(incidentTemplate?.definition?.fields ?? [], customValues);
    if (fieldError) { setDetailsOpen(true); Alert.alert("Campo no válido", fieldError); return; }
    if (incidentTemplate?.definition && !incidentTemplate.definition.categories.includes(category)) {
      setDetailsOpen(true); Alert.alert("Categoría no válida", "Selecciona una categoría de la plantilla."); return;
    }
    const planned = plannedFor.trim() || null, due = dueOn.trim() || null;
    const dateError = validateIncidentDates(detectedOn, planned, due);
    if (dateError) { Alert.alert("Fechas no válidas", dateError); return; }
    const now = new Date().toISOString();
    const finalComments = commentText.trim() ? [...comments, { id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
      at: now, text: commentText.trim().slice(0, 500) }] : comments;
    const incidentTitle = (title.trim() || description.trim().split(/[.!?\n]/, 1)[0] || description.trim()).slice(0, 100);
    const draft = { title: incidentTitle, description, detectedOn, category, priority, status, responsibleId,
      plannedFor: planned, dueOn: due, templateRef: incidentTemplate?.ref,
      templateDefinition: incidentTemplate?.definition, customValues, checklistDone, attachments, comments: finalComments };
    const record: SpaceIncident = editing ? updateIncident(editing, draft, now)
      : createIncident(anchor, nextIncidentNumber(incidents), draft, now);
    const next = editing ? incidents.map(item => item.id === editing.id ? record : item) : [...incidents, record];
    if (await persist(next)) {
      const userId = access.userId;
      if (userId) void Promise.all(removedAttachments.map(async item => {
        if (hostedSpaceId) await deleteHostedMedia(userId, hostedSpaceId, item);
        await deleteSpaceMedia(userId, item);
      })).catch(() => Alert.alert("Archivo pendiente", "La incidencia se guardó, pero no se confirmó la retirada de algún archivo."));
      setAnchor(null); setEditing(null); setCommentText(""); setNewAttachments([]); setRemovedAttachments([]);
    }
  };
  const transition = async (item: SpaceIncident, nextStatus: IncidentStatus) => {
    if (item.status === nextStatus) return;
    if (nextStatus === 'resuelta' && !await new Promise<boolean>(resolve => Alert.alert('Confirmar resolución',
      '¿Has comprobado que la incidencia está solucionada?', [{ text: 'Cancelar', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Confirmar', onPress: () => resolve(true) }], { cancelable: true, onDismiss: () => resolve(false) }))) return;
    if (item.templateDefinition && !item.templateDefinition.allowedStatuses.includes(nextStatus)) return;
    const next = incidents.map(row => row.id === item.id
      ? changeIncidentStatus(row, nextStatus, new Date().toISOString()) : row);
    await persist(next);
  };
  const focus = (item: SpaceIncident) => {
    setAnchor(null); setEditing(null); setListOpen(false); setNoticesOpen(false);
    navigateIllustration("model");
    setFocusRequest({ key: Date.now(), camera: item.anchor.camera });
  };
  useEffect(() => {
    if (!allowed || !loaded || !linkedIncidentId || openedCalendarIncident.current === linkedIncidentId) return;
    const item = incidents.find(row => row.id === linkedIncidentId);
    if (!item) {
      const userId = access.userId;
      if (!userId) return;
      openedCalendarIncident.current = linkedIncidentId;
      void locateModelIncident(userId, linkedIncidentId).then(row => {
        if (accountRef.current !== userId || openedCalendarIncident.current !== linkedIncidentId) return;
        setCaptureLocation({ spaceId: row.space_id, incidentId: row.id });
        setCapturePurpose("visit"); setCaptureOpen(true);
      }).catch(() => {
        if (accountRef.current === userId)
          Alert.alert("Abrir incidencia", "No se pudo recuperar esta ubicación. El registro se conserva.");
      });
      return;
    }
    openedCalendarIncident.current = linkedIncidentId;
    focus(item);
    begin(item.anchor, item);
  }, [allowed, loaded, linkedIncidentId, incidents]);
  const enterRoomFromPlan = (room: RoomId) => {
    navigateIllustration("model");
    setFocusRequest({ key: Date.now(), camera: { position: ROOM_SPAWNS[room], yaw: ROOM_VIEW_YAW[room], pitch: 0 } });
  };
  const openNotice = (noticeId: string, incidentId: string) => {
    const item = incidents.find(row => row.id === incidentId);
    if (!item || !access.userId) return;
    const next = [...new Set([...readNoticeIds, noticeId])];
    void localSpaceIncidentRepository.saveReadNotices(access.userId, next).then(() => setReadNoticeIds(next))
      .catch(() => Alert.alert("Aviso no guardado", "Se puede abrir la incidencia, pero el aviso seguirá sin leer."));
    focus(item);
  };
  const onMetrics = async (metrics: SpaceSceneMetrics) => {
    const userId = accountRef.current;
    if (!userId) return;
    // Resolve the DOM bridge callback immediately. AsyncStorage may finish after its WebView unmounts.
    void updateCommercialDemo(userId, current => ({ ...current,
      usage: { ...current.usage, ...metrics } })).catch(() => {
      console.info("GO_ESPACIOS_METRICS_CACHE_UNAVAILABLE");
    });
  };
  const sceneHandlers = useRef({ onSpatialEvent, onMetrics });
  sceneHandlers.current = { onSpatialEvent, onMetrics };
  const onSceneMessage = useCallback((message: { nativeEvent: { data: string } }) => {
    if (sceneKeyRef.current !== sceneKey) return;
    try {
      const packet = JSON.parse(message.nativeEvent.data) as {
        type?: string; data?: { kind?: string; value?: unknown };
      };
      if (packet.type !== "GO_ESPACIOS" || !packet.data) return;
      const { kind, value } = packet.data;
      if (kind === "status" && value && typeof value === "object" && "kind" in value) {
        const status = value as { kind: "ready" | "error"; message?: string };
        if (status.kind !== "ready" && status.kind !== "error") return;
        setSceneError(status.kind === "error" ? status.message ?? "No se pudo iniciar el visor 3D." : "");
        setSceneStatus(status.kind);
      } else if (kind === "metrics" && value && typeof value === "object") {
        const metrics = value as SpaceSceneMetrics;
        if ([metrics.modelBytes, metrics.textureBytes, metrics.processingMs].every(Number.isFinite)) {
          void sceneHandlers.current.onMetrics(metrics);
        }
      } else if (kind === "event" && value && typeof value === "object" && "kind" in value) {
        const event = value as SpatialSelectionEvent;
        if (event.kind === "surface" || event.kind === "incident") {
          void sceneHandlers.current.onSpatialEvent(event);
        }
      }
    } catch {
      console.info("GO_ESPACIOS_VIEWER_MESSAGE_INVALID");
    }
  }, [sceneKey]);
  // Retain the Expo DOM view on native-only status changes. Recreating it during a bridge reply
  // can leave Expo trying to inject JavaScript into an obsolete native view tag.
  const sceneView = useMemo(() => sceneSize ? <SpaceScene key={sceneKey} active={viewMode === "model"}
    incidents={incidents} provisionalAnchor={anchor && !editing ? anchor : null}
    focusRequest={focusRequest} overviewToken={overviewToken}
    dom={{ useExpoDOMWebView: false, scrollEnabled: false, bounces: false,
      onMessage: onSceneMessage, style: { width: sceneSize.width, height: sceneSize.height },
      containerStyle: { width: sceneSize.width, height: sceneSize.height } }} /> : null,
  [sceneSize, sceneKey, viewMode, incidents, anchor, editing, focusRequest, overviewToken, onSceneMessage]);

  const openModel = () => {
    setSceneError(""); setSceneStatus("loading");
    navigateIllustration("model"); setOverviewToken(value => value + 1);
  };

  useSpaceGoActivity(allowed?access.userId:null,hostedSpaceId,incidents.map(row=>({id:row.id,status:row.status,versionId:row.anchor.modelVersion,updatedAt:row.updatedAt})),
    async id=>{const item=incidents.find(row=>row.id===id);return item?persist(incidents.map(row=>row.id===id?changeIncidentStatus(row,'en_proceso',new Date().toISOString()):row)):false;},()=>setHostedError('El GO está registrado. Revisa la incidencia para actualizarla.'));
  if (!allowed && (access.checking || access.allowed && !access.unavailable && view.isAdminView && !loaded && !openingFailed))
    return <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <SpaceLoadingState active={focused} />
      <SpaceFloatingNavigation screenKey="opening" backLabel="Volver a GO" onBack={returnToEntry} onExit={exitModule} />
    </View>;
  if (!allowed) return <View style={[styles.denied, { paddingTop: insets.top + 24 }]}>
    <Text style={styles.title}>GO Espacios</Text>
    <Text style={styles.detail}>{openingFailed
      ? "No se pudo abrir GO Espacios. Vuelve a intentarlo."
      : "No tienes acceso a GO Espacios con esta sesión."}</Text>
    <Pressable accessibilityRole="button" onPress={returnToEntry} style={styles.primary}><Text style={styles.primaryText}>Volver a GO</Text></Pressable>
  </View>;

  return <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
    {(viewMode === "spaces" || viewMode === "plans") && <SpaceEntryPanel section={viewMode}
      onCapture={() => openCapture("manage")} onHouse={() => setViewMode("plans")}
      onPlan={() => navigateIllustration("plan")} onModel={openModel}
      onDocuments={() => setDocumentsOpen(true)} onPhotos={() => setViewMode('photos')}
      onIncidents={() => setListOpen(true)} onNotices={() => setNoticesOpen(true)}
      onRealistic={() => openCapture("visit")} />}
    {(viewMode === "model" || viewMode === "plan" || viewMode === "photos") && <View style={styles.scene} onLayout={event => {
      const { width, height } = event.nativeEvent.layout;
      if (width > 1 && height > 1) setSceneSize(previous => previous?.width === width && previous.height === height
        ? previous : { width, height });
    }}>
      {(viewMode === "model" || viewMode === "plan" && modelVisited) && !!sceneSize && <View pointerEvents={viewMode === "model" ? "auto" : "none"} accessibilityElementsHidden={viewMode !== "model"} style={[StyleSheet.absoluteFill, { opacity: viewMode === "model" ? 1 : 0 }]}>
        {sceneView}
      </View>}
      {viewMode === "plan" && <View style={{ flex: 1 }}>
        <SpacePlan2D incidents={incidents} onRoom={enterRoomFromPlan} onIncident={item => { setSolutionIncidentId(item.id); setListOpen(true); }} />
        <View style={styles.referenceBar}>
          <Pressable accessibilityRole="button" disabled={referenceBusy} onPress={offerPlanImport} style={styles.referenceButton}>
            <Text style={styles.primaryText}>+ Importar plano</Text></Pressable>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7 }}>
            {planReferences.map(item => <View key={item.attachment.id} style={styles.referenceEntry}>
              <Pressable accessibilityRole="button" accessibilityLabel={`Abrir ${item.attachment.name}`} onPress={() => openReference(item)}>
                <Text numberOfLines={1} style={styles.meta}>{item.attachment.name}</Text></Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`Quitar ${item.attachment.name}`} onPress={() => removeReference(item)}>
                <Feather name="x" size={16} color="#173a68" /></Pressable>
            </View>)}
          </ScrollView>
        </View>
      </View>}
      {viewMode === "photos" && <View style={styles.photoPanel}>
        <Text style={styles.detail}>Imágenes reales importadas · sin geometría ni calibración. No se asignan coordenadas 3D desde esta vista.</Text>
        {selectedPhoto && access.userId && spaceMediaUri(access.userId, selectedPhoto.attachment)
          ? <ScrollView horizontal style={{ flex: 1 }} contentContainerStyle={{ alignItems: "center" }}>
              <Image source={{ uri: spaceMediaUri(access.userId, selectedPhoto.attachment)! }} resizeMode="contain"
                style={{ width: Math.min((sceneSize?.width ?? 320) * 3, Math.max(sceneSize?.width ?? 320,
                  ((selectedPhoto.attachment.width ?? 1) / (selectedPhoto.attachment.height ?? 1)) * ((sceneSize?.height ?? 400) * 0.65))),
                  height: (sceneSize?.height ?? 400) * 0.65 }} />
            </ScrollView>
          : <View style={{ flex: 1, justifyContent: "center" }}><Text style={styles.detail}>Aún no hay fotografías de este espacio.</Text></View>}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7, paddingVertical: 6 }}>
          {photoReferences.map(item => <View key={item.attachment.id} style={styles.referenceEntry}>
            <Pressable accessibilityRole="button" onPress={() => setSelectedReferenceId(item.attachment.id)}>
              <Text numberOfLines={1} style={styles.meta}>{item.attachment.name}</Text></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Quitar ${item.attachment.name}`} onPress={() => removeReference(item)}>
              <Feather name="x" size={16} color="#173a68" /></Pressable>
          </View>)}
        </ScrollView>
        <Pressable accessibilityRole="button" disabled={referenceBusy} onPress={() => importReference("photo", "image")} style={styles.referenceButton}>
          <Text style={styles.primaryText}>+ Añadir imagen del espacio</Text></Pressable>
        {hostedSpaceId && <Pressable accessibilityRole="button" onPress={() => openCapture("manage")} style={styles.referenceButton}>
          <Text style={styles.primaryText}>Capturar otro espacio privado</Text></Pressable>}
      </View>}
      {viewMode === "model" && sceneStatus === "loading" && <View style={StyleSheet.absoluteFill}>
        <SpaceLoadingState active={focused && !captureOpen} />
      </View>}
      {viewMode === "model" && sceneStatus === "error" && <View style={styles.sceneOverlay}>
        <View style={styles.sceneStatusCard}>
          <Text style={styles.sceneStatusText}>{sceneError}</Text>
          {sceneStatus === "error" && <Pressable accessibilityRole="button" onPress={() => {
            setSceneError(""); setSceneStatus("loading"); setSceneKey(value => value + 1);
          }} style={styles.secondary}><Text style={styles.primaryText}>Reintentar visor</Text></Pressable>}
        </View>
      </View>}
    </View>}
    {!captureOpen&&(viewMode==="plan"||viewMode==="model")&&<View style={[{height:52,paddingVertical:4,paddingHorizontal:12,alignItems:hand==="left"?"flex-start":"flex-end"},hand==="left"?{paddingLeft:84}:{paddingRight:84}]}><SpaceRepresentationSwitch mode={viewMode==="plan"?"2d":"3d"} onChange={mode=>navigateIllustration(mode==="2d"?"plan":"model")}/></View>}
    {navigating&&!captureOpen&&<View style={StyleSheet.absoluteFill}><SpaceLoadingState active={focused}/></View>}
    {!captureOpen && <SpaceFloatingNavigation screenKey={viewMode}
      backLabel={viewMode === "landing" ? "Volver a GO" : undefined} onBack={() => {
      if (illustrationTrail.length > 1) { const trail = illustrationTrail.slice(0, -1); setIllustrationTrail(trail); setViewMode(trail[trail.length - 1]); }
      else { setViewMode('landing'); setIllustrationTrail([]); setCaptureOpen(true); }
    }} onExit={exitModule} />}
    {access.userId && <SpaceCapturePanel visible={captureOpen && focused} userId={access.userId} purpose={capturePurpose} initialLocation={captureLocation}
      onClose={returnToEntry}
      onExit={() => { setCaptureOpen(false); exitModule(); }}
      onExternal={(action, spaceId) => {
        if (action === 'calendar') { router.push({ pathname: '/', params: {
          openGoCalendar: 'espacios', calendarToken: String(Date.now()), spaceCalendarId: spaceId ?? '' } }); return; }
        setCaptureOpen(false);
        if (action === 'commercial') setCommercialOpen(true);
        if (action === 'templates') setTemplatesOpen(true);
        if (action === 'illustration') { setViewMode('plans'); setIllustrationTrail(['plans']); }
        if (action === 'illustration2d') { setViewMode('plan'); setIllustrationTrail(['plan']); }
        if (action === 'illustration3d') { setSceneError(''); setSceneStatus('loading'); setViewMode('model'); setIllustrationTrail(['model']); setOverviewToken(value => value + 1); }
      }}
      onGoAi={() => router.push({ pathname: "/", params: {
        openSpaceAi: "espacios", spaceAiToken: String(Date.now()) } })} />}

    <Modal visible={!!anchor} transparent animationType="fade"
      onRequestClose={() => { cancel(); }}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.modalBackdrop}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.modalScroll}>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{editing ? `Editar incidencia #${editing.number}` : "Nueva incidencia"}</Text>
            <Text style={styles.location}>{anchor && `${ROOM_LABELS[anchor.roomId]} · ${anchor.surfaceId}`}</Text>
            <TextInput accessibilityLabel="Descripción de la incidencia" placeholder="¿Qué ocurre en este punto?" placeholderTextColor="#93a6be"
              value={description} onChangeText={setDescription} maxLength={600} multiline style={[styles.input, styles.textArea]} />
            <Text style={styles.fieldLabel}>Añadir evidencia (opcional)</Text>
            <View style={styles.chips}>
              <Pressable accessibilityRole="button" disabled={mediaBusy || attachments.length >= 12} onPress={() => offerPhoto("before")} style={styles.chip}>
                <Text style={styles.chipText}>+ Foto</Text></Pressable>
              <Pressable accessibilityRole="button" disabled={mediaBusy || attachments.length >= 12}
                onPress={() => attachFromDevice("video", "before")} style={styles.chip}>
                <Text style={styles.chipText}>+ Vídeo</Text></Pressable>
            </View>
            {mediaBusy && <Text style={styles.meta}>Preparando archivo…</Text>}
            {attachments.map(item => <View key={item.id} style={styles.attachmentRow}>
              {item.kind === "photo" && access.userId && spaceMediaUri(access.userId, item) && !missingMediaIds.includes(item.id)
                ? <Image source={{ uri: spaceMediaUri(access.userId, item)! }} style={styles.attachmentImage}
                    onError={() => setMissingMediaIds(previous => [...new Set([...previous, item.id])])} />
                : <Feather name={item.kind === "video" ? "film" : "file-text"} size={22} color="#316b9a" />}
              <Pressable accessibilityRole="button" accessibilityLabel={`Abrir ${item.name}`} onPress={() => openAttachment(item)} style={{ flex: 1 }}>
                <Text numberOfLines={1} style={styles.detail}>{item.name}</Text>
                <Text style={styles.meta}>{missingMediaIds.includes(item.id) ? "Archivo no disponible en este dispositivo" :
                  `${item.phase === "before" ? "Antes" : item.phase === "after" ? "Después" : "Documento"} · ${Math.round(item.bytes / 1024)} KB`}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`Quitar ${item.name}`} onPress={() => removeAttachment(item)} style={styles.attachmentRemove}>
                <Feather name="x" size={18} color="#a32932" /></Pressable>
            </View>)}
            <SpaceChoicePicker label="Responsable (opcional)" value={responsibleId ?? ""}
              options={[{ value: "", label: "Sin asignar" }, ...DEMO_RESPONSIBLES.map(person =>
                ({ value: person.id, label: person.name }))]}
              onChange={value => setResponsibleId(value ? value as DemoResponsibleId : null)} searchable />
            <SpaceDateControl label="Actuación prevista (opcional)" value={plannedFor} onChange={setPlannedFor} optional
              open={datePicker === "planned"} onToggle={() => setDatePicker(datePicker === "planned" ? null : "planned")}
              onClose={() => setDatePicker(null)} />
            {!hostedSpaceId && <Text accessibilityRole="alert" style={styles.detail}>
              No se puede guardar ahora. El formulario conservará lo que escribas.</Text>}
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: detailsOpen }}
              onPress={() => setDetailsOpen(value => !value)} style={styles.chip}>
              <Text style={styles.chipText}>{detailsOpen ? "Menos detalles" : "Más detalles"}</Text>
            </Pressable>
            {detailsOpen && <>
            <TextInput accessibilityLabel="Título de la incidencia" placeholder="Título (opcional)" placeholderTextColor="#93a6be"
              value={title} onChangeText={setTitle} maxLength={100} style={styles.input} />
            <View style={styles.chips}>
              <Pressable accessibilityRole="button" disabled={mediaBusy || attachments.length >= 12} onPress={() => offerPhoto("after")} style={styles.chip}>
                <Text style={styles.chipText}>+ Foto después</Text></Pressable>
              <Pressable accessibilityRole="button" disabled={mediaBusy || attachments.length >= 12}
                onPress={() => attachFromDevice("document", null)} style={styles.chip}>
                <Text style={styles.chipText}>+ PDF</Text></Pressable>
            </View>
            <Text style={styles.fieldLabel}>Comentarios</Text>
            {comments.map(comment => <Text key={comment.id} style={styles.detail}>
              {new Date(comment.at).toLocaleString("es-ES")} · {comment.text}</Text>)}
            <View style={styles.commentRow}>
              <TextInput accessibilityLabel="Nuevo comentario de la incidencia" placeholder="Añadir comentario" placeholderTextColor="#93a6be"
                value={commentText} onChangeText={setCommentText} maxLength={500} multiline style={[styles.input, { flex: 1 }]} />
              <Pressable accessibilityRole="button" accessibilityLabel="Añadir comentario" disabled={!commentText.trim()}
                onPress={addComment} style={styles.secondary}><Text style={styles.primaryText}>Añadir</Text></Pressable>
            </View>
            <Text style={styles.fieldLabel}>Categoría</Text>
            <View style={styles.chips}>{(incidentTemplate?.definition?.categories ?? categories).map(value => <Pressable key={value} accessibilityRole="button"
              accessibilityState={{ selected: category === value }} onPress={() => setCategory(value)}
              style={[styles.chip, category === value && styles.chipActive]}><Text style={styles.chipText}>{upper(value)}</Text></Pressable>)}</View>
            {!!incidentTemplate?.definition && <>
              <Text style={styles.meta}>Plantilla: {incidentTemplate.ref?.name}</Text>
              {incidentTemplate.definition.fields.map(field => <View key={field.id}>
                <Text style={styles.fieldLabel}>{field.label}{field.required ? " *" : ""}</Text>
                {field.kind === "opcion" || field.kind === "si_no"
                  ? <View style={styles.chips}>{(field.kind === "si_no" ? ["sí", "no"] : field.options).map(option =>
                    <Pressable key={option} accessibilityRole="button"
                      accessibilityState={{ selected: customValues[field.id] === option }}
                      onPress={() => setCustomValues(previous => ({ ...previous, [field.id]: option }))}
                      style={[styles.chip, customValues[field.id] === option && styles.chipActive]}>
                      <Text style={styles.chipText}>{option}</Text></Pressable>)}</View>
                  : <TextInput accessibilityLabel={field.label} value={customValues[field.id] ?? ""}
                    onChangeText={value => setCustomValues(previous => ({ ...previous, [field.id]: value }))}
                    maxLength={500} keyboardType={field.kind === "numero" ? "decimal-pad" : "default"}
                    placeholderTextColor="#93a6be" style={styles.input} />}
              </View>)}
              {!!incidentTemplate.definition.checklist.length && <>
                <Text style={styles.fieldLabel}>Lista de comprobación</Text>
                {incidentTemplate.definition.checklist.map(item => <Pressable key={item}
                  accessibilityRole="checkbox" accessibilityState={{ checked: checklistDone.includes(item) }}
                  onPress={() => setChecklistDone(previous => previous.includes(item)
                    ? previous.filter(value => value !== item) : [...previous, item])}
                  style={styles.chip}><Text style={styles.chipText}>{checklistDone.includes(item) ? "☑" : "□"} {item}</Text></Pressable>)}
              </>}
              {!!incidentTemplate.definition.protocol.length &&
                <Text style={styles.meta}>Protocolo: {incidentTemplate.definition.protocol.join(" · ")}</Text>}
            </>}
            <Text style={styles.fieldLabel}>Prioridad</Text>
            <View style={styles.chips}>{priorities.map(value => <Pressable key={value} accessibilityRole="button"
              accessibilityState={{ selected: priority === value }} onPress={() => setPriority(value)}
              style={[styles.chip, priority === value && styles.chipActive]}><Text style={styles.chipText}>{upper(value)}</Text></Pressable>)}</View>
            {editing ? <Text style={styles.detail}>Detección: {detectedOn.split("-").reverse().join("/")}</Text>
              : <SpaceDateControl label="Detección" value={detectedOn} onChange={setDetectedOn}
                open={datePicker === "detected"} onToggle={() => setDatePicker(datePicker === "detected" ? null : "detected")}
                onClose={() => setDatePicker(null)} />}
            <SpaceDateControl label="Límite de resolución" value={dueOn} onChange={setDueOn} optional
              open={datePicker === "due"} onToggle={() => setDatePicker(datePicker === "due" ? null : "due")}
              onClose={() => setDatePicker(null)} />
            {editing ? <>
              <Text style={styles.fieldLabel}>Estado</Text>
              <View style={styles.chips}>{(incidentTemplate?.definition?.allowedStatuses ?? INCIDENT_STATUSES).map(value => <Pressable key={value} accessibilityRole="button"
                accessibilityState={{ selected: status === value }} onPress={() => {
                  if (['asignada','en_proceso'].includes(value) && !['asignada','en_proceso'].includes(status)) { Alert.alert('Iniciar gestión','Registra una actuación desde Ejecutar GO.'); return; }
                  if (value !== 'resuelta' || status === 'resuelta') setStatus(value);
                  else Alert.alert('Confirmar resolución', '¿Has comprobado que la incidencia está solucionada?', [
                    { text: 'Cancelar', style: 'cancel' }, { text: 'Confirmar', onPress: () => setStatus('resuelta') }]);
                }}
                style={[styles.chip, status === value && styles.chipActive]}><Text style={styles.chipText}>{STATUS_LABELS[value]}</Text></Pressable>)}</View>
              <Text style={styles.meta}>Registrada: {new Date(editing.createdAt).toLocaleString("es-ES")}
                {editing.resolvedAt ? ` · Resuelta: ${new Date(editing.resolvedAt).toLocaleString("es-ES")}` : ""}</Text>
              <Text style={styles.fieldLabel}>Historial de actuaciones</Text>
              {[...(editing.history ?? [])].sort((a, b) => a.at.localeCompare(b.at)).map(event => <Text key={event.id} style={styles.detail}>
                {new Date(event.at).toLocaleString("es-ES")} · {event.summary}</Text>)}
            </> : null}
            </>}
            <View style={styles.actions}>
              <Pressable accessibilityRole="button" disabled={saving || mediaBusy} onPress={cancel} style={styles.secondary}><Text style={styles.primaryText}>Cancelar</Text></Pressable>
              <Pressable accessibilityRole="button" disabled={saving || mediaBusy || !(title.trim() || description.trim())} onPress={() => save()} style={styles.primary}><Text style={styles.primaryText}>{saving ? "Guardando…" : "Guardar"}</Text></Pressable>
            </View>
          </View>
        </ScrollView>
        <SpaceFloatingNavigation screenKey="incident" onBack={() => { cancel(); }} onExit={() => {
          cancel(); exitModule();
        }} disabled={saving || mediaBusy} />
      </KeyboardAvoidingView>
    </Modal>

    <Modal visible={listOpen} animationType="slide" onRequestClose={() => { setListOpen(false); }}>
      <View style={[styles.screen, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.header}><SpaceSolutionsHeading/></View>
        <SpaceIncidentStages statuses={incidents.map(row => row.status)} value={stageFilter}
          onChange={value => { setFilter(previous => ({ ...previous, status: 'todas' })); setStageFilter(value); }}/>
        <TextInput accessibilityLabel="Buscar incidencias" placeholder="Buscar por número, estancia o texto"
          placeholderTextColor="#607b91" value={search} onChangeText={setSearch} style={[styles.input, { marginHorizontal: 16 }]} />
        <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 170 }}>
          <SpaceChoicePicker label="Estado" value={filter.status}
            options={[{ value: "todas", label: "Todas" }, ...INCIDENT_STATUSES.map(value =>
              ({ value, label: STATUS_LABELS[value] }))]}
            onChange={value => { setStageFilter(null); setFilter(previous => ({ ...previous, status: value as IncidentFilter["status"] })); }} />
          <SpaceChoicePicker label="Estancia" value={filter.room}
            options={[{ value: "todas", label: "Todas" }, ...(Object.keys(ROOM_LABELS) as RoomId[]).map(value =>
              ({ value, label: ROOM_LABELS[value] }))]}
            onChange={value => setFilter(previous => ({ ...previous, room: value as IncidentFilter["room"] }))} />
          <SpaceChoicePicker label="Responsable" value={filter.responsible ?? ""} searchable
            options={[{ value: "todos", label: "Todos" }, { value: "", label: "Sin asignar" },
              ...DEMO_RESPONSIBLES.map(person => ({ value: person.id, label: person.name }))]}
            onChange={value => setFilter(previous => ({ ...previous,
              responsible: value ? value as IncidentFilter["responsible"] : null }))} />
          <SpaceChoicePicker label="Prioridad" value={filter.priority}
            options={[{ value: "todas", label: "Todas" }, ...priorities.map(value =>
              ({ value, label: upper(value) }))]}
            onChange={value => setFilter(previous => ({ ...previous, priority: value as IncidentFilter["priority"] }))} />
          <Text style={styles.fieldLabel}>Registro · desde / hasta</Text>
          <SpaceDateControl label="Desde" value={filter.from} optional
            onChange={value => setFilter(previous => ({ ...previous, from: value }))}
            open={filterDatePicker === "from"} onToggle={() => setFilterDatePicker(filterDatePicker === "from" ? null : "from")}
            onClose={() => setFilterDatePicker(null)} />
          <SpaceDateControl label="Hasta" value={filter.to} optional
            onChange={value => setFilter(previous => ({ ...previous, to: value }))}
            open={filterDatePicker === "to"} onToggle={() => setFilterDatePicker(filterDatePicker === "to" ? null : "to")}
            onClose={() => setFilterDatePicker(null)} />
          {!visibleIncidents.length && <Text style={styles.detail}>No hay incidencias para este filtro.</Text>}
          {visibleIncidents.map(item => <View key={item.id} style={[styles.listCard, { borderLeftWidth: 5, borderLeftColor: incidentPresentation(item.status).color }]}>
            <Text style={styles.cardTitle}>#{item.number} · {ROOM_LABELS[item.anchor.roomId]}</Text>
            <Text style={styles.listTitle}>{item.title}</Text>
            {!!item.description && <Text style={styles.detail}>{item.description}</Text>}
            <Text style={styles.meta}>Creada {new Date(item.createdAt).toLocaleString("es-ES")} · {upper(item.priority)} · {incidentPresentation(item.status).label} · {STATUS_LABELS[item.status]}</Text>
            <Text style={styles.meta}>{responsibleName(item.responsibleId)} · Actuación {item.plannedFor ?? "sin fecha"} · Límite {item.dueOn ?? "sin fecha"}</Text>
            {!!item.resolvedAt && <Text style={styles.meta}>Resuelta {new Date(item.resolvedAt).toLocaleString("es-ES")}</Text>}
            <View style={styles.actions}>
              <Pressable accessibilityRole="button" onPress={() => focus(item)} style={styles.secondary}><Text style={styles.primaryText}>Ir a ubicación</Text></Pressable>
              <Pressable accessibilityRole="button" onPress={() => { setListOpen(false); begin(item.anchor, item); }} style={styles.secondary}><Text style={styles.primaryText}>Editar</Text></Pressable>
              <Pressable accessibilityRole="button" onPress={() => setSolutionIncidentId(item.id)} style={styles.primary}><Text style={styles.primaryText}>Soluciones y materiales</Text></Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`Consultar con GO IA la incidencia ${item.number}`}
                onPress={() => { setListOpen(false); router.push({ pathname: "/", params: {
                  spaceIncident: item.id, spaceContextToken: String(Date.now()) } }); }} style={styles.secondary}>
                <Text style={styles.primaryText}>Consultar GO IA</Text></Pressable>
              {item.status !== "resuelta" ? <>
                {item.status !== "en_proceso" && (!item.templateDefinition || item.templateDefinition.allowedStatuses.includes("en_proceso"))
                  && <Pressable accessibilityRole="button" disabled={saving} onPress={() => setSolutionIncidentId(item.id)} style={styles.secondary}><Text style={styles.primaryText}>Gestionar con GO</Text></Pressable>}
                {(!item.templateDefinition || item.templateDefinition.allowedStatuses.includes("resuelta"))
                  && <Pressable accessibilityRole="button" disabled={saving} onPress={() => transition(item, "resuelta")} style={styles.primary}><Text style={styles.primaryText}>Resolver</Text></Pressable>}
              </> : (!item.templateDefinition || item.templateDefinition.allowedStatuses.includes("reabierta"))
                && <Pressable accessibilityRole="button" disabled={saving} onPress={() => transition(item, "reabierta")} style={styles.secondary}><Text style={styles.primaryText}>Reabrir</Text></Pressable>}
            </View>
          </View>)}
        </ScrollView>
        {solutionIncidentId && hostedSpaceId && access.userId && incidents.find(row => row.id === solutionIncidentId) && (() => {
          const item = incidents.find(row => row.id === solutionIncidentId)!;
          return <IncidentSolutionsPanel key={item.id} scope={{ userId: access.userId!, organizationId: null,
            spaceId: hostedSpaceId, incidentId: item.id, versionId: item.anchor.modelVersion }} incident={item}
            aiIncidentId={item.id} onExecuteGo={token=>{setSolutionIncidentId(null);setListOpen(false);router.push({pathname:'/',params:{goModuleRequest:token}});}}
            onGoToPoint={()=>{setSolutionIncidentId(null);focus(item);}} onEditIncident={()=>{setSolutionIncidentId(null);setListOpen(false);begin(item.anchor,item);}}
            onStatus={async status => {
              if (item.templateDefinition && !item.templateDefinition.allowedStatuses.includes(status)) return false;
              return persist(incidents.map(row => row.id === item.id ? changeIncidentStatus(row, status, new Date().toISOString()) : row));
            }} onClose={() => setSolutionIncidentId(null)} onExit={() => { setSolutionIncidentId(null); exitModule(); }}
            onGoAi={() => { setSolutionIncidentId(null); setListOpen(false); router.push({ pathname: '/', params: {
              spaceIncident: item.id, spaceContextToken: String(Date.now()) } }); }} />;
        })()}
        <SpaceFloatingNavigation screenKey="incidents" onBack={() => { setListOpen(false); }}
          onExit={() => { setListOpen(false); exitModule(); }} />
      </View>
    </Modal>

    <Modal visible={documentsOpen} animationType="slide" onRequestClose={() => { setDocumentsOpen(false); }}>
      <View style={[styles.screen, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.header}><Text style={styles.title}>Documentación · Casa</Text></View>
        <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 24 }}>
          <SpaceChoicePicker label="Tipo de documento" value={documentType}
            options={Object.entries(documentLabels).map(([value, label]) => ({ value, label }))}
            onChange={value => setDocumentType(value as typeof documentType)} />
          <Text style={styles.fieldLabel}>Planos</Text>
          {planReferences.map(item => <View key={item.attachment.id} style={styles.attachmentRow}>
            <Feather name="map" size={20} color="#316b9a" />
            <Pressable accessibilityRole="button" onPress={() => openReference(item)} style={{ flex: 1 }}>
              <Text numberOfLines={1} style={styles.detail}>{item.attachment.name}</Text></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Quitar ${item.attachment.name}`}
              onPress={() => removeReference(item)} style={styles.attachmentRemove}>
              <Feather name="x" size={18} color="#a32932" /></Pressable>
          </View>)}
          {Object.entries(documentLabels).map(([kind, label]) => <View key={kind} style={{ gap: 8 }}>
            <Text style={styles.fieldLabel}>{label}</Text>
            {documentReferences.filter(item => item.documentType === kind).map(item =>
              <View key={item.attachment.id} style={styles.attachmentRow}>
                <Feather name="file-text" size={20} color="#316b9a" />
                <Pressable accessibilityRole="button" onPress={() => openReference(item)} style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={styles.detail}>{item.attachment.name}</Text></Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={`Quitar ${item.attachment.name}`}
                  onPress={() => removeReference(item)} style={styles.attachmentRemove}>
                  <Feather name="x" size={18} color="#a32932" /></Pressable>
              </View>)}
          </View>)}
          {!!incidents.some(item => item.attachments?.some(file => file.kind === "document")) &&
            <Text style={styles.fieldLabel}>Documentos de incidencias</Text>}
          {incidents.flatMap(item => (item.attachments ?? []).filter(file => file.kind === "document")
            .map(file => ({ incident: item, file }))).map(({ incident, file }) =>
            <Pressable key={`${incident.id}:${file.id}`} accessibilityRole="button"
              accessibilityLabel={`Abrir ${file.name} de la incidencia ${incident.number}`}
              onPress={() => openAttachment(file)} style={styles.attachmentRow}>
              <Feather name="file-text" size={20} color="#316b9a" />
              <Text numberOfLines={1} style={[styles.detail, { flex: 1 }]}>#{incident.number} · {file.name}</Text>
            </Pressable>)}
        </ScrollView>
        <View style={[styles.actions, { paddingHorizontal: 16, paddingBottom: 8 }]}>
          <Pressable accessibilityRole="button" disabled={referenceBusy}
            onPress={() => importReference("document", "pdf", documentType)} style={styles.primary}>
            <Text style={styles.primaryText}>+ Añadir PDF</Text></Pressable>
          <Pressable accessibilityRole="button" disabled={referenceBusy} onPress={offerPlanImport} style={styles.secondary}>
            <Text style={styles.primaryText}>+ Añadir plano</Text></Pressable>
        </View>
        <SpaceFloatingNavigation screenKey="documents" onBack={() => { setDocumentsOpen(false); }}
          onExit={() => { setDocumentsOpen(false); exitModule(); }}
          disabled={referenceBusy} />
      </View>
    </Modal>

    <Modal visible={noticesOpen} animationType="slide" onRequestClose={() => { setNoticesOpen(false); }}>
      <View style={[styles.screen, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.header}><Text style={styles.title}>Avisos internos</Text></View>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 170 }}>
          {!notices.length && <Text style={styles.detail}>Sin avisos por ahora.</Text>}
          {notices.map(notice => <Pressable key={notice.id} accessibilityRole="button"
            accessibilityLabel={`${notice.text}. Ir al punto de la incidencia`}
            onPress={() => openNotice(notice.id, notice.incidentId)} style={styles.listCard}>
            <Text style={styles.listTitle}>{readNoticeIds.includes(notice.id) ? "✓" : "●"} {notice.text}</Text>
            <Text style={styles.meta}>{new Date(notice.at).toLocaleString("es-ES")} · {upper(notice.kind)}</Text>
          </Pressable>)}
        </ScrollView>
        <SpaceFloatingNavigation screenKey="notices" onBack={() => { setNoticesOpen(false); }}
          onExit={() => { setNoticesOpen(false); exitModule(); }} />
      </View>
    </Modal>
    <CommercialDemoPanel visible={commercialOpen} userId={access.userId ?? ""}
      onClose={() => { setCommercialOpen(false); setViewMode("landing"); setCaptureOpen(true); }}
      onExit={() => { setCommercialOpen(false); exitModule(); }} />
    <SectorTemplatesPanel visible={templatesOpen} userId={access.userId ?? ""}
      onClose={() => { setTemplatesOpen(false); setViewMode("landing"); setCaptureOpen(true); }}
      onExit={() => { setTemplatesOpen(false); exitModule(); }}
      onActiveChanged={() => { if (access.userId) void loadSectorTemplates(access.userId).then(setTemplateState); }} />
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#f7fbff" },
  denied: { flex: 1, backgroundColor: "#f7fbff", paddingHorizontal: 24, gap: 20 },
  header: { minHeight: 64, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 12 },
  summary: { minHeight: 30, paddingHorizontal: 16, paddingBottom: 5, color: "#416b8d",
    fontSize: 11, fontWeight: "700", backgroundColor: "#f7fbff" },
  referenceBar: { minHeight: 54, padding: 7, flexDirection: "row", alignItems: "center", gap: 8,
    backgroundColor: "#f7fbff", borderTopWidth: 1, borderColor: "#dce7f2" },
  referenceButton: { minHeight: 42, justifyContent: "center", paddingHorizontal: 12, borderRadius: 9,
    backgroundColor: "#2766ab" },
  referenceEntry: { minHeight: 40, maxWidth: 135, flexDirection: "row", alignItems: "center", gap: 6,
    paddingHorizontal: 8, borderRadius: 8, borderWidth: 1, borderColor: "#cfdeeb", backgroundColor: "#fff" },
  photoPanel: { flex: 1, padding: 10, gap: 8, backgroundColor: "#f7fbff" },
  dateRow: { flexDirection: "row", gap: 8 },
  title: { color: "#172d51", fontSize: 22, fontWeight: "800" },
  subtitle: { color: "#416b8d", fontSize: 11, fontWeight: "700", letterSpacing: 0.6 },
  scene: { flex: 1, overflow: "hidden" },
  sceneOverlay: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0,
    alignItems: "center", justifyContent: "center",
    padding: 18, backgroundColor: "#101a2a" },
  sceneStatusCard: { maxWidth: 330, alignItems: "center", gap: 14, padding: 20,
    borderRadius: 16, borderWidth: 1, borderColor: "#547faf", backgroundColor: "#17243a" },
  sceneStatusText: { color: "#FFFFFF", fontSize: 14, lineHeight: 21, textAlign: "center" },
  footer: { minHeight: 80, justifyContent: "flex-start", paddingHorizontal: 12, paddingTop: 4 },
  footerText: { color: "#b4c7d9", fontSize: 11, textAlign: "center" },
  modalBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.68)" },
  modalScroll: { flexGrow: 1, justifyContent: "flex-end", paddingBottom: 150 },
  card: { backgroundColor: "#fff", borderColor: "#dce7f2", borderWidth: 1, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, gap: 10 },
  cardTitle: { color: "#17365f", fontSize: 17, fontWeight: "800" },
  location: { color: "#416b8d", fontSize: 12 },
  input: { minHeight: 46, borderRadius: 10, borderWidth: 1, borderColor: "#cfdeeb", backgroundColor: "#fff", color: "#29465e", paddingHorizontal: 12, paddingVertical: 8, fontSize: 15 },
  attachmentRow: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 9, borderRadius: 9,
    borderWidth: 1, borderColor: "#dce7f2", backgroundColor: "#f8fbff", padding: 6 },
  attachmentImage: { width: 44, height: 44, borderRadius: 6 },
  attachmentRemove: { width: 42, height: 42, alignItems: "center", justifyContent: "center", borderRadius: 9,
    borderWidth: 1, borderColor: "#d8a0a6" },
  commentRow: { flexDirection: "row", alignItems: "flex-end", gap: 7 },
  textArea: { minHeight: 84, textAlignVertical: "top" },
  fieldLabel: { color: "#17365f", fontSize: 13, fontWeight: "700", marginTop: 3 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  chip: { minHeight: 40, borderRadius: 20, paddingHorizontal: 11, justifyContent: "center", backgroundColor: "#fff", borderWidth: 1, borderColor: "#cfdeeb" },
  chipActive: { backgroundColor: "#e5f0fa", borderColor: "#8bc1ea" },
  chipText: { color: "#173a68", fontSize: 12, fontWeight: "700" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 5 },
  primary: { minHeight: 44, borderRadius: 10, paddingHorizontal: 16, justifyContent: "center", backgroundColor: "#2766ab" },
  secondary: { minHeight: 44, borderRadius: 10, paddingHorizontal: 12, justifyContent: "center", backgroundColor: "#316b9a", borderWidth: 1, borderColor: "#24577e" },
  primaryText: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
  listCard: { backgroundColor: "#fff", borderRadius: 14, borderWidth: 1, borderColor: "#dce7f2", padding: 14, gap: 8 },
  listTitle: { color: "#17365f", fontSize: 15, fontWeight: "700" },
  detail: { color: "#304c64", fontSize: 13, lineHeight: 19 },
  meta: { color: "#607b91", fontSize: 11 },
});
