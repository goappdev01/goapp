import { createVideoPlayer } from "expo-video";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as FileSystem from "expo-file-system/legacy";
import { toByteArray } from "base64-js";
import { decode } from "jpeg-js";
import { assessFrame, summarizeVideoFrames, type FrameChecks, type VideoSampleReview } from "./captureGuideCore";
import { poseForFrame, videoReviewWindows, type GuideEvidence, type GuidePose } from "./captureGuideSession";

export type CapturedVideoReview = VideoSampleReview & {
  durationSeconds: number;
  width: number | null;
  height: number | null;
  bytes: number | null;
  horizontal: boolean | null;
  encodedWidth: number | null;
  encodedHeight: number | null;
  candidateCount: number;
  extractionFailures: number;
  analysisFailures: number;
  extractedFrames: number;
  acceptedFrames: number;
  rejectedFrames: number;
  candidateReasons: VideoSampleReview["invalidReasons"];
  acceptedWindows: number;
  reviewedWindows: number;
  evidence: GuideEvidence[];
  observations: { requestedTime: number; actualTime: number | null; reason: FrameChecks["reason"];
    light: number; detail: number; edgeCoverage?: number }[];
  coverageVerified: false;
  overlapVerified: false;
};
export type CaptureReviewOptions = { poses?: GuidePose[]; onProgress?: (done: number, total: number) => void };

export function describeVideoReview(review: CapturedVideoReview): string {
  const reasons = review.candidateReasons ?? review.invalidReasons;
  const issues = [reasons.dark && `${reasons.dark} con poca luz`,
    reasons.bright && `${reasons.bright} con exceso de luz`,
    reasons.blur && `${reasons.blur} con poco detalle`,
    review.extractionFailures && `${review.extractionFailures} imágenes no se pudieron extraer`,
    review.analysisFailures && `${review.analysisFailures} imágenes no se pudieron analizar`].filter(Boolean);
  return `${review.acceptedWindows}/${review.reviewedWindows} intervalos con luz y detalle; ${review.extractedFrames ?? review.sampleCount} imágenes extraídas, ${review.acceptedFrames ?? review.validFrames} aceptadas y ${review.rejectedFrames ?? review.sampleCount - review.validFrames} por revisar.`
    + (issues.length ? ` Revisar: ${issues.join("; ")}.` : "")
    + (review.visualChanges === 0 ? " Las imágenes muestran poco cambio de perspectiva." : "")
    + " La cobertura y el solapamiento 3D no están verificados.";
}

