import * as FileSystem from "expo-file-system/legacy";
import type { SpaceAttachment } from "./spatialTypes";
import { DEFAULT_CAPTURE_ORIGINAL_BYTES, PC1_REVIEW_ORIGINAL_BYTES } from './spaceCaptureQueue';

type Kind = SpaceAttachment["kind"];
const formats: Record<string, { kind: Kind; extension: string; maxBytes: number }> = {
  "image/jpeg": { kind: "photo", extension: "jpg", maxBytes: 8_000_000 },
  "image/png": { kind: "photo", extension: "png", maxBytes: 8_000_000 },
  "image/webp": { kind: "photo", extension: "webp", maxBytes: 8_000_000 },
  "image/heic": { kind: "photo", extension: "heic", maxBytes: 8_000_000 },
  "video/mp4": { kind: "video", extension: "mp4", maxBytes: 40_000_000 },
  "video/quicktime": { kind: "video", extension: "mov", maxBytes: 40_000_000 },
  "application/pdf": { kind: "document", extension: "pdf", maxBytes: 10_000_000 },
};
const accountDir = (userId: string) => `go-espacios-demo/${encodeURIComponent(userId)}/`;
const root = () => {
  if (!FileSystem.documentDirectory) throw new Error("No hay almacenamiento persistente disponible en este dispositivo.");
  return FileSystem.documentDirectory;
};
const safeKey = (userId: string, key: string) =>
  !!userId && key.startsWith(accountDir(userId)) && /^go-espacios-demo\/[^/]+\/[a-z0-9-]+\.(?:jpg|png|webp|heic|mp4|mov|pdf)$/.test(key);

/** Files live in the app's document directory; records store relative keys, never temporary picker URIs. */
export async function copySpaceMedia(userId: string, sourceUri: string, name: string, mimeType: string,
  phase: SpaceAttachment["phase"], dimensions?: { width: number; height: number; durationSeconds?: number },
  captureSource = false, originalLimit = DEFAULT_CAPTURE_ORIGINAL_BYTES): Promise<SpaceAttachment> {
  if (!userId || !/^(file|content):\/\//.test(sourceUri)) throw new Error("El archivo seleccionado no es local.");
  const format = formats[mimeType.toLowerCase()];
  if (!format) throw new Error("Formato no admitido. Usa JPEG, PNG, WebP, HEIC, MP4, MOV o PDF.");
  if(captureSource && (!Number.isSafeInteger(originalLimit) || originalLimit < 1 || originalLimit > PC1_REVIEW_ORIGINAL_BYTES))
    throw new Error('No se pudo verificar el límite del original.');
  if (format.kind === "document" && phase) throw new Error("La fase antes/después solo corresponde a fotografías o vídeos.");
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  const directory = accountDir(userId), fileKey = `${directory}${id}.${format.extension}`;
  const destination = root() + fileKey;
  await FileSystem.makeDirectoryAsync(root() + directory, { intermediates: true });
  try {
    await FileSystem.copyAsync({ from: sourceUri, to: destination });
    const saved = await FileSystem.getInfoAsync(destination);
    const maxBytes = captureSource && format.kind === "video" ? originalLimit : format.maxBytes;
    if (!saved.exists || typeof saved.size !== "number" || saved.size < 1 || saved.size > maxBytes)
      throw new Error(`El archivo no se pudo conservar o supera ${Math.round(maxBytes / 1_000_000)} MB.`);
    return { id, kind: format.kind, phase, fileKey, name: name.trim().slice(0, 100) || `archivo.${format.extension}`,
      mimeType: mimeType.toLowerCase(), bytes: saved.size, createdAt: new Date().toISOString(),
      ...(dimensions?.width && dimensions?.height ? { width: dimensions.width, height: dimensions.height } : {}),
      ...(format.kind === "video" && dimensions?.durationSeconds ? { durationSeconds: dimensions.durationSeconds } : {}) };
  } catch (cause) {
    await FileSystem.deleteAsync(destination, { idempotent: true }).catch(() => {});
    throw cause;
  }
}

export function spaceMediaUri(userId: string, attachment: SpaceAttachment): string | null {
  return safeKey(userId, attachment.fileKey) ? root() + attachment.fileKey : null;
}

export async function deleteSpaceMedia(userId: string, attachment: SpaceAttachment): Promise<void> {
  const uri = spaceMediaUri(userId, attachment);
  if (!uri) throw new Error("El archivo no pertenece a esta cuenta.");
  await FileSystem.deleteAsync(uri, { idempotent: true });
}

export async function spaceMediaExists(userId: string, attachment: SpaceAttachment): Promise<boolean> {
  const uri = spaceMediaUri(userId, attachment);
  if (!uri) return false;
  return (await FileSystem.getInfoAsync(uri)).exists;
}
