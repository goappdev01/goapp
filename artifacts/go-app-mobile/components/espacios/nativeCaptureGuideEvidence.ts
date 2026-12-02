import type { NativeQualitySample } from "../../modules/go-space-capture-native/src";
import { poseForFrame, type GuideEvidence, type GuidePose } from "./captureGuideSession";

export type NativeEvidenceClock = { sequence: number; cameraTime: number; wallOffset: number | null };
export const newNativeEvidenceClock = (): NativeEvidenceClock => ({ sequence: 0, cameraTime: -Infinity, wallOffset: null });

/** Fail closed if camera and sensor clocks do not agree at runtime. No Date.now→video guess. */
export function nativeGuideEvidence(sample: NativeQualitySample, poses: GuidePose[], clock: NativeEvidenceClock,
  wallSeconds: number): GuideEvidence | null {
  if (sample.sequence <= clock.sequence || sample.captureTimestampSeconds <= clock.cameraTime) return null;
  clock.sequence = sample.sequence; clock.cameraTime = sample.captureTimestampSeconds;
  const latest = poses.at(-1);
  if (!latest || Math.abs(latest.at - sample.captureTimestampSeconds) > 0.4) return null;
  const pose = poseForFrame(poses, sample.captureTimestampSeconds);
  if (!pose) return null;
  clock.wallOffset ??= wallSeconds - sample.captureTimestampSeconds;
  const at = sample.captureTimestampSeconds + clock.wallOffset;
  if (Math.abs(at - wallSeconds) > 0.6) return null;
  return { at, sector: pose.sector, motion: pose.motion, frame: {
    light: sample.light, detail: sample.detail, edgeCoverage: sample.edgeCoverage,
    clipped: 0, valid: sample.valid, reason: sample.reason === "detail" ? "blur" : sample.reason,
    // Native imageChange is only a visual-change signal; no fabricated signature/overlap.
    signature: [],
  } };
}
