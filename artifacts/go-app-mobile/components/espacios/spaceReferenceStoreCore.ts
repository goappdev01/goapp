import type { SpaceAttachment } from "./spatialTypes";
import type { LocalStoragePort } from "./incidentRepositoryCore";

export type SpaceDocumentType = "manual" | "certificate" | "warranty" | "other";
export type SpaceReference = { usage: "plan" | "photo" | "document";
  documentType?: SpaceDocumentType; attachment: SpaceAttachment };
const key = (userId: string) => `go_espacios_references_demo_v1:${userId}`;
const validFor = (userId: string, value: unknown): value is SpaceReference => {
  if (!value || typeof value !== "object") return false;
  const row = value as Partial<SpaceReference>, file = row.attachment;
  return (row.usage === "plan" || row.usage === "photo" || row.usage === "document") && !!file
    && typeof file.id === "string" && typeof file.fileKey === "string"
    && file.fileKey.startsWith(`go-espacios-demo/${encodeURIComponent(userId)}/`)
    && /^go-espacios-demo\/[^/]+\/[a-z0-9-]+\.(?:jpg|png|webp|heic|pdf)$/.test(file.fileKey)
    && (row.usage === "photo" ? file.kind === "photo" : row.usage === "document"
      ? file.kind === "document" && ["manual", "certificate", "warranty", "other"].includes(row.documentType ?? "")
      : file.kind === "photo" || file.kind === "document");
};

export function createSpaceReferenceStore(storage: LocalStoragePort) {
  const writes = new Map<string, Promise<void>>();
  return {
    async load(userId: string): Promise<SpaceReference[]> {
      if (!userId) return [];
      await writes.get(userId)?.catch(() => {});
      const raw = await storage.getItem(key(userId));
      if (!raw) return [];
      try { const value: unknown = JSON.parse(raw);
        return Array.isArray(value) ? value.filter(item => validFor(userId, item)) : [];
      } catch { return []; }
    },
    async save(userId: string, rows: SpaceReference[]): Promise<void> {
      if (!userId || rows.some(item => !validFor(userId, item))) throw new Error("Referencia DEMO inválida o de otra cuenta.");
      if (new Set(rows.map(item => item.attachment.id)).size !== rows.length) throw new Error("Hay archivos duplicados.");
      const previous = writes.get(userId) ?? Promise.resolve();
      const next = previous.catch(() => {}).then(() => storage.setItem(key(userId), JSON.stringify(rows)));
      writes.set(userId, next);
      try { await next; } finally { if (writes.get(userId) === next) writes.delete(userId); }
    },
  };
}
