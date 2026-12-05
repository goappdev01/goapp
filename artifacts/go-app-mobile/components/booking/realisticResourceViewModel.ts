import type { RealisticBookingModel, RealisticResourceBinding } from '../../data/realisticBookingContract';
import type { SpatialAnchorV2 } from '../espacios/spaceAssetContract';
import { validSpatialAnchor } from '../espacios/spaceAssetContract';

export type ResourceAvailability = 'available' | 'occupied' | 'unavailable' | 'unknown';
export const RESOURCE_AVAILABILITY = {
  available: { color: '#16a34a', label: 'Disponible' },
  occupied: { color: '#dc2626', label: 'Ocupado' },
  unavailable: { color: '#64748b', label: 'No reservable' },
  unknown: { color: '#a16207', label: 'Consultar disponibilidad' },
} as const;

/** Layout status never substitutes availability for a selected date, time and service. */
export function resourceAvailability(reservable: boolean, value?: ResourceAvailability): ResourceAvailability {
  return !reservable ? 'unavailable' : value && Object.hasOwn(RESOURCE_AVAILABILITY, value) ? value : 'unknown';
}

/** Runtime messages are untrusted; reject malformed, stale and cross-version coordinates. */
export function resourceAnchorMatches(value: unknown, model: Pick<RealisticBookingModel, 'spaceId' | 'versionId'>): value is SpatialAnchorV2 {
  if (!value || typeof value !== 'object') return false;
  const anchor = value as SpatialAnchorV2;
  if (anchor.spaceId !== model.spaceId || anchor.versionId !== model.versionId
    || !anchor.location || anchor.location.mode !== 'mesh3d'
    || anchor.location.frameId !== model.versionId || !anchor.location.point || !anchor.location.normal
    || !anchor.location.camera || !anchor.location.camera.position) return false;
  return validSpatialAnchor(anchor);
}

export function activeResourceBindings(model: RealisticBookingModel | null,
  bindings: readonly RealisticResourceBinding[], resourceIds: readonly string[], owner: boolean): RealisticResourceBinding[] {
  if (!model || model.state === 'retirado' || (!owner && (!model.authorized || model.state !== 'publicado_dev'))) return [];
  const seen = new Set<string>();
  return bindings.filter(binding => {
    if (!resourceIds.includes(binding.resourceId) || seen.has(binding.resourceId)
      || binding.modelVersionId !== model.versionId || !resourceAnchorMatches(binding.anchor, model)
      || (!owner && !binding.reviewed)) return false;
    seen.add(binding.resourceId); return true;
  });
}

export function resourceModelCanOpen(model: RealisticBookingModel | null, sourceUrl: string | null | undefined,
  owner: boolean): boolean {
  // Owner access is already gated by the authenticated configuration panel. `authorized`
  // records the separate publication approval, so an unpublished draft remains reviewable.
  if (!model || model.state === 'retirado' || (!owner && (!model.authorized || model.state !== 'publicado_dev')) || !sourceUrl) return false;
  if (sourceUrl.startsWith('data:model/gltf-binary;base64,')) return model.assetRef === 'test-room-v1';
  try { const url = new URL(sourceUrl); return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password; }
  catch { return false; }
}

export type ResourceViewerMessage =
  | { kind: 'ready' }
  | { kind: 'error' }
  | { kind: 'progress'; fraction: number | null }
  | { kind: 'selection'; anchor: SpatialAnchorV2 }
  | { kind: 'resource'; resourceId: string };

export function readResourceViewerMessage(raw: string, model: RealisticBookingModel,
  bindings: readonly RealisticResourceBinding[], owner: boolean): ResourceViewerMessage | null {
  let packet: { type?: unknown; kind?: unknown; value?: unknown; spaceId?: unknown; versionId?: unknown };
  try { packet = JSON.parse(raw); } catch { return null; }
  if (!packet || packet.type !== 'GO_SPACE_MODEL' || packet.spaceId !== model.spaceId
    || packet.versionId !== model.versionId) return null;
  if (packet.kind === 'ready') return { kind: 'ready' };
  if (packet.kind === 'error') return { kind: 'error' };
  if (packet.kind === 'progress') {
    const progress = packet.value as { loaded?: unknown; total?: unknown } | null;
    const loaded = progress?.loaded, total = progress?.total;
    return { kind: 'progress', fraction: typeof loaded === 'number' && typeof total === 'number'
      && Number.isFinite(loaded) && Number.isFinite(total) && loaded >= 0 && total > 0
      ? Math.min(1, loaded / total) : null };
  }
  if (packet.kind === 'selection' && owner && resourceAnchorMatches(packet.value, model))
    return { kind: 'selection', anchor: packet.value };
  if (packet.kind === 'resource' && typeof packet.value === 'string'
    && bindings.some(binding => binding.resourceId === packet.value)) return { kind: 'resource', resourceId: packet.value };
  return null;
}
