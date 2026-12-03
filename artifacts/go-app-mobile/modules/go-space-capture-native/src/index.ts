import { requireOptionalNativeModule } from "expo";

export type NativeQualitySample = {
  version: 1; status: "sample"; sequence: number;
  captureTimestampSeconds: number; timestampBasis: "camera_monotonic";
  sourceWidth: number; sourceHeight: number; rotationDegrees: number;
  light: number; detail: number; edgeCoverage: number; valid: boolean;
  reason: "dark" | "bright" | "detail" | null; imageChange?: number | null;
  overlapVerified: false;
};
export type NativeQualityEvent = NativeQualitySample | {
  version: 1; status: "unavailable"; reason: "unsupported_output_combination" | "analysis_failed";
};

/** Runtime capability comes from the actual native binary, never an env flag or a timer. */
export function nativeFrameAnalysisAvailable(): boolean {
  try { return requireOptionalNativeModule("ExpoCamera")?.goFrameAnalysisVersion === 1; }
  catch { return false; }
}

export function validNativeQualitySample(value: unknown): value is NativeQualitySample {
  const sample = value as NativeQualitySample | null;
  return !!sample && sample.version === 1 && sample.status === "sample"
    && Number.isSafeInteger(sample.sequence) && sample.sequence > 0
    && [sample.captureTimestampSeconds, sample.sourceWidth, sample.sourceHeight, sample.light,
      sample.detail, sample.edgeCoverage, sample.rotationDegrees].every(Number.isFinite)
    && sample.sourceWidth >= 32 && sample.sourceHeight >= 32 && sample.light >= 0 && sample.light <= 255
    && sample.detail >= 0 && sample.edgeCoverage >= 0 && sample.edgeCoverage <= 1
    && sample.overlapVerified === false && sample.timestampBasis === "camera_monotonic"
    && [null, "dark", "bright", "detail"].includes(sample.reason)
    && sample.valid === (sample.reason === null);
}

/** Spread into CameraView only for a compiled binary advertising this extension. */
export function nativeFrameAnalysisProps(enabled: boolean, onEvent: (event: NativeQualityEvent) => void): {
  goFrameAnalysisEnabled?: boolean;
  onGoFrameQuality?: (event: { nativeEvent?: unknown } | NativeQualityEvent) => void;
} {
  if (!nativeFrameAnalysisAvailable()) return {};
  return { goFrameAnalysisEnabled: enabled, onGoFrameQuality(event) {
    const value = "nativeEvent" in event ? event.nativeEvent : event;
    if (validNativeQualitySample(value)) onEvent(value);
    else {
      const state = value as Partial<NativeQualityEvent> | undefined;
      if (state?.version === 1 && state.status === "unavailable"
        && ["unsupported_output_combination", "analysis_failed"].includes(state.reason ?? ""))
        onEvent(state as NativeQualityEvent);
    }
  } };
}
