import { notifySpaceIncidentUpdate, subscribeSpaceIncidentUpdates } from './spaceIncidentUpdates';
export { subscribeSpaceIncidentUpdates };
import { supabaseApiRequest } from "@/data/booking";
import * as FileSystem from "expo-file-system/legacy";
import { captureAuthIdentity, ensureAuthSession, getAuthApiBase, isAuthIdentityCurrent } from "@/lib/authSession";
import { spaceMediaExists, spaceMediaUri } from "./localMediaStore";
import type { SpaceAttachment, SpaceIncident } from "./spatialTypes";
import type { SectorTemplateState } from "./sectorTemplates";
import type { CommercialDemoState } from "./commercialDemo";
import type { SpaceReference } from "./spaceReferenceStoreCore";
import type { SpaceCalendarEvent } from "./spaceCalendarEvents";
import { validSpatialAnchor, type SpatialAnchorV2 } from "./spaceAssetContract";
import { localModelIncidents } from './localModelIncidentRepository';
import { loadLocalReconstructions } from './localReconstructionClient';
import { sameModelIncident, projectModelIncidentCalendar } from './modelIncidentHelpers';

const endpoint = "/supabase/admin/spaces";
let hostedConfigUser: string | null = null;
export const enableHostedSpaceConfig = (userId: string) => { hostedConfigUser = userId; };
export const disableHostedSpaceConfig = () => { hostedConfigUser = null; };
export const hasHostedSpaceConfig = (userId: string) => hostedConfigUser === userId;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type HostedIncident = { id: string; space_id: string; record: SpaceIncident; revision: number; updated_at: string };
export type HostedConfig<T> = { owner_id: string; revision: number; updated_at: string; value: T };
export type HostedSpaceCalendarEvent = Omit<SpaceCalendarEvent, 'anchor' | 'roomId' | 'responsibleId'> & {
  spaceDbId: string; roomId: string | null; responsibleId: string | null;
  anchor: SpaceIncident['anchor'] | ModelIncidentRecord['anchor'];
};
type ConfigKind = "templates" | "commercial";
export type PrivateCaptureSpace = { id: string; import_key: string; name: string;
  kind: "demo"; published: false; created_at: string };
export type SpaceReconstructionJob = { id: string; space_id: string; source_media_id: string;
  state: "submitting" | "queued" | "processing" | "provider_ready" | "review" | "failed"
    | "expired" | "cancelled" | "needs_review"; result_media_id: string | null;
  created_at: string; updated_at: string };

export async function loadSpaceReconstructionJobs(userId: string, spaceId: string) {
  if (!uuid.test(spaceId)) throw Error("Espacio inválido.");
  const result = await checked<{ jobs: SpaceReconstructionJob[] }>(userId, `/${spaceId}/reconstructions`);
  if (!Array.isArray(result.jobs) || result.jobs.some(job => job.space_id !== spaceId || !uuid.test(job.id)))
    throw Error("El registro de reconstrucción no se pudo verificar.");
  return result.jobs;
}
export async function refreshSpaceReconstructionJob(userId: string, spaceId: string, jobId: string) {
  if (!uuid.test(spaceId) || !uuid.test(jobId)) throw Error("Reconstrucción inválida.");
  const result = await checked<{ job: SpaceReconstructionJob }>(userId,
    `/${spaceId}/reconstructions/${jobId}`);
  if (result.job?.id !== jobId || result.job.space_id !== spaceId)
    throw Error("La reconstrucción no se pudo verificar.");
  return result.job;
}
export async function startSpaceReconstruction(userId: string, spaceId: string,
  item: SpaceAttachment, requestId: string, retryOfJobId?: string) {
  if (!uuid.test(spaceId) || !uuid.test(requestId) || item.kind !== "video"
    || !["video/mp4", "video/quicktime"].includes(item.mimeType)
    || !item.durationSeconds || !item.width || !item.height
    || retryOfJobId !== undefined && (!uuid.test(retryOfJobId) || retryOfJobId === requestId))
    throw Error("El vídeo necesita duración y dimensiones verificadas.");
  const result = await checked<{ job: SpaceReconstructionJob }>(userId,
    `/${spaceId}/reconstructions`, { method: "POST", body: JSON.stringify({
      requestId, mediaId: item.id, durationSeconds: item.durationSeconds,
      width: item.width, height: item.height, consentToExternalTransfer: true,
      ...(retryOfJobId ? { retryOfJobId, authorizedCreditLimit: 1 } : {}) }) });
  if (result.job?.id !== requestId || result.job.space_id !== spaceId
    || result.job.source_media_id !== item.id) throw Error("El envío no se pudo verificar.");
  return result.job;
}

