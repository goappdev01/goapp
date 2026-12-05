import { compatibleModelIncident } from './incidentCompatibility';
import {SpaceSolutionsHeading} from './SpaceSingleLineText';
import { useSpaceGoActivity } from '@/hooks/useSpaceGoActivity';
import { SpaceIncidentStages,incidentStage,type IncidentStage } from './SpaceIncidentStages';
import { router } from 'expo-router';
import React, { useCallback, useContext, useEffect, useRef, useState } from "react";
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ActivityIndicator, Alert, BackHandler, Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { GoPressable as Pressable } from "@/components/ui/GoPressable";
import { Feather } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import * as Sharing from "expo-sharing";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { cacheHostedMedia, createPrivateCaptureSpace, loadHostedCaptureMedia, loadHostedReferences, loadHostedSpaceCalendar,
  loadPrivateCaptureSpaces, uploadHostedMedia, loadSpaceReconstructionJobs,
  refreshSpaceReconstructionJob, saveSpaceReconstructionResult, startSpaceReconstruction,
  reconstructionRetryAvailable,
  openSpaceReconstructionModel, loadModelIncidents, saveModelIncident, subscribeSpaceIncidentUpdates,
  prepareSpaceSplat, spaceSplatStatus,
  type HostedModelIncident, type ModelIncidentRecord, type PrivateCaptureSpace,
  type SpaceReconstructionJob } from "./goSpaceGateway";
import { IncidentSolutionsPanel } from '../solutions/IncidentSolutionsPanel';
import { incidentPresentation } from './incidentPresentation';
import SpaceModelReview from "./SpaceModelReview.dom";
import SpaceSplatReview from "./SpaceSplatReview.dom";
import { SpaceDateControl } from "./SpaceDateControl";
import { SpaceChoicePicker } from "./SpaceChoicePicker";
import { INCIDENT_STATUSES, STATUS_LABELS } from "./incidentWorkflow";
import { sameModelIncident, projectModelIncidentCalendar } from "./modelIncidentHelpers";
import { loadLocalReconstructions, openLocalReconstruction, type LocalReconstruction } from './localReconstructionClient';
import { validSpatialAnchor, type SpatialAnchorV2 } from "./spaceAssetContract";
import { copySpaceMedia, deleteSpaceMedia, spaceMediaExists, spaceMediaUri } from "./localMediaStore";
import { spaceCaptureDraftStore } from "./spaceCaptureDraftStore";
import { captureVideoMime, pendingCaptureItems, DEFAULT_CAPTURE_ORIGINAL_BYTES, PC1_REVIEW_ORIGINAL_BYTES,
  activeCaptureVideoIds, assertCaptureVideoSlot } from "./spaceCaptureQueue";
import type { SpaceAttachment, CameraPose } from "./spatialTypes";
import { SpaceFloatingNavigation } from "./SpaceFloatingNavigation";
import { SpaceLoadingState } from "./SpaceLoadingState";
import { GuidedRoomCapture, type GuidedVideoContext } from "./GuidedRoomCapture";
import { describeVideoReview, inspectVideoFrames, type CapturedVideoReview } from "./videoCaptureReview";
import { SpaceOrbitWheel } from "./SpaceOrbitWheel";
import { SpaceVideoPlayer } from './SpaceVideoPlayer';
import { SpaceDocumentPreview } from './SpaceDocumentPreview';
import { SpaceFilesPanel } from './SpaceFilesPanel';
import { createSpaceReferenceStore } from './spaceReferenceStoreCore';
import { GoNavigationHand } from '@/components/ui/GoNavigationHand';
import { SpaceTrashRow } from './SpaceTrashRow';
import { isSpaceTrashed, requestSpaceRemoval, spaceRemovalBlockers, videoPresentationBlockers, type SpaceTrashItem, type RemovalTarget } from './spaceRemoval';
import { registerSpaceNavigation } from './spaceNavigationBridge';
import { createSpaceWorkspaceStore, accessibleActiveSpace, preferredSpaceModel, pushWorkspacePage,
  backWorkspacePage, applyModelReviewDispositions, type WorkspacePage, type WorkspacePreferences } from './spaceWorkspace';
import { canRecoverCapturesOnPc1, recoverCapturesOnPc1 } from './localCaptureRecovery';
import { SPACE_CAPTURE_NAV_CLEARANCE, SPACE_CAPTURE_ORBIT_ACTIONS, SPACE_ORBIT_ACTIONS } from "./spaceOrbit";

const workspaceStore = createSpaceWorkspaceStore(AsyncStorage);

