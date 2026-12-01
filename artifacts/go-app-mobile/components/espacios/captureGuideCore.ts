/** Local, provider-independent capture checks. A green cell means its sampled image passed
 * these checks; it does not certify geometric reconstruction or metric accuracy. */
export type CaptureFrame = { width: number; height: number; data: Uint8Array };
export type FrameChecks = { light: number; clipped: number; detail: number; valid: boolean;
  reason: "dark" | "bright" | "blur" | null; signature: number[] };
export type GuideCell = "pending" | "insufficient" | "validated";
export const GUIDE_SECTORS = 12;
export const GUIDE_BANDS = 3;

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const luminance = (data: Uint8Array, offset: number) =>
  (77 * data[offset] + 150 * data[offset + 1] + 29 * data[offset + 2]) / 256;

export function assessFrame(frame: CaptureFrame): FrameChecks {
  const { width, height, data } = frame;
  if (width < 32 || height < 32 || data.length < width * height * 4)
    throw Error("No se pudo analizar la imagen de la cámara.");
  let sum = 0, clipped = 0, detail = 0, count = 0;
  const signature: number[] = [];
  for (let gy = 0; gy < 12; gy++) for (let gx = 0; gx < 16; gx++) {
    const x = clamp(Math.floor((gx + 0.5) * width / 16), 1, width - 2);
    const y = clamp(Math.floor((gy + 0.5) * height / 12), 1, height - 2);
    const p = (y * width + x) * 4;
    const value = luminance(data, p);
    sum += value; clipped += value < 22 || value > 240 ? 1 : 0;
    const horizontal = Math.abs(luminance(data, p - 4) - luminance(data, p + 4));
    const vertical = Math.abs(luminance(data, p - width * 4) - luminance(data, p + width * 4));
    detail += (horizontal + vertical) / 2;
    signature.push(Math.round(value)); count++;
  }
  const light = sum / count, clippedRatio = clipped / count, edge = detail / count;
  const reason = light < 55 ? "dark" : light > 220 || clippedRatio > 0.48 ? "bright"
    : edge < 8 ? "blur" : null;
  return { light, clipped: clippedRatio, detail: edge, valid: !reason, reason, signature };
}

/** Image difference is a conservative overlap hint, not feature matching or a depth estimate. */
export function imageChange(a: number[], b: number[]): number {
  if (a.length !== b.length || !a.length) return 1;
  return a.reduce((sum, value, index) => sum + Math.abs(value - b[index]), 0) / (a.length * 255);
}

export function angularCell(yawRadians: number, pitchRadians: number,
  originYaw: number, originPitch: number): number {
  const relativeYaw = ((yawRadians - originYaw) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
  const sector = Math.floor((relativeYaw + Math.PI / GUIDE_SECTORS) /
    (2 * Math.PI / GUIDE_SECTORS)) % GUIDE_SECTORS;
  const pitch = pitchRadians - originPitch;
  const band = pitch < -Math.PI / 9 ? 0 : pitch > Math.PI / 9 ? 2 : 1;
  return band * GUIDE_SECTORS + sector;
}

export function nextGuideHint(cells: GuideCell[]): string {
  const missing = cells.filter(cell => cell !== "validated").length;
  if (!missing) return "Las vistas comprobadas cubren las direcciones previstas. Revisa antes de grabar el vídeo.";
  const centerMissing = cells.slice(GUIDE_SECTORS, GUIDE_SECTORS * 2)
    .some(cell => cell !== "validated");
  return centerMissing ? "Gira despacio y camina lateralmente para mostrar otra perspectiva."
    : "Inclina el móvil para revisar suelo y techo; avanza despacio.";
}
