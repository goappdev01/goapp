import type { GoEntry } from "@/components/AgendaOperativa";
type Source = { owner: string; active: () => boolean; tasks: () => GoEntry[] };
let source: Source | null = null;
const listeners = new Set<() => void>();
export function registerBoardReminderSource(value: Source) { source = value; for(const fn of listeners)fn(); return () => { if(source===value){source=null;for(const fn of listeners)fn();} }; }
export function notifyBoardReminderSource() { for(const fn of listeners)fn(); }
export function subscribeBoardReminderSource(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
/** Ephemeral scheduler projection only: never writes private tasks into Calendar/GoLog. */
export function withBoardReminderTasks(rows: GoEntry[]): GoEntry[] {
  if(!source?.active())return rows;
  const own=source.tasks().filter(t=>t.ownerUserId===source!.owner);
  const map=new Map(rows.map(t=>[t.id,t]));
  for(const t of own)map.set(t.id,{...t,taskContext:"live:ADMIN",actionContext:"ADMIN",
    notificationsEnabled:!t.deleted&&t.localResolutionStatus!=="done"&&t.notificationsEnabled===true});
  return [...map.values()];
}