const newId = () => globalThis.crypto?.randomUUID?.() ?? "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
  const n = Math.random() * 16 | 0; return (c === "x" ? n : (n & 3) | 8).toString(16);
});
const errorText = (value: unknown) => value instanceof Error ? value.message : "No se pudo completar la operación.";
const localDay = () => { const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`; };

type Props = { visible: boolean; userId: string; allowNewReconstruction?: boolean; purpose?: "manage" | "visit";
  initialLocation?: { spaceId: string; incidentId: string } | null;
  onClose: () => void; onExit: () => void; onGoAi: () => void;
  onExternal?: (action: 'calendar' | 'commercial' | 'templates' | 'illustration' | 'illustration2d' | 'illustration3d', spaceId?: string) => void };

/** Private capture library and consent-gated reconstruction. Publication requires a separate review. */
export function SpaceCapturePanel({ visible, userId, allowNewReconstruction = true, purpose = "manage", initialLocation, onClose, onExit, onGoAi, onExternal }: Props) {
  const insets = useSafeAreaInsets();
  const hand = useContext(GoNavigationHand);
  const actionDock = hand === 'left' ? { paddingLeft: 80 } : { paddingRight: 80 };
  const sideControls = { ...actionDock, alignItems: hand === 'left' ? 'flex-end' as const : 'flex-start' as const };
  const { height: windowHeight } = useWindowDimensions();
  const [viewportHeight, setViewportHeight] = useState(Math.max(260, windowHeight - insets.top - insets.bottom - 140));
  const [spaces, setSpaces] = useState<PrivateCaptureSpace[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [remote, setRemote] = useState<SpaceAttachment[]>([]);
  const [pending, setPending] = useState<SpaceAttachment[]>([]);
  const [recoveryProgress, setRecoveryProgress] = useState<string | null>(null);
  const [jobs, setJobs] = useState<SpaceReconstructionJob[]>([]);
  const [jobsLoading, setJobsLoading] = useState(false);
  const [review, setReview] = useState<{ jobId: string | null; modelUrl: string; splatUrl: string | null;
    versionId: string; modelVersion: string; localAssetId?: string; initialCamera?: CameraPose } | null>(null);
  const [localModels, setLocalModels] = useState<LocalReconstruction[]>([]);
  const [visualMode, setVisualMode] = useState<"mesh" | "splat">("mesh");
  const [splatState, setSplatState] = useState<"idle" | "checking" | "preparing" | "error">("idle");
  const reviewScroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [immersive, setImmersive] = useState(false);
  const [modelState, setModelState] = useState<"loading" | "ready" | "error">("loading");
  const [slowModel, setSlowModel] = useState(false);
  const [modelLoadingLabel, setModelLoadingLabel] = useState("Cargando modelo privado…");
  const [stageFilter,setStageFilter]=useState<IncidentStage|null>(null);
  const [solutionIncidentId, setSolutionIncidentId] = useState<string | null>(null);
  const solutionCommands = useRef(new Map<string, { requestId: string; record: ModelIncidentRecord }>());
  const [modelIncidents, setModelIncidents] = useState<HostedModelIncident[]>([]);
  const [focusRequest, setFocusRequest] = useState<{ token: number; anchor: SpatialAnchorV2 } | null>(null);
  const [point, setPoint] = useState<SpatialAnchorV2 | null>(null);
  const [pointTitle, setPointTitle] = useState("");
  const [pointDescription, setPointDescription] = useState("");
  const [pointPriority, setPointPriority] = useState<ModelIncidentRecord["priority"]>("media");
  const [pointStatus, setPointStatus] = useState<ModelIncidentRecord["status"]>("pendiente");
  const [pointResponsible, setPointResponsible] = useState<string | null>(null);
  const [pointAttachments, setPointAttachments] = useState<SpaceAttachment[]>([]);
  const [photoPreviews, setPhotoPreviews] = useState<Record<string, string>>({});
  const [editingPoint, setEditingPoint] = useState<HostedModelIncident | null>(null);
  const followedLocation = useRef("");
  const [plannedFor, setPlannedFor] = useState("");
  const [dueOn, setDueOn] = useState("");
  const [datePicker, setDatePicker] = useState<"planned" | "due" | null>(null);
  const [pointClearToken, setPointClearToken] = useState(0);
  const incidentRequest = useRef<{ id: string; requestId: string; record?: ModelIncidentRecord } | null>(null);
  const [busy, setBusy] = useState(false);
  const [checkingVideoId, setCheckingVideoId] = useState<string | null>(null);
  const [videoInspections, setVideoInspections] = useState<Record<string, CapturedVideoReview>>({});
  const [captureReviewNotice, setCaptureReviewNotice] = useState("");
  const [processingVideoId, setProcessingVideoId] = useState<string | null>(null);
  const [retryAvailable, setRetryAvailable] = useState(false);

  useEffect(() => {
    let active = true;
    setRetryAvailable(false);
    if (visible && userId) void reconstructionRetryAvailable(userId).then(available => {
      if (active) setRetryAvailable(available);
    });
    return () => { active = false; };
  }, [visible, userId]);
  const [materializingJobId, setMaterializingJobId] = useState<string | null>(null);
  const [openingJobId, setOpeningJobId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [guidedCapture, setGuidedCapture] = useState(false);
  const [history, setHistory] = useState<WorkspacePage[]>(['spaces']);
  const [filePage, setFilePage] = useState<'plans' | 'photos' | 'documents' | null>(null);
  const capturePage = history[history.length - 1];
  const setCapturePage = (page: WorkspacePage) => {
    if (page === 'plans' || page === 'photos' || page === 'documents') setFilePage(page);
    setHistory(current => pushWorkspacePage(current, page));
  };
  const preferences = useRef<WorkspacePreferences>({ activeSpaceId: null, models: {} });
  const initializedAccount = useRef('');
  const [reloadToken, setReloadToken] = useState(0);
  const [playerSource, setPlayerSource] = useState<{ uri: string; name: string; assetId?:string } | null>(null);
  const [fileSource, setFileSource] = useState<{ uri: string; item: SpaceAttachment } | null>(null);
  const [incidentSearch, setIncidentSearch] = useState('');
  const [incidentStatus, setIncidentStatus] = useState('all');
  const [incidentOrder, setIncidentOrder] = useState('recent');
  const [captureSaved, setCaptureSaved] = useState(false);
  const [incidentMetadataOpen, setIncidentMetadataOpen] = useState(false);
  const [technicalOpen, setTechnicalOpen] = useState(false);
  const [trash, setTrash] = useState<SpaceTrashItem[]>([]);
  const [showTrash, setShowTrash] = useState(false);
  const removalInFlight = useRef(false);
  useEffect(() => { setShowTrash(false); }, [capturePage, selectedId, userId]);
  const pageScroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const scrollOffsets = useRef<Record<string, number>>({});
  const nestedBack = useRef<(() => void) | null>(null);
  const onFileLayer = useCallback((back: (() => void) | null) => { nestedBack.current = back; }, []);
  const formWasImmersive = useRef(false);
  const [error, setError] = useState("");
  const activeScope = useRef("");
  const account = useRef(userId); account.current = userId;
  const materializeInFlight = useRef(false);
  const modelOpenInFlight = useRef(false);
  const splatOpenInFlight = useRef(false);
  const recoveryInFlight = useRef(false);
  const request = useRef<{ id: string; name: string } | null>(null);
  const selected = spaces.find(row => row.id === selectedId) ?? null;
  const compatibleRows = modelIncidents.map(row => compatibleModelIncident(row, [...localModels,
    ...jobs.map(job=>({spaceId:job.space_id,versionId:job.id,modelVersion:'kiri-'+job.id}))]));
  const spaceIncidents = compatibleRows.filter(row => row.space_id === selectedId);
  const visibleIncidents = spaceIncidents.filter(row => (!stageFilter || incidentStage(row.record.status) === stageFilter)
    && (incidentStatus === 'all' || row.record.status === incidentStatus)
    && `${row.record.title} ${row.record.description}`.toLocaleLowerCase('es').includes(incidentSearch.toLocaleLowerCase('es')))
    .sort((a, b) => incidentOrder === 'priority' ? ['alta','media','baja'].indexOf(a.record.priority) - ['alta','media','baja'].indexOf(b.record.priority)
      : incidentOrder === 'date' ? (a.record.plannedFor ?? '9999').localeCompare(b.record.plannedFor ?? '9999')
        : (b.record.updatedAt ?? '').localeCompare(a.record.updatedAt ?? ''));
  const listedSpaces = spaces.filter(space => !isSpaceTrashed(trash, 'space', space.id));
  const listedRemote = remote.filter(item => !isSpaceTrashed(trash, 'video', selectedId ?? '', item.id));
  const listedPending = pending.filter(item => !isSpaceTrashed(trash, 'video', selectedId ?? '', item.id));
  const listedModels = localModels.filter(model => !isSpaceTrashed(trash, 'model', model.spaceId, model.id));
  const listedJobs = jobs.filter(job => !isSpaceTrashed(trash, 'model', job.space_id, job.id));
  activeScope.current = `${userId}:${selectedId ?? ""}`;
  const isActive = (accountId: string, spaceId: string) => activeScope.current === `${accountId}:${spaceId}`;

  useEffect(() => {
    if (!visible || !userId || initializedAccount.current === userId) return;
    let live = true;
    request.current = null;
    setLoading(true); setError(""); setSpaces([]); setSelectedId(null); setRemote([]); setPending([]); setJobs([]); setLocalModels([]);
    setReview(null); setImmersive(false); setPoint(null); setModelIncidents([]); setFocusRequest(null); setPhotoPreviews({});
    setVisualMode("mesh"); setSplatState("idle"); setSlowModel(false);
    setStageFilter(null); setIncidentStatus('all'); setIncidentSearch('');
    setCheckingVideoId(null); setProcessingVideoId(null);
    setHistory(['spaces']); setPlayerSource(null); setFileSource(null); setFilePage(null); setName(''); setCaptureSaved(false); setTrash([]); scrollOffsets.current = {};
    preferences.current = { activeSpaceId: null, models: {} };
    incidentRequest.current = null;
    void Promise.all([loadPrivateCaptureSpaces(userId), loadLocalReconstructions(userId), workspaceStore.load(userId)]).then(async ([rows, local, saved]) => {
      if (!live) return;
      const reviewed = applyModelReviewDispositions(saved, local.filter(model => rows.some(space => space.id === model.spaceId)), new Date().toISOString());
      if (reviewed !== saved) await workspaceStore.save(userId, reviewed);
      if (!live) return;
      setLocalModels(local);
      initializedAccount.current = userId;
      preferences.current = reviewed;
      setTrash(reviewed.trash ?? []);
      const active = accessibleActiveSpace(rows.filter(row => !isSpaceTrashed(reviewed.trash ?? [], 'space', row.id)), initialLocation?.spaceId ?? reviewed.activeSpaceId);
      setSpaces(rows); setSelectedId(active?.id ?? null);
      setHistory(active ? ['workspace'] : ['spaces']);
    }).catch(cause => { if (live) setError(errorText(cause)); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [visible, userId, reloadToken]);

  useEffect(() => subscribeSpaceIncidentUpdates?.(update => {
    if (update.userId !== userId || update.spaceId !== selectedId) return;
    const row = update.incident as HostedModelIncident;
    if (!row.record?.spatialAnchor || !validSpatialAnchor(row.record.spatialAnchor)) return;
    setModelIncidents(current => current.some(item => item.id === row.id && item.revision > row.revision) ? current
      : [{ ...row, space_id: update.spaceId }, ...current.filter(item => item.id !== row.id)]);
  }), [userId, selectedId]);

  useEffect(() => {
    if (!visible || !selectedId || !['photos','plans','player'].includes(capturePage)) return;
    let live = true;
    loadModelIncidents(userId, selectedId).then(rows => { if (live) setModelIncidents(current => [...rows.map(row => { const newer = current.find(item => item.id === row.id && item.revision > row.revision); return newer ?? row; }), ...current.filter(row => !rows.some(item => item.id === row.id))]); })
      .catch(() => { if (live) setError('No se pudieron consultar las incidencias de este archivo. Vuelve a abrirlo para reintentar.'); });
    return () => { live = false; };
  }, [visible, userId, selectedId, capturePage]);
  const selectSpace = async (id: string) => {
    if (busy || loading || !accessibleActiveSpace(listedSpaces, id)) return;
    const next = { ...preferences.current, activeSpaceId: id };
    try { await workspaceStore.save(userId, next); }
    catch { setError('No se pudo recordar el espacio. Reintenta la selección.'); return; }
    if (account.current !== userId) return;
    preferences.current = next; setSelectedId(id); setHistory(['workspace']); setError('');
    setReview(null); setPoint(null); setImmersive(false); setModelIncidents([]); setPlayerSource(null); setFileSource(null); setFilePage(null);
    setRemote([]); setPending([]); setJobs([]); setIncidentSearch(''); setIncidentStatus('all');
    setCaptureSaved(false); setIncidentOrder('recent'); setStageFilter(null);
    scrollOffsets.current = {}; nestedBack.current = null;
  };

  // Calendar deep links switch through the same validated account catalogue.
  useEffect(() => {
    if (initialLocation && spaces.some(space => space.id === initialLocation.spaceId)
      && initialLocation.spaceId !== selectedId) void selectSpace(initialLocation.spaceId);
  }, [initialLocation?.spaceId, spaces]);

  useEffect(() => {
    if (!visible || !userId || !selectedId) return;
    let live = true;
    setLoading(true); setError(""); setRemote([]); setPending([]);
    void Promise.all([loadHostedCaptureMedia(userId, selectedId),
      spaceCaptureDraftStore.load(userId, selectedId)]).then(async ([hosted, local]) => {
      const queue = pendingCaptureItems(local, hosted);
      if (queue.length !== local.length) await spaceCaptureDraftStore.save(userId, selectedId, queue);
      if (live) { setRemote(hosted); setPending(queue); }
    }).catch(cause => { if (live) setError(errorText(cause)); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [visible, userId, selectedId]);

  useEffect(() => {
    if (!visible || !userId || !selectedId) return;
    let live = true;
    setJobs([]); setJobsLoading(true);
    void loadSpaceReconstructionJobs(userId, selectedId)
      .then(async rows => {
        if (!live) return;
        setJobs(rows);
        const pending = rows.filter(row => ["queued", "processing"].includes(row.state));
        if (!pending.length) return;
        const updates = await Promise.allSettled(pending.map(row =>
          refreshSpaceReconstructionJob(userId, selectedId, row.id)));
        if (!live) return;
        if (updates.some(update => update.status === "rejected"))
          setError("No se pudo actualizar el estado de todos los espacios. Vuelve a abrir esta sección para reintentar.");
        const refreshed = new Map(updates.flatMap(update => update.status === "fulfilled"
          ? [[update.value.id, update.value] as const] : []));
        if (refreshed.size) setJobs(current => current.map(row => refreshed.get(row.id) ?? row));
      })
      .catch(cause => { if (live) setError(errorText(cause)); })
      .finally(() => { if (live) setJobsLoading(false); });
    return () => { live = false; };
  }, [visible, userId, selectedId]);

  useEffect(() => {
    if (!visible || !userId || !selectedId || !jobs.some(row => ["queued", "processing"].includes(row.state))) return;
    const timer = setInterval(() => {
      for (const job of jobs.filter(row => ["queued", "processing"].includes(row.state))) {
        void refreshSpaceReconstructionJob(userId, selectedId, job.id)
          .then(updated => setJobs(current => current.map(row => row.id === updated.id ? updated : row)))
          .catch(cause => setError(errorText(cause)));
      }
    }, 15_000);
    return () => clearInterval(timer);
  }, [visible, userId, selectedId, jobs]);

  useEffect(() => {
    if (!review || modelState !== "loading") { setSlowModel(false); return; }
    // A large private model can finish after a minute on iPhone. Only the DOM
    // viewer's real load/error event decides the result; elapsed time is advice.
    const timer = setTimeout(() => setSlowModel(true), 90_000);
    return () => clearTimeout(timer);
  }, [review, modelState]);

  const openModel = async (job: SpaceReconstructionJob, focusIncidentId?: string) => {
    if (!selected || busy || modelOpenInFlight.current) return;
    const spaceId = selected.id;
    modelOpenInFlight.current = true;
    setBusy(true); setOpeningJobId(job.id); setError("");
    try {
      const [access, incidents] = await Promise.all([
        openSpaceReconstructionModel(userId, spaceId, job.id),
        loadModelIncidents(userId, spaceId),
      ]);
      if (!isActive(userId, spaceId)) return;
      setPoint(null); incidentRequest.current = null;
      setModelIncidents(incidents);
      const focused = incidents.find(row => row.id === focusIncidentId && row.record?.spatialAnchor?.versionId === access.versionId);
      if (focusIncidentId && !focused) throw Error('Esta incidencia pertenece a otra versión. Su ubicación se conserva.');
      setFocusRequest(focused ? { token: Date.now(), anchor: focused.record.spatialAnchor } : null);
      setModelState("loading"); setSlowModel(false); setModelLoadingLabel("Abriendo espacio…");
      setImmersive(false);
      setVisualMode("mesh"); setSplatState("idle");
      setReview({ jobId: job.id, modelUrl: access.modelUrl, splatUrl: access.splatUrl,
        versionId: access.versionId, modelVersion: `kiri-${job.id}` });
      setCapturePage('viewer');
      if (!focusIncidentId) {
        const next = { ...preferences.current, models: { ...preferences.current.models, [spaceId]: job.id } };
        await workspaceStore.save(userId, next); preferences.current = next;
      }
    } catch (cause) { if (isActive(userId, spaceId)) setError(errorText(cause)); }
    finally { modelOpenInFlight.current = false; setOpeningJobId(null); setBusy(false); }
  };

  const openLocalModel = async (model: LocalReconstruction, focusIncidentId?: string) => {
    if (!selected || selected.id !== model.spaceId || busy || modelOpenInFlight.current) return;
    const spaceId = selected.id;
    modelOpenInFlight.current = true; setBusy(true); setError(''); setOpeningJobId(model.id);
    try {
      const [asset, incidents] = await Promise.all([openLocalReconstruction(userId, model.id), loadModelIncidents(userId, spaceId)]);
      if (!isActive(userId, spaceId)) return;
      if (asset.versionId !== model.versionId) throw Error('No se pudo confirmar la versión solicitada.');
      setPoint(null); incidentRequest.current = null; setModelIncidents(incidents);
      const focused = incidents.find(row => row.id === focusIncidentId && row.record.spatialAnchor?.versionId === asset.versionId);
      if (focusIncidentId && !focused) throw Error('Esta incidencia pertenece a otra versión. Su ubicación se conserva.');
      setFocusRequest(focused ? { token: Date.now(), anchor: focused.record.spatialAnchor } : null);
      setModelState('loading'); setSlowModel(false); setModelLoadingLabel('Abriendo espacio…');
      setImmersive(false); setVisualMode('mesh'); setSplatState('idle');
      setReview({ jobId: null, modelUrl: asset.modelUrl, splatUrl: null, versionId: asset.versionId,
        modelVersion: asset.modelVersion, localAssetId: asset.id, initialCamera: asset.initialCamera });
      setCapturePage('viewer');
      if (!focusIncidentId) {
        const next = { ...preferences.current, models: { ...preferences.current.models, [spaceId]: asset.versionId } };
        await workspaceStore.save(userId, next); preferences.current = next;
      }
    } catch (cause) { if (isActive(userId, spaceId)) setError(errorText(cause)); }
    finally { modelOpenInFlight.current = false; setBusy(false); setOpeningJobId(null); }
  };

  useEffect(() => {
    if (!visible) { followedLocation.current = ""; return; }
    if (!initialLocation || jobsLoading || busy || !selected || selected.id !== initialLocation.spaceId
      || !jobs.some(row => row.space_id === selected.id && row.state === "review") && !localModels.some(model => model.spaceId === selected.id)) return;
    const key = `${userId}:${selected.id}:${initialLocation.incidentId}`;
    if (followedLocation.current === key) return;
    followedLocation.current = key;
    const spaceId = selected.id;
    void loadModelIncidents(userId, spaceId).then(async rows => {
      if (!isActive(userId, spaceId)) return;
      const target = rows.find(row => row.id === initialLocation.incidentId);
      const job = target && jobs.find(row => `kiri-${row.id}` === target.record.anchor.modelVersion && row.state === "review");
      const model = target && localModels.find(model => model.versionId === target.record.spatialAnchor?.versionId);
      if (model) await openLocalModel(model, initialLocation.incidentId);
      else if (job) await openModel(job, initialLocation.incidentId);
      else throw Error("No se pudo abrir la versión de esta incidencia. El registro se conserva.");
    }).catch(cause => { if (isActive(userId, spaceId)) setError(errorText(cause)); });
  }, [visible, userId, selected?.id, jobsLoading, jobs, localModels, busy, initialLocation?.incidentId]);

  const openSplat = async () => {
    if (!review || !review.jobId || !selected || busy || splatOpenInFlight.current
      || splatState === "checking" || splatState === "preparing") return;
    splatOpenInFlight.current = true;
    setSplatState("checking");
    setError("");
    try {
      const access = await openSpaceReconstructionModel(userId, selected.id, review.jobId);
      if (access.versionId !== review.versionId) throw Error("La versión del espacio ha cambiado.");
      if (access.splatUrl) {
        setReview({ ...review, modelUrl: access.modelUrl, splatUrl: access.splatUrl });
        setVisualMode("splat"); setModelState("loading"); setSlowModel(false);
        setModelLoadingLabel("Cargando vista realista…");
        setSplatState("idle"); return;
      }
      setSplatState("preparing");
      await prepareSpaceSplat(userId, selected.id, review.jobId, splatState === "error");
    } catch (cause) { setSplatState("error"); setError(errorText(cause)); }
    finally { splatOpenInFlight.current = false; }
  };

  useEffect(() => {
    if (splatState !== "preparing" || !review?.jobId || !selected) return;
    const jobId = review.jobId;
    let active = true, checking = false;
    const check = async () => {
      if (checking) return;
      checking = true;
      try {
        const status = await spaceSplatStatus(userId, selected.id, jobId);
        if (!active) return;
        if (status === "ready") {
          const access = await openSpaceReconstructionModel(userId, selected.id, jobId);
          if (!active) return;
          if (access.versionId !== review.versionId || !access.splatUrl)
            throw Error("La vista realista no se pudo verificar.");
          setReview({ ...review, modelUrl: access.modelUrl, splatUrl: access.splatUrl });
          setSplatState("idle"); setVisualMode("splat"); setModelState("loading"); setSlowModel(false);
          setModelLoadingLabel("Cargando vista realista…");
        } else if (status === "failed" || status === "not_started") {
          setSplatState("error");
          setError("No se pudo preparar la vista realista. La malla privada sigue disponible.");
        }
      } catch (cause) { if (active) { setSplatState("error"); setError(errorText(cause)); } }
      finally { checking = false; }
    };
    const timer = setInterval(() => { void check(); }, 10_000);
    void check();
    return () => { active = false; clearInterval(timer); };
  }, [splatState, review?.jobId, selected?.id, userId]);

  const onModelMessage = (event: { nativeEvent: { data: string } }) => {
    if (!review || !selected || visualMode !== "mesh") return;
    try {
      const packet = JSON.parse(event.nativeEvent.data) as { type?: string; kind?: string; value?: unknown };
      if (packet.type !== "GO_SPACE_MODEL") return;
      if (packet.kind === "progress" && packet.value && typeof packet.value === "object") {
        const { loaded, total } = packet.value as { loaded?: unknown; total?: unknown };
        if (typeof loaded === "number" && Number.isFinite(loaded) && loaded >= 0
          && typeof total === "number" && Number.isFinite(total) && total >= loaded && total > 0)
          setModelLoadingLabel(`Abriendo espacio · ${Math.round(loaded / total * 100)} %`);
        else setModelLoadingLabel("Abriendo espacio…");
        return;
      }
      if (packet.kind === "error") { setModelState("error"); setError("No se pudo mostrar el modelo privado."); return; }
      if (packet.kind === "ready") { setModelState("ready"); setError(""); return; }
      if (packet.kind === "incident" && typeof packet.value === "string") {
        const row = modelIncidents.find(item => item.id === packet.value);
        if (row) setSolutionIncidentId(row.id);
        return;
      }
      if (packet.kind !== "selection" || !packet.value || typeof packet.value !== "object") return;
      const anchor = packet.value as SpatialAnchorV2;
      if (!validSpatialAnchor(anchor) || anchor.spaceId !== selected.id
        || anchor.versionId !== review.versionId || anchor.location.mode !== "mesh3d"
        || anchor.location.calibratedMeters !== false) throw Error("Punto espacial inválido.");
      setPoint(anchor); setPointTitle(""); setPointDescription(""); setPointPriority("media");
      setEditingPoint(null); setPointStatus("pendiente"); setPointResponsible(null); setPointAttachments([]);
      formWasImmersive.current = immersive; setImmersive(false);
      setCapturePage('incident');
      setPlannedFor(""); setDueOn(""); setDatePicker(null);
      incidentRequest.current = { id: newId(), requestId: newId() };
    } catch (cause) { setError(errorText(cause)); }
  };
  const onSplatMessage = (event: { nativeEvent: { data: string } }) => {
    if (visualMode !== "splat") return;
    try {
      const packet = JSON.parse(event.nativeEvent.data) as { type?: string; kind?: string };
      if (packet.type !== "GO_SPACE_SPLAT") return;
      if (packet.kind === "ready") { setModelState("ready"); setError(""); }
      if (packet.kind === "error") { setModelState("error");
        setError("La vista realista no se pudo abrir. La malla privada sigue disponible."); }
    } catch { setModelState("error"); }
  };

  const cancelPoint = () => {
    setPoint(null); setEditingPoint(null); setPointAttachments([]); incidentRequest.current = null;
    setPointClearToken(value => value + 1);
    setImmersive(formWasImmersive.current); formWasImmersive.current = false;
    setHistory(current => current.at(-1) === 'incident' ? backWorkspacePage(current) : current);
  };

  const editModelIncident = async (row: HostedModelIncident) => {
    if (!selected || row.space_id !== selected.id) return;
    row = compatibleModelIncident(row, [...localModels, ...jobs.map(job=>({spaceId:job.space_id,versionId:job.id,modelVersion:'kiri-'+job.id}))]);
    if (!validSpatialAnchor(row.record.spatialAnchor)) { setError('No se pudo verificar la ubicación original. Los datos se conservan; no se ha trasladado el punto.'); return; }
    setEditingPoint(row); setPoint(row.record.spatialAnchor); setPointTitle(row.record.title ?? "");
    setPointDescription(row.record.description ?? ""); setPointPriority(row.record.priority ?? "media");
    setPointStatus(row.record.status ?? "pendiente"); setPointResponsible(row.record.responsibleId ?? null);
    setPointAttachments(row.record.attachments ?? []);
    setPlannedFor(row.record.plannedFor ?? ""); setDueOn(row.record.dueOn ?? "");
    incidentRequest.current = { id: row.id, requestId: newId() };
    formWasImmersive.current = false; setImmersive(false); setCapturePage('incident');
    const restored = await Promise.allSettled((row.record.attachments ?? []).map(async attachment => {
      const uri = await cacheHostedMedia(userId, row.space_id, attachment);
      if (isActive(userId, row.space_id)) setPhotoPreviews(current => ({ ...current, [attachment.id]: uri }));
    }));
    if (isActive(userId, row.space_id) && restored.some(result => result.status === "rejected"))
      setError("Alguna fotografía no pudo abrirse. Puedes reintentarlo desde su botón; la incidencia se conserva.");
  };

  const attachPointPhoto = async (camera: boolean) => {
    if (!selected || !point || busy) return;
    if (pointAttachments.length >= 12) { setError("Máximo 12 archivos por incidencia."); return; }
    const spaceId = selected.id;
    setBusy(true); setError("");
    try {
      const permission = camera ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) throw Error(camera ? "Autoriza la cámara para tomar una fotografía."
        : "Autoriza el acceso a la fotografía que quieras adjuntar.");
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.9 };
      const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (result.canceled || !isActive(userId, spaceId)) return;
      const asset = result.assets[0];
      if (!asset) return;
      const copy = await copySpaceMedia(userId, asset.uri, asset.fileName ?? `incidencia-${Date.now()}.jpg`,
        asset.mimeType ?? "image/jpeg", null, { width: asset.width, height: asset.height });
      if (isActive(userId, spaceId)) {
        setPointAttachments(current => [...current, copy]);
        const uri = spaceMediaUri(userId, copy);
        if (uri) setPhotoPreviews(current => ({ ...current, [copy.id]: uri }));
      }
    } catch (cause) { if (isActive(userId, spaceId)) setError(errorText(cause)); }
    finally { setBusy(false); }
  };

  const savePoint = async () => {
    if (!selected || !point || point.location.mode !== "mesh3d"
      || !pointTitle.trim() || !incidentRequest.current || busy) return;
    const modelVersion = editingPoint?.record.anchor.modelVersion ?? review?.modelVersion;
    const versionId = editingPoint?.record.spatialAnchor?.versionId ?? review?.versionId;
    if (!modelVersion || point.spaceId !== selected.id || point.versionId !== versionId) {
      setError('No se pudo confirmar la ubicación. El borrador se conserva.'); return;
    }
    if (plannedFor && dueOn && dueOn < plannedFor) {
      setError("El límite no puede ser anterior a la actuación prevista."); return;
    }
    setBusy(true); setError("");
    const command = incidentRequest.current;
    const spaceId = selected.id;
    let intended: ModelIncidentRecord | null = null;
    try {
      const existing = await loadModelIncidents(userId, spaceId);
      if (!isActive(userId, spaceId)) return;
      const number = editingPoint?.record.number ?? command.record?.number
        ?? Math.max(0, ...existing.map(row => row.record?.number ?? 0)) + 1;
      const now = new Date().toISOString();
      const location = point.location;
      const record: ModelIncidentRecord = {
        ...(editingPoint?.record ?? {}),
        id: command.id, number, title: pointTitle.trim(), description: pointDescription.trim(),
        status: editingPoint ? pointStatus : "pendiente", priority: pointPriority,
        createdAt: editingPoint ? editingPoint.record.createdAt : command.record?.createdAt ?? now,
        updatedAt: command.record?.updatedAt ?? now,
        detectedOn: editingPoint ? editingPoint.record.detectedOn : command.record?.detectedOn ?? localDay(), responsibleId: pointResponsible,
        resolvedAt: pointStatus === "resuelta" ? editingPoint?.record.resolvedAt ?? command.record?.resolvedAt ?? now : null,
        plannedFor: plannedFor || undefined, dueOn: dueOn || undefined, attachments: pointAttachments,
        anchor: editingPoint?.record.anchor ?? { homeId: selected.import_key, roomId: "sin_asignar",
          surfaceId: location.surfaceId ?? "modelo", point: location.point, normal: location.normal,
          camera: location.camera, modelVersion }, spatialAnchor: point,
      };
      if (command.record && !sameModelIncident(record, command.record)) {
        command.requestId = newId(); record.updatedAt = now;
      }
      command.record = record;
      intended = record;
      const already = existing.find(row => row.id === command.id);
      if (!editingPoint && already) {
        if (!sameModelIncident(already.record, record))
          throw Error("La incidencia ya tiene datos guardados. Ábrela desde el registro para revisar el cambio; el borrador se conserva.");
        setModelIncidents(existing); cancelPoint(); return;
      }
      for (const attachment of pointAttachments) {
        if (!editingPoint?.record.attachments?.some(saved => saved.id === attachment.id))
          await uploadHostedMedia(userId, spaceId, attachment);
      }
      const saved = await saveModelIncident(userId, spaceId, record, command.requestId, editingPoint?.revision ?? -1);
      if (!isActive(userId, spaceId)) return;
      setModelIncidents(current => [saved, ...current.filter(row => row.id !== saved.id)]);
      cancelPoint();
    } catch (cause) {
      const recovered = await loadModelIncidents(userId, spaceId).catch(() => null);
      if (!isActive(userId, spaceId)) return;
      const saved = recovered?.find(row => row.id === command.id);
      if (saved && intended && sameModelIncident(saved.record, intended)) {
        setModelIncidents(current => [saved, ...current.filter(row => row.id !== saved.id)]); cancelPoint(); }
      else setError(`No se confirmó la incidencia: ${errorText(cause)}. El punto y texto se conservan.`);
    } finally { setBusy(false); }
  };

  const reconstruct = async (item: SpaceAttachment, retryOf?: SpaceReconstructionJob) => {
    if (!allowNewReconstruction) { setError("Esta prueba utiliza modelos conservados. No se enviará el vídeo ni se consumirá otro crédito."); return; }
    const prior = jobs.find(row => row.source_media_id === item.id);
    if (!selected || busy || (retryOf ? !retryAvailable || prior?.id !== retryOf.id
      || !["failed", "expired"].includes(retryOf.state) || !!retryOf.result_media_id : !!prior)) return;
    const spaceId = selected.id;
    setBusy(true); setCheckingVideoId(item.id); setError("");
    try {
      if (retryOf && !await reconstructionRetryAvailable(userId)) {
        setRetryAvailable(false);
        throw Error("Otro intento aún no está habilitado. El vídeo y el expediente anterior se conservan; no se ha enviado.");
      }
      const localUri = await cacheHostedMedia(userId, spaceId, item);
      const reviewKey = `${userId}:${spaceId}:${item.id}`;
      const sampleReview = videoInspections[reviewKey]
        ?? await inspectVideoFrames(localUri, item.durationSeconds ?? 0);
      setVideoInspections(current => ({ ...current, [reviewKey]: sampleReview }));
      if (!isActive(userId, spaceId)) return;
      const technicalIssues: string[] = [];
      if (!sampleReview.bytes || sampleReview.bytes > 40_000_000) technicalIssues.push("tamaño no compatible");
      if (!Number.isSafeInteger(sampleReview.width) || !Number.isSafeInteger(sampleReview.height)
        || !sampleReview.width || !sampleReview.height || Math.max(sampleReview.width, sampleReview.height) > 3840
        || sampleReview.width * sampleReview.height > 3840 * 2160)
        technicalIssues.push("resolución no compatible o sin verificar");
      if (!Number.isFinite(sampleReview.durationSeconds) || sampleReview.durationSeconds <= 0
        || sampleReview.durationSeconds > 180) technicalIssues.push("duración no compatible");
      if (technicalIssues.length)
        throw Error(`Este vídeo no puede enviarse todavía: ${technicalIssues.join(", ")}. Se conserva en GO privado.`);
      const reasonLabels = { dark: "poca luz", bright: "luz excesiva", blur: "poco detalle (no confirma desenfoque)" };
      const warnings = Object.entries(sampleReview.invalidReasons)
        .filter(([, count]) => count > 0)
        .map(([reason, count]) => `${reasonLabels[reason as keyof typeof reasonLabels]} (${count})`);
      const reviewText = `Vídeo: ${Math.round(sampleReview.durationSeconds)} s${sampleReview.width && sampleReview.height
        ? ` · ${sampleReview.width}×${sampleReview.height}` : ""}${sampleReview.bytes
        ? ` · ${(sampleReview.bytes / 1_000_000).toFixed(1)} MB` : ""} · ${sampleReview.horizontal === null
          ? "orientación sin comprobar" : sampleReview.horizontal ? "horizontal" : "vertical"}. `
        + `Muestras reales: ${sampleReview.validFrames}/${sampleReview.sampleCount} con luz y detalle suficientes; `
        + `${sampleReview.visualChanges}/${Math.max(0, sampleReview.sampleCount - 1)} cambios visuales detectados.`;
      const qualityText = sampleReview.needsAttention
        ? `Revisa la captura${warnings.length ? `: ${warnings.join(", ")}` : ": las muestras muestran muy poco cambio visual"}.`
        : "Las muestras pasaron estos controles básicos.";
      const costText = (retryOf ? "El intento anterior y el vídeo se conservarán. Este es otro intento con una nueva autorización. " : "")
        + "Esta reconstrucción usa 1 crédito de procesamiento. La tarifa publicada es 1 USD por crédito cuando se usan créditos pagados; GO no recargará ni comprará créditos. Si no hay saldo, no se enviará. Solo se compartirá este vídeo tras tu autorización.";
      const authorized = await new Promise<boolean>(resolve => {
        let settled = false;
        const finish = (value: boolean) => {
          if (settled) return;
          settled = true;
          resolve(value);
        };
        Alert.alert(retryOf ? "Autorizar otro intento" : sampleReview.needsAttention ? "Revisa el vídeo" : "Vídeo revisado",
          `${reviewText}\n${qualityText}\nLa muestra no demuestra cobertura completa ni precisión espacial.\n\n${costText}`,
          [
            { text: "Cancelar", style: "cancel", onPress: () => finish(false) },
            { text: sampleReview.needsAttention ? "Enviar pese al aviso · 1 crédito" : "Autorizar · 1 crédito",
              onPress: () => finish(true) },
          ], { cancelable: true, onDismiss: () => finish(false) });
      });
      if (!authorized || !allowNewReconstruction || !isActive(userId, spaceId)) return;
      setCheckingVideoId(null); setProcessingVideoId(item.id); setError("");
      const requestId = newId();
      try {
        const rows = await loadSpaceReconstructionJobs(userId, spaceId);
        const existing = rows.find(row => row.source_media_id === item.id);
        const job = retryOf && existing?.id === retryOf.id
          ? await startSpaceReconstruction(userId, spaceId, item, requestId, retryOf.id)
          : existing ?? await startSpaceReconstruction(userId, spaceId, item, requestId);
        if (isActive(userId, spaceId))
          setJobs(current => [job, ...current.filter(row => row.id !== job.id)]);
      } catch (cause) {
        const rows = await loadSpaceReconstructionJobs(userId, spaceId).catch(() => null);
        if (isActive(userId, spaceId)) {
          if (rows) setJobs(rows);
          if (!rows?.some(row => row.source_media_id === item.id && (!retryOf || row.id !== retryOf.id)))
            setError(`${errorText(cause)} Si el envío es incierto, consulta el registro antes de intentarlo de nuevo.`);
        }
      }
    } catch (cause) {
      if (isActive(userId, spaceId)) setError(errorText(cause));
    } finally { setBusy(false); setCheckingVideoId(null); setProcessingVideoId(null); }
  };

  const materialize = async (job: SpaceReconstructionJob) => {
    if (!selected || busy || materializeInFlight.current) return;
    materializeInFlight.current = true;
    const spaceId = selected.id;
    setBusy(true); setMaterializingJobId(job.id); setError("");
    try {
      const saved = await saveSpaceReconstructionResult(userId, spaceId, job.id);
      if (isActive(userId, spaceId)) setJobs(current => current.map(row => row.id === saved.id ? saved : row));
    } catch (cause) { if (isActive(userId, spaceId)) setError(errorText(cause)); }
    finally { materializeInFlight.current = false; setMaterializingJobId(null); setBusy(false); }
  };

  const create = async () => {
    const clean = name.trim();
    if (!clean || busy) return;
    setBusy(true); setError("");
    const sameRequest = request.current?.name === clean ? request.current : { id: newId(), name: clean };
    request.current = sameRequest;
    try {
      const saved = await createPrivateCaptureSpace(userId, clean, sameRequest.id);
      setSpaces(current => [saved, ...current.filter(row => row.id !== saved.id)]);
      const next = { ...preferences.current, activeSpaceId: saved.id };
      await workspaceStore.save(userId, next); preferences.current = next;
      setSelectedId(saved.id); setName(""); setHistory(['workspace']); request.current = null;
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  };

  const upload = async (item: SpaceAttachment, spaceId: string, queue: SpaceAttachment[]) => {
    // PC1 review preserves the original before preparing any hosted derivative.
    // An original above the hosted input limit remains queued, never labelled as
    // remotely stored and never sent to a reconstruction provider.
    if(canRecoverCapturesOnPc1(spaceId)){
      setRecoveryProgress('Conservando el original en PC1…');
      const result=await recoverCapturesOnPc1(userId,spaceId,[item],()=>{});
      if(result.saved!==1)throw Error('El original sigue en este dispositivo; su copia en PC1 está pendiente.');
      if(isActive(userId,spaceId))setRecoveryProgress('Original conservado en PC1');
      if(item.bytes>DEFAULT_CAPTURE_ORIGINAL_BYTES)return queue;
    }
    const confirmed = await uploadHostedMedia(userId, spaceId, item, "capture");
    const next = queue.filter(row => row.id !== item.id);
    await spaceCaptureDraftStore.save(userId, spaceId, next);
    if (isActive(userId, spaceId)) {
      setPending(next);
      setRemote(current => current.some(row => row.id === item.id) ? current : [...current, confirmed]);
    }
    return next;
  };

  const reviewSavedVideo = async (item: SpaceAttachment, uploaded: boolean) => {
    if (!selected || busy) return;
    const spaceId = selected.id;
    setBusy(true); setCheckingVideoId(item.id); setError("");
    try {
      const uri = uploaded ? await cacheHostedMedia(userId, spaceId, item) : spaceMediaUri(userId, item);
      if (!uri) throw Error("No se pudo abrir el vídeo conservado.");
      const review = await inspectVideoFrames(uri, item.durationSeconds ?? 1);
      if (!isActive(userId, spaceId)) return;
      setVideoInspections(current => ({ ...current, [`${userId}:${spaceId}:${item.id}`]: review }));
      setCaptureReviewNotice(describeVideoReview(review));
    } catch (cause) { if (isActive(userId, spaceId)) setError(errorText(cause)); }
    finally { setBusy(false); setCheckingVideoId(null); }
  };

  const saveGuidedVideo = async (uri: string, durationSeconds: number, guide?: GuidedVideoContext) => {
    if (!selected || busy) throw Error("No hay un espacio privado seleccionado.");
    const spaceId = selected.id;
    setBusy(true); setError("");
    try {
      let queue = await spaceCaptureDraftStore.load(userId, spaceId, { strict: true });
      assertCaptureVideoSlot(activeCaptureVideoIds(spaceId, queue, remote, preferences.current.trash ?? []));
      const mime = captureVideoMime(null, uri);
      const copied = await copySpaceMedia(userId, uri,
        `captura-guiada-${Date.now()}.${mime === "video/quicktime" ? "mov" : "mp4"}`,
        mime, null, { width: 0, height: 0, durationSeconds }, true,
        canRecoverCapturesOnPc1(spaceId)?PC1_REVIEW_ORIGINAL_BYTES:DEFAULT_CAPTURE_ORIGINAL_BYTES);
      let savedItem = copied;
      let next = [...queue, copied];
      try { await spaceCaptureDraftStore.save(userId, spaceId, next); }
      catch (cause) { await deleteSpaceMedia(userId, copied).catch(() => {}); throw cause; }
      if (isActive(userId, spaceId)) setPending(next);
      const localUri = spaceMediaUri(userId, copied);
      const reviewKey = `${userId}:${spaceId}:${copied.id}`;
      try {
        if (!localUri) throw Error("No se pudo abrir la copia privada del vídeo.");
        const inspection = await inspectVideoFrames(localUri, durationSeconds,
          { poses: guide?.poses, onProgress: guide?.onProgress });
        guide?.onReview(inspection);
        savedItem = { ...copied,
          ...(inspection.width && inspection.height ? { width: inspection.width, height: inspection.height } : {}),
          ...(inspection.durationSeconds > 0 ? { durationSeconds: Math.round(inspection.durationSeconds) } : {}) };
        next = next.map(item => item.id === copied.id ? savedItem : item);
        await spaceCaptureDraftStore.save(userId, spaceId, next);
        setVideoInspections(current => ({ ...current, [reviewKey]: inspection }));
        const orientation = inspection.horizontal === null ? "orientación sin comprobar"
          : inspection.horizontal ? "horizontal" : "vertical";
        setCaptureReviewNotice(`Vídeo revisado · ${Math.round(inspection.durationSeconds)} s · ${orientation}. ${describeVideoReview(inspection)}`);
      } catch {
        setCaptureReviewNotice("Vídeo guardado · la revisión visual se realizará antes de reconstruir.");
      }
      queue = next;
      if (isActive(userId, spaceId)) setPending(queue);
      try { await upload(savedItem, spaceId, queue); }
      catch (cause) {
        if (isActive(userId, spaceId)) setError(`El vídeo se conservó en este dispositivo. Reintenta la carga: ${errorText(cause)}`);
        throw Error("El vídeo se conservó en este dispositivo, pero sigue pendiente de subir. Reintenta la carga desde la lista.");
      }
      if (!guide) setGuidedCapture(false);
      setCaptureSaved(true);
    } finally { setBusy(false); }
  };

  const pick = async (camera: boolean) => {
    if (!selected || busy || loading) return;
    if (Platform.OS === "web") { setError("La cámara y galería de esta captura se prueban en Expo Go móvil."); return; }
    setBusy(true); setError("");
    try {
      const permission = camera ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) throw Error("GO necesita el permiso de cámara o galería para elegir el vídeo.");
      const compression = Platform.OS === "ios"
        ? { videoExportPreset: ImagePicker.VideoExportPreset.Passthrough,
          preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current } : {};
      const result = camera ? await ImagePicker.launchCameraAsync({ mediaTypes: ["videos"],
        videoMaxDuration: 180, videoQuality: ImagePicker.UIImagePickerControllerQualityType.High,
        ...compression })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["videos"],
          allowsMultipleSelection: true, ...compression });
      if (result.canceled) return;
      const spaceId = selected.id;
      let queue = await spaceCaptureDraftStore.load(userId, spaceId, { strict: true });
      const captureIds = activeCaptureVideoIds(spaceId, queue, remote, preferences.current.trash ?? []);
      for (const asset of result.assets) {
        assertCaptureVideoSlot(captureIds);
        const mime = captureVideoMime(asset.mimeType, asset.fileName);
        const copied = await copySpaceMedia(userId, asset.uri, asset.fileName ?? `captura-${Date.now()}`,
          mime, null, { width: asset.width, height: asset.height,
            durationSeconds: asset.duration ? Math.ceil(asset.duration / 1000) : undefined }, true,
            canRecoverCapturesOnPc1(spaceId)?PC1_REVIEW_ORIGINAL_BYTES:DEFAULT_CAPTURE_ORIGINAL_BYTES);
        const next = [...queue, copied];
        try { await spaceCaptureDraftStore.save(userId, spaceId, next); }
        catch (cause) { await deleteSpaceMedia(userId, copied).catch(() => {}); throw cause; }
        queue = next;
        captureIds.add(copied.id);
        if (isActive(userId, spaceId)) setPending(queue);
        try { queue = await upload(copied, spaceId, queue); }
        catch (cause) {
          if (isActive(userId, spaceId))
            setError(`El vídeo se conservó en este dispositivo. Reintenta la carga: ${errorText(cause)}`);
        }
      }
      if (result.assets.length && camera) setCaptureSaved(true);
    } catch (cause) { if (selected && isActive(userId, selected.id)) setError(errorText(cause)); }
    finally { setBusy(false); }
  };

  const retry = async () => {
    if (!selected || busy) return;
    setBusy(true); setError("");
    try {
      let queue = await spaceCaptureDraftStore.load(userId, selected.id);
      for (const item of [...queue]) if (!isSpaceTrashed(preferences.current.trash ?? [], 'video', selected.id, item.id))
        queue = await upload(item, selected.id, queue);
    } catch (cause) { setError(`La carga sigue pendiente: ${errorText(cause)}`); }
    finally { setBusy(false); }
  };

  const recoverOriginals = async () => {
    if (!selected || busy || recoveryInFlight.current) return;
    recoveryInFlight.current = true;
    const spaceId = selected.id;
    setBusy(true); setError(''); setRecoveryProgress('Conservando vídeos en PC1…');
    try {
      const queue = await spaceCaptureDraftStore.load(userId, spaceId);
      const result = await recoverCapturesOnPc1(userId, spaceId, [...queue, ...remote],
        (done, total) => { if (isActive(userId, spaceId)) setRecoveryProgress(`Conservando vídeos · ${done}/${total}`); });
      if (isActive(userId, spaceId)) {
        setRecoveryProgress(`${result.saved} vídeos conservados en PC1${result.missing ? ` · ${result.missing} archivos no disponibles en este dispositivo` : ''}`);
        if (result.failed) setError(`${result.failed} copias siguen pendientes. Los vídeos y su cola se conservan; puedes reintentar.`);
      }
    } catch (cause) { if (isActive(userId, spaceId)) { setError(errorText(cause)); setRecoveryProgress(null); } }
    finally { recoveryInFlight.current = false; setBusy(false); }
  };

  // The authorised one-off recovery is complete. Further copies are explicit:
  // revisiting the library must not resend a gigabyte of unchanged originals.

  const share = async (item: SpaceAttachment) => {
    if (!selected || busy) return;
    setBusy(true); setError("");
    try {
      if (!await spaceMediaExists(userId, item)) await cacheHostedMedia(userId, selected.id, item);
      const uri = spaceMediaUri(userId, item);
      if (!uri || !await Sharing.isAvailableAsync()) throw Error("No hay un visor de vídeo disponible.");
      await Sharing.shareAsync(uri, { mimeType: item.mimeType, dialogTitle: item.name });
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  };

  const open = async (item: SpaceAttachment) => {
    if (item.kind !== 'video') return share(item);
    if (!selected || busy) return;
    const spaceId = selected.id; setBusy(true); setError('');
    try {
      const uri = await spaceMediaExists(userId, item) ? spaceMediaUri(userId, item)
        : await cacheHostedMedia(userId, spaceId, item);
      if (!uri) throw Error('No se pudo abrir el vídeo. El original se conserva.');
      if (isActive(userId, spaceId)) { setPlayerSource({ uri, name: item.name, assetId:item.id }); setCapturePage('player'); }
    } catch (cause) { if (isActive(userId, spaceId)) setError(errorText(cause)); }
    finally { setBusy(false); }
  };

  const inspectRemoval = async (target: RemovalTarget) => {
    const catalogue = await loadPrivateCaptureSpaces(userId);
    if (!catalogue.some(space => space.id === target.spaceId)) throw Error('No se pudo verificar el acceso al espacio.');
    if (target.kind === 'video') {
      const [captures, queued] = await Promise.all([
        loadHostedCaptureMedia(userId, target.spaceId),
        spaceCaptureDraftStore.load(userId, target.spaceId, { strict: true }),
      ]);
      return videoPresentationBlockers(target, captures, queued);
    }
    if (target.kind === 'model') {
      const models = await loadLocalReconstructions(userId);
      if (models.some(model => model.id === target.id && model.spaceId === target.spaceId)) return [];
      const versions = await loadSpaceReconstructionJobs(userId, target.spaceId);
      if (!versions.some(job => job.id === target.id && job.space_id === target.spaceId && job.state === 'review' && job.result_media_id))
        throw Error('No se pudo verificar esta versión. Los datos se conservan.');
      // Only a presentation tombstone is written. Linked incidents and source files stay intact.
      return [];
    }
    const pendingReferences = createSpaceReferenceStore({
      getItem: key => AsyncStorage.getItem(`go_spaces_reference_pending:${target.spaceId}:${key}`),
      setItem: (key, value) => AsyncStorage.setItem(`go_spaces_reference_pending:${target.spaceId}:${key}`, value),
    });
    const [captures, queued, relatedJobs, models, incidents, references, calendar, drafts] = await Promise.all([
      loadHostedCaptureMedia(userId, target.spaceId), spaceCaptureDraftStore.load(userId, target.spaceId, { strict: true }),
      loadSpaceReconstructionJobs(userId, target.spaceId), loadLocalReconstructions(userId),
      loadModelIncidents(userId, target.spaceId), loadHostedReferences(userId, target.spaceId),
      loadHostedSpaceCalendar(userId, '0001-01-01', '9999-12-31'),
      pendingReferences.load(userId, { strict: true }),
    ]);
    return spaceRemovalBlockers(target, { captures, pending: queued, jobs: relatedJobs, models, incidents, references: [...references, ...drafts], calendar });
  };
  const remove = async (target: RemovalTarget) => {
    if (busy || removalInFlight.current) return;
    removalInFlight.current = true; setBusy(true); setError('');
    const origin = activeScope.current, active = () => account.current === userId && activeScope.current === origin;
    try {
      const result = await requestSpaceRemoval({ active, inspect: () => inspectRemoval(target),
        confirm: () => new Promise<boolean>(resolve => Alert.alert('Eliminar',
          target.kind === 'model'
            ? `¿Retirar «${target.name}» de la lista? Podrás recuperarla. Los archivos y las incidencias se conservan.`
            : target.kind === 'video'
            ? `¿Retirar «${target.name}» de la lista? Podrás recuperarlo. El original y sus vínculos se conservan.`
            : `¿Mover «${target.name}» a la papelera de este dispositivo? Puedes recuperarlo. Los archivos originales se conservan.`, [
            { text: 'Cancelar', style: 'cancel', onPress: () => resolve(false) },
            { text: 'Eliminar', style: 'destructive', onPress: () => resolve(true) },
          ], { cancelable: true, onDismiss: () => resolve(false) })),
        commit: async () => {
          const nextTrash = [...(preferences.current.trash ?? []).filter(row => !(row.kind === target.kind && row.spaceId === target.spaceId && row.id === target.id)),
            { ...target, at: new Date().toISOString() }];
          const removingActive = target.kind === 'space' && target.id === selectedId;
          const models = { ...preferences.current.models };
          const versionId = localModels.find(model => model.id === target.id && model.spaceId === target.spaceId)?.versionId ?? target.id;
          if (target.kind === 'model' && models[target.spaceId] === versionId) delete models[target.spaceId];
          const next = { ...preferences.current, models, trash: nextTrash, ...(removingActive ? { activeSpaceId: null } : {}) };
          await workspaceStore.save(userId, next);
          if (!active()) return;
          preferences.current = next; setTrash(nextTrash);
          if (removingActive) { setSelectedId(null); setHistory(['spaces']); setReview(null); setRemote([]); setPending([]); setJobs([]); }
        } });
      if (active() && result.state === 'blocked') Alert.alert('Elemento vinculado',
        `Se conserva porque tiene ${result.blockers.join(', ')}. No se ha eliminado ningún dato.`);
    } catch { if (active()) setError('No se pudo comprobar o guardar la eliminación. No se ha borrado ningún archivo. Puedes reintentarlo.'); }
    finally { removalInFlight.current = false; if (account.current === userId) setBusy(false); }
  };
  const restore = async (item: SpaceTrashItem) => {
    if (busy || removalInFlight.current) return;
    removalInFlight.current = true; setBusy(true); setError('');
    const origin = activeScope.current;
    try {
      const catalogue = await loadPrivateCaptureSpaces(userId);
      if (!catalogue.some(space => space.id === item.spaceId)) throw Error('Espacio no disponible.');
      if (item.kind === 'model') await inspectRemoval(item);
      if (item.kind === 'video') {
        const [captures, queued] = await Promise.all([
          loadHostedCaptureMedia(userId, item.spaceId),
          spaceCaptureDraftStore.load(userId, item.spaceId, { strict: true }),
        ]);
        videoPresentationBlockers(item, captures, queued);
        assertCaptureVideoSlot(activeCaptureVideoIds(item.spaceId, queued, captures, preferences.current.trash ?? []));
      }
      if (account.current !== userId || origin !== activeScope.current) return;
      const next = { ...preferences.current, trash: (preferences.current.trash ?? []).filter(row => !(row.kind === item.kind && row.spaceId === item.spaceId && row.id === item.id)) };
      await workspaceStore.save(userId, next);
      if (account.current === userId && origin === activeScope.current) { preferences.current = next; setTrash(next.trash); setShowTrash(false); }
    } catch (cause) { if (account.current === userId) setError(`No se pudo recuperar el elemento. La papelera se conserva. ${errorText(cause)}`); }
    finally { removalInFlight.current = false; if (account.current === userId) setBusy(false); }
  };
  const trashForPage = trash.filter(item => capturePage === 'spaces' ? item.kind === 'space'
    : item.spaceId === selectedId && (capturePage === 'visit' ? item.kind === 'model' : item.kind === 'video' || item.kind === 'model'));
  const trashControls = trashForPage.length ? <View style={{ gap: 8 }}>
    <Pressable testID="space-trash-toggle" disabled={busy} onPress={() => setShowTrash(value => !value)} style={styles.retryAction}>
      <Feather name="trash-2" size={19} color="#17365f" /><Text style={styles.retryText}>{showTrash ? 'Volver a la lista' : `Papelera · ${trashForPage.length}`}</Text></Pressable>
    {showTrash && trashForPage.map(item => <View key={item.id} style={styles.file}>
      <Text style={[styles.fileText, { flex: 1 }]}>{item.name}</Text>
      <Pressable testID={`space-restore-${item.id}`} onPress={() => restore(item)} disabled={busy} style={styles.tab}>
        <Text style={styles.tabText}>Recuperar</Text></Pressable>
    </View>)}
  </View> : null;

  const captureStatus = loading ? "Cargando" : localModels.some(model => model.spaceId === selectedId) ? "Modelo disponible"
    : jobs.some(row => row.state === "processing" || row.state === "queued")
    ? "Procesando" : jobs.some(row => row.state === "provider_ready") ? "Preparando espacio"
      : jobs.some(row => row.state === "review" && !!row.result_media_id) ? "Modelo disponible"
        : jobs.some(row => row.state === "failed") ? "Reconstrucción fallida"
          : pending.length ? "Carga pendiente" : remote.length ? "Vídeo guardado" : "Listo para capturar";

  const runCaptureAction = (action: string): void | Promise<unknown> => {
    setError("");
    if (!selected) {
      setCapturePage("spaces");
      setError("Selecciona un espacio para continuar.");
      return;
    }
    if (action === "guided") { setCaptureReviewNotice(""); setGuidedCapture(true); return; }
    if (action === "record") return pick(true);
  };

  const localModelCards = listedModels.filter(model => model.spaceId === selectedId).map(model =>
    <SpaceTrashRow key={model.id} hand={hand} solidDelete name={model.name} disabled={busy}
      testID={`space-model-row-${model.id}`} onRemove={() => remove({ kind: 'model', id: model.id, spaceId: model.spaceId, name: model.name })}>
    <Pressable accessibilityRole="button" disabled={busy} busy={openingJobId === model.id}
      accessibilityLabel={`Visitar ${model.name}`} onPress={() => openLocalModel(model)} style={styles.file}>
      <Feather name="box" size={25} color="#17365f" />
      <View style={{ flex: 1 }}><Text style={styles.fileText}>{(() => {
        const suffix = selected && model.name.toLocaleLowerCase('es').startsWith(selected.name.toLocaleLowerCase('es'))
          ? model.name.slice(selected.name.length).replace(/^[\s·—-]+/, '') : model.name;
        return suffix || `Versión ${localModels.filter(row => row.spaceId === selectedId).findIndex(row => row.id === model.id) + 1}`;
      })()}</Text>
        <Text style={styles.note}>{model.partial ? 'Parcial' : 'Disponible'}
          {preferences.current.models[selectedId ?? ''] === model.versionId ? ' · Elegida' : ''}</Text></View>
    </Pressable></SpaceTrashRow>);
  const visit = async () => {
    const candidates = [
      ...listedModels.filter(model => model.spaceId === selectedId).map(model => ({ versionId: model.versionId, model })),
      ...listedJobs.filter(job => job.state === 'review' && !!job.result_media_id).map(job => ({ versionId: job.id, job })),
    ];
    // Keep every preserved version reachable through the existing version list.
    if (candidates.length > 1 || trash.some(item => item.kind === 'model' && item.spaceId === selectedId)) { setCapturePage('visit'); return; }
    const chosen = preferredSpaceModel(candidates, preferences.current.models[selectedId ?? '']);
    if (chosen && review && modelState !== 'error' && ('model' in chosen
      ? chosen.model.versionId === review.versionId : chosen.job.id === review.jobId)) {
      setCapturePage('viewer'); return;
    }
    if (chosen && 'model' in chosen) return openLocalModel(chosen.model);
    if (chosen && 'job' in chosen) return openModel(chosen.job);
    setCapturePage('visit');
  };
  const loadIncidents = async () => {
    if (!selected) return;
    const spaceId = selected.id; setBusy(true); setError('');
    try { const rows = await loadModelIncidents(userId, spaceId);
      if (isActive(userId, spaceId)) { setModelIncidents(rows); setCapturePage('incidents'); }
    } catch (cause) { if (isActive(userId, spaceId)) setError(errorText(cause)); }
    finally { setBusy(false); }
  };
  const goToIncident = async (row: HostedModelIncident) => {
    row = compatibleModelIncident(row,[...localModels,...jobs.map(job=>({spaceId:job.space_id,versionId:job.id,modelVersion:'kiri-'+job.id}))]);
    if (row.space_id !== selectedId || !validSpatialAnchor(row.record.spatialAnchor)) return;
    if (review?.versionId === row.record.spatialAnchor?.versionId) {
      setFocusRequest({ token: Date.now(), anchor: row.record.spatialAnchor }); setCapturePage('viewer'); return;
    }
    const model = localModels.find(model => model.spaceId === selectedId && model.versionId === row.record.spatialAnchor?.versionId);
    const job = jobs.find(job => `kiri-${job.id}` === row.record.anchor.modelVersion && job.state === 'review');
    if (model) return openLocalModel(model, row.id);
    if (job) return openModel(job, row.id);
    setError('La versión de esta incidencia no está disponible. Su ubicación se conserva.');
  };
  const workspaceAction = (action: string): void | Promise<unknown> => {
    setError('');
    if (action === 'visit') return visit();
    if (action === 'incidents') return loadIncidents();
    const page = { capture: 'home', videos: 'videos', plan: 'plans', photos: 'photos', documents: 'documents', calendar: 'calendar' }[action];
    if (page) setCapturePage(page as WorkspacePage);
  };
  const workspaceActionRef = useRef(workspaceAction); workspaceActionRef.current = workspaceAction;
  useEffect(() => {
    if (capturePage !== 'calendar' || !selectedId || !visible) return;
    let active = true;
    loadModelIncidents(userId, selectedId).then(rows => { if (active) setModelIncidents(rows); })
      .catch(() => { if (active) setError('No se pudieron consultar los avisos. Reabre esta sección para reintentar.'); });
    return () => { active = false; };
  }, [capturePage, selectedId, visible, userId]);
  useEffect(() => {
    if (!selected) return;
    const spaceId = selected.id;
    return registerSpaceNavigation(userId, { spaceId, name: selected.name, open: async action => {
      const allowed = await loadPrivateCaptureSpaces(userId);
      if (!isActive(userId, spaceId) || !allowed.some(space => space.id === spaceId))
        throw Error('No se pudo confirmar el acceso al espacio.');
      await workspaceActionRef.current(action);
    } });
  }, [userId, selected?.id, selected?.name]);
  const incidentDirty = !!point && (editingPoint ? JSON.stringify([pointTitle, pointDescription, pointPriority, pointStatus, pointResponsible, plannedFor, dueOn, pointAttachments])
    !== JSON.stringify([editingPoint.record.title, editingPoint.record.description, editingPoint.record.priority, editingPoint.record.status,
      editingPoint.record.responsibleId ?? null, editingPoint.record.plannedFor ?? '', editingPoint.record.dueOn ?? '', editingPoint.record.attachments ?? []])
    : !!(pointTitle.trim() || pointDescription.trim() || plannedFor || dueOn || pointResponsible || pointAttachments.length || pointPriority !== 'media'));
  const confirmDiscard = async () => !incidentDirty && !name.trim() || await new Promise<boolean>(resolve => Alert.alert(
    'Cambios sin guardar', 'Puedes seguir editando o salir sin guardar estos cambios.', [
      { text: 'Seguir editando', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Salir sin guardar', style: 'destructive', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) }));
  const incidentForm = point && <View pointerEvents={busy ? "none" : "auto"} style={{ gap: 8 }}>
          <Text style={styles.heading}>{editingPoint ? `Incidencia #${editingPoint.record.number}` : "Incidencia en punto seleccionado"}</Text>
          <Text style={styles.note}>Posición visual · precisión métrica sin verificar</Text>
          <Pressable onPress={() => setIncidentMetadataOpen(value => !value)} style={styles.tab}>
            <Text style={styles.tabText}>Ubicación y origen</Text></Pressable>
          {incidentMetadataOpen && point.location.mode === 'mesh3d' && <View>
            <Text style={styles.note}>{selected?.name} · {point.location.surfaceId ?? 'Superficie del modelo'}</Text>
            <Text style={styles.note}>Coordenadas del modelo: {point.location.point.x.toFixed(3)}, {point.location.point.y.toFixed(3)}, {point.location.point.z.toFixed(3)}</Text>
            <Text style={styles.note}>{editingPoint?.record.createdAt ? new Date(editingPoint.record.createdAt).toLocaleDateString('es-ES') : 'Nueva incidencia'}</Text>
          </View>}
          {editingPoint && <Text style={styles.note}>{localModels.find(model => model.versionId === point.versionId)?.name ?? 'Reconstrucción del espacio'}
            {(() => { const job = jobs.find(job => `kiri-${job.id}` === editingPoint.record.anchor.modelVersion);
              const video = job && [...remote, ...pending].find(video => video.id === job.source_media_id);
              return video ? ` · ${video.name}` : ''; })()}</Text>}
          <TextInput editable={!busy} value={pointTitle} onChangeText={setPointTitle} maxLength={200}
            accessibilityLabel="Título de la incidencia" placeholder="Título" placeholderTextColor="#9CACBF" style={styles.input} />
          <TextInput editable={!busy} value={pointDescription} onChangeText={setPointDescription} maxLength={3000}
            accessibilityLabel="Descripción de la incidencia" placeholder="Descripción" placeholderTextColor="#9CACBF"
            multiline style={[styles.input, { minHeight: 70, textAlignVertical: "top" }]} />
          <View style={styles.row}>{(["baja", "media", "alta"] as const).map(priority =>
            <Pressable key={priority} accessibilityRole="button" accessibilityState={{ selected: pointPriority === priority }}
              onPress={() => setPointPriority(priority)} style={[styles.tab, pointPriority === priority && styles.selectedTab]}>
              <Text style={styles.tabText}>{priority}</Text></Pressable>)}</View>
          <View style={styles.row}><SpaceChoicePicker compact label="Responsable" value={pointResponsible ?? ""} searchable
            options={[{ value: "", label: "Sin asignar" }, { value: userId, label: "Mi cuenta" }]}
            onChange={value => setPointResponsible(value || null)} />
          {editingPoint && <SpaceChoicePicker compact label="Estado" value={pointStatus}
            options={INCIDENT_STATUSES.map(value => ({ value, label: STATUS_LABELS[value] }))}
            onChange={value => {
              if (['asignada','en_proceso'].includes(value) && !['asignada','en_proceso'].includes(pointStatus)) { Alert.alert('Iniciar gestión','Registra una actuación desde Ejecutar GO. Consultar o editar no cambia el estado.'); return; }
              if (value !== 'resuelta' || pointStatus === 'resuelta') setPointStatus(value as ModelIncidentRecord['status']);
              else Alert.alert('Confirmar resolución', '¿Has comprobado que la incidencia está solucionada?', [
                { text: 'Cancelar', style: 'cancel' }, { text: 'Confirmar', onPress: () => setPointStatus('resuelta') }]);
            }} />}</View>
          <View style={styles.row}>
            <Pressable disabled={busy} onPress={() => attachPointPhoto(true)} style={styles.button}>
              <Text style={styles.buttonText}>Tomar foto</Text></Pressable>
            <Pressable disabled={busy} onPress={() => attachPointPhoto(false)} style={styles.button}>
              <Text style={styles.buttonText}>Adjuntar foto</Text></Pressable>
          </View>
          {pointAttachments.map(item => <View key={item.id} style={styles.row}>
            {(photoPreviews[item.id] || spaceMediaUri(userId, item)) && <Image source={{ uri: photoPreviews[item.id] || spaceMediaUri(userId, item)! }}
              accessibilityLabel={item.name} style={{ width: 72, height: 72, borderRadius: 9 }} />}
            <Pressable disabled={busy} onPress={() => open(item)} style={styles.tab}>
              <Text style={styles.tabText}>{item.name}</Text></Pressable>
            <Pressable disabled={busy} accessibilityLabel={`Quitar ${item.name} del borrador`}
              onPress={() => setPointAttachments(current => current.filter(row => row.id !== item.id))} style={styles.tab}>
              <Feather name="x" size={18} color="#17365f" /></Pressable>
          </View>)}
          <View style={styles.row}><SpaceDateControl compact label="Actuación prevista" value={plannedFor} onChange={setPlannedFor}
            open={datePicker === "planned"} onToggle={() => setDatePicker(datePicker === "planned" ? null : "planned")}
            onClose={() => setDatePicker(null)} optional />
          <SpaceDateControl compact label="Límite de resolución" value={dueOn} onChange={setDueOn}
            open={datePicker === "due"} onToggle={() => setDatePicker(datePicker === "due" ? null : "due")}
            onClose={() => setDatePicker(null)} optional /></View>
          <View style={styles.row}><Pressable accessibilityRole="button" disabled={busy} onPress={cancelPoint} style={styles.button}>
            <Text style={styles.buttonText}>Cancelar punto</Text></Pressable>
            <Pressable testID="space-save-point" accessibilityRole="button" disabled={busy || !pointTitle.trim()} onPress={() => savePoint()}
              style={styles.button}><Text style={styles.buttonText}>Guardar incidencia</Text></Pressable></View>
        </View>;
  const viewer = selected && review ? <View testID="space-clean-viewer" style={{ flex: 1 }}
    onLayout={event => { const height = Math.round(event.nativeEvent.layout.height); if (height > 0) setViewportHeight(height); }}>
    <View style={{ height: viewportHeight, overflow: 'hidden', borderRadius: immersive ? 0 : 12, backgroundColor: '#132139' }}>
      {visualMode === 'mesh' ? <SpaceModelReview sourceUrl={review.modelUrl} spaceId={selected.id} versionId={review.versionId} initialCamera={review.initialCamera}
        clearSelectionToken={pointClearToken} focusRequest={focusRequest}
        savedIncidents={compatibleRows.filter(row => row.space_id === selected.id && row.record?.spatialAnchor?.versionId === review.versionId && validSpatialAnchor(row.record.spatialAnchor))
          .map(row => ({ id: row.id, status: row.record.status, anchor: row.record.spatialAnchor }))}
        dom={{ useExpoDOMWebView: false, scrollEnabled: false, bounces: false, onMessage: onModelMessage,
          style: { width: '100%', height: viewportHeight }, containerStyle: { width: '100%', height: viewportHeight } }} />
        : <SpaceSplatReview sourceUrl={review.splatUrl!} dom={{ useExpoDOMWebView: false, scrollEnabled: false, bounces: false,
          onMessage: onSplatMessage, style: { width: '100%', height: viewportHeight }, containerStyle: { width: '100%', height: viewportHeight } }} />}
      <View style={{ position: 'absolute', top: 8, left: 8, flexDirection: 'row', gap: 8 }}>
        <Pressable accessibilityLabel="Ayuda del visor" onPress={() => Alert.alert('Visitar espacio',
          'Arrastra para mirar y usa dos dedos para acercarte. Mantén un punto pulsado para registrar una incidencia. La precisión métrica no está verificada.')}
          style={styles.sceneTool}><Feather name="help-circle" size={22} color="#fff" /></Pressable>
        <Pressable accessibilityLabel={immersive ? 'Salir de pantalla completa' : 'Pantalla completa'} onPress={() => setImmersive(value => !value)}
          style={styles.sceneTool}><Feather name={immersive ? 'minimize' : 'maximize'} size={22} color="#fff" /></Pressable>
      </View>
      {!review.localAssetId && <Pressable accessibilityLabel={visualMode === 'mesh' ? 'Cambiar a vista fotográfica' : 'Cambiar a superficies seleccionables'}
        disabled={splatState === 'checking' || splatState === 'preparing'} busy={splatState === 'checking' || splatState === 'preparing'}
        onPress={() => { if (visualMode === 'mesh') return openSplat(); setVisualMode('mesh'); setModelState('loading'); }}
        style={[styles.viewSwitch, { top: 60 }]}><Text style={styles.buttonText}>{visualMode === 'splat' ? 'Superficies' : 'Vista fotográfica'}</Text></Pressable>}
      {visualMode === 'splat' && <View pointerEvents="none" style={styles.visualOnlyNote}><Text style={{ color: '#fff', fontSize: 12 }}>
        Para señalar un punto, abre Superficies.</Text></View>}
      {modelState === 'loading' && <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <SpaceLoadingState active={visible} progressLabel={slowModel ? 'El espacio sigue cargando…' : modelLoadingLabel} />
      </View>}
      {modelState === 'error' && <View style={styles.modelError}><Text accessibilityRole="alert" style={styles.modelErrorText}>No se pudo abrir el espacio.</Text>
        <Pressable disabled={busy} onPress={() => { const model = localModels.find(model => model.id === review.localAssetId);
          if (model) return openLocalModel(model); const job = jobs.find(row => row.id === review.jobId); if (job) return openModel(job); }}
          style={styles.button}><Text style={styles.buttonText}>Reintentar</Text></Pressable></View>}
    </View>
  </View> : null;
  const back = async () => {
    if (busy) return;
    if (nestedBack.current) { nestedBack.current(); return; }
    if (point) { if (await confirmDiscard()) cancelPoint(); return; }
    if (immersive) { setImmersive(false); return; }
    if (capturePage === 'create' && name.trim()) { if (!await confirmDiscard()) return; setName(''); }
    if (history.length > 1) { setHistory(current => backWorkspacePage(current)); return; }
    onClose();
  };
  const exit = async () => { if (!busy && await confirmDiscard()) onExit(); };
  useEffect(() => {
    if (!visible || Platform.OS !== 'android') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { void back(); return true; });
    return () => subscription.remove();
  }, [visible, back]);
  const updateSolutionStatus=async(solutionRow:HostedModelIncident,status:'en_proceso'|'resuelta'|'reabierta')=>{
        if(!selected)return false;
        const spaceId = selected.id;
        if (!isActive(userId, spaceId)) return false;
        if (solutionRow.record.status === status) return true;
        const key = solutionRow.id+':'+solutionRow.revision+':'+status;
        let command = solutionCommands.current.get(key);
        if (!command) { const now = new Date().toISOString(); command = { requestId: newId(),
          record: { ...solutionRow.record, status, updatedAt: now, resolvedAt: status === 'resuelta' ? now : null } };
          solutionCommands.current.set(key, command); }
        const saved = await saveModelIncident(userId, spaceId, command.record, command.requestId, solutionRow.revision);
        if (!isActive(userId, spaceId)) return false;
        setModelIncidents(current => [saved, ...current.filter(row => row.id !== saved.id)]);
        return true;

  };
  useSpaceGoActivity(visible?userId:null,selected?.id??null,compatibleRows.filter(row=>row.space_id===selected?.id).map(row=>({id:row.id,status:row.record.status,versionId:row.record.spatialAnchor?.versionId??row.record.anchor?.modelVersion??'legacy',updatedAt:row.record.updatedAt})),
    async id=>{const row=compatibleRows.find(row=>row.id===id);return row?updateSolutionStatus(row,'en_proceso'):false;},()=>setError('El GO está registrado. No se pudo actualizar la incidencia.'));
  if (visible && initializedAccount.current !== userId && !error) return <View style={StyleSheet.absoluteFill}>
    <SpaceLoadingState />
    <SpaceFloatingNavigation screenKey="opening" backLabel="Volver a GO" onBack={onExit} onExit={onExit} />
  </View>;
  // One module surface. Route changes hide it without tearing down the selected
  // space, form or native viewer, unlike the former independent capture Modal.
  const solutionRow = compatibleRows.find(row => row.id === solutionIncidentId && row.space_id === selected?.id);
  return <View style={[StyleSheet.absoluteFill, { display: visible ? 'flex' : 'none', backgroundColor: '#fff' }]}>
    {visible && solutionRow && selected && <IncidentSolutionsPanel key={userId+':'+selected.id+':'+solutionRow.id}
      scope={{ userId, organizationId: null, spaceId: selected.id, incidentId: solutionRow.id, versionId: solutionRow.record.spatialAnchor?.versionId ?? solutionRow.record.anchor?.modelVersion ?? 'legacy' }}
      incident={solutionRow.record} onExecuteGo={token=>{setSolutionIncidentId(null);router.push({pathname:'/',params:{goModuleRequest:token}});}}
      onGoToPoint={()=>{setSolutionIncidentId(null);void goToIncident(solutionRow);}} onEditIncident={()=>{setSolutionIncidentId(null);void editModelIncident(solutionRow);}}
      onClose={() => setSolutionIncidentId(null)} onExit={() => { setSolutionIncidentId(null); onExit(); }}
      onGoAi={() => { setSolutionIncidentId(null); onGoAi(); }}
      onStatus={status=>updateSolutionStatus(solutionRow,status)} />}
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={[styles.screen, { paddingTop: insets.top + (immersive ? 0 : 12),
        paddingBottom: insets.bottom + (immersive ? 0 : 12), paddingHorizontal: immersive || capturePage === 'workspace' || capturePage === 'home' ? 0 : 16,
        gap: immersive ? 0 : 10 }]}>
      {!immersive && <View style={[styles.captureHeader, (capturePage === 'workspace' || capturePage === 'home') && { marginHorizontal: 16 }]}>
        <View style={styles.headerClearance}><Text accessibilityRole="header" style={[styles.title, styles.headerTitle]}>GO Espacios</Text></View>
        <Pressable testID="space-change-active" disabled={busy || loading || !!point}
          accessibilityLabel="Cambiar espacio" onPress={() => setCapturePage('spaces')} style={styles.spaceStatus}>
          <Feather name={selected ? "home" : "map-pin"} size={16} color="#17365f" />
          <Text numberOfLines={1} style={styles.spaceStatusName}>{selected?.name ?? "Selecciona un espacio"}</Text>
          <View style={[styles.statusDot, captureStatus.startsWith("Reconstrucción fallida") && styles.statusDotError,
            captureStatus === "Modelo disponible" && styles.statusDotReady]} />
          <Text numberOfLines={1} style={styles.spaceStatusLabel}>{captureStatus}</Text>
          <Feather name="chevron-down" size={17} color="#17365f" />
        </Pressable>
      </View>}
      {!!error && !immersive && <View accessibilityRole="alert" style={styles.errorBanner}>
        <Feather name="alert-circle" size={17} color="#a32932" />
        <Text style={styles.errorBannerText}>{error}</Text>
      </View>}
      {!!error && !selected && !loading && <Pressable onPress={() => {
        initializedAccount.current = ''; setReloadToken(value => value + 1);
      }} style={styles.retryAction}><Text style={styles.retryText}>Reintentar apertura</Text></Pressable>}
      {loading && !selected && <ActivityIndicator accessibilityLabel="Abriendo espacios" color="#087deb" />}
      {!!review && <View style={{ flex: 1, display: capturePage === 'viewer' ? 'flex' : 'none' }}>{viewer}</View>}
      {selected && filePage && <View style={{ flex: 1, display: capturePage === filePage ? 'flex' : 'none' }}>
        <SpaceFilesPanel key={`${userId}:${selected.id}:${filePage}`} userId={userId} spaceId={selected.id}
          usage={filePage === 'plans' ? 'plan' : filePage === 'photos' ? 'photo' : 'document'}
          incidents={spaceIncidents.map(row => ({id:row.id,status:row.record.status,anchor:row.record.spatialAnchor}))} onIncident={setSolutionIncidentId} onLayer={onFileLayer} onDemo={mode => onExternal?.(mode === '2d' ? 'illustration2d' : 'illustration3d')} onOpen={async item => {
            const spaceId = selected.id;
            const uri = await cacheHostedMedia(userId, spaceId, item.attachment);
            if (isActive(userId, spaceId)) { setFileSource({ uri, item: item.attachment }); setCapturePage('file'); }
          }} />
      </View>}
      {capturePage === 'workspace' && selected ? <View style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1 }} showsVerticalScrollIndicator={false}>
          <SpaceOrbitWheel actions={SPACE_ORBIT_ACTIONS} variant="landing" onAction={workspaceAction}
            onGoAi={onGoAi} busy={busy || loading || jobsLoading} testPrefix="space-active-orbit"
            badgeCounts={{ videos: listedRemote.length + listedPending.length }} />
        </ScrollView>
        <Pressable testID="space-management" onPress={() => setCapturePage('management')}
          style={{ position: 'absolute', bottom: 12, ...(hand === 'left' ? { right: 12 } : { left: 12 }), minHeight: 44, padding: 10, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Feather name="settings" size={18} color="#17365f" /><Text style={styles.tabText}>Gestión</Text>
        </Pressable>
      </View> : capturePage === 'player' && playerSource ? <View style={{ flex: 1, paddingBottom: 150 }}>
        <SpaceVideoPlayer key={playerSource.uri} {...playerSource} spaceId={selectedId ?? ''} incidents={spaceIncidents.map(row=>({id:row.id,status:row.record.status,anchor:row.record.spatialAnchor}))} onIncident={setSolutionIncidentId} />
      </View> : capturePage === 'file' && fileSource ? <SpaceDocumentPreview {...fileSource} name={fileSource.item.name}
        onShare={() => share(fileSource.item)} /> : selected && ['plans', 'photos', 'documents'].includes(capturePage) ? null
      : capturePage === 'incident' && point ? <ScrollView keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end', gap: 10, paddingBottom: 150 }}>{incidentForm}</ScrollView>
      : capturePage === 'calendar' && selected ? <View style={{ flex: 1, gap: 12 }}>
        <Text style={styles.heading}>Calendario</Text>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end', gap: 12, paddingBottom: 8 }}>
        {projectModelIncidentCalendar(modelIncidents.filter(row => row.space_id === selected.id), '0001-01-01', '9999-12-31')
          .sort((a, b) => a.dateISO.localeCompare(b.dateISO)).map(event => <Pressable key={event.id}
            onPress={() => { const row = modelIncidents.find(row => row.id === event.incidentId); if (row) return goToIncident(row); }}
            style={styles.videoCard}><Text style={styles.fileText}>{event.title}</Text>
            <Text style={styles.note}>{event.dateISO.split('-').reverse().join('/')}{event.dateISO < localDay() ? ' · Vencida' : ''}</Text></Pressable>)}
        </ScrollView>
        <View testID="space-calendar-controls" style={[styles.lowerControls, sideControls, { alignItems: hand === 'left' ? 'flex-start' : 'flex-end' }]}>
          <Pressable testID="space-open-calendar" onPress={() => onExternal?.('calendar', selected.id)} style={[styles.primaryAction, styles.compactAction, styles.calendarAction]}>
            <View style={styles.calendarIcon}><Feather name="calendar" size={24} color="#fff" /></View>
            <Text style={[styles.primaryActionText, { flexShrink: 1 }]}>Abrir calendario GO</Text></Pressable>
        </View>
      </View> : capturePage === 'management' ? <View style={{ flex: 1, gap: 12 }}>
        <Text style={styles.heading}>Gestión</Text>
        <View testID="space-management-controls" style={[styles.lowerControls, sideControls, { marginTop: 'auto' }]}>
          <Pressable testID="space-open-commercial" onPress={() => onExternal?.('commercial')} style={[styles.spaceChoice, styles.compactAction]}>
            <Text style={{ color: '#17365f', fontSize: 15, fontWeight: '700' }}>Tarifas y contratación</Text></Pressable>
        </View>
      </View> : capturePage === 'incidents' && selected ? <View style={{ flex: 1, gap: 8 }}>
        <SpaceSolutionsHeading compact gearClearance={false}/>
        <SpaceIncidentStages statuses={spaceIncidents.map(row => row.record.status)} value={stageFilter}
          onChange={value => { setIncidentStatus('all'); setStageFilter(value); }}/><ScrollView testID="space-incidents-list" ref={pageScroll}
        onScroll={event => { scrollOffsets.current.incidents = event.nativeEvent.contentOffset.y; }} scrollEventThrottle={100}
        onContentSizeChange={() => pageScroll.current?.scrollTo({ y: scrollOffsets.current.incidents ?? 0, animated: false })}
        style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end', gap: 10 }} keyboardShouldPersistTaps="handled">
        {!visibleIncidents.length && <Text style={styles.note}>No hay incidencias para este filtro.</Text>}
        {visibleIncidents.map(row => <View key={row.id} testID={`space-incident-card-${row.id}`} style={[styles.videoCard,
            { borderLeftWidth: 5, borderLeftColor: incidentPresentation(row.record.status).color }]}>
            <Pressable testID={'space-solutions-'+row.id} onPress={()=>setSolutionIncidentId(row.id)} style={{minHeight:70,justifyContent:'center',gap:5}}>
              <Text style={styles.fileText}>#{row.record.number} · {row.record.title}</Text>
              <Text style={styles.note}>{incidentPresentation(row.record.status).label} · {row.record.responsibleId?'Mi cuenta':'Sin responsable'}</Text>
              <Text style={styles.note}>{row.record.plannedFor?'Actuación '+row.record.plannedFor.split('-').reverse().join('/'):'Concretar próxima actuación'}</Text>
            </Pressable>
          </View>)}
      </ScrollView>
      <ScrollView testID="space-incidents-controls" style={{ flexGrow: 0, flexShrink: 1, maxHeight: windowHeight * 0.45 }}
        contentContainerStyle={[styles.lowerControls, sideControls]} keyboardShouldPersistTaps="handled">
        <TextInput value={incidentSearch} onChangeText={setIncidentSearch} accessibilityLabel="Buscar incidencias del espacio"
          placeholder="Buscar incidencia" placeholderTextColor="#6b8095" style={[styles.input, { width: '100%', minHeight: 52, maxWidth: 360 }]} />
        <View style={[styles.row, { alignSelf: 'stretch', alignItems: 'flex-start' }]}><SpaceChoicePicker compact fitContent label="Estado" value={incidentStatus} onChange={value => { setStageFilter(null); setIncidentStatus(value); }}
          options={[{ value: 'all', label: 'Todos' }, ...INCIDENT_STATUSES.map(value => ({ value, label: STATUS_LABELS[value] }))]} />
        <SpaceChoicePicker compact fitContent label="Orden" value={incidentOrder} onChange={setIncidentOrder}
          options={[{ value: 'recent', label: 'Más recientes' }, { value: 'date', label: 'Próxima actuación' }, { value: 'priority', label: 'Prioridad' }]} /></View>
        <Pressable testID="space-incident-templates" onPress={() => onExternal?.('templates')} style={[styles.retryAction, styles.compactAction, { alignSelf: 'stretch', justifyContent: 'center', minHeight: 46,
          borderWidth: 1, borderColor: '#cfdeeb', backgroundColor: '#fff', borderRadius: 11 }]}>
          <Text style={[styles.tabText, { flexShrink: 1 }]}>Plantillas sectoriales</Text></Pressable>
      </ScrollView></View> : capturePage === 'viewer' ? null : capturePage === "home" ? <ScrollView
        style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, justifyContent: "flex-end",
          paddingBottom: 12 }}
        showsVerticalScrollIndicator={false}>
        {captureSaved && <View style={{ alignItems: 'center', gap: 8 }}><Text accessibilityLiveRegion="polite" style={styles.note}>Vídeo guardado</Text>
          <Pressable onPress={() => { setCaptureSaved(false); setHistory(['workspace']); }} style={styles.button}><Text style={styles.buttonText}>Finalizar captura</Text></Pressable></View>}
        <SpaceOrbitWheel actions={SPACE_CAPTURE_ORBIT_ACTIONS} variant="capture"
          onAction={runCaptureAction} onGoAi={onGoAi} busy={busy || loading}
          testPrefix="space-capture-orbit" />
      </ScrollView> : capturePage === "spaces" ? <View style={styles.actionPage}>
        <View style={styles.actionPageHeading}>
          <Text style={styles.heading}>Mis espacios</Text>
        </View>
        {loading && <ActivityIndicator color="#087def" accessibilityLabel="Cargando espacios" />}
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end', gap: 9, paddingBottom: 12 }}>
          {trashControls}
          {!showTrash && listedSpaces.map(space => <SpaceTrashRow key={space.id} hand={hand} name={space.name} disabled={busy || loading}
            testID={`space-row-${space.id}`} onRemove={() => remove({ kind: 'space', id: space.id, spaceId: space.id, name: space.name })}>
            <Pressable testID={`space-choice-${space.id}`} accessibilityRole="button"
            accessibilityState={{ selected: space.id === selectedId }} disabled={busy || loading}
            onPress={() => selectSpace(space.id)}
            style={[styles.spaceChoice, space.id === selectedId && styles.selectedSpaceChoice]}>
            <View style={styles.spaceChoiceIcon}><Feather name="home" size={20} color="#17365f" /></View>
            <Text numberOfLines={1} style={styles.spaceChoiceName}>{space.name}</Text>
            {space.id === selectedId && <Feather name="check-circle" size={20} color="#087deb" />}
          </Pressable></SpaceTrashRow>)}
          {!loading && !listedSpaces.length && <Text style={styles.emptyState}>Aún no hay espacios guardados.</Text>}
        </ScrollView>
          {!loading && <View style={actionDock}><Pressable accessibilityRole="button" onPress={() => setCapturePage("create")}
            style={styles.primaryAction}><Feather name="plus" size={18} color="#fff" />
            <Text style={styles.primaryActionText}>Crear espacio</Text></Pressable></View>}
      </View> : capturePage === "create" ? <View style={styles.actionPage}>
        <View style={styles.actionPageHeading}>
          <Text style={styles.heading}>Crear espacio</Text>
        </View>
        <View style={{ marginTop: 'auto', gap: 12 }}><TextInput value={name} onChangeText={setName} maxLength={160}
          accessibilityLabel="Nombre del espacio" placeholder="Nombre del espacio" placeholderTextColor="#9CACBF"
          style={styles.input} returnKeyType="done" />
        <View style={actionDock}><Pressable accessibilityRole="button" disabled={busy || !name.trim()} busy={busy}
          onPress={() => create()} style={styles.primaryAction}>
          <Feather name="plus" size={18} color="#fff" /><Text style={styles.primaryActionText}>Crear espacio</Text>
        </Pressable></View></View>
      </View> : capturePage === "videos" && selected ? <View style={styles.actionPage}>
        <View style={styles.actionPageHeading}>
          <Text style={styles.heading}>Vídeos</Text>
        </View>
        <ScrollView ref={pageScroll} style={{ flex: 1 }}
          onScroll={event => { scrollOffsets.current.videos = event.nativeEvent.contentOffset.y; }} scrollEventThrottle={100}
          onContentSizeChange={() => pageScroll.current?.scrollTo({ y: scrollOffsets.current.videos ?? 0, animated: false })}
          contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end', gap: 8, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
        {trashControls}
        {!showTrash && <>
        {!!captureReviewNotice && <Text style={styles.note}>{captureReviewNotice}</Text>}
        {loading && <ActivityIndicator color="#087def" accessibilityLabel="Actualizando vídeos" />}
        {(canRecoverCapturesOnPc1(selected.id) || listedPending.length > 0) && <Pressable onPress={() => setTechnicalOpen(value => !value)}
          style={styles.retryAction}><Feather name="more-horizontal" size={18} color="#17365f" />
          <Text style={styles.retryText}>Cargas pendientes y originales{listedPending.length ? ` · ${listedPending.length}` : ''}</Text></Pressable>}
        {technicalOpen && canRecoverCapturesOnPc1(selected.id) && <Pressable accessibilityRole="button" disabled={busy} busy={busy}
          onPress={recoverOriginals} style={styles.retryAction}>
          <Feather name="download-cloud" size={16} color="#17365f" />
          <Text style={styles.retryText}>{recoveryProgress || 'Conservar originales en PC1'}</Text></Pressable>}
        {technicalOpen && listedPending.length > 0 && <Pressable accessibilityRole="button" disabled={busy} busy={busy}
          onPress={() => retry()} style={styles.retryAction}>
          <Feather name="refresh-cw" size={16} color="#17365f" />
          <Text style={styles.retryText}>Reintentar carga · {listedPending.length}</Text></Pressable>}
          {[...listedRemote.map(item => ({ item, uploaded: true })), ...listedPending.map(item => ({ item, uploaded: false }))]
            .map(({ item, uploaded }) => <SpaceTrashRow key={item.id} hand={hand} name={item.name} disabled={busy}
              testID={`space-video-row-${item.id}`} onRemove={() => remove({ kind: 'video', id: item.id, spaceId: selected.id, name: item.name })}><View style={{ gap: 10 }}>
              <View style={styles.videoIdentity}>
              <View style={styles.captureItemIcon}><Feather name="video" size={19} color="#17365f" /></View>
              <View style={{ flex: 1, minWidth: 0 }}><Text style={styles.fileText}>{item.name}</Text>
                <Text style={styles.note}>{uploaded ? "Vídeo guardado · privado" : "En el dispositivo · carga en GO pendiente"}</Text>
                <Text style={styles.note}>{(item.bytes / 1_000_000).toFixed(1)} MB{item.durationSeconds ? ` · ${Math.round(item.durationSeconds)} s` : ''}</Text>
                {!!videoInspections[`${userId}:${selected.id}:${item.id}`] && <Text style={styles.note}>
                  {(() => { const report = videoInspections[`${userId}:${selected.id}:${item.id}`];
                    const orientation = report.horizontal === null ? "orientación sin comprobar"
                      : report.horizontal ? "horizontal" : "vertical";
                    return `${Math.round(report.durationSeconds)} s · ${orientation} · ${report.acceptedWindows}/${report.reviewedWindows} intervalos comprobados`;
                  })()}
                </Text>}</View></View>
              <View style={styles.videoActions}>
              <Pressable accessibilityRole="button" accessibilityLabel={`Revisar captura ${item.name}`}
                disabled={busy} busy={checkingVideoId === item.id}
                onPress={() => reviewSavedVideo(item, uploaded)} style={[styles.small, styles.videoAction]}>
                <Text style={styles.buttonText}>Revisar</Text></Pressable>
              {uploaded && ["video/mp4", "video/quicktime"].includes(item.mimeType)
                && item.durationSeconds && item.width && item.height
                && !jobs.some(row => row.source_media_id === item.id) &&
                <Pressable accessibilityRole="button" accessibilityLabel={`Procesar ${item.name}`}
                  disabled={busy} busy={checkingVideoId === item.id || processingVideoId === item.id}
                  onPress={() => reconstruct(item)} style={[styles.small, styles.videoAction]}>
                  <Text style={styles.buttonText}>{checkingVideoId === item.id ? "Revisando…"
                    : processingVideoId === item.id ? "Solicitando…" : "Incorporar"}</Text></Pressable>}
              {uploaded && retryAvailable && (() => {
                const prior = jobs.find(row => row.source_media_id === item.id);
                return prior && ["failed", "expired"].includes(prior.state) && !prior.result_media_id
                  ? <Pressable accessibilityRole="button" accessibilityLabel={`Autorizar otro intento para ${item.name}`}
                    disabled={busy} busy={checkingVideoId === item.id || processingVideoId === item.id}
                    onPress={() => reconstruct(item, prior)} style={[styles.small, styles.videoAction]}>
                    <Text style={styles.buttonText}>Otro intento</Text></Pressable> : null;
              })()}
              <Pressable accessibilityRole="button" accessibilityLabel={`Ver ${item.name}`} disabled={busy}
                onPress={() => open(item)} style={[styles.small, styles.videoAction]}><Text style={styles.buttonText}>Ver</Text></Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`Compartir ${item.name}`} disabled={busy}
                onPress={() => share(item)} style={[styles.small, styles.videoAction]}><Text style={styles.buttonText}>Compartir</Text></Pressable>
              </View>
            </View></SpaceTrashRow>)}
          {(!!jobs.length || localModels.some(model => model.spaceId === selectedId)) && <Text style={styles.heading}>Reconstrucciones</Text>}
          {localModelCards}
          {listedJobs.map(job => { const card = <View key={job.id} style={styles.videoCard}>
            <View style={styles.videoIdentity}>
            <View style={[styles.captureItemIcon, (job.state === "failed" || job.state === "expired") && styles.captureItemError]}>
              <Feather name={job.state === "review" ? "check-circle" : job.state === "failed" || job.state === "expired"
                ? "alert-circle" : "loader"} size={19} color={job.state === "failed" || job.state === "expired"
                ? "#a32932" : "#17365f"} /></View>
            <View style={{ flex: 1, minWidth: 100 }}><Text style={[styles.fileText,
              (job.state === "failed" || job.state === "expired") && styles.error]}>{job.state === "review" ? "Modelo disponible"
              : job.state === "provider_ready" ? "Preparando modelo"
                : job.state === "queued" || job.state === "processing" ? "Procesando"
                  : job.state === "submitting" ? "Preparando vídeo"
                    : job.state === "failed" || job.state === "expired" ? "Reconstrucción fallida · vídeo conservado"
                      : "Revisión necesaria"}</Text>
              {job.state === "needs_review" && <Text style={styles.note}>Comprueba el estado antes de reintentar.</Text>}
              <Text style={styles.note}>{[...remote, ...pending].find(item => item.id === job.source_media_id)?.name ?? 'Vídeo de origen conservado'}</Text>
            </View></View>
            <View style={styles.videoActions}>
            {job.state === "provider_ready" && <Pressable accessibilityRole="button" showActivity={false} disabled={busy}
              busy={materializingJobId === job.id} accessibilityState={{ busy: materializingJobId === job.id, disabled: busy }}
              onPress={() => materialize(job)} style={[styles.small, styles.videoAction]}>
              {materializingJobId === job.id && <ActivityIndicator color="#fff" size="small" />}
              <Text style={styles.buttonText}>{materializingJobId === job.id ? "Guardando…" : "Guardar modelo"}</Text></Pressable>}
            {job.state === "review" && <Pressable accessibilityRole="button" showActivity={false} disabled={busy}
              busy={openingJobId === job.id} onPress={() => openModel(job)} style={[styles.small, styles.videoAction]}>
              {openingJobId === job.id && <ActivityIndicator size="small" color="#fff" />}
              <Text style={styles.buttonText}>{openingJobId === job.id ? "Abriendo…" : "Ver modelo"}</Text></Pressable>}
            </View>
          </View>; return job.state === 'review' && job.result_media_id ? <SpaceTrashRow key={job.id} hand={hand} solidDelete
            name="Reconstrucción privada" disabled={busy} testID={`space-model-row-${job.id}`}
            onRemove={() => remove({ kind: 'model', id: job.id, spaceId: job.space_id, name: 'Reconstrucción privada' })}>{card}</SpaceTrashRow> : card; })}
          {!jobsLoading && !listedRemote.length && !listedPending.length && !jobs.length &&
            <Text style={styles.emptyState}>Aún no hay vídeos guardados.</Text>}
        </>}
        </ScrollView>
        <View style={actionDock}><Pressable testID="space-import-video" disabled={busy || loading} onPress={() => pick(false)} style={styles.primaryAction}>
          <Feather name="upload" size={20} color="#fff" /><Text style={styles.primaryActionText}>Importar vídeos</Text></Pressable></View>
      </View> : selected && capturePage === 'visit' ? <ScrollView style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end', gap: 12, paddingBottom: 12, ...actionDock }}>
        {localModelCards}
        {trashControls}
        {jobsLoading && <ActivityIndicator color="#087def" accessibilityLabel="Buscando espacios realistas" />}
        {!jobsLoading && listedJobs.filter(job => job.state === "review" && !!job.result_media_id)
          .map(job => <SpaceTrashRow key={job.id} hand={hand} solidDelete name="Reconstrucción privada" disabled={busy}
            testID={`space-model-row-${job.id}`} onRemove={() => remove({ kind: 'model', id: job.id, spaceId: job.space_id, name: 'Reconstrucción privada' })}>
            <Pressable accessibilityRole="button" disabled={busy}
            onPress={() => openModel(job)} style={styles.file}>
            <View style={{ flex: 1 }}><Text style={styles.fileText}>Ver reconstrucción privada</Text>
              <Text style={styles.note}>{new Date(job.created_at).toLocaleDateString('es-ES')}
                {preferences.current.models[selectedId ?? ''] === job.id ? ' · Elegida' : ''}</Text></View>
          </Pressable></SpaceTrashRow>)}
        {!jobsLoading && !localModelCards.length && !listedJobs.some(job => job.state === "review" && !!job.result_media_id)
          && <Text style={styles.note}>Todavía no hay una visita disponible.</Text>}
      </ScrollView>
        : <View style={styles.actionPage} />}
      <SpaceFloatingNavigation screenKey={capturePage} backLabel="Atrás" onBack={back} onExit={exit} disabled={busy} />
      <GuidedRoomCapture visible={visible && guidedCapture && !!selected}
        maxOriginalBytes={selected && canRecoverCapturesOnPc1(selected.id)?PC1_REVIEW_ORIGINAL_BYTES:DEFAULT_CAPTURE_ORIGINAL_BYTES}
        onClose={() => setGuidedCapture(false)} onVideo={saveGuidedVideo} />
    </KeyboardAvoidingView>
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#f7fbff", paddingHorizontal: 16, gap: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  lowerControls: { gap: 8, paddingTop: 4, paddingBottom: 8, alignItems: 'flex-start' },
  compactAction: { flexGrow: 0, flexShrink: 1, maxWidth: '100%', paddingVertical: 8 },
  calendarAction: { minHeight: 70, paddingVertical: 14, paddingHorizontal: 16, gap: 10, borderRadius: 18,
    borderWidth: 1, borderColor: '#0468c4', shadowColor: '#17365f', shadowOpacity: 0.18,
    shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 3 },
  calendarIcon: { width: 40, height: 40, borderRadius: 12, flexShrink: 0,
    backgroundColor: '#ffffff29', alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, color: "#172d51", fontSize: 23, fontWeight: "800" },
  captureHeader: { gap: 7 },
  headerClearance: { minHeight: 56, paddingHorizontal: 64, justifyContent: 'center' },
  headerTitle: { flex: 0, textAlign: 'center' },
  spaceStatus: { minHeight: 34, borderRadius: 18, backgroundColor: "#eaf4fd", paddingHorizontal: 10,
    flexDirection: "row", alignItems: "center", gap: 7 },
  spaceStatusName: { flex: 1, minWidth: 40, color: "#17365f", fontSize: 13, fontWeight: "800" },
  spaceStatusLabel: { maxWidth: 150, color: "#416b8d", fontSize: 11, fontWeight: "700" },
  statusDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#087deb" },
  statusDotReady: { backgroundColor: "#15945b" },
  statusDotError: { backgroundColor: "#b5333d" },
  errorBanner: { minHeight: 40, borderRadius: 12, borderWidth: 1, borderColor: "#f1c8cc",
    backgroundColor: "#fff4f4", paddingHorizontal: 10, paddingVertical: 8,
    flexDirection: "row", alignItems: "center", gap: 8 },
  errorBannerText: { flex: 1, color: "#a32932", fontSize: 12, lineHeight: 17 },
  actionPage: { flex: 1, gap: 12, paddingTop: 6, paddingBottom: 12 },
  actionPageHeading: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 10 },
  backChip: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#eaf4fd",
    alignItems: "center", justifyContent: "center" },
  subheading: { color: "#416b8d", fontSize: 12, fontWeight: "600" },
  spaceChoice: { minHeight: 60, borderRadius: 16, paddingHorizontal: 10, paddingVertical: 8,
    borderWidth: 1, borderColor: "#dce7f2", backgroundColor: "#fff",
    flexDirection: "row", alignItems: "center", gap: 10 },
  selectedSpaceChoice: { borderColor: "#8dc5ff", backgroundColor: "#f0f8ff" },
  spaceChoiceIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#eaf4fd",
    alignItems: "center", justifyContent: "center" },
  spaceChoiceName: { flex: 1, color: "#17365f", fontSize: 15, fontWeight: "700" },
  emptyState: { paddingVertical: 18, color: "#416b8d", fontSize: 14, textAlign: "center" },
  primaryAction: { minHeight: 48, borderRadius: 14, paddingHorizontal: 16, gap: 8,
    flexDirection: "row", alignItems: "center", justifyContent: "center", backgroundColor: "#087def" },
  primaryActionText: { color: "#fff", fontSize: 15, fontWeight: "800" },
  retryAction: { minHeight: 44, borderRadius: 12, paddingHorizontal: 12, gap: 8,
    flexDirection: "row", alignItems: "center", backgroundColor: "#eaf4fd" },
  retryText: { flex: 1, color: "#17365f", fontSize: 13, fontWeight: "700" },
  videoCard: { gap: 10, padding: 10, borderRadius: 12, backgroundColor: '#fff', borderWidth: 1, borderColor: '#dce7f2' },
  videoIdentity: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  videoActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  videoAction: { flexGrow: 1, flexBasis: '46%', minWidth: 0, paddingVertical: 8 },
  captureItemIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#eaf4fd",
    alignItems: "center", justifyContent: "center" },
  captureItemError: { backgroundColor: "#fff0f1" },
  heading: { color: "#17365f", fontSize: 18, fontWeight: "700" },
  note: { color: "#304c64", fontSize: 13, lineHeight: 19 },
  error: { color: "#a32932", fontSize: 13 },
  input: { minWidth: 150, minHeight: 44, borderRadius: 10, borderColor: "#cfdeeb",
    borderWidth: 1, paddingHorizontal: 12, color: "#29465e", backgroundColor: "#fff" },
  button: { minHeight: 44, borderRadius: 11, paddingHorizontal: 13, justifyContent: "center",
    alignItems: "center", backgroundColor: "#087def" },
  sceneTool: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: 'rgba(8,29,54,.85)' },
  buttonText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700", textAlign: 'center', flexShrink: 1 },
  fileText: { color: "#17365f", fontSize: 13, fontWeight: "700" },
  tabText: { color: "#17365f", fontSize: 13, fontWeight: "700" },
  tab: { minHeight: 42, maxWidth: 180, paddingHorizontal: 13, borderRadius: 12, backgroundColor: "#e5f0fa",
    justifyContent: "center" },
  selectedTab: { backgroundColor: "#cde7fa", borderColor: "#8DC5FF", borderWidth: 1 },
  file: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, borderRadius: 12,
    backgroundColor: "#fff", borderWidth: 1, borderColor: "#dce7f2" },
  small: { minHeight: 44, paddingHorizontal: 12, justifyContent: "center",
    alignItems: "center", gap: 6, backgroundColor: "#087def", borderRadius: 10 },
  immersiveExit: { position: "absolute", left: 12, top: 12, minHeight: 44,
    justifyContent: "center", paddingHorizontal: 12, borderRadius: 10,
    backgroundColor: "rgba(8, 29, 54, 0.86)" },
  viewSwitch: { position: "absolute", left: 12, zIndex: 5, minHeight: 44,
    flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12,
    borderRadius: 10, backgroundColor: "rgba(8, 29, 54, 0.86)" },
  visualOnlyNote: { position: "absolute", left: 12, right: 12, bottom: 60,
    alignItems: "center", padding: 6, borderRadius: 8, backgroundColor: "rgba(8,29,54,.78)" },
  reviewScrollHandle: { minHeight: 44, alignItems: "center", justifyContent: "center",
    borderRadius: 10, backgroundColor: "#e9f4ff" },
  modelError: { position: "absolute", left: 16, right: 16, top: "35%", padding: 14,
    alignItems: "center", gap: 10, borderRadius: 12, backgroundColor: "rgba(8,29,54,.88)" },
  modelErrorText: { color: "#fff", textAlign: "center", fontSize: 14 },
});
