import type { SpaceAttachment } from "./spatialTypes";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const DEFAULT_CAPTURE_ORIGINAL_BYTES = 120_000_000;
export const PC1_REVIEW_ORIGINAL_BYTES = 1_000_000_000;
/** Isolated development library capacity; archived originals never occupy a visible slot. */
export const CAPTURE_VIDEO_LIMIT = 30;

export function activeCaptureVideoIds(spaceId: string, local: readonly Pick<SpaceAttachment, 'id'>[],
  hosted: readonly Pick<SpaceAttachment, 'id'>[],
  trash: readonly { kind: string; spaceId: string; id: string }[]): Set<string> {
  const retired = new Set(trash.filter(row => row.kind === 'video' && row.spaceId === spaceId).map(row => row.id));
  return new Set([...local, ...hosted].filter(item => !retired.has(item.id)).map(item => item.id));
}

export function assertCaptureVideoSlot(ids: ReadonlySet<string>): void {
  if (ids.size >= CAPTURE_VIDEO_LIMIT)
    throw Error(`Máximo ${CAPTURE_VIDEO_LIMIT} vídeos visibles por espacio durante el desarrollo. Retira uno de la lista para liberar una plaza; el original se conservará.`);
}

export function captureQueueKey(userId: string, spaceId: string): string | null {
  return userId && uuid.test(spaceId) ? `go_espacios_capture_pending_v1:${userId}:${spaceId}` : null;
}

/** iOS may label a camera MOV as generic video; the server still verifies its bytes. */
export function captureVideoMime(mimeType: string | null | undefined, fileName: string | null | undefined): string {
  const mime = mimeType?.toLowerCase();
  if (/\.mov$/i.test(fileName ?? "")) return "video/quicktime";
  if (mime === "video/mp4" || mime === "video/quicktime") return mime;
  if (!mime || mime === "application/octet-stream" || mime === "video/x-m4v")
    return "video/mp4";
  return mime;
}

export function validCaptureItem(userId: string, item: SpaceAttachment): boolean {
  return item?.kind === "video" && item.phase === null
    && ["video/mp4", "video/quicktime"].includes(item.mimeType)
    && Number.isSafeInteger(item.bytes) && item.bytes > 0 && item.bytes <= PC1_REVIEW_ORIGINAL_BYTES
    && /^[a-z0-9][a-z0-9-]{0,119}$/.test(item.id)
    && item.fileKey === `go-espacios-demo/${encodeURIComponent(userId)}/${item.id}.${item.mimeType === "video/mp4" ? "mp4" : "mov"}`;
}

export function pendingCaptureItems(local: SpaceAttachment[], hosted: SpaceAttachment[]): SpaceAttachment[] {
  const stored = new Set(hosted.map(item => item.id));
  return local.filter(item => !stored.has(item.id));
}