export async function reconstructionRetryAvailable(userId: string): Promise<boolean> {
  try {
    const result = await checked<{ available: boolean; contractVersion: number; creditsPerAttempt: number }>(
      userId, '/reconstruction/retry-policy');
    return result.available === true && result.contractVersion === 1 && result.creditsPerAttempt === 1;
  } catch { return false; } // Old API or missing migration: never display an executable paid retry.
}
export async function saveSpaceReconstructionResult(userId: string, spaceId: string, jobId: string) {
  if (!uuid.test(spaceId) || !uuid.test(jobId)) throw Error("Reconstrucción inválida.");
  const result = await checked<{ job: SpaceReconstructionJob }>(userId,
    `/${spaceId}/reconstructions/${jobId}/materialize`, { method: "POST", body: "{}" });
  if (result.job?.id !== jobId || result.job.space_id !== spaceId || result.job.state !== "review")
    throw Error("La malla privada no se pudo confirmar.");
  return result.job;
}
export async function openSpaceReconstructionModel(userId: string, spaceId: string, jobId: string) {
  if (!uuid.test(spaceId) || !uuid.test(jobId)) throw Error("Modelo inválido.");
  const result = await checked<{ modelUrl: string; splatUrl: string | null; spaceId: string; jobId: string;
    versionId: string; expiresIn: number }>(userId,
    `/${spaceId}/reconstructions/${jobId}/view`, { method: "POST", body: "{}" });
  if (result.spaceId !== spaceId || result.jobId !== jobId || !uuid.test(result.versionId)
    || !result.modelUrl?.startsWith("https://") || result.expiresIn !== 300
    || result.splatUrl !== null && (typeof result.splatUrl !== "string"
      || !result.splatUrl.startsWith("https://")))
    throw Error("El acceso privado al modelo no se pudo verificar.");
  return result;
}
export async function prepareSpaceSplat(userId: string, spaceId: string, jobId: string,
  retry = false): Promise<"preparing" | "ready"> {
  if (!uuid.test(spaceId) || !uuid.test(jobId)) throw Error("Modelo inválido.");
  const result = await checked<{ state: "preparing" | "ready" }>(userId,
    `/${spaceId}/reconstructions/${jobId}/prepare-splat`, { method: "POST",
      body: JSON.stringify({ retry }) });
  if (!['preparing', 'ready'].includes(result.state)) throw Error("La preparación no se pudo verificar.");
  return result.state;
}
export async function spaceSplatStatus(userId: string, spaceId: string, jobId: string) {
  if (!uuid.test(spaceId) || !uuid.test(jobId)) throw Error("Modelo inválido.");
  const result = await checked<{ state: "not_started" | "preparing" | "ready" | "failed" }>(userId,
    `/${spaceId}/reconstructions/${jobId}/splat-status`);
  if (!['not_started', 'preparing', 'ready', 'failed'].includes(result.state))
    throw Error("El estado de la vista realista no se pudo verificar.");
  return result.state;
}
export type ModelIncidentRecord = { id: string; number: number; title: string; description: string;
  status: "pendiente" | "asignada" | "en_proceso" | "resuelta" | "reabierta";
  priority: "baja" | "media" | "alta"; createdAt: string; updatedAt: string;
  anchor: { homeId: string; roomId: "sin_asignar"; surfaceId: string;
    point: { x: number; y: number; z: number }; normal: { x: number; y: number; z: number };
    camera: { position: { x: number; y: number; z: number }; yaw: number; pitch: number };
    modelVersion: string }; spatialAnchor: SpatialAnchorV2;
  detectedOn?: string; plannedFor?: string; dueOn?: string; responsibleId?: string | null;
  resolvedAt?: string | null; attachments?: SpaceAttachment[] };
