import {
  completionKey,
  completionDecision,
  completionSchedule,
  durationMinutes,
  ownedCompletionEntry,
  positiveMinutes,
  type CompletionEntry,
  type CompletionScope,
  type CompletionDocument,
} from "./goActionCompletion";

/**
 * Shared signal contract for future official-source, ethics and observatory adapters.
 * External adapters return evidence only; they cannot mutate the GO calendar.
 */
export type PreventiveEvidence = {
  sourceId: string;
  category: "calendar" | "weather" | "traffic" | "opening-hours" | "transport" | "safety";
  observedAt: number;
  validUntil: number;
  scope: { userId: string; context: string; activityIds: string[] };
  reliability: "deterministic" | "official-validated" | "estimated" | "unknown";
  permissions: string[];
  factOrEstimate: "fact" | "estimate" | "insufficient";
  affectedActivityIds: string[];
};

export type CalendarOverlap = {
  entry: CompletionEntry;
  startsAt: number;
  endsAt: number;
  overlapMinutes: number;
};

export type PreventiveCalendarProposal = {
  id: string;
  kind: "calendar-overlap";
  affectedEntry: CompletionEntry;
  conflicts: CalendarOverlap[];
  reason: string;
  consequence: string;
  alternative: string;
  unknowns: string[];
  evidence: PreventiveEvidence;
  detectedAt: number;
  expiresAt: number;
};

export type PreventiveDecision = { decision: "rejected"; at: number };
export type PreventiveDecisionDocument = CompletionDocument & {
  /** Bounded user/context scoped review history; it is not another calendar. */
  preventiveReviews?: Record<string, PreventiveDecision>;
};
export type PreventiveUnassessedActivity = { entry: CompletionEntry; reason: string };

const MAX_SAVED_REVIEWS = 200;
const REVIEW_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const INVALID_BOOKING_STATES = new Set(["cancelled", "canceled", "cancelada", "rechazado", "rejected", "deleted"]);

function parseStart(entry: CompletionEntry): number | null {
  if (typeof entry.startDatetime === "string" && entry.startDatetime.trim()) {
    const absolute = Date.parse(entry.startDatetime);
    if (Number.isFinite(absolute)) return absolute;
  }
  const date = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(entry.dateISO || "");
  const time = /^([01]?[0-9]|2[0-3]):([0-5][0-9])$/.exec(entry.time || "");
  if (!date || !time) return null;
  const [, yearText, monthText, dayText] = date;
  const [, hourText, minuteText] = time;
  const year = Number(yearText), month = Number(monthText), day = Number(dayText);
  const hour = Number(hourText), minute = Number(minuteText);
  const value = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (value.getFullYear() !== year || value.getMonth() !== month - 1 || value.getDate() !== day
    || value.getHours() !== hour || value.getMinutes() !== minute) return null;
  return value.getTime();
}

/** Use only a stored end or explicit duration; the calendar's display fallback is not evidence. */
function parseExplicitEnd(entry: CompletionEntry, startsAt: number): number | null {
  if (typeof entry.endDatetime === "string" && entry.endDatetime.trim()) {
    const absolute = Date.parse(entry.endDatetime);
    return Number.isFinite(absolute) && absolute > startsAt ? absolute : null;
  }
  if (typeof entry.endTime === "string" && entry.endTime.trim()) {
    const match = /^([01]?[0-9]|2[0-3]):([0-5][0-9])$/.exec(entry.endTime);
    if (!match) return null;
    const end = new Date(startsAt);
    end.setHours(Number(match[1]), Number(match[2]), 0, 0);
    if (end.getTime() <= startsAt) end.setDate(end.getDate() + 1);
    return end.getTime() > startsAt ? end.getTime() : null;
  }
  const minutes = entry.duration?.trim() ? durationMinutes(entry.duration) : null;
  return minutes !== null && positiveMinutes(minutes) ? startsAt + minutes * 60000 : null;
}

function isActiveCalendarEntry(entry: CompletionEntry, document?: CompletionDocument): boolean {
  const bookingState = String(entry.bookingStatus || entry.bookingServerStatus || "").toLowerCase();
  return !entry.deleted && entry.localResolutionStatus !== "done"
    && (!document || completionDecision(entry,document)?.status!=="done")
    && entry.estado !== "rechazado" && !INVALID_BOOKING_STATES.has(bookingState)
    // A user already has an active bilateral change proposal for this entry.
    && !entry.changeProposal && !entry.proposal;
}

