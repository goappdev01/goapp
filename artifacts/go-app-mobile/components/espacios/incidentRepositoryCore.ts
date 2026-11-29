import { DEMO_MODEL_VERSION, type SpaceIncident } from "./spatialTypes";

export interface SpaceIncidentRepository {
  load(userId: string): Promise<SpaceIncident[]>;
  save(userId: string, incidents: SpaceIncident[]): Promise<void>;
  loadReadNotices(userId: string): Promise<string[]>;
  saveReadNotices(userId: string, ids: string[]): Promise<void>;
}
export type LocalStoragePort = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};
const KEY_PREFIX = "go_espacios_demo_v1:";
const storageKey = (userId: string) => `${KEY_PREFIX}${userId}`;
const noticeKey = (userId: string) => `${KEY_PREFIX}read:${userId}`;

function isIncident(value: unknown): value is SpaceIncident {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<SpaceIncident>;
  const anchor = item.anchor;
  if (item.attachments !== undefined && (!Array.isArray(item.attachments) || !item.attachments.every(file =>
    !!file && typeof file.id === "string" && typeof file.fileKey === "string"
    && /^go-espacios-demo\/[^/]+\/[a-z0-9-]+\.(?:jpg|png|webp|heic|mp4|mov|pdf)$/.test(file.fileKey)
    && ["photo", "video", "document"].includes(file.kind)
    && Number.isFinite(file.bytes) && file.bytes > 0))) return false;
  if (item.comments !== undefined && (!Array.isArray(item.comments) || !item.comments.every(comment =>
    !!comment && typeof comment.id === "string" && typeof comment.at === "string"
    && typeof comment.text === "string" && comment.text.length <= 500))) return false;
  if (item.detectedOn !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(item.detectedOn)) return false;
  return typeof item.id === "string" && Number.isSafeInteger(item.number) && !!item.title
    && typeof item.createdAt === "string" && typeof item.updatedAt === "string"
    && ["pendiente", "asignada", "en_proceso", "resuelta", "reabierta"].includes(String(item.status))
    && Array.isArray(item.history)
    && (item.responsibleId === null || ["ana", "leo", "maria"].includes(String(item.responsibleId)))
    && (item.plannedFor === null || typeof item.plannedFor === "string")
    && (item.dueOn === null || typeof item.dueOn === "string")
    && (item.resolvedAt === null || typeof item.resolvedAt === "string")
    && !!anchor && anchor.homeId === "go-espacios-demo-home"
    && anchor.modelVersion === DEMO_MODEL_VERSION
    && !!anchor.point && !!anchor.normal && !!anchor.camera;
}

/** Injected storage keeps account scoping and serialization testable without native APIs. */
export function createSpaceIncidentRepository(storage: LocalStoragePort): SpaceIncidentRepository {
  const writes = new Map<string, Promise<void>>();
  return {
    async load(userId) {
      if (!userId) return [];
      await writes.get(userId)?.catch(() => {});
      const raw = await storage.getItem(storageKey(userId));
      if (!raw) return [];
      try { const parsed: unknown = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.filter(isIncident) : [];
      } catch { return []; }
    },
    async save(userId, incidents) {
      if (!userId) throw new Error("Falta una identidad ADMIN autorizada.");
      const copy = incidents.filter(isIncident);
      if (copy.length !== incidents.length) throw new Error("El registro contiene una incidencia inválida.");
      const previous = writes.get(userId) ?? Promise.resolve();
      const next = previous.catch(() => {}).then(() => storage.setItem(storageKey(userId), JSON.stringify(copy)));
      writes.set(userId, next);
      try { await next; } finally { if (writes.get(userId) === next) writes.delete(userId); }
    },
    async loadReadNotices(userId) {
      if (!userId) return [];
      const raw = await storage.getItem(noticeKey(userId));
      if (!raw) return [];
      try { const value: unknown = JSON.parse(raw);
        return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
      } catch { return []; }
    },
    async saveReadNotices(userId, ids) {
      if (!userId) throw new Error("Falta una identidad ADMIN autorizada.");
      await storage.setItem(noticeKey(userId), JSON.stringify([...new Set(ids)]));
    },
  };
}

export function nextIncidentNumber(incidents: readonly SpaceIncident[]): number {
  return incidents.reduce((max, item) => Math.max(max, item.number), 0) + 1;
}