export type HostedModelIncident = Omit<HostedIncident, "record"> & { record: ModelIncidentRecord };
export async function loadModelIncidents(userId: string, spaceId: string): Promise<HostedModelIncident[]> {
  if (!uuid.test(spaceId)) throw Error("Espacio inválido.");
  const result = await checked<{ incidents: HostedModelIncident[] }>(userId, `/${spaceId}/incidents`);
  if (!Array.isArray(result.incidents) || result.incidents.some(row => row.space_id !== spaceId))
    throw Error("Las incidencias del modelo no se pudieron verificar.");
  const local = await localModelIncidents.load(userId, spaceId);
  for (const row of local) {
    const existing = result.incidents.find(item => item.id === row.id);
    if (existing && !sameModelIncident(existing.record, row.record)) throw Error('Hay dos cambios distintos. Los registros se conservan para revisión.');
  }
  return [...result.incidents, ...local.filter(row => !result.incidents.some(item => item.id === row.id))];
}
export async function saveModelIncident(userId: string, spaceId: string,
  record: ModelIncidentRecord, requestId: string, expectedRevision = -1) {
  if (!uuid.test(spaceId) || !uuid.test(requestId) || !validSpatialAnchor(record.spatialAnchor)
    || record.spatialAnchor.spaceId !== spaceId || record.anchor.roomId !== "sin_asignar"
    || !/^(kiri-|colmap-|hybrid-)/.test(record.anchor.modelVersion)
    || !Number.isSafeInteger(expectedRevision) || expectedRevision < -1
    || record.responsibleId != null && record.responsibleId !== userId)
    throw Error("El punto espacial no se pudo verificar.");
  if (/^(colmap-|hybrid-)/.test(record.anchor.modelVersion)) {
    const model = (await loadLocalReconstructions(userId)).find(item => item.spaceId === spaceId
      && item.versionId === record.spatialAnchor.versionId && item.modelVersion === record.anchor.modelVersion
      && item.homeId === record.anchor.homeId);
    if (!model) throw Error('No se pudo verificar el modelo y los permisos del espacio. El borrador se conserva.');
    const saved = await localModelIncidents.put(userId, spaceId, record, expectedRevision, requestId);
    notifySpaceIncidentUpdate({ userId, spaceId, incident: saved }); return saved;
  }
  const result = await checked<{ incident: HostedModelIncident }>(userId,
    `/${spaceId}/incidents/${encodeURIComponent(record.id)}`, { method: "PUT",
      body: JSON.stringify({ expectedRevision, requestId, record }) });
  if (result.incident?.id !== record.id || result.incident.space_id !== spaceId)
    throw Error("No se confirmó la incidencia espacial.");
  notifySpaceIncidentUpdate({ userId, spaceId, incident: result.incident });
  return result.incident;
}

/** Resolve a calendar link through the same authenticated API; never guess its home/version. */
export async function locateModelIncident(userId: string, id: string) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/.test(id)) throw Error("Incidencia inválida.");
  const identity = await captureAuthIdentity();
  if (!identity || identity.userId !== userId) throw Error('La sesión ha cambiado.');
  const local = (await localModelIncidents.all(userId)).find(row => row.id === id);
  if (local) {
    if (!(await loadLocalReconstructions(userId)).some(model => model.spaceId === local.space_id
      && model.versionId === local.record.spatialAnchor.versionId)) throw Error('No se pudo verificar el acceso al modelo.');
    return local;
  }
  const context = await checked<{ incident: { id: string; spaceId: string } }>(userId,
    `/incidents/${encodeURIComponent(id)}/context`);
  if (context.incident?.id !== id || !uuid.test(context.incident.spaceId))
    throw Error("No se pudo localizar la incidencia.");
  const rows = await loadModelIncidents(userId, context.incident.spaceId);
  const incident = rows.find(row => row.id === id);
  if (!incident?.record?.spatialAnchor || !validSpatialAnchor(incident.record.spatialAnchor)
    || incident.record.spatialAnchor.spaceId !== context.incident.spaceId)
    throw Error("La incidencia no dispone de una ubicación espacial válida.");
  return incident;
}

