import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { GoPressable as Pressable } from "@/components/ui/GoPressable";
import * as ImagePicker from "expo-image-picker";
import * as Sharing from "expo-sharing";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { cacheHostedMedia, createPrivateCaptureSpace, deleteHostedMedia, loadHostedCaptureMedia,
  loadPrivateCaptureSpaces, uploadHostedMedia, loadSpaceReconstructionJobs,
  refreshSpaceReconstructionJob, saveSpaceReconstructionResult, startSpaceReconstruction,
  openSpaceReconstructionModel, loadModelIncidents, saveModelIncident,
  prepareSpaceSplat, spaceSplatStatus,
  type HostedModelIncident, type ModelIncidentRecord, type PrivateCaptureSpace,
  type SpaceReconstructionJob } from "./goSpaceGateway";
import SpaceModelReview from "./SpaceModelReview.dom";
import SpaceSplatReview from "./SpaceSplatReview.dom";
import { SpaceDateControl } from "./SpaceDateControl";
import { validSpatialAnchor, type SpatialAnchorV2 } from "./spaceAssetContract";
import { copySpaceMedia, deleteSpaceMedia, spaceMediaExists, spaceMediaUri } from "./localMediaStore";
import { spaceCaptureDraftStore } from "./spaceCaptureDraftStore";
import { captureVideoMime, pendingCaptureItems } from "./spaceCaptureQueue";
import type { SpaceAttachment } from "./spatialTypes";
import { SpaceFloatingNavigation } from "./SpaceFloatingNavigation";
import { GuidedRoomCapture } from "./GuidedRoomCapture";

