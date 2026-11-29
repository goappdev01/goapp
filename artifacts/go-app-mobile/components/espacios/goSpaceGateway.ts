import { supabaseApiRequest } from "@/data/booking";
import * as FileSystem from "expo-file-system/legacy";
import { captureAuthIdentity, ensureAuthSession, getAuthApiBase, isAuthIdentityCurrent } from "@/lib/authSession";
import { spaceMediaExists, spaceMediaUri } from "./localMediaStore";
import type { SpaceAttachment, SpaceIncident } from "./spatialTypes";
import type { SectorTemplateState } from "./sectorTemplates";
import type { CommercialDemoState } from "./commercialDemo";
import type { SpaceReference } from "./spaceReferenceStoreCore";
import type { SpaceCalendarEvent } from "./spaceCalendarEvents";

const endpoint = "/supabase/admin/spaces";
let hostedConfigUser: string | null = null;
export const enableHostedSpaceConfig = (userId: string) => { hostedConfigUser = userId; };
export const disableHostedSpaceConfig = () => { hostedConfigUser = null; };
export const hasHostedSpaceConfig = (userId: string) => hostedConfigUser === userId;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type HostedIncident = { id: string; space_id: string; record: SpaceIncident; revision: number; updated_at: string };
export type HostedConfig<T> = { owner_id: string; revision: number; updated_at: string; value: T };
export type HostedSpaceCalendarEvent = SpaceCalendarEvent & { spaceDbId: string };
type ConfigKind = "templates" | "commercial";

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
  return result.events;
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
    || result.space.kind !== "demo" || result.space.published !== false) throw Error("La vivienda alojada no coincide con la DEMO autorizada.");
  return result.space.id;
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
  return result.incident;
}

const extensions: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png",
  "image/webp": "webp", "image/heic": "heic", "application/pdf": "pdf" };
export async function loadHostedReferences(userId: string, spaceId: string): Promise<SpaceReference[]> {
  if (!uuid.test(spaceId)) throw Error("Espacio inválido.");
  const result = await checked<{ references: { id: string; space_id: string; kind: SpaceAttachment["kind"];
    phase: string | null; mime_type: string; byte_size: number; created_at: string;
    metadata: { name?: string; usage?: "plan" | "photo"; width?: number; height?: number } }[] }>(
    userId, `/${spaceId}/references`);
  if (!Array.isArray(result.references)) throw Error("Las referencias alojadas no son válidas.");
  return result.references.map(row => {
    const ext = extensions[row.mime_type];
    if (row.space_id !== spaceId || !/^[a-z0-9][a-z0-9-]{0,119}$/.test(row.id)
      || !ext || !["plan", "photo"].includes(row.metadata?.usage ?? "")
      || !Number.isSafeInteger(row.byte_size) || row.byte_size < 1 || row.phase !== null)
      throw Error("Una referencia alojada es inválida.");
    const attachment: SpaceAttachment = { id: row.id, kind: row.kind, phase: null,
      fileKey: `go-espacios-demo/${encodeURIComponent(userId)}/${row.id}.${ext}`,
      name: row.metadata.name ?? `referencia.${ext}`, mimeType: row.mime_type,
      bytes: row.byte_size, createdAt: row.created_at,
      ...(row.metadata.width && row.metadata.height
        ? { width: row.metadata.width, height: row.metadata.height } : {}) };
    return { usage: row.metadata.usage!, attachment };
  });
}

export async function uploadHostedMedia(userId: string, spaceId: string, item: SpaceAttachment,
  usage?: SpaceReference["usage"]): Promise<void> {
  const uri = spaceMediaUri(userId, item);
  if (!uuid.test(spaceId) || !uri || !await spaceMediaExists(userId, item)) throw Error("Falta el archivo local autorizado.");
  const endpointUrl = `${getAuthApiBase()}${endpoint}/${spaceId}/media/${encodeURIComponent(item.id)}/content`;
  const send = (token: string) => FileSystem.uploadAsync(endpointUrl, uri, {
    httpMethod: "POST", uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT, mimeType: item.mimeType,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": item.mimeType,
      "x-go-space-phase": item.phase ?? "", "x-go-space-file-name": encodeURIComponent(item.name),
      ...(usage ? { "x-go-space-usage": usage } : {}),
      ...(item.width && item.height ? { "x-go-space-width": String(item.width),
        "x-go-space-height": String(item.height) } : {}) },
  });
  let session = await ensureAuthSession();
  if (!session || session.user.id !== userId) throw Error("La sesión ha cambiado.");
  let result = await send(session.access_token);
  if (result.status === 401) {
    session = await ensureAuthSession({ force: true, rejectedAccessToken: session.access_token });
    if (!session || session.user.id !== userId) throw Error("La sesión ha cambiado.");
    result = await send(session.access_token);
  }
  if (result.status < 200 || result.status >= 300) throw Error("El archivo no se confirmó en el almacenamiento privado.");
  const receipt = JSON.parse(result.body) as { media?: { id?: string; space_id?: string; byte_size?: number } };
  if (receipt.media?.id !== item.id || receipt.media.space_id !== spaceId
    || receipt.media.byte_size !== item.bytes) throw Error("La confirmación del archivo no coincide.");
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