/** Samples actual private video frames and media metadata on-device. No video or frame leaves the phone. */
export async function inspectVideoFrames(uri: string, durationSeconds: number,
  options: CaptureReviewOptions = {}): Promise<CapturedVideoReview> {
  if (!uri || !Number.isFinite(durationSeconds) || durationSeconds < 1)
    throw Error("No se pudo revisar este vídeo. Sigue guardado en GO y no se ha enviado.");

  const player = createVideoPlayer(uri);
  const temporaryUris: string[] = [];
  try {
    await waitUntilReady(player);
    const actualDuration = Number.isFinite(player.duration) && player.duration > 0
      ? player.duration : durationSeconds;
    const size = player.videoTrack?.size;
    const encodedWidth = Number.isSafeInteger(size?.width) && (size?.width ?? 0) > 0 ? size!.width : null;
    const encodedHeight = Number.isSafeInteger(size?.height) && (size?.height ?? 0) > 0 ? size!.height : null;
    let width = encodedWidth, height = encodedHeight, orientationChecked = false;
    const file = await FileSystem.getInfoAsync(uri);
    const bytes = file.exists && typeof file.size === "number" && file.size > 0 ? file.size : null;
    const windows = videoReviewWindows(actualDuration);
    const frames: FrameChecks[] = [], evidence: GuideEvidence[] = [];
    const observations: CapturedVideoReview["observations"] = [];
    let extractionFailures = 0, analysisFailures = 0, extractedFrames = 0, candidateCount = 0;
    const candidateReasons = { dark: 0, bright: 0, blur: 0 };
    for (const [index, times] of windows.entries()) {
      const candidates: FrameChecks[] = [];
      // One native thumbnail at a time bounds memory and isolates an extraction failure.
      for (const time of times) {
        candidateCount++;
        let thumbnail: Awaited<ReturnType<typeof player.generateThumbnailsAsync>>[number] | undefined;
        let context: ReturnType<typeof ImageManipulator.manipulate> | undefined;
        let image: Awaited<ReturnType<ReturnType<typeof ImageManipulator.manipulate>["renderAsync"]>> | undefined;
        let extracted = false;
        try {
          [thumbnail] = await player.generateThumbnailsAsync(time, { maxWidth: 256, maxHeight: 256 });
          if (!thumbnail) throw Error("Falta fotograma");
          extracted = true; extractedFrames++;
          // iOS VideoTrack reports naturalSize; thumbnails apply preferredTransform.
          if (!orientationChecked && width && height && thumbnail.width > 0 && thumbnail.height > 0) {
            if ((width > height) !== (thumbnail.width > thumbnail.height)) [width, height] = [height, width];
            orientationChecked = true;
          }
          context = ImageManipulator.manipulate(thumbnail, { maxWidth: 256, maxHeight: 256 });
          image = await context.renderAsync();
          const saved = await image.saveAsync({ base64: true, compress: 0.9, format: SaveFormat.JPEG });
          if (saved.uri) temporaryUris.push(saved.uri);
          if (!saved.base64) throw Error("Falta imagen");
          const pixels = decode(toByteArray(saved.base64), { useTArray: true });
          const frame = assessFrame(pixels);
          if (frame.reason) candidateReasons[frame.reason]++;
          candidates.push(frame);
          const actualTime = Number.isFinite(thumbnail.actualTime) ? thumbnail.actualTime : null;
          observations.push({ requestedTime: time, actualTime, reason: frame.reason,
            light: frame.light, detail: frame.detail, edgeCoverage: frame.edgeCoverage });
          // Old videos without recorded sensor timestamps get quality results, never invented sectors.
          const pose = actualTime === null ? null : poseForFrame(options.poses ?? [], actualTime);
          if (pose) evidence.push({ ...pose, frame });
        } catch { if (extracted) analysisFailures++; else extractionFailures++; }
        finally { image?.release(); context?.release(); thumbnail?.release(); }
      }
      const best = candidates.sort((a, b) => Number(b.valid) - Number(a.valid) || b.detail - a.detail)[0];
      if (best) frames.push(best);
      options.onProgress?.(index + 1, windows.length);
    }
    if (frames.length < 2) throw Error("No se obtuvieron suficientes imágenes del vídeo.");
    const review: CapturedVideoReview = { ...summarizeVideoFrames(frames), durationSeconds: actualDuration,
      width, height, encodedWidth, encodedHeight, bytes,
      horizontal: !orientationChecked ? null : width! > height!,
      candidateCount, extractionFailures, analysisFailures, extractedFrames,
      acceptedFrames: observations.filter(frame => !frame.reason).length,
      rejectedFrames: observations.filter(frame => !!frame.reason).length, candidateReasons,
      acceptedWindows: frames.filter(frame => frame.valid).length,
      reviewedWindows: windows.length, evidence, observations, coverageVerified: false, overlapVerified: false };
    review.needsAttention ||= extractionFailures > 0 || analysisFailures > 0 || frames.length !== windows.length;
    // Private diagnostic sidecar: pixels/video are not modified or uploaded by this review.
    if (FileSystem.documentDirectory && uri.startsWith(FileSystem.documentDirectory))
      await FileSystem.writeAsStringAsync(`${uri}.capture-review-v2.json`, JSON.stringify({
        version: 2, reviewedAt: new Date().toISOString(), ...review, poses: options.poses ?? [],
      })).catch(() => {});
    return review;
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
