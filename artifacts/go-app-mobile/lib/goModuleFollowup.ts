import type { GoEntry } from '@/components/AgendaOperativa';
import { goModuleSourceId, type GoModuleEntrySource } from './goModuleHandoff';

export type GoModuleFollowupEntry = GoEntry & { moduleOrigin?: GoModuleEntrySource };
/** Supply only a verified server receipt, never inferred from opening a channel or local creation. */
export type GoModuleDeliveryReceipt = { entryId: string; requestId: string; messageId: string;
  sentAt: number; responseDueAt?: number; responseAt?: number; verification: 'server_receipt' };
export type GoModuleFollowupCode = 'missing_date' | 'missing_responsible' | 'overdue' | 'response_due';
export type GoModuleFollowupNotice = { id: string; entryId: string; kind: 'go'; code: GoModuleFollowupCode;
  title: string; source: GoModuleEntrySource; dateISO: string; responsible: string | null };
export type GoModuleFollowupProjection = { entries: GoModuleFollowupEntry[]; calendarEntries: GoModuleFollowupEntry[];
  notices: GoModuleFollowupNotice[]; pendingCount: number };
const dateOnly = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value+'T12:00:00Z'))
  && new Date(value+'T12:00:00Z').toISOString().slice(0,10) === value;
const activeEntry = (entry: GoModuleFollowupEntry) => !entry.deleted && entry.estado !== 'rechazado' && entry.localResolutionStatus !== 'done';
function ownedSource(entry: GoModuleFollowupEntry, userId: string): entry is GoModuleFollowupEntry & {moduleOrigin:GoModuleEntrySource} {
  const source = entry.moduleOrigin;
  if (!entry.id || entry.ownerUserId !== userId || !source || source.version !== 1 || source.userId !== userId
    || !source.requestId || !['recorded_internal','channel_opened','scheduled'].includes(source.evidence)) return false;
  try { return source.sourceId === goModuleSourceId(source.source); } catch { return false; }
}
/** Read-only projection of committed GO entries; no task clones, timers, storage or delivery claims. */
export function projectGoModuleFollowup(rows: readonly GoModuleFollowupEntry[], userId: string,
  options: { today: string; now: number; deliveries?: readonly GoModuleDeliveryReceipt[] }): GoModuleFollowupProjection {
  if (!userId || !dateOnly(options.today) || !Number.isFinite(options.now)) throw Error('No se pudo verificar el contexto de seguimiento.');
  const owned = rows.filter(entry => ownedSource(entry,userId));
  // Duplicate canonical IDs are ambiguous; never adopt the first version silently.
  const entries = owned.filter(entry => owned.filter(other=>other.id===entry.id).length===1);
  const pending = entries.filter(activeEntry), notices: GoModuleFollowupNotice[] = [];
  for (const entry of pending) {
    const source=entry.moduleOrigin!, responsible=entry.assignedTo?.trim() || null, dateISO=entry.dateISO || '';
    const add=(code:GoModuleFollowupCode,title:string,suffix='')=>notices.push({id:'go-module-followup:'+entry.id+':'+code+':'+suffix,
      entryId:entry.id,kind:'go',code,title,source,dateISO,responsible});
    if (!dateOnly(dateISO)) add('missing_date','Indica la fecha de la acción');
    if (!responsible) add('missing_responsible','Asigna un responsable');
    if (dateOnly(dateISO) && dateISO < options.today) add('overdue','Acción pendiente con fecha vencida',dateISO);
    const receipts=(options.deliveries ?? []).filter(receipt=>receipt.entryId===entry.id && receipt.requestId===source.requestId
      && receipt.verification==='server_receipt' && !!receipt.messageId && Number.isFinite(receipt.sentAt)
      && receipt.sentAt <= options.now && Number.isFinite(receipt.responseDueAt) && receipt.responseDueAt! >= receipt.sentAt);
    if (source.evidence!=='channel_opened' && receipts.length===1 && receipts[0].responseAt===undefined && receipts[0].responseDueAt! <= options.now
      && !['aceptado','propuesto','propuesta_pendiente'].includes(entry.estado))
      add('response_due','Respuesta pendiente fuera del plazo previsto',String(receipts[0].responseDueAt));
  }
  return { entries, calendarEntries: pending.filter(entry=>dateOnly(entry.dateISO)), notices, pendingCount:pending.length };
}