export async function loadHostedConfig<T extends SectorTemplateState | CommercialDemoState>(
  userId: string, kind: ConfigKind): Promise<HostedConfig<T> | null> {
  const result = await checked<{ configuration: { owner_id: string; revision: number; updated_at: string;
    state?: T; configuration?: T } | null }>(userId, `/config/${kind}`);
  const row = result.configuration;
  if (row === null) return null;
  const value = kind === "templates" ? row?.state : row?.configuration;
  if (!row || row.owner_id !== userId || !Number.isSafeInteger(row.revision)
    || !value || typeof value !== "object") throw Error("Configuración alojada inválida.");
  return { owner_id: row.owner_id, revision: row.revision, updated_at: row.updated_at, value };
}

export async function putHostedConfig<T extends SectorTemplateState | CommercialDemoState>(
  userId: string, kind: ConfigKind, value: T, expectedRevision: number, requestId: string): Promise<HostedConfig<T>> {
  if (!uuid.test(requestId) || !Number.isSafeInteger(expectedRevision) || expectedRevision < -1)
    throw Error("Comando de configuración inválido.");
  const result = await checked<{ configuration: { owner_id: string; revision: number; updated_at: string;
    state?: T; configuration?: T } }>(userId, `/config/${kind}`, { method: "PUT",
    body: JSON.stringify({ state: value, expectedRevision, requestId }) });
  const row = result.configuration;
  const saved = kind === "templates" ? row?.state : row?.configuration;
  if (!row || row.owner_id !== userId || !Number.isSafeInteger(row.revision)
    || !saved || typeof saved !== "object") throw Error("No se confirmó la configuración alojada.");
  return { owner_id: row.owner_id, revision: row.revision, updated_at: row.updated_at, value: saved };
}

export async function loadHostedSpaceCalendar(userId: string, from: string, to: string): Promise<HostedSpaceCalendarEvent[]> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to)
    throw Error("Intervalo de calendario inválido.");
  const query = new URLSearchParams({ from, to });
  const result = await checked<{ events: HostedSpaceCalendarEvent[] }>(userId, `/calendar?${query}`);
  if (!Array.isArray(result.events) || result.events.some(event =>
    event.source !== "go-espacios" || !uuid.test(event.spaceDbId)
      || !["actuation", "deadline"].includes(event.kind) || !event.id?.startsWith("go-espacios:")
      || typeof event.incidentId !== "string" || event.dateISO < from || event.dateISO > to))
    throw Error("Los eventos alojados no superan la validación del calendario.");
  const local = await localModelIncidents.all(userId);
  const projected = projectModelIncidentCalendar(local, from, to);
  return [...result.events, ...projected.filter(event => !result.events.some(existing => existing.id === event.id))];
}

async function checked<T>(userId: string, path: string, init: RequestInit = {}): Promise<T> {
  const identity = await captureAuthIdentity();
  if (!identity || identity.userId !== userId) throw Error("La sesión ha cambiado. Vuelve a entrar en GO Espacios.");
  const result = await supabaseApiRequest<T>(endpoint + path, init, true, userId);
  if (!await isAuthIdentityCurrent(identity)) throw Error("La sesión ha cambiado. Los datos de otra cuenta no se mostrarán.");
  return result;
}

export async function ensureHostedDemoSpace(userId: string): Promise<string> {
  const result = await checked<{ space: { id: string; importKey: string; kind: string; published: boolean } }>(
    userId, "/demo", { method: "POST", body: "{}" });
  if (!uuid.test(result.space?.id ?? "") || result.space.importKey !== "go-espacios-demo-home"
    || result.space.kind !== "demo" || result.space.published !== false) throw Error("No se pudo verificar el espacio autorizado.");
  return result.space.id;
}

/** Real private storage, still ADMIN-only and unpublished. */
export async function loadPrivateCaptureSpaces(userId: string): Promise<PrivateCaptureSpace[]> {
  const result = await checked<{ spaces: PrivateCaptureSpace[] }>(userId, "/private-captures");
  if (!Array.isArray(result.spaces) || result.spaces.some(row => !uuid.test(row.id)
    || !row.import_key?.startsWith("go-capture-") || row.kind !== "demo" || row.published !== false))
    throw Error("Los espacios privados no son válidos.");
  return result.spaces;
}