const newId = () => globalThis.crypto?.randomUUID?.() ?? "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
  const n = Math.random() * 16 | 0; return (c === "x" ? n : (n & 3) | 8).toString(16);
});
const errorText = (value: unknown) => value instanceof Error ? value.message : "No se pudo completar la operación.";
const localDay = () => { const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`; };

type Props = { visible: boolean; userId: string; purpose?: "manage" | "visit";
  onClose: () => void; onExit: () => void };

/** Private capture library and consent-gated reconstruction. Publication requires a separate review. */
export function SpaceCapturePanel({ visible, userId, purpose = "manage", onClose, onExit }: Props) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const modelViewportHeight = Math.max(260, Math.min(windowHeight * 0.45, 440));
  const immersiveViewportHeight = Math.max(320, windowHeight - insets.top - insets.bottom - 24);
  const [spaces, setSpaces] = useState<PrivateCaptureSpace[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [remote, setRemote] = useState<SpaceAttachment[]>([]);
  const [pending, setPending] = useState<SpaceAttachment[]>([]);
  const [jobs, setJobs] = useState<SpaceReconstructionJob[]>([]);
  const [jobsLoading, setJobsLoading] = useState(false);
  const [review, setReview] = useState<{ jobId: string; modelUrl: string; splatUrl: string | null;
    versionId: string } | null>(null);
  const [visualMode, setVisualMode] = useState<"mesh" | "splat">("mesh");
  const [splatState, setSplatState] = useState<"idle" | "checking" | "preparing" | "error">("idle");
  const reviewScroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [immersive, setImmersive] = useState(false);
  const [modelState, setModelState] = useState<"loading" | "ready" | "error">("loading");
  const [slowModel, setSlowModel] = useState(false);
  const [modelLoadingLabel, setModelLoadingLabel] = useState("Cargando modelo privado…");
  const [modelIncidents, setModelIncidents] = useState<HostedModelIncident[]>([]);
  const [focusRequest, setFocusRequest] = useState<{ token: number; anchor: SpatialAnchorV2 } | null>(null);
  const [point, setPoint] = useState<SpatialAnchorV2 | null>(null);
  const [pointTitle, setPointTitle] = useState("");
  const [pointDescription, setPointDescription] = useState("");
  const [pointPriority, setPointPriority] = useState<ModelIncidentRecord["priority"]>("media");
  const [plannedFor, setPlannedFor] = useState("");
  const [dueOn, setDueOn] = useState("");
  const [datePicker, setDatePicker] = useState<"planned" | "due" | null>(null);
  const [pointClearToken, setPointClearToken] = useState(0);
  const incidentRequest = useRef<{ id: string; requestId: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [materializingJobId, setMaterializingJobId] = useState<string | null>(null);
  const [openingJobId, setOpeningJobId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [guidedCapture, setGuidedCapture] = useState(false);
  const [error, setError] = useState("");
  const activeScope = useRef("");
  const materializeInFlight = useRef(false);
  const modelOpenInFlight = useRef(false);
  const splatOpenInFlight = useRef(false);
  const request = useRef<{ id: string; name: string } | null>(null);
  const selected = spaces.find(row => row.id === selectedId) ?? null;
  activeScope.current = `${userId}:${selectedId ?? ""}`;
  const isActive = (accountId: string, spaceId: string) => activeScope.current === `${accountId}:${spaceId}`;

  useEffect(() => {
    if (!visible || !userId) return;
    let live = true;
    request.current = null;
    setLoading(true); setError(""); setSpaces([]); setSelectedId(null); setRemote([]); setPending([]); setJobs([]);
    setReview(null); setImmersive(false); setPoint(null); setModelIncidents([]); setFocusRequest(null);
    setVisualMode("mesh"); setSplatState("idle"); setSlowModel(false);
    incidentRequest.current = null;
    void loadPrivateCaptureSpaces(userId).then(async rows => {
      if (purpose === "manage") return rows;
      const checks = await Promise.allSettled(rows.map(space => loadSpaceReconstructionJobs(userId, space.id)));
      const available = rows.filter((_, index) => checks[index].status === "fulfilled"
        && checks[index].value.some(job => job.state === "review" && !!job.result_media_id));
      if (live && checks.some(check => check.status === "rejected"))
        setError("No se pudieron consultar todos los espacios. Vuelve a abrir esta sección para reintentar.");
      return available;
    }).then(rows => {
      if (!live) return;
      setSpaces(rows); setSelectedId(rows[0]?.id ?? null);
    }).catch(cause => { if (live) setError(errorText(cause)); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [visible, userId, purpose]);

  useEffect(() => {
    if (!visible || !userId || !selectedId || purpose !== "manage") return;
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
  }, [visible, userId, selectedId, purpose]);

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

  const openModel = async (job: SpaceReconstructionJob) => {
    if (!selected || busy || modelOpenInFlight.current) return;
    modelOpenInFlight.current = true;
    setBusy(true); setOpeningJobId(job.id); setError("");
    try {
      const [access, incidents] = await Promise.all([
        openSpaceReconstructionModel(userId, selected.id, job.id),
        loadModelIncidents(userId, selected.id),
      ]);
      setPoint(null); incidentRequest.current = null;
      setModelIncidents(incidents); setFocusRequest(null);
      setModelState("loading"); setSlowModel(false); setModelLoadingLabel("Cargando malla privada…");
      setImmersive(false);
      setVisualMode("mesh"); setSplatState("idle");
      setReview({ jobId: job.id, modelUrl: access.modelUrl, splatUrl: access.splatUrl,
        versionId: access.versionId });
    } catch (cause) { setError(errorText(cause)); }
    finally { modelOpenInFlight.current = false; setOpeningJobId(null); setBusy(false); }
  };

  const openSplat = async () => {
    if (!review || !selected || busy || splatOpenInFlight.current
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
    if (splatState !== "preparing" || !review || !selected) return;
    let active = true, checking = false;
    const check = async () => {
      if (checking) return;
      checking = true;
      try {
        const status = await spaceSplatStatus(userId, selected.id, review.jobId);
        if (!active) return;
        if (status === "ready") {
          const access = await openSpaceReconstructionModel(userId, selected.id, review.jobId);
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
          setModelLoadingLabel(`Descargando malla: ${(loaded / 1_000_000).toFixed(1)} de ${(total / 1_000_000).toFixed(1)} MB`);
        else setModelLoadingLabel("Descargando malla privada…");
        return;
      }
      if (packet.kind === "error") { setModelState("error"); setError("No se pudo mostrar el modelo privado."); return; }
      if (packet.kind === "ready") { setModelState("ready"); setError(""); return; }
      if (packet.kind !== "selection" || !packet.value || typeof packet.value !== "object") return;
      const anchor = packet.value as SpatialAnchorV2;
      if (!validSpatialAnchor(anchor) || anchor.spaceId !== selected.id
        || anchor.versionId !== review.versionId || anchor.location.mode !== "mesh3d"
        || anchor.location.calibratedMeters !== false) throw Error("Punto espacial inválido.");
      setPoint(anchor); setPointTitle(""); setPointDescription(""); setPointPriority("media");
      setImmersive(false);
      setTimeout(() => reviewScroll.current?.scrollTo({ y: modelViewportHeight + 100, animated: true }), 250);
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
    setPoint(null); incidentRequest.current = null;
    setPointClearToken(value => value + 1);
  };

  const savePoint = async () => {
    if (!selected || !review || !point || point.location.mode !== "mesh3d"
      || !pointTitle.trim() || !incidentRequest.current || busy) return;
    if (plannedFor && dueOn && dueOn < plannedFor) {
      setError("El límite no puede ser anterior a la actuación prevista."); return;
    }
    setBusy(true); setError("");
    const command = incidentRequest.current;
    try {
      const existing = await loadModelIncidents(userId, selected.id);
      if (existing.some(row => row.id === command.id)) { cancelPoint(); return; }
      const number = Math.max(0, ...existing.map(row => row.record?.number ?? 0)) + 1;
      const now = new Date().toISOString();
      const location = point.location;
      const record: ModelIncidentRecord = {
        id: command.id, number, title: pointTitle.trim(), description: pointDescription.trim(),
        status: "pendiente", priority: pointPriority, createdAt: now, updatedAt: now,
        detectedOn: localDay(), responsibleId: userId,
        ...(plannedFor ? { plannedFor } : {}), ...(dueOn ? { dueOn } : {}),
        anchor: { homeId: selected.import_key, roomId: "sin_asignar",
          surfaceId: location.surfaceId ?? "modelo", point: location.point, normal: location.normal,
          camera: location.camera, modelVersion: `kiri-${review.jobId}` }, spatialAnchor: point,
      };
      const saved = await saveModelIncident(userId, selected.id, record, command.requestId);
      setModelIncidents(current => [saved, ...current.filter(row => row.id !== saved.id)]);
      cancelPoint();
    } catch (cause) {
      const recovered = await loadModelIncidents(userId, selected.id).catch(() => null);
      const saved = recovered?.find(row => row.id === command.id);
      if (saved) { setModelIncidents(current => [saved, ...current.filter(row => row.id !== saved.id)]); cancelPoint(); }
      else setError(`No se confirmó la incidencia: ${errorText(cause)}. El punto y texto se conservan.`);
    } finally { setBusy(false); }
  };

  const reconstruct = (item: SpaceAttachment) => {
    if (!selected || busy || jobs.some(row => row.source_media_id === item.id)) return;
    Alert.alert("Procesar vídeo", "Este vídeo privado saldrá de GO para crear una reconstrucción 3D. KIRI Engine conservará el modelo hasta tres días. Se utilizará un crédito gratuito disponible. ¿Autorizas el envío de este vídeo?", [
      { text: "Cancelar", style: "cancel" },
      { text: "Autorizar y procesar", onPress: () => {
        const spaceId = selected.id, requestId = newId();
        setBusy(true); setError("");
        void loadSpaceReconstructionJobs(userId, spaceId).then(rows => {
          const existing = rows.find(row => row.source_media_id === item.id);
          return existing ?? startSpaceReconstruction(userId, spaceId, item, requestId);
        }).then(job => {
          if (isActive(userId, spaceId)) setJobs(current => [job, ...current.filter(row => row.id !== job.id)]);
        })
          .catch(async cause => {
            const rows = await loadSpaceReconstructionJobs(userId, spaceId).catch(() => null);
            if (isActive(userId, spaceId)) {
              if (rows) setJobs(rows);
              if (!rows?.some(row => row.source_media_id === item.id))
                setError(`${errorText(cause)} Si el envío es incierto, consulta el registro antes de intentarlo de nuevo.`);
            }
          }).finally(() => setBusy(false));
      } },
    ]);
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
      setSelectedId(saved.id); setName(""); request.current = null;
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  };

  const upload = async (item: SpaceAttachment, spaceId: string, queue: SpaceAttachment[]) => {
    const confirmed = await uploadHostedMedia(userId, spaceId, item, "capture");
    const next = queue.filter(row => row.id !== item.id);
    await spaceCaptureDraftStore.save(userId, spaceId, next);
    if (isActive(userId, spaceId)) {
      setPending(next);
      setRemote(current => current.some(row => row.id === item.id) ? current : [...current, confirmed]);
    }
    return next;
  };

  const saveGuidedVideo = async (uri: string, durationSeconds: number) => {
    if (!selected || busy) throw Error("No hay un espacio privado seleccionado.");
    const spaceId = selected.id;
    setBusy(true); setError("");
    try {
      let queue = await spaceCaptureDraftStore.load(userId, spaceId);
      if (queue.length + remote.length >= 12) throw Error("Máximo 12 vídeos por espacio en esta prueba.");
      const mime = captureVideoMime(null, uri);
      const copied = await copySpaceMedia(userId, uri,
        `captura-guiada-${Date.now()}.${mime === "video/quicktime" ? "mov" : "mp4"}`,
        mime, null, { width: 0, height: 0, durationSeconds }, true);
      const next = [...queue, copied];
      try { await spaceCaptureDraftStore.save(userId, spaceId, next); }
      catch (cause) { await deleteSpaceMedia(userId, copied).catch(() => {}); throw cause; }
      queue = next;
      if (isActive(userId, spaceId)) setPending(queue);
      try { await upload(copied, spaceId, queue); }
      catch (cause) {
        if (isActive(userId, spaceId)) setError(`El vídeo se conservó en este dispositivo. Reintenta la carga: ${errorText(cause)}`);
        throw Error("El vídeo se conservó en este dispositivo, pero sigue pendiente de subir. Reintenta la carga desde la lista.");
      }
      setGuidedCapture(false);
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
        ? { videoExportPreset: ImagePicker.VideoExportPreset.Passthrough } : {};
      const result = camera ? await ImagePicker.launchCameraAsync({ mediaTypes: ["videos"],
        videoMaxDuration: 180, videoQuality: ImagePicker.UIImagePickerControllerQualityType.High,
        ...compression })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["videos"],
          allowsMultipleSelection: true, ...compression });
      if (result.canceled) return;
      const spaceId = selected.id;
      let queue = await spaceCaptureDraftStore.load(userId, spaceId);
      for (const asset of result.assets) {
        if (queue.length + remote.length >= 12) throw Error("Máximo 12 vídeos por espacio en esta prueba.");
        const mime = captureVideoMime(asset.mimeType, asset.fileName);
        const copied = await copySpaceMedia(userId, asset.uri, asset.fileName ?? `captura-${Date.now()}`,
          mime, null, { width: asset.width, height: asset.height,
            durationSeconds: asset.duration ? Math.ceil(asset.duration / 1000) : undefined }, true);
        const next = [...queue, copied];
        try { await spaceCaptureDraftStore.save(userId, spaceId, next); }
        catch (cause) { await deleteSpaceMedia(userId, copied).catch(() => {}); throw cause; }
        queue = next;
        if (isActive(userId, spaceId)) setPending(queue);
        try { queue = await upload(copied, spaceId, queue); }
        catch (cause) {
          if (isActive(userId, spaceId))
            setError(`El vídeo se conservó en este dispositivo. Reintenta la carga: ${errorText(cause)}`);
        }
      }
    } catch (cause) { if (selected && isActive(userId, selected.id)) setError(errorText(cause)); }
    finally { setBusy(false); }
  };

  const retry = async () => {
    if (!selected || busy) return;
    setBusy(true); setError("");
    try {
      let queue = await spaceCaptureDraftStore.load(userId, selected.id);
      for (const item of [...queue]) queue = await upload(item, selected.id, queue);
    } catch (cause) { setError(`La carga sigue pendiente: ${errorText(cause)}`); }
    finally { setBusy(false); }
  };

  const open = async (item: SpaceAttachment) => {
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

  const remove = async (item: SpaceAttachment, uploaded: boolean) => {
    if (!selected || busy) return;
    setBusy(true); setError("");
    try {
      if (uploaded) {
        await deleteHostedMedia(userId, selected.id, item);
        setRemote(current => current.filter(row => row.id !== item.id));
      } else {
        const next = pending.filter(row => row.id !== item.id);
        await spaceCaptureDraftStore.save(userId, selected.id, next);
        setPending(next);
      }
      await deleteSpaceMedia(userId, item).catch(() => {});
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  };

  const back = immersive ? () => setImmersive(false) : onClose;
  return <Modal visible={visible} animationType="slide" onRequestClose={back}>
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={[styles.screen, { paddingTop: insets.top + (immersive ? 0 : 12),
        paddingBottom: insets.bottom + (immersive ? 0 : 12), paddingHorizontal: immersive ? 0 : 16,
        gap: immersive ? 0 : 10 }]}>
      {!immersive && <><View style={styles.row}><Text style={styles.title}>{purpose === "visit" ? "Espacios realistas" : "Capturar espacio"}</Text></View>
      <Text style={styles.note}>{purpose === "visit"
        ? "Reconstrucciones reales privadas disponibles para esta cuenta. La precisión métrica requiere revisión."
        : "Tus espacios son privados. Los vídeos solo se envían para reconstrucción con tu autorización expresa."}</Text>
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      <ScrollView horizontal style={{ flexGrow: 0, marginVertical: 10 }} contentContainerStyle={{ gap: 8 }}>
        {spaces.map(space => <Pressable key={space.id} accessibilityRole="button" disabled={busy || loading}
          accessibilityLabel={`Abrir espacio privado ${space.name}`} onPress={() => setSelectedId(space.id)}
          style={[styles.tab, space.id === selectedId && styles.selectedTab]}>
          <Text style={styles.tabText} numberOfLines={1}>{space.name}</Text></Pressable>)}
      </ScrollView>
      {loading && <ActivityIndicator color="#8DC5FF" />}</>}
      {selected && review ? <ScrollView ref={reviewScroll} style={{ flex: 1 }}
        scrollEnabled={!immersive} keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, gap: immersive ? 0 : 10,
          paddingBottom: immersive ? 0 : 170 }}>
        {!immersive && <View style={styles.row}>
          <Pressable accessibilityRole="button" onPress={() => { cancelPoint(); setReview(null); }}
            style={styles.button}><Text style={styles.buttonText}>{purpose === "visit" ? "Volver a espacios" : "Volver a capturas"}</Text></Pressable>
          <Text style={styles.heading}>{visualMode === "mesh" ? "Malla 3D" : "Vista realista"} · sin calibrar</Text>
          <Pressable accessibilityRole="button" onPress={() => setImmersive(true)}
            style={styles.button}><Text style={styles.buttonText}>Pantalla completa</Text></Pressable>
        </View>}
        {!immersive && <Text style={styles.note}>Gira con un dedo y amplía con dos. Mantén pulsado más de medio segundo, sin desplazar, para señalar un punto. La precisión métrica no está verificada.</Text>}
        <View style={{ height: immersive ? immersiveViewportHeight : modelViewportHeight,
          overflow: "hidden", borderRadius: immersive ? 0 : 12, backgroundColor: "#132139" }}>
          {visualMode === "mesh" ? <SpaceModelReview sourceUrl={review.modelUrl} spaceId={selected.id} versionId={review.versionId}
            clearSelectionToken={pointClearToken} focusRequest={focusRequest}
            savedAnchors={modelIncidents.map(row => row.record?.spatialAnchor)
              .filter((anchor): anchor is SpatialAnchorV2 => !!anchor && validSpatialAnchor(anchor))}
            dom={{ useExpoDOMWebView: false, scrollEnabled: false, bounces: false,
              onMessage: onModelMessage, style: { width: "100%", height: immersive ? immersiveViewportHeight : modelViewportHeight },
              containerStyle: { width: "100%", height: immersive ? immersiveViewportHeight : modelViewportHeight } }} />
            : <SpaceSplatReview sourceUrl={review.splatUrl!}
              dom={{ useExpoDOMWebView: false, scrollEnabled: false, bounces: false,
                onMessage: onSplatMessage, style: { width: "100%", height: immersive ? immersiveViewportHeight : modelViewportHeight },
                containerStyle: { width: "100%", height: immersive ? immersiveViewportHeight : modelViewportHeight } }} />}
          <Pressable accessibilityRole="button" showActivity={false} disabled={splatState === "checking" || splatState === "preparing"}
            accessibilityLabel={visualMode === "mesh" ? "Abrir vista realista" : "Volver a malla e incidencias"}
            onPress={() => { if (visualMode === "mesh") return openSplat();
              else { setVisualMode("mesh"); setModelState("loading"); setSlowModel(false);
                setModelLoadingLabel("Cargando malla privada…"); } }}
            style={[styles.viewSwitch, { top: immersive ? 64 : 12 }]}>
            {(splatState === "checking" || splatState === "preparing") && <ActivityIndicator size="small" color="#fff" />}
            <Text style={styles.buttonText}>{visualMode === "splat" ? "Malla e incidencias"
              : splatState === "checking" ? "Comprobando vista…"
                : splatState === "preparing" ? "Preparando vista…" : splatState === "error"
                ? "Reintentar vista realista" : "Vista realista"}</Text>
          </Pressable>
          {visualMode === "splat" && <View pointerEvents="none" style={styles.visualOnlyNote}>
            <Text style={{ color: "#fff", fontSize: 12 }}>Para señalar incidencias, abre la malla.</Text></View>}
          {immersive && <Pressable accessibilityRole="button" accessibilityLabel="Salir de pantalla completa"
            onPress={() => setImmersive(false)} style={styles.immersiveExit}>
            <Text style={styles.buttonText}>Salir de pantalla completa</Text></Pressable>}
          {modelState === "loading" && <View pointerEvents="none" style={{ position: "absolute", alignSelf: "center", top: "45%", alignItems: "center", gap: 8 }}>
            <ActivityIndicator color="#8DC5FF" accessibilityLabel="Abriendo modelo" />
            <Text style={{ color: "#fff", fontSize: 13, textAlign: "center" }}>
              {slowModel ? "El modelo sigue cargando en este dispositivo…" : modelLoadingLabel}
            </Text>
          </View>}
          {modelState === "error" && <View style={styles.modelError}>
            <Text accessibilityRole="alert" style={styles.modelErrorText}>No se pudo abrir el modelo privado.</Text>
            <Pressable accessibilityRole="button" disabled={busy} style={styles.button}
              onPress={() => { const job = jobs.find(row => row.id === review.jobId);
                if (job) void openModel(job); }}>
              <Text style={styles.buttonText}>Reintentar visor</Text></Pressable>
          </View>}
        </View>
        {!immersive && <Pressable accessibilityRole="button" accessibilityLabel="Ver incidencias y formulario"
          onPress={() => reviewScroll.current?.scrollTo({ y: modelViewportHeight + 100, animated: true })}
          style={styles.reviewScrollHandle}><Text style={styles.note}>Ver incidencias y formulario ↓</Text></Pressable>}
        {!immersive && <View style={{ gap: 10 }}>
        {point && <View style={{ gap: 8 }}>
          <Text style={styles.heading}>Incidencia en punto seleccionado</Text>
          <TextInput value={pointTitle} onChangeText={setPointTitle} maxLength={200}
            accessibilityLabel="Título de la incidencia" placeholder="Título" placeholderTextColor="#9CACBF" style={styles.input} />
          <TextInput value={pointDescription} onChangeText={setPointDescription} maxLength={3000}
            accessibilityLabel="Descripción de la incidencia" placeholder="Descripción" placeholderTextColor="#9CACBF"
            multiline style={[styles.input, { minHeight: 70, textAlignVertical: "top" }]} />
          <View style={styles.row}>{(["baja", "media", "alta"] as const).map(priority =>
            <Pressable key={priority} accessibilityRole="button" accessibilityState={{ selected: pointPriority === priority }}
              onPress={() => setPointPriority(priority)} style={[styles.tab, pointPriority === priority && styles.selectedTab]}>
              <Text style={styles.tabText}>{priority}</Text></Pressable>)}</View>
          <Text style={styles.note}>Responsable: tu cuenta.</Text>
          <SpaceDateControl label="Actuación prevista" value={plannedFor} onChange={setPlannedFor}
            open={datePicker === "planned"} onToggle={() => setDatePicker(datePicker === "planned" ? null : "planned")}
            onClose={() => setDatePicker(null)} optional />
          <SpaceDateControl label="Límite de resolución" value={dueOn} onChange={setDueOn}
            open={datePicker === "due"} onToggle={() => setDatePicker(datePicker === "due" ? null : "due")}
            onClose={() => setDatePicker(null)} optional />
          <View style={styles.row}><Pressable accessibilityRole="button" onPress={cancelPoint} style={styles.button}>
            <Text style={styles.buttonText}>Cancelar punto</Text></Pressable>
            <Pressable accessibilityRole="button" disabled={busy || !pointTitle.trim()} onPress={() => savePoint()}
              style={styles.button}><Text style={styles.buttonText}>Guardar incidencia</Text></Pressable></View>
        </View>}
        {modelIncidents.filter(row => row.record?.spatialAnchor?.versionId === review.versionId)
          .map(row => <Pressable key={row.id} accessibilityRole="button"
            accessibilityLabel={`Ir al punto de ${row.record.title}`}
            onPress={() => { setFocusRequest({ token: Date.now(), anchor: row.record.spatialAnchor }); }}
            style={styles.file}><Text style={styles.fileText}>
              #{row.record.number} · {row.record.title} · Ir al punto</Text></Pressable>)}
        </View>}
      </ScrollView> : selected && purpose === "visit" ? <ScrollView style={{ flex: 1 }}
        contentContainerStyle={{ gap: 12, paddingBottom: 170 }}>
        <Text style={styles.heading}>{selected.name}</Text>
        {jobsLoading && <ActivityIndicator color="#087def" accessibilityLabel="Buscando espacios realistas" />}
        {!jobsLoading && jobs.filter(job => job.state === "review" && !!job.result_media_id)
          .map(job => <Pressable key={job.id} accessibilityRole="button" disabled={busy}
            onPress={() => openModel(job)} style={styles.file}>
            <Text style={styles.fileText}>Ver modelo real · privado</Text>
          </Pressable>)}
        {!jobsLoading && !jobs.some(job => job.state === "review" && !!job.result_media_id)
          && <Text style={styles.note}>No hay una reconstrucción disponible en este espacio.</Text>}
      </ScrollView> : selected ? <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 12, paddingBottom: Math.max(150, insets.bottom + 120) }}>
        <Text style={styles.heading}>{selected.name} · privado</Text>
        <Text style={styles.note}>Graba en horizontal, a 1080p o menos, una habitación por recorrido, o sube varios vídeos. GO prepara una copia MP4 privada de menos de 40 MB sin recortar la duración. El original permanece en el dispositivo. Máximo 120 MB y 3 minutos por archivo.</Text>
        {pending.length > 0 && <Pressable accessibilityRole="button" disabled={busy}
          onPress={() => retry()} style={styles.button}><Text style={styles.buttonText}>
            Reintentar carga · {pending.length}</Text></Pressable>}
        {[...remote.map(item => ({ item, uploaded: true })), ...pending.map(item => ({ item, uploaded: false }))]
          .map(({ item, uploaded }) => <View key={item.id} style={styles.file}>
            <View style={{ flex: 1 }}><Text style={styles.fileText} numberOfLines={1}>{item.name}</Text>
              <Text style={styles.note}>{item.sourceBytes
                ? `Original ${(item.sourceBytes / 1_000_000).toFixed(1)} MB · MP4 ${(item.bytes / 1_000_000).toFixed(1)} MB · En GO privado`
                : `${(item.bytes / 1_000_000).toFixed(1)} MB · ${uploaded ? "En GO privado" : "Pendiente de subir"}`}</Text></View>
            {uploaded && ["video/mp4", "video/quicktime"].includes(item.mimeType)
              && item.durationSeconds && item.width && item.height
              && !jobs.some(row => row.source_media_id === item.id) &&
              <Pressable accessibilityRole="button" accessibilityLabel={`Procesar ${item.name}`}
                disabled={busy} onPress={() => reconstruct(item)} style={styles.small}>
                <Text style={styles.buttonText}>Procesar</Text></Pressable>}
            <Pressable accessibilityRole="button" accessibilityLabel={`Abrir ${item.name}`} disabled={busy}
              onPress={() => open(item)} style={styles.small}><Text style={styles.buttonText}>Ver</Text></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Eliminar ${item.name}`} disabled={busy}
              onPress={() => Alert.alert("Eliminar captura", `¿Eliminar ${item.name}?`, [
                { text: "Cancelar", style: "cancel" }, { text: "Eliminar", style: "destructive",
                  onPress: () => { void remove(item, uploaded); } }])} style={styles.small}>
              <Text style={styles.buttonText}>Quitar</Text></Pressable>
          </View>)}
        {jobs.map(job => <View key={job.id} style={styles.file}>
          <View style={{ flex: 1 }}><Text style={[styles.fileText,
            (job.state === "failed" || job.state === "expired") && styles.error]}>{job.state === "review" ? "Espacio disponible"
            : job.state === "provider_ready" ? "Preparando espacio navegable"
              : job.state === "queued" ? "Esperando turno para reconstruir"
                : job.state === "processing" ? "Reconstrucción en curso"
                : job.state === "submitting" ? "Preparando vídeo"
                  : job.state === "failed" ? "No se pudo reconstruir este espacio"
                    : job.state === "expired" ? "El resultado ya no está disponible"
                    : "Revisión necesaria"}</Text>
            <Text style={job.state === "failed" || job.state === "expired" ? styles.error : styles.note}>{job.state === "needs_review"
              ? "Envío incierto: no se repetirá automáticamente."
              : job.state === "review" ? "Modelo privado guardado; requiere revisión antes de publicarlo."
                : job.state === "provider_ready" ? "El resultado está listo para conservarse en GO."
                  : job.state === "failed" || job.state === "expired"
                    ? "El vídeo sigue guardado. No se creó un modelo ni se volverá a intentar automáticamente."
                  : "El espacio sigue privado."}</Text></View>
          {job.state === "provider_ready" && <Pressable accessibilityRole="button" showActivity={false} disabled={busy}
            accessibilityState={{ busy: materializingJobId === job.id, disabled: busy }}
            onPress={() => materialize(job)} style={styles.small}>
            {materializingJobId === job.id && <ActivityIndicator color="#fff" size="small" />}
            <Text style={styles.buttonText}>{materializingJobId === job.id
              ? "Guardando modelo…" : "Guardar modelo"}</Text></Pressable>}
          {job.state === "review" && <Pressable accessibilityRole="button" showActivity={false} disabled={busy}
            onPress={() => openModel(job)} style={styles.small}>
            {openingJobId === job.id && <ActivityIndicator size="small" color="#fff" />}
            <Text style={styles.buttonText}>{openingJobId === job.id ? "Abriendo modelo…" : "Ver modelo"}</Text></Pressable>}
        </View>)}
        <Text style={styles.note}>La publicación y la precisión métrica exigen revisión del modelo. Un vídeo o una captura no equivalen a una reconstrucción validada.</Text>
        <View style={styles.captureActions}>
          <View style={styles.row}>
            <Pressable accessibilityRole="button" disabled={busy || loading}
              onPress={() => setGuidedCapture(true)} style={styles.button}>
              <Text style={styles.buttonText}>Captura guiada</Text></Pressable>
            <Pressable accessibilityRole="button" disabled={busy || loading} onPress={() => pick(true)} style={styles.button}>
              <Text style={styles.buttonText}>Grabar vídeo</Text></Pressable>
            <Pressable accessibilityRole="button" disabled={busy || loading} onPress={() => pick(false)} style={styles.button}>
              <Text style={styles.buttonText}>Subir vídeos</Text></Pressable>
          </View>
          <View style={styles.row}><TextInput value={name} onChangeText={setName} maxLength={160}
              accessibilityLabel="Nombre del nuevo espacio" placeholder="Nombre del espacio" placeholderTextColor="#9CACBF"
              style={[styles.input, { flex: 1 }]} />
            <Pressable accessibilityRole="button" disabled={busy || !name.trim()} onPress={() => create()}
              style={styles.button}><Text style={styles.buttonText}>Crear</Text></Pressable></View>
        </View>
      </ScrollView> : <View style={{ flex: 1, justifyContent: "center" }}><Text style={styles.note}>
        {purpose === "visit" ? "Aún no hay espacios realistas disponibles para esta cuenta."
          : "Crea un espacio privado para comenzar la captura."}</Text></View>}
      {!selected && purpose === "manage" && <View style={{ gap: 8, paddingBottom: insets.bottom + 120 }}>
        <View style={styles.row}><TextInput value={name} onChangeText={setName} maxLength={160}
            accessibilityLabel="Nombre del nuevo espacio" placeholder="Nombre del espacio" placeholderTextColor="#9CACBF"
            style={[styles.input, { flex: 1 }]} />
          <Pressable accessibilityRole="button" disabled={busy || !name.trim()} onPress={() => create()}
            style={styles.button}><Text style={styles.buttonText}>Crear</Text></Pressable></View>
      </View>}
      <SpaceFloatingNavigation screenKey={purpose === "visit" ? "realistic" : "capture"}
        onBack={back} onExit={onExit} disabled={busy} />
      <GuidedRoomCapture visible={guidedCapture && !!selected && purpose === "manage"}
        onClose={() => setGuidedCapture(false)} onVideo={saveGuidedVideo} />
    </KeyboardAvoidingView>
  </Modal>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#f7fbff", paddingHorizontal: 16, gap: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  title: { flex: 1, color: "#172d51", fontSize: 23, fontWeight: "800" },
  heading: { color: "#17365f", fontSize: 18, fontWeight: "700" },
  note: { color: "#304c64", fontSize: 13, lineHeight: 19 },
  error: { color: "#a32932", fontSize: 13 },
  input: { flex: 1, minWidth: 150, minHeight: 44, borderRadius: 10, borderColor: "#cfdeeb",
    borderWidth: 1, paddingHorizontal: 12, color: "#29465e", backgroundColor: "#fff" },
  button: { minHeight: 44, borderRadius: 11, paddingHorizontal: 13, justifyContent: "center",
    alignItems: "center", backgroundColor: "#087def" },
  buttonText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  fileText: { color: "#17365f", fontSize: 13, fontWeight: "700" },
  tabText: { color: "#17365f", fontSize: 13, fontWeight: "700" },
  tab: { minHeight: 42, maxWidth: 180, paddingHorizontal: 13, borderRadius: 12, backgroundColor: "#e5f0fa",
    justifyContent: "center" },
  selectedTab: { backgroundColor: "#cde7fa", borderColor: "#8DC5FF", borderWidth: 1 },
  file: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, borderRadius: 12,
    backgroundColor: "#fff", borderWidth: 1, borderColor: "#dce7f2" },
  small: { minHeight: 44, paddingHorizontal: 12, justifyContent: "center",
    alignItems: "center", gap: 6, backgroundColor: "#087def", borderRadius: 10 },
  captureActions: { gap: 8, paddingRight: 100 },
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
