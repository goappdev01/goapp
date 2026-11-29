import type { SpaceAttachment } from "./spatialTypes";

export function validCaptureItem(userId: string, item: SpaceAttachment): boolean {
  return item?.kind === "video" && item.phase === null
    && ["video/mp4", "video/quicktime"].includes(item.mimeType)
    && Number.isSafeInteger(item.bytes) && item.bytes > 0 && item.bytes <= 40_000_000
    && /^[a-z0-9][a-z0-9-]{0,119}$/.test(item.id)
    && item.fileKey === `go-espacios-demo/${encodeURIComponent(userId)}/${item.id}.${item.mimeType === "video/mp4" ? "mp4" : "mov"}`;
}

export function pendingCaptureItems(local: SpaceAttachment[], hosted: SpaceAttachment[]): SpaceAttachment[] {
  const stored = new Set(hosted.map(item => item.id));
  return local.filter(item => !stored.has(item.id));
}