export async function createPrivateCaptureSpace(userId: string, name: string, requestId: string): Promise<PrivateCaptureSpace> {
  const clean = name.trim();
  if (!uuid.test(requestId) || !clean || clean.length > 160) throw Error("Nombre o petición inválida.");
  const result = await checked<{ space: { id: string; importKey: string; name: string;
    kind: "demo"; published: false } }>(userId, "/private-captures", { method: "POST",
    body: JSON.stringify({ name: clean, requestId }) });
  const row = result.space;
  if (!uuid.test(row?.id ?? "") || row.importKey !== `go-capture-${requestId}` || row.name !== clean
    || row.kind !== "demo" || row.published !== false) throw Error("El espacio privado no se confirmó.");
  return { id: row.id, import_key: row.importKey, name: row.name, kind: row.kind,
    published: row.published, created_at: new Date().toISOString() };
}

export async function loadHostedIncidents(userId: string, spaceId: string): Promise<HostedIncident[]> {
  if (!uuid.test(spaceId)) throw Error("Espacio inválido.");
  const result = await checked<{ incidents: HostedIncident[] }>(userId, `/${spaceId}/incidents`);
  if (!Array.isArray(result.incidents) || result.incidents.some(row =>
    !row || row.space_id !== spaceId || typeof row.id !== "string" || !Number.isSafeInteger(row.revision)
      || !row.record || row.record.id !== row.id || row.record.anchor?.homeId !== "go-espacios-demo-home"))
    throw Error("El registro alojado no supera la validación de GO Espacios.");
  return result.incidents;
}

export async function putHostedIncident(userId: string, spaceId: string, incident: SpaceIncident,
  expectedRevision: number, requestId: string): Promise<HostedIncident> {
  if (!uuid.test(spaceId) || !uuid.test(requestId) || !Number.isSafeInteger(expectedRevision)
    || expectedRevision < -1 || !incident?.id || incident.anchor?.homeId !== "go-espacios-demo-home")
    throw Error("Comando de incidencia inválido.");
  const path = `/${spaceId}/incidents/${encodeURIComponent(incident.id)}`;
  const result = await checked<{ incident: HostedIncident }>(userId, path, { method: "PUT",
    body: JSON.stringify({ expectedRevision, requestId, record: incident }) });
  if (result.incident?.id !== incident.id || result.incident.space_id !== spaceId
    || result.incident.record?.id !== incident.id || !Number.isSafeInteger(result.incident.revision))
    throw Error("No se pudo confirmar la incidencia alojada.");
  notifySpaceIncidentUpdate({ userId, spaceId, incident: result.incident });
  return result.incident;
}

const extensions: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png",
  "image/webp": "webp", "image/heic": "heic", "application/pdf": "pdf",
  "video/mp4": "mp4", "video/quicktime": "mov" };