function stableProposalId(affected: CompletionEntry, conflicts: CalendarOverlap[]): string {
  const fingerprint = JSON.stringify([
    completionKey(affected), completionSchedule(affected),
    conflicts.map(item => [completionKey(item.entry), completionSchedule(item.entry), item.overlapMinutes])
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
  ]);
  // Keep the persisted review key bounded even when an activity overlaps many
  // calendar records. Two independent 32-bit hashes make accidental collision
  // unlikely without adding a crypto dependency to the mobile bundle.
  let first = 0x811c9dc5, second = 0x9e3779b9;
  for (let i = 0; i < fingerprint.length; i++) {
    const code = fingerprint.charCodeAt(i);
    first = Math.imul(first ^ code, 0x01000193);
    second = Math.imul(second ^ code, 0x85ebca6b);
  }
  const hash = [first, second].map(value => (value >>> 0).toString(16).padStart(8, "0")).join("");
  return `calendar-overlap:${fingerprint.length.toString(36)}:${hash}`;
}

/**
 * Deterministic check over the active user's existing GO calendar. Only explicit,
 * timed durations are used. Missing durations, travel routes and transport modes
 * are never guessed. Proposal IDs change when any affected schedule changes.
 */
export function detectCalendarOverlapProposals(
  entries: readonly CompletionEntry[],
  scope: CompletionScope,
  now = Date.now(),
  document?: CompletionDocument,
): PreventiveCalendarProposal[] {
  const unique = new Map<string, CompletionEntry>();
  for (const entry of entries) {
    if (!ownedCompletionEntry(entry, scope) || !isActiveCalendarEntry(entry,document)) continue;
    const key = completionKey(entry);
    if (!unique.has(key)) unique.set(key, entry);
  }
  const events = [...unique.values()].flatMap(entry => {
    const startsAt = parseStart(entry);
    const endsAt = startsAt === null ? null : parseExplicitEnd(entry, startsAt);
    if (startsAt === null || endsAt === null || endsAt <= startsAt || endsAt <= now) return [];
    return [{ entry, startsAt, endsAt }];
  }).sort((a, b) => a.startsAt - b.startsAt || completionKey(a.entry).localeCompare(completionKey(b.entry)));

  const prior: typeof events = [];
  const byAffected = new Map<string, { entry: CompletionEntry; conflicts: CalendarOverlap[] }>();
  for (const current of events) {
    for (let i = prior.length - 1; i >= 0; i--) if (prior[i].endsAt <= current.startsAt) prior.splice(i, 1);
    if (current.startsAt > now) {
      for (const previous of prior) {
        const startsAt = Math.max(previous.startsAt, current.startsAt);
        const endsAt = Math.min(previous.endsAt, current.endsAt);
        if (endsAt <= startsAt) continue;
        const key = completionKey(current.entry);
        const group = byAffected.get(key) ?? { entry: current.entry, conflicts: [] };
        group.conflicts.push({ entry: previous.entry, startsAt, endsAt,
          overlapMinutes: Math.ceil((endsAt - startsAt) / 60000) });
        byAffected.set(key, group);
      }
    }
    prior.push(current);
  }

  return [...byAffected.values()].map(({ entry, conflicts }) => {
    // Keep the proposal valid through the earlier conflicting activities; it
    // becomes stale only when the affected (later) activity starts.
    const expiresAt = parseStart(entry) ?? now;
    const maxOverlap = Math.max(...conflicts.map(conflict => conflict.overlapMinutes));
    return {
      id: stableProposalId(entry, conflicts), kind: "calendar-overlap" as const, affectedEntry: entry,
      conflicts: conflicts.sort((a, b) => a.startsAt - b.startsAt),
      reason: `Los horarios guardados se solapan ${maxOverlap} min${conflicts.length > 1 ? ` con ${conflicts.length} actividades` : ""}.`,
      consequence: "No se puede cumplir a la vez con los horarios registrados.",
      alternative: "Revisar el horario en el selector habitual y confirmar cualquier cambio.",
      unknowns: ["No se ha calculado el desplazamiento: no hay ruta ni modo de transporte autorizado."],
      evidence: { sourceId: "go-calendar", category: "calendar" as const, observedAt: now,
        validUntil: expiresAt, scope: { userId: scope.userId, context: scope.context,
          activityIds: [completionKey(entry), ...conflicts.map(conflict => completionKey(conflict.entry))] },
          reliability: "deterministic" as const, permissions: ["agenda GO ya autorizada para esta cuenta y contexto"],
          factOrEstimate: "fact" as const, affectedActivityIds: [completionKey(entry), ...conflicts.map(conflict => completionKey(conflict.entry))] },
      detectedAt: now, expiresAt,
    };
  }).filter(proposal => proposal.expiresAt > now)
    .sort((a, b) => a.expiresAt - b.expiresAt || a.id.localeCompare(b.id));
}

