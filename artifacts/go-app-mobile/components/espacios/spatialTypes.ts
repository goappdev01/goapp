export const DEMO_MODEL_VERSION = "go-espacios-home-v1";

export type Vec3 = { x: number; y: number; z: number };
export type RoomId = "salon" | "cocina" | "bano_principal" | "bano_secundario" | "pasillo" | "terraza";
export type CameraPose = { position: Vec3; yaw: number; pitch: number };
export type SurfaceAnchor = {
  homeId: "go-espacios-demo-home";
  roomId: RoomId;
  surfaceId: string;
  point: Vec3;
  normal: Vec3;
  camera: CameraPose;
  modelVersion: typeof DEMO_MODEL_VERSION;
};
export type IncidentPriority = "baja" | "media" | "alta";
export type IncidentStatus = "pendiente" | "asignada" | "en_proceso" | "resuelta" | "reabierta";
export type IncidentCategory = string;
export type DemoResponsibleId = "ana" | "leo" | "maria" | null;
export type IncidentHistoryEntry = {
  id: string;
  at: string;
  action: "creada" | "editada" | "asignada" | "estado" | "plazos" | "comentario" | "adjunto";
  summary: string;
};
export type SpaceAttachment = {
  id: string;
  kind: "photo" | "video" | "document";
  phase: "before" | "after" | null;
  fileKey: string;
  name: string;
  mimeType: string;
  bytes: number;
  /** Original capture size when GO stores a bounded private MP4 derivative. */
  sourceBytes?: number;
  createdAt: string;
  width?: number;
  height?: number;
  durationSeconds?: number;
};
export type SpaceComment = { id: string; at: string; text: string };
export type SpaceIncident = {
  id: string;
  number: number;
  createdAt: string;
  updatedAt: string;
  detectedOn?: string;
  title: string;
  description: string;
  category: IncidentCategory;
  priority: IncidentPriority;
  status: IncidentStatus;
  responsibleId: DemoResponsibleId;
  plannedFor: string | null;
  dueOn: string | null;
  resolvedAt: string | null;
  history: IncidentHistoryEntry[];
  anchor: SurfaceAnchor;
  attachments?: SpaceAttachment[];
  comments?: SpaceComment[];
  templateRef?: { id: string; version: number; name: string };
  templateDefinition?: import("./sectorTemplates").TemplateDefinition;
  customValues?: Record<string, string>;
  checklistDone?: string[];
};

export type SpatialSelectionEvent =
  | { kind: "surface"; anchor: SurfaceAnchor }
  | { kind: "incident"; id: string };
export type SpaceSceneMetrics = { modelBytes: number; textureBytes: number; processingMs: number };