export async function loadHostedCaptureMedia(userId: string, spaceId: string): Promise<SpaceAttachment[]> {
  if (!uuid.test(spaceId)) throw Error("Espacio inválido.");
  const result = await checked<{ captures: { id: string; space_id: string; kind: string;
    phase: string | null; mime_type: string; byte_size: number; created_at: string;
    metadata: { name?: string; usage?: string; width?: number; height?: number; durationSeconds?: number;
      sourceBytes?: number } }[] }>(userId, `/${spaceId}/captures`);
  if (!Array.isArray(result.captures)) throw Error("Las capturas alojadas no son válidas.");
  return result.captures.map(row => {
    const ext = extensions[row.mime_type];
    if (row.space_id !== spaceId || !/^[a-z0-9][a-z0-9-]{0,119}$/.test(row.id)
      || !["mp4", "mov"].includes(ext) || row.kind !== "video" || row.phase !== null
      || row.metadata?.usage !== "capture" || !Number.isSafeInteger(row.byte_size)
      || row.byte_size < 1 || row.byte_size > 40_000_000) throw Error("Una captura alojada es inválida.");
    return { id: row.id, kind: "video", phase: null,
      fileKey: `go-espacios-demo/${encodeURIComponent(userId)}/${row.id}${row.metadata.sourceBytes ? "-prepared" : ""}.${ext}`,
      name: row.metadata.name ?? `captura.${ext}`, mimeType: row.mime_type,
      bytes: row.byte_size, createdAt: row.created_at,
      ...(row.metadata.sourceBytes ? { sourceBytes: row.metadata.sourceBytes } : {}),
      ...(row.metadata.width && row.metadata.height ? { width: row.metadata.width, height: row.metadata.height } : {}),
      ...(row.metadata.durationSeconds ? { durationSeconds: row.metadata.durationSeconds } : {}) };
  });
}
export async function loadHostedReferences(userId: string, spaceId: string): Promise<SpaceReference[]> {
  if (!uuid.test(spaceId)) throw Error("Espacio inválido.");
  const result = await checked<{ references: { id: string; space_id: string; kind: SpaceAttachment["kind"];
    phase: string | null; mime_type: string; byte_size: number; created_at: string;
    metadata: { name?: string; usage?: SpaceReference["usage"]; documentType?: SpaceReference["documentType"];
      width?: number; height?: number } }[] }>(
    userId, `/${spaceId}/references`);
  if (!Array.isArray(result.references)) throw Error("Las referencias alojadas no son válidas.");
  return result.references.map(row => {
    const ext = extensions[row.mime_type];
    if (row.space_id !== spaceId || !/^[a-z0-9][a-z0-9-]{0,119}$/.test(row.id)
      || !ext || !["plan", "photo", "document"].includes(row.metadata?.usage ?? "")
      || row.metadata?.usage === "document" && (row.kind !== "document"
        || !["manual", "certificate", "warranty", "other"].includes(row.metadata.documentType ?? ""))
      || !Number.isSafeInteger(row.byte_size) || row.byte_size < 1 || row.phase !== null)
      throw Error("Una referencia alojada es inválida.");
    const attachment: SpaceAttachment = { id: row.id, kind: row.kind, phase: null,
      fileKey: `go-espacios-demo/${encodeURIComponent(userId)}/${row.id}.${ext}`,
      name: row.metadata.name ?? `referencia.${ext}`, mimeType: row.mime_type,
      bytes: row.byte_size, createdAt: row.created_at,
      ...(row.metadata.width && row.metadata.height
        ? { width: row.metadata.width, height: row.metadata.height } : {}) };
    return { usage: row.metadata.usage!,
      ...(row.metadata.documentType ? { documentType: row.metadata.documentType } : {}), attachment };
  });
}

