import type { CameraPose, SurfaceAnchor, Vec3 } from "./spatialTypes";

export type SpaceAssetKind = "floorplan" | "mesh" | "panorama" | "photograph" | "video" | "splat";
export type SpaceAssetState = "captured" | "uploaded" | "processing" | "review" | "published" | "rejected";
export type SpaceAssetRecord = {
  id: string;
  spaceId: string;
  versionId: string;
  kind: SpaceAssetKind;
  state: SpaceAssetState;
  mimeType: string;
  bytes: number;
  privateObjectPath: string | null;
  coordinateFrameId: string | null;
  calibratedMeters: boolean;
  source: "device" | "import" | "reconstruction";
};

export type SpatialAnchorV2 = {
  spaceId: string;
  versionId: string;
  roomId: string | null;
  location:
    | { mode: "mesh3d"; frameId: string; surfaceId: string | null;
        point: Vec3; normal: Vec3; camera: CameraPose; calibratedMeters: boolean }
    | { mode: "plan2d"; assetId: string; page: number; u: number; v: number }
    | { mode: "panorama"; assetId: string; yawRadians: number; pitchRadians: number }
    | { mode: "photograph"; assetId: string; u: number; v: number };
};

export type SpaceCorrespondence = {
  sourceVersionId: string;
  targetVersionId: string;
  sourceFrameId: string;
  targetFrameId: string;
  verifiedAt: string;
  verifiedBy: string;
  transform: readonly number[]; // 4 × 4; never inferred from a photograph alone.
};

const finiteVec = (value: Vec3 | null | undefined) => !!value && [value.x, value.y, value.z].every(Number.isFinite);
const unit = (value: number) => Number.isFinite(value) && value >= 0 && value <= 1;
export function validSpatialAnchor(anchor: SpatialAnchorV2 | null | undefined): boolean {
  if (!anchor || !anchor.spaceId || !anchor.versionId || !anchor.location) return false;
  const loc = anchor.location;
  switch (loc.mode) {
    case "mesh3d": return !!loc.frameId && finiteVec(loc.point) && finiteVec(loc.normal)
      && finiteVec(loc.camera?.position) && !!loc.camera && Number.isFinite(loc.camera.yaw)
      && Number.isFinite(loc.camera.pitch) && Math.hypot(loc.normal.x, loc.normal.y, loc.normal.z) > 0;
    case "plan2d": return !!loc.assetId && Number.isInteger(loc.page) && loc.page >= 1 && unit(loc.u) && unit(loc.v);
    case "panorama": return !!loc.assetId && Number.isFinite(loc.yawRadians)
      && Math.abs(loc.yawRadians) <= Math.PI && Number.isFinite(loc.pitchRadians)
      && Math.abs(loc.pitchRadians) <= Math.PI / 2;
    case "photograph": return !!loc.assetId && unit(loc.u) && unit(loc.v);
  }
}

/** Existing 88 m² DEMO is geometry based, but its dimensions are illustrative, not measured. */
export function demoAnchorContract(anchor: SurfaceAnchor): SpatialAnchorV2 {
  return { spaceId: anchor.homeId, versionId: anchor.modelVersion, roomId: anchor.roomId,
    location: { mode: "mesh3d", frameId: anchor.modelVersion, surfaceId: anchor.surfaceId,
      point: anchor.point, normal: anchor.normal, camera: anchor.camera, calibratedMeters: false } };
}

/** Cross-version anchors require an explicit verified transform; no guessed correspondence. */
export function canTransferMeshAnchor(anchor: SpatialAnchorV2, targetVersionId: string,
  correspondence: SpaceCorrespondence | null): boolean {
  return anchor.location.mode === "mesh3d" && !!correspondence
    && correspondence.sourceVersionId === anchor.versionId
    && correspondence.sourceFrameId === anchor.location.frameId
    && correspondence.targetVersionId === targetVersionId
    && !!correspondence.targetFrameId && !!correspondence.verifiedBy
    && Number.isFinite(Date.parse(correspondence.verifiedAt))
    && correspondence.transform.length === 16
    && correspondence.transform.every(Number.isFinite);
}
