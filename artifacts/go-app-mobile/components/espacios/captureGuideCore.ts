/** Local, provider-independent capture checks. A green cell means its sampled image passed
 * these checks; it does not certify geometric reconstruction or metric accuracy. */
export type CaptureFrame = { width: number; height: number; data: Uint8Array };
export type FrameChecks = { light: number; clipped: number; detail: number; valid: boolean;
  reason: "dark" | "bright" | "blur" | null; signature: number[]; edgeCoverage?: number };
export type GuideCell = "pending" | "insufficient" | "validated" | "failed";
export type MotionGuidance = "stable" | "moving" | "unavailable";
export type VideoSampleReview = {
  sampleCount: number;
  validFrames: number;
  visualChanges: number;
  invalidReasons: Record<"dark" | "bright" | "blur", number>;
  needsAttention: boolean;
};
export const GUIDE_SECTORS = 12;
export const GUIDE_BANDS = 3;

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const luminance = (data: Uint8Array, offset: number) =>
  (77 * data[offset] + 150 * data[offset + 1] + 29 * data[offset + 2]) / 256;

export function assessFrame(frame: CaptureFrame): FrameChecks {
  const { width, height, data } = frame;
  if (width < 32 || height < 32 || data.length < width * height * 4)
    throw Error("No se pudo analizar la imagen de la cámara.");
  let sum = 0, clipped = 0, bright = 0, count = 0;
  const signature: number[] = [];
  for (let gy = 0; gy < 12; gy++) for (let gx = 0; gx < 16; gx++) {
    const x = clamp(Math.floor((gx + 0.5) * width / 16), 1, width - 2);
    const y = clamp(Math.floor((gy + 0.5) * height / 12), 1, height - 2);
    const p = (y * width + x) * 4;
    const value = luminance(data, p);
    sum += value; clipped += value < 22 || value > 240 ? 1 : 0;
    bright += value > 240 ? 1 : 0;
    signature.push(Math.round(value)); count++;
  }
  // Measure edges throughout the image. A sparse 16×12 grid missed door/window edges in
  // real interior frames; average edge strength also penalised large plain walls.
  let edgeSum = 0, edgeCount = 0, strongEdges = 0;
  for (let y = 2; y < height - 2; y += 2) for (let x = 2; x < width - 2; x += 2) {
    const p = (y * width + x) * 4;
    const edge = Math.max(Math.abs(luminance(data, p - 4) - luminance(data, p + 4)),
      Math.abs(luminance(data, p - width * 4) - luminance(data, p + width * 4)));
    edgeSum += edge; edgeCount++; if (edge >= 20) strongEdges++;
  }
  const light = sum / count, clippedRatio = clipped / count, edge = edgeSum / edgeCount;
  const edgeCoverage = strongEdges / edgeCount;
  // `blur` is a legacy storage key meaning insufficient visible detail, not a focus diagnosis.
  const reason = light < 55 ? "dark" : light > 220 || bright / count > 0.48 ? "bright"
    : edgeCoverage < 0.03 || edge < 3 ? "blur" : null;
  return { light, clipped: clippedRatio, detail: edge, edgeCoverage, valid: !reason, reason, signature };
}

/** Image difference is a conservative overlap hint, not feature matching or a depth estimate. */
export function imageChange(a: number[], b: number[]): number {
  if (a.length !== b.length || !a.length) return 1;
  return a.reduce((sum, value, index) => sum + Math.abs(value - b[index]), 0) / (a.length * 255);
}

/** Uses the same conservative sensor limits as the still-image guide. This describes motion only. */
export function assessMotion(rotationRate: { alpha: number; beta: number; gamma: number } | null | undefined,
  acceleration: { x: number; y: number; z: number } | null | undefined): MotionGuidance {
  if (!rotationRate || ![rotationRate.alpha, rotationRate.beta, rotationRate.gamma].every(Number.isFinite))
    return "unavailable";
  const speed = Math.hypot(rotationRate.alpha, rotationRate.beta, rotationRate.gamma);
  const movement = acceleration && [acceleration.x, acceleration.y, acceleration.z].every(Number.isFinite)
    ? Math.hypot(acceleration.x, acceleration.y, acceleration.z) : 0;
  return speed > 24 || movement > 2.5 ? "moving" : "stable";
}

/** A green mark means one real, well-lit/detailed image was sampled while motion was stable.
 * It is a view-quality check only; it never certifies room coverage or reconstruction overlap. */
export function classifyGuideSample(frame: FrameChecks, motion: MotionGuidance): GuideCell {
  if (!frame.valid) return "failed";
  if (motion !== "stable") return "insufficient";
  return "validated";
}

/** Summarizes sampled video frames; it deliberately never claims room-surface coverage. */
export function summarizeVideoFrames(frames: FrameChecks[]): VideoSampleReview {
  const invalidReasons: VideoSampleReview["invalidReasons"] = { dark: 0, bright: 0, blur: 0 };
  for (const frame of frames) if (frame.reason) invalidReasons[frame.reason]++;
  const visualChanges = frames.slice(1).filter((frame, index) =>
    imageChange(frames[index].signature, frame.signature) > 0.015).length;
  const validFrames = frames.filter(frame => frame.valid).length;
  return {
    sampleCount: frames.length,
    validFrames,
    visualChanges,
    invalidReasons,
    needsAttention: frames.length < 2 || validFrames !== frames.length || visualChanges === 0,
  };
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
  if (!missing) return "Las vistas de referencia pasaron las comprobaciones. Aún no se ha verificado la cobertura de superficies.";
  const centerMissing = cells.slice(GUIDE_SECTORS, GUIDE_SECTORS * 2)
    .some(cell => cell !== "validated");
  return centerMissing ? "Gira despacio y camina lateralmente para mostrar otra perspectiva."
    : "Inclina el móvil para revisar suelo y techo; avanza despacio.";
}
