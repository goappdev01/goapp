/** Version-scoped identity. Estimated geometry must remain distinguishable in saved anchors. */
export function modelSurfaceIdentity(extras: Record<string, unknown>, index: number): string {
  const explicit = extras.surfaceId;
  return extras.geometryOrigin === 'estimated' && typeof explicit === 'string'
    && /^estimated:[a-zA-Z0-9_.+-]{1,110}$/.test(explicit)
    ? explicit : `mesh-${index}`;
}
