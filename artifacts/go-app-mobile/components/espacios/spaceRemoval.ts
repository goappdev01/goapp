export type SpaceTrashItem = { kind: 'space' | 'video' | 'model'; id: string; spaceId: string; name: string; at: string };
export type RemovalTarget = Pick<SpaceTrashItem, 'kind' | 'id' | 'spaceId' | 'name'>;
export type SpaceRemovalSnapshot = {
  captures: { id: string }[]; pending: { id: string }[];
  jobs: { source_media_id: string; result_media_id: string | null }[];
  models: { spaceId: string }[]; incidents: unknown[];
  references: { usage: string; attachment: { id: string } }[];
  calendar: { spaceDbId: string }[];
};
export function isSpaceTrashed(trash: readonly SpaceTrashItem[], kind: SpaceTrashItem['kind'], spaceId: string, id = spaceId) {
  return trash.some(item => item.kind === kind && item.spaceId === spaceId && item.id === id);
}
/** Retire a verified library row only. Sources, jobs and incident links are never deleted. */
export function videoPresentationBlockers(target: RemovalTarget, captures: readonly { id: string }[], pending: readonly { id: string }[]): string[] {
  if (target.kind !== 'video' || ![...captures, ...pending].some(item => item.id === target.id))
    throw Error('El vídeo ya no figura en este espacio. Vuelve a abrir la lista.');
  return [];
}
/** Fail closed: an existing local model has sources not yet exposed by the mobile catalogue. */
export function spaceRemovalBlockers(target: RemovalTarget, snapshot: SpaceRemovalSnapshot): string[] {
  if (target.kind === 'model') throw Error('Las versiones se retiran de la lista sin eliminar sus archivos ni vínculos.');
  if (target.kind === 'video') return videoPresentationBlockers(target, snapshot.captures, snapshot.pending);
  const space = target.kind === 'space', reasons = new Set<string>();
  if (!space && ![...snapshot.captures, ...snapshot.pending].some(item => item.id === target.id))
    throw Error('El vídeo ya no figura en este espacio. Vuelve a abrir la lista.');
  if (space && snapshot.captures.length + snapshot.pending.length) reasons.add('vídeos y archivos originales');
  if (snapshot.jobs.some(job => space || job.source_media_id === target.id || job.result_media_id === target.id)) reasons.add('reconstrucciones');
  if (snapshot.models.some(model => model.spaceId === target.spaceId)) reasons.add('modelos con originales asociados');
  if (snapshot.incidents.length) reasons.add('incidencias vinculadas al espacio');
  if (snapshot.calendar.some(event => event.spaceDbId === target.spaceId)) reasons.add('tareas de calendario');
  for (const reference of snapshot.references) if (space || reference.attachment.id === target.id)
    reasons.add(reference.usage === 'plan' ? 'planos' : reference.usage === 'photo' ? 'fotografías' : 'documentos');
  return [...reasons];
}

/** Both buttons and swipe use this gate; cancellation never reaches the write. */
export async function requestSpaceRemoval({ inspect, confirm, commit, active }: {
  inspect: () => Promise<string[]>; confirm: () => Promise<boolean>;
  commit: () => Promise<void>; active: () => boolean;
}) {
  const check = () => { if (!active()) throw Error('La cuenta o el espacio han cambiado. No se eliminó nada.'); };
  check(); let blockers = await inspect(); check();
  if (blockers.length) return { state: 'blocked' as const, blockers };
  if (!await confirm()) return { state: 'cancelled' as const, blockers: [] };
  check(); blockers = await inspect(); check();
  if (blockers.length) return { state: 'blocked' as const, blockers };
  await commit();
  return { state: 'trashed' as const, blockers: [] };
}
