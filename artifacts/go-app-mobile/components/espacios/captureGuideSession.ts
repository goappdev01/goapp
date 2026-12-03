import { angularCell, GUIDE_SECTORS, type FrameChecks, type GuideCell, type MotionGuidance } from "./captureGuideCore";

export type GuideEvidence = { at: number; sector: number; motion: MotionGuidance; frame: FrameChecks };
export type GuidePose = { at: number; sector: number; motion: MotionGuidance };
export type GuideSector = { state: GuideCell; goodTimes: number[]; attempted: boolean };
export const GUIDE_HOLD_SECONDS = 3;
export const newGuideSession = (): GuideSector[] => Array.from({ length: GUIDE_SECTORS },
  () => ({ state: "pending", goodTimes: [], attempted: false }));

/** Expo normalises yaw positive counterclockwise; the on-screen ring advances clockwise. */
export const directionSector = (yaw: number, originYaw: number) => angularCell(-yaw, 0, -originYaw, 0) % GUIDE_SECTORS;

/** Monotone acceptance: neither a new direction nor a later poor sample revokes evidence. */
export function acceptGuideEvidence(session: GuideSector[], evidence: GuideEvidence): GuideSector[] {
  if (!Number.isInteger(evidence.sector) || evidence.sector < 0 || evidence.sector >= session.length
    || !Number.isFinite(evidence.at)) return session;
  return session.map((cell, index) => {
    if (index !== evidence.sector || cell.state === "validated") return cell;
    const good = evidence.frame.valid && evidence.motion === "stable";
    const goodTimes = good && cell.goodTimes.every(at => Math.abs(at - evidence.at) >= 0.8)
      ? [...cell.goodTimes, evidence.at] : cell.goodTimes;
    return { state: goodTimes.length >= 2 ? "validated" : "insufficient", goodTimes, attempted: true };
  });
}

export function nextGuideDirection(session: GuideSector[], active: number | null, recorded: number[] = []): {
  target: number | null; direction: "left" | "right" | "hold" | "complete" | "unknown";
} {
  if (session.every(cell => cell.state === "validated")) return { target: null, direction: "complete" };
  if (active === null) return { target: null, direction: "unknown" };
  const needsView = (index: number) => session[index].state !== "validated" && !recorded.includes(index);
  if (needsView(active)) return { target: active, direction: "hold" };
  for (let step = 1; step <= session.length / 2; step++) {
    const right = (active + step) % session.length, left = (active - step + session.length) % session.length;
    if (needsView(right)) return { target: right, direction: "right" };
    if (needsView(left)) return { target: left, direction: "left" };
  }
  return { target: null, direction: "unknown" };
}

/** A timer or a visited direction alone never calls acceptGuideEvidence. */
export function poseForFrame(poses: GuidePose[], actualTime: number): GuidePose | null {
  if (!Number.isFinite(actualTime)) return null;
  const nearby = poses.filter(p => Math.abs(p.at - actualTime) <= 0.4);
  if (nearby.length < 2 || nearby.some(p => p.sector !== nearby[0].sector)) return null;
  return { at: actualTime, sector: nearby[0].sector,
    motion: nearby.every(p => p.motion === "stable") ? "stable" : "moving" };
}

export function videoReviewWindows(duration: number): number[][] {
  if (!Number.isFinite(duration) || duration < 1) return [];
  const count = Math.min(24, Math.max(2, Math.ceil(duration / 3)));
  return Array.from({ length: count }, (_, index) => {
    const center = duration * (index + 0.5) / count;
    return [...new Set([-0.35, 0, 0.35].map(delta =>
      Math.round(Math.max(0.05, Math.min(duration - 0.05, center + delta)) * 1000) / 1000))];
  });
}

export type VoiceLedger = { lastAt: number; spoken: Record<string, number> };
export function permitGuideVoice(ledger: VoiceLedger, key: string, now: number): boolean {
  if (now - ledger.lastAt < 20_000 || key in ledger.spoken && now - ledger.spoken[key] < 60_000) return false;
  ledger.lastAt = now; ledger.spoken[key] = now; return true;
}

export type QualitySignal = { reason: FrameChecks["reason"]; since: number; lastAt: number };
/** A brief low-detail view is a visual hint, not a reason to interrupt the user by voice. */
export function sustainedQualityCorrection(signal: QualitySignal, reason: FrameChecks["reason"], now: number): boolean {
  if (!reason) { signal.reason = null; signal.since = now; signal.lastAt = now; return false; }
  if (reason !== signal.reason || now - signal.lastAt > 4000) {
    signal.reason = reason; signal.since = now;
  }
  signal.lastAt = now;
  return now - signal.since >= 2500;
}