export async function uploadHostedMedia(userId: string, spaceId: string, item: SpaceAttachment,
  usage?: SpaceReference["usage"] | "capture", documentType?: SpaceReference["documentType"]): Promise<SpaceAttachment> {
  const uri = spaceMediaUri(userId, item);
  if (!uuid.test(spaceId) || !uri || usage === "capture" && (item.kind !== "video" || item.phase !== null)
    || usage === "document" && (item.kind !== "document"
      || !["manual", "certificate", "warranty", "other"].includes(documentType ?? ""))
    || !await spaceMediaExists(userId, item)) throw Error("Falta el archivo local autorizado.");
  const endpointUrl = `${getAuthApiBase()}${endpoint}/${spaceId}/media/${encodeURIComponent(item.id)}/content`;
  const send = (token: string) => FileSystem.uploadAsync(endpointUrl, uri, {
    httpMethod: "POST", uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT, mimeType: item.mimeType,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": item.mimeType,
      "x-go-space-phase": item.phase ?? "", "x-go-space-file-name": encodeURIComponent(item.name),
      ...(usage ? { "x-go-space-usage": usage } : {}),
      ...(documentType ? { "x-go-space-document-type": documentType } : {}),
      ...(item.width && item.height ? { "x-go-space-width": String(item.width),
        "x-go-space-height": String(item.height) } : {}),
      ...(item.durationSeconds ? { "x-go-space-duration": String(item.durationSeconds) } : {}) },
  });
  let session = await ensureAuthSession();
  if (!session || session.user.id !== userId) throw Error("La sesión ha cambiado.");
  let result = await send(session.access_token);
  if (result.status === 401) {
    session = await ensureAuthSession({ force: true, rejectedAccessToken: session.access_token });
    if (!session || session.user.id !== userId) throw Error("La sesión ha cambiado.");
    result = await send(session.access_token);
  }
  if (result.status === 413) throw Error("El vídeo supera el límite de preparación de 120 MB.");
  if (result.status === 422) throw Error("El vídeo no se pudo preparar para reconstrucción. Comprueba duración, formato y resolución.");
  if (result.status < 200 || result.status >= 300) throw Error("El archivo no se confirmó en el almacenamiento privado.");
  const receipt = JSON.parse(result.body) as { media?: { id?: string; space_id?: string; byte_size?: number;
    mime_type?: string; metadata?: { width?: number; height?: number; durationSeconds?: number;
      sourceBytes?: number } } };
  if (receipt.media?.id !== item.id || receipt.media.space_id !== spaceId
    || (receipt.media.metadata?.sourceBytes === undefined
      ? receipt.media.byte_size !== item.bytes
      : receipt.media.metadata.sourceBytes !== item.bytes || !receipt.media.byte_size
        || receipt.media.byte_size >= 40_000_000 || receipt.media.mime_type !== "video/mp4"))
    throw Error("La confirmación del archivo no coincide.");
  const metadata = receipt.media.metadata;
  return { ...item,
    ...(metadata?.sourceBytes ? { sourceBytes: metadata.sourceBytes,
      bytes: receipt.media.byte_size!, mimeType: "video/mp4",
      fileKey: `go-espacios-demo/${encodeURIComponent(userId)}/${item.id}-prepared.mp4` } : {}),
    ...(Number.isSafeInteger(metadata?.width) && Number.isSafeInteger(metadata?.height)
      && (metadata?.width ?? 0) > 0 && (metadata?.height ?? 0) > 0
      ? { width: metadata!.width, height: metadata!.height } : {}),
    ...(Number.isSafeInteger(metadata?.durationSeconds) && (metadata?.durationSeconds ?? 0) > 0
      ? { durationSeconds: metadata!.durationSeconds } : {}) };
}

export async function cacheHostedMedia(userId: string, spaceId: string, item: SpaceAttachment): Promise<string> {
  if (!uuid.test(spaceId)) throw Error("Espacio inválido.");
  const destination = spaceMediaUri(userId, item);
  if (!destination) throw Error("El archivo no corresponde a esta cuenta.");
  if (await spaceMediaExists(userId, item)) return destination;
  const identity = await captureAuthIdentity();
  if (!identity || identity.userId !== userId) throw Error("La sesión ha cambiado.");
  const directory = destination.slice(0, destination.lastIndexOf("/") + 1);
  await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
  const partial = destination + ".partial";
  const receive = (token: string) => FileSystem.downloadAsync(
    `${getAuthApiBase()}${endpoint}/${spaceId}/media/${encodeURIComponent(item.id)}/content`, partial,
    { headers: { Authorization: `Bearer ${token}` } });
  try {
    let session = await ensureAuthSession();
    if (!session || session.user.id !== userId) throw Error("La sesión ha cambiado.");
    let result = await receive(session.access_token);
    if (result.status === 401) {
      session = await ensureAuthSession({ force: true, rejectedAccessToken: session.access_token });
      if (!session || session.user.id !== userId) throw Error("La sesión ha cambiado.");
      result = await receive(session.access_token);
    }
    const info = await FileSystem.getInfoAsync(partial);
    if (result.status !== 200 || !info.exists || info.size !== item.bytes || !await isAuthIdentityCurrent(identity))
      throw Error("No se pudo verificar la descarga privada.");
    await FileSystem.moveAsync({ from: partial, to: destination });
    return destination;
  } catch (error) {
    await FileSystem.deleteAsync(partial, { idempotent: true }).catch(() => {});
    throw error;
  }
}

export async function deleteHostedMedia(userId: string, spaceId: string, item: SpaceAttachment): Promise<void> {
  if (!uuid.test(spaceId)) throw Error("Espacio inválido.");
  const result = await checked<{ deleted: boolean; id: string }>(userId,
    `/${spaceId}/media/${encodeURIComponent(item.id)}`, { method: "DELETE" });
  if (result.deleted !== true || result.id !== item.id) throw Error("No se confirmó la eliminación privada.");
}
