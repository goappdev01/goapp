/** Transient acknowledgements from the existing repository. No second incident store. */
export type SpaceIncidentUpdate = { userId: string; spaceId: string; incident: { id: string; revision: number; record: unknown } };
const listeners = new Set<(update: SpaceIncidentUpdate) => void>();
export function subscribeSpaceIncidentUpdates(listener: (update: SpaceIncidentUpdate) => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
export function notifySpaceIncidentUpdate(update: SpaceIncidentUpdate) { for (const listener of listeners) { try { listener(update); } catch { /* A view must not invalidate an acknowledged save. */ } } }
