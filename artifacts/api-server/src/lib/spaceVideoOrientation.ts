export type VideoDimensions = { width: number; height: number };

export const KIRI_MAX_WIDTH = 1920;
export const KIRI_MAX_HEIGHT = 1080;
// Current mobile capture supports up to 4K; reject corrupt or extreme metadata before decoding.
export const MAX_SOURCE_VIDEO_DIMENSION = 3840;
export const MAX_SOURCE_VIDEO_PIXELS = 3840 * 2160;

export function normalizeVideoRotation(value: number | string | null | undefined): number {
  const parsed = Number(value ?? 0);
  if (!Number.isFinite(parsed)) return 0;
  const normalized = ((Math.round(parsed / 90) * 90 % 360) + 360) % 360;
  return normalized;
}

/** Display dimensions after applying the video's QuickTime/MP4 display matrix. */
export function displayVideoDimensions(width: number, height: number, rotation = 0): VideoDimensions {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1)
    throw Error("Dimensiones de vídeo no válidas.");
  const turn = normalizeVideoRotation(rotation);
  return turn === 90 || turn === 270 ? { width: height, height: width } : { width, height };
}

/** Fit a frame inside KIRI's documented 1920×1080 envelope without cropping it. */
export function fitVideoToKiriEnvelope(width: number, height: number): VideoDimensions {
  const display = displayVideoDimensions(width, height);
  if (display.width <= KIRI_MAX_WIDTH && display.height <= KIRI_MAX_HEIGHT) return display;
  const scale = Math.min(KIRI_MAX_WIDTH / display.width, KIRI_MAX_HEIGHT / display.height);
  const even = (value: number) => Math.max(2, Math.floor(value * scale / 2) * 2);
  let fittedWidth = even(display.width);
  let fittedHeight = even(display.height);
  while (fittedWidth > KIRI_MAX_WIDTH) fittedWidth -= 2;
  while (fittedHeight > KIRI_MAX_HEIGHT) fittedHeight -= 2;
  return { width: fittedWidth, height: fittedHeight };
}

export function isWithinKiriEnvelope(width: number, height: number): boolean {
  return Number.isSafeInteger(width) && Number.isSafeInteger(height)
    && width > 0 && height > 0 && width <= KIRI_MAX_WIDTH && height <= KIRI_MAX_HEIGHT;
}

export function isSupportedSourceResolution(width: number, height: number): boolean {
  return Number.isSafeInteger(width) && Number.isSafeInteger(height)
    && width > 0 && height > 0
    && width <= MAX_SOURCE_VIDEO_DIMENSION && height <= MAX_SOURCE_VIDEO_DIMENSION
    && width * height <= MAX_SOURCE_VIDEO_PIXELS;
}
