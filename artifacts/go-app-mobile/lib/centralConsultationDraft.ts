import { onSessionChanged } from './sessionEvents';

export type CentralConsultationTarget = { spaceWorkspace?: boolean; spaceIncidentId?: string | null; preventiveActions?: boolean };
export type CentralConsultationPrefill = { key: number; text: string };
export const CENTRAL_CONSULTATION_DRAFT_TTL = 5 * 60 * 1000;
type PendingDraft = CentralConsultationPrefill & { incidentId: string | null; purpose: "space" | "preventive"; expiresAt: number };

/** A one-shot local composition request, never a message, inference or execution permission. */
export function createCentralConsultationDraftStore(now: () => number = Date.now) {
  const pending = new Map<string, PendingDraft>();
  let sequence = 0;
  const prune = () => { const at = now(); for (const [owner, row] of pending) if (row.expiresAt <= at) pending.delete(owner); };
  return {
    stage(userId: string, text: string, incidentId?: string | null): number {
      if (!userId.trim() || !text.trim() || text.trim().length > 4000
        || incidentId != null && !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/.test(incidentId))
        throw Error('No se pudo preparar la consulta. Revisa el texto y la incidencia.');
      prune(); sequence = Math.max(sequence + 1, now());
      pending.set(userId, { key: sequence, text: text.trim(), incidentId: incidentId ?? null, purpose: "space",
        expiresAt: now() + CENTRAL_CONSULTATION_DRAFT_TTL });
      return sequence;
    },
    stagePreventive(userId: string, text: string): number {
      if (!userId.trim() || !text.trim() || text.trim().length > 4000)
        throw Error('No se pudo preparar la consulta preventiva. Revisa el texto.');
      prune(); sequence = Math.max(sequence + 1, now());
      pending.set(userId, { key: sequence, text: text.trim(), incidentId: null, purpose: "preventive",
        expiresAt: now() + CENTRAL_CONSULTATION_DRAFT_TTL });
      return sequence;
    },
    take(userId: string, target: CentralConsultationTarget): CentralConsultationPrefill | undefined {
      prune(); const draft = pending.get(userId);
      if (!draft || draft.purpose === "preventive" && !target.preventiveActions
        || draft.purpose === "space" && (draft.incidentId ? target.spaceIncidentId !== draft.incidentId
          : !target.spaceWorkspace || !!target.spaceIncidentId)) return undefined;
      pending.delete(userId); return { key: draft.key, text: draft.text };
    },
    clear() { pending.clear(); },
  };
}
const drafts = createCentralConsultationDraftStore();
// Identity events are not token rotations. A draft cannot follow a later login.
onSessionChanged(() => drafts.clear());
export const stageCentralConsultationDraft = (userId: string, text: string, incidentId?: string | null) => drafts.stage(userId, text, incidentId);
export const stageCentralPreventiveDraft = (userId: string, text: string) => drafts.stagePreventive(userId, text);
export const takeCentralConsultationDraft = (userId: string, target: CentralConsultationTarget) => drafts.take(userId, target);
export const takeCentralPreventiveDraft = (userId: string) => drafts.take(userId, { preventiveActions: true });