export function findUnassessedCalendarActivities(
  entries: readonly CompletionEntry[], scope: CompletionScope, now = Date.now(), document?:CompletionDocument,
): PreventiveUnassessedActivity[] {
  const seen = new Set<string>();
  return entries.filter(entry => {
    if (!ownedCompletionEntry(entry, scope) || !isActiveCalendarEntry(entry,document)) return false;
    const key = completionKey(entry); if (seen.has(key)) return false; seen.add(key);
    const startsAt = parseStart(entry);
    return startsAt !== null && startsAt > now && parseExplicitEnd(entry, startsAt) === null;
  }).map(entry => ({ entry, reason: "Falta una duración válida o una hora final guardada; no se estima el margen." }));
}

export function visiblePreventiveProposals(
  proposals: readonly PreventiveCalendarProposal[],
  document: PreventiveDecisionDocument | null | undefined,
  now = Date.now(),
): PreventiveCalendarProposal[] {
  const reviews = document?.preventiveReviews ?? {};
  const cutoff = now - REVIEW_TTL_MS;
  return proposals.filter(proposal => {
    const review = reviews[proposal.id];
    return review?.decision !== "rejected" || !Number.isFinite(review.at) || review.at < cutoff;
  });
}

/** Remove old dismissals from the existing per-user completion document. */
export function prunePreventiveRejections(
  document: PreventiveDecisionDocument,
  now = Date.now(),
): PreventiveDecisionDocument {
  const reviews = document.preventiveReviews;
  if (!reviews) return document;
  const cutoff = now - REVIEW_TTL_MS;
  const kept = Object.entries(reviews).filter(([, review]) => Number.isFinite(review?.at) && review.at >= cutoff);
  if (kept.length === Object.keys(reviews).length) return document;
  return { ...document, preventiveReviews: kept.length ? Object.fromEntries(kept) : undefined };
}

export function recordPreventiveRejection(
  document: PreventiveDecisionDocument,
  proposalId: string,
  at = Date.now(),
): PreventiveDecisionDocument {
  if (document.preventiveReviews?.[proposalId]?.decision === "rejected") return document;
  const cutoff = at - REVIEW_TTL_MS;
  const kept = Object.entries(document.preventiveReviews ?? {})
    .filter(([, value]) => Number.isFinite(value?.at) && value.at >= cutoff)
    .sort((a, b) => b[1].at - a[1].at)
    .slice(0, MAX_SAVED_REVIEWS - 1);
  return { ...document, preventiveReviews: { ...Object.fromEntries(kept), [proposalId]: { decision: "rejected", at } } };
}

/** Minimum context only; central GO IA still requires the existing consent and budget checks. */
export function buildPreventiveAiPrompt(proposal: PreventiveCalendarProposal): string {
  const windows = proposal.conflicts.map(conflict => {
    const start = new Date(conflict.startsAt).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
    const end = new Date(conflict.endsAt).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
    return `actividad ${start}–${end}`;
  });
  return `En mi agenda GO hay un solapamiento horario comprobado el ${proposal.affectedEntry.dateISO}: ${windows.join(" y ")}. `
    + `El solapamiento máximo es de ${Math.max(...proposal.conflicts.map(conflict => conflict.overlapMinutes))} minutos. `
    + "Sugiere alternativas de organización para que pueda revisarlas. No supongas distancias ni transporte, no cambies mi agenda, no reserves y no contactes a nadie. Esto es una consulta, no una autorización de ejecución.";
}
