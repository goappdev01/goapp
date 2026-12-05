/** Identity inside the EXISTING notification engine, not another queue or notification store. */
export type GoAlertSource = { kind: string; sourceId?: string };
export const goAlertSourceKey = (source: GoAlertSource) => JSON.stringify([source.kind,source.sourceId??null]);
export const sameGoAlertSource = (a: GoAlertSource,b:GoAlertSource) => a.kind===b.kind && a.sourceId===b.sourceId;
export function withoutGoAlertSource<T extends GoAlertSource>(events:readonly T[],source:GoAlertSource):T[] {
  return events.filter(event=>!sameGoAlertSource(event,source));
}
