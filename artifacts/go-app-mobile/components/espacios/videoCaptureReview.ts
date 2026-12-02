import { createVideoPlayer } from "expo-video";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as FileSystem from "expo-file-system/legacy";
import { toByteArray } from "base64-js";
import { decode } from "jpeg-js";
import { assessFrame, summarizeVideoFrames, type VideoSampleReview } from "./captureGuideCore";

export type CapturedVideoReview = VideoSampleReview & {
  durationSeconds: number;
  width: number | null;
  height: number | null;
  bytes: number | null;
  horizontal: boolean | null;
};

/** Samples actual private video frames and media metadata on-device. No video or frame leaves the phone. */
export async function inspectVideoFrames(uri: string, durationSeconds: number): Promise<CapturedVideoReview> {
  if (!uri || !Number.isFinite(durationSeconds) || durationSeconds < 1)
    throw Error("No se pudo revisar este vídeo. Sigue guardado en GO y no se ha enviado.");

  const player = createVideoPlayer(uri);
  const temporaryUris: string[] = [];
  try {
    await waitUntilReady(player);
    const actualDuration = Number.isFinite(player.duration) && player.duration > 0
      ? player.duration : durationSeconds;
    const size = player.videoTrack?.size;
    const width = Number.isSafeInteger(size?.width) && (size?.width ?? 0) > 0 ? size!.width : null;
    const height = Number.isSafeInteger(size?.height) && (size?.height ?? 0) > 0 ? size!.height : null;
    const file = await FileSystem.getInfoAsync(uri);
    const bytes = file.exists && typeof file.size === "number" && file.size > 0 ? file.size : null;
    const times = [...new Set([0.1, 0.3, 0.5, 0.7, 0.9].map(fraction =>
      Math.min(actualDuration - 0.05, Math.max(0.05, actualDuration * fraction))))];
    const thumbnails = await player.generateThumbnailsAsync(times, { maxWidth: 256, maxHeight: 256 });
    if (thumbnails.length < 2) throw Error("No se obtuvieron suficientes imágenes del vídeo.");

    const frames = [];
    for (const thumbnail of thumbnails) {
      const image = await ImageManipulator.manipulate(thumbnail, { maxWidth: 256, maxHeight: 256 })
        .renderAsync();
      const saved = await image.saveAsync({ base64: true, compress: 0.8, format: SaveFormat.JPEG });
      if (saved.uri) temporaryUris.push(saved.uri);
      if (!saved.base64) throw Error("No se pudo leer una muestra del vídeo.");
      const pixels = decode(toByteArray(saved.base64), { useTArray: true });
      frames.push(assessFrame({ width: pixels.width, height: pixels.height, data: pixels.data }));
    }
    return { ...summarizeVideoFrames(frames), durationSeconds: actualDuration, width, height, bytes,
      horizontal: width === null || height === null ? null : width > height };
  } catch {
    throw Error("No se pudieron revisar imágenes del vídeo en este teléfono. El archivo sigue guardado en GO; no se ha enviado.");
  } finally {
    await Promise.all(temporaryUris.map(file => FileSystem.deleteAsync(file, { idempotent: true }).catch(() => {})));
    player.release();
  }
}

function waitUntilReady(player: ReturnType<typeof createVideoPlayer>): Promise<void> {
  if (player.status === "readyToPlay") return Promise.resolve();
  if (player.status === "error") return Promise.reject(Error("No se pudo abrir el vídeo."));
  return new Promise((resolve, reject) => {
    let settled = false;
    let subscription: { remove: () => void } | null = null;
    const timer = setTimeout(() => finish(Error("El vídeo tardó demasiado en abrirse.")), 20_000);
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      subscription?.remove();
      if (error) reject(error); else resolve();
    };
    subscription = player.addListener("statusChange", event => {
      if (event.status === "readyToPlay") finish();
      else if (event.status === "error") finish(Error("No se pudo abrir el vídeo."));
    });
    if (player.status === "readyToPlay") finish();
    else if (player.status === "error") finish(Error("No se pudo abrir el vídeo."));
  });
}
