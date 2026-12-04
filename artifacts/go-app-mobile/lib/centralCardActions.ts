import { assessTaskCreation, emptyGoAction, normalizeBookingText, parseTaskPatch, taskClock, type TaskCommand } from "@workspace/api-zod";
import type { GoEntry } from "@/components/AgendaOperativa";
import { getAdminAccess } from "@/data/adminAccess";
import { localToday } from "./bookingAssistant";
import { createCentralDeviceActions } from "./centralDeviceActions";
import { centralNoteInstruction, centralNoteSession } from "./centralNoteActions";
import { awaitingCompletion, completionDecision, completionDiscarded, completionEligible, ownedCompletionEntry } from "./goActionCompletion";
import { decideCompletion, readCompletionDocument } from "./goActionCompletionStore";
import { updatePersonalGoLog } from "./goLogBridge";
import { getGoLogSnapshot, readGoLog } from "./goLogStore";
import { describePersonalResult, personalActionMissing, savePersonalAction } from "./goPersonalActions";
import { ownsTask } from "./goTaskAccess";
import { changeTask } from "./goTaskManagement";
import type { TaskScope } from "./goTaskReminders";
import { noteEntryDestination, noteInScope } from "./unifiedNotes";

const reviewInstructions = "Di «Confirmo este cambio» para guardar o «Cancela» para descartar.";
const mutations = /^(?:pasa|mueve|aplaza|reprograma|cambia|edita|modifica|acepta|rechaza|marca|deja|elimina|borra|realizada|sigue pendiente)\b/;
const reading = /^(?:lee(?:me)?|muestra|consulta|lista|ver|que (?:tengo|notas|tarjetas|tareas))\b/;
const subject = /\b(?:go|tarjetas?|fichas?|tareas?|notas?|pendientes?|vencidas?)\b/;
const ordinals = ["primera", "segunda", "tercera", "cuarta", "quinta", "sexta", "septima", "octava"];
const title = (entry: GoEntry) => entry.note?.title || entry.notes || entry.intentLabel || "Sin título";
const describe = (entry: GoEntry) => [title(entry), entry.dateISO || "sin fecha", entry.time || "sin hora", entry.estado].join(" · ");
const sameEntry = (a: GoEntry, b: GoEntry) => JSON.stringify(a) === JSON.stringify(b);
const isNote = (entry: GoEntry) => !!noteEntryDestination(entry) && (!!entry.note || entry.intentLabel !== "Tarea interna");
const multiAction = /\b(?:y|luego|despues)\s+(?:crea|genera|marca|mueve|pasa|borra|elimina|acepta|rechaza|aplaza|prop[oó]n|edita|modifica)\b/i;

function inScope(entry: GoEntry, scope: TaskScope) {
  return !(entry as GoEntry & { boardId?: string }).boardId && !entry.deleted && entry.estado !== "rechazado" && !entry.recipients?.length
    && !entry.customerBooking && !entry.businessBooking && !entry.reservationId && !entry.noteLinkedEntryId && !entry.scheduled
    && (!entry.assignedTo || entry.assignedTo === entry.createdBy) && !entry.changeProposal && !entry.proposal
    && (isNote(entry) ? !entry.note?.shopping && noteInScope(entry, scope)
      : ownsTask(entry, scope.userId) && ownedCompletionEntry(entry, scope));
}

function previousDay(today: string) {
  const day = new Date(today + "T12:00:00Z");
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

export function createCentralCardActions(scope: TaskScope, active: () => boolean) {
  const existing = createCentralDeviceActions(scope, active, { shoppingOnly: true });
  let signal: AbortSignal | undefined;
  let revision = 0;
  let turnRevision = 0;
  let busy = false;
  let visibleEntries: GoEntry[] = [];
  let overdueReview = false;
  let pending: (() => Promise<string>) | null = null;
  let notes = centralNoteSession(scope, permitted, undefined, undefined, true);
  let followNote = false;
  function permitted() { return active() && !signal?.aborted && turnRevision === revision; }
  function assertActive() {
    if (!permitted()) throw Error("La conversación o la cuenta han cambiado. Vuelve a solicitar la acción.");
  }

  function reset() {
    revision++;
    visibleEntries = [];
    overdueReview = false;
    pending = null;
    notes.discard();
    followNote = false;
  }

  function unchangedEntry(rows: readonly GoEntry[], expected: GoEntry) {
    const matches = rows.filter(row => row.id === expected.id);
    return matches.length === 1 && inScope(matches[0], scope) && sameEntry(matches[0], expected) ? matches[0] : undefined;
  }

  async function checkAdmin() {
    assertActive();
    const access = await getAdminAccess();
    assertActive();
    if (!access.allowed || access.userId !== scope.userId || scope.context !== "live:ADMIN")
      throw Error("Esta acción requiere acceso ADMIN autorizado.");
  }

  const entries = async () => (await readGoLog()).filter(entry => inScope(entry, scope));
  function propose(summary: string, commit: () => Promise<string>) {
    pending = commit;
    return summary + "\n" + reviewInstructions;
  }

  function resolveTarget(selector: string, pool: GoEntry[]) {
    const n = normalizeBookingText(selector).replace(/[.!?;,:]+$/g, "");
    const ordinal = n.match(/^(?:(?:la|el)\s+)?(?:(?:tarjeta|ficha|nota|tarea|go)\s+)?(primera|segunda|tercera|cuarta|quinta|sexta|septima|octava)$/);
    if (ordinal) {
      const shown = visibleEntries[ordinals.indexOf(ordinal[1])];
      return pool.filter(entry => shown && sameEntry(entry, shown));
    }
    if (!n || /^(?:(?:esta|esa)(?: (?:tarjeta|ficha|tarea|nota))?|la|lo)$/.test(n)) {
      const shown = visibleEntries[0];
      return visibleEntries.length === 1 ? pool.filter(entry => sameEntry(entry, shown)) : [];
    }
    const name = n.replace(/^(?:(?:la|el)\s+)?(?:(?:tarjeta|ficha|nota|tarea|go)(?: de)?\s+)?/, "");
    return pool.filter(entry => normalizeBookingText(title(entry)) === name || normalizeBookingText(title(entry)) === n);
  }

  async function list(text: string, n: string) {
    const today = localToday();
    const day = /\bayer\b/.test(n) ? previousDay(today) : parseTaskPatch(text, today).date;
    if (!day && /\b(?:hoy|manana|lunes|martes|miercoles|jueves|viernes|sabado|domingo|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2})\b/.test(n))
      return "Indica una fecha válida para la consulta.";
    overdueReview = /\b(?:vencidas?|ayer.*pendientes?|pendientes?.*ayer)\b/.test(n);
    const [pool, doc] = await Promise.all([entries(), readCompletionDocument(scope)]);
    assertActive();
    const matches = pool.filter(entry => {
      if (day && entry.dateISO !== day) return false;
      if (/\bnotas?\b/.test(n) && !/\b(?:tarjetas?|fichas?|tareas?|go)\b/.test(n) && !isNote(entry)) return false;
      if (/\btareas?\b/.test(n) && !/\b(?:tarjetas?|fichas?|notas?|go)\b/.test(n) && (isNote(entry) || entry.type === "GO_INTERNO")) return false;
      if (completionDiscarded(entry, doc)) return false;
      const decision = completionDecision(entry, doc);
      if (overdueReview) return completionEligible(entry) && (awaitingCompletion(entry, doc, Date.now())
        || decision?.status === "pending" && !!entry.dateISO && (entry.dateISO < today || entry.dateISO === today && !!entry.time && new Date(entry.dateISO + "T" + entry.time).getTime() < Date.now())
        || !decision && entry.estado === "pendiente" && !!entry.dateISO && entry.dateISO < today && !entry.time);
      return !/\bpendientes?\b/.test(n) || decision?.status === "pending" || !decision && entry.estado === "pendiente";
    }).sort((a, b) => ((a.dateISO || "9999") + a.time).localeCompare((b.dateISO || "9999") + b.time));
    visibleEntries = matches.slice(0, 8);
    if (!visibleEntries.length) return "No encontré fichas propias para esa consulta.";
    return [
      ...visibleEntries.map((entry, index) => (index + 1) + ". " + describe(entry)),
      matches.length > 8 ? "Mostré las primeras ocho. Acota la consulta por día para revisar más." : "",
      overdueReview ? "¿Se realizó alguna, sigue pendiente o quieres aplazarla? Indica el título o el número de orden con palabras." : "",
    ].filter(Boolean).join("\n");
  }

  function create(text: string, n: string) {
    const event = /^(?:crea|genera) (?:un )?go\b/.test(n);
    const prefix = event ? /^(?:crea|genera) (?:un )?go para m[ií]\s*[:,]?\s+/i
      : /^(?:crea|genera) (?:una )?tarea(?: personal| para m[ií])?\s*[:,]?\s+/i;
    if (!prefix.test(text)) return "Para un GO propio, di «Crea un GO para mí mañana para recoger el coche». Para un destinatario, usa el flujo de envío de GO.";
    const body = text.replace(prefix, "");
    if (!event && /^para\s+/i.test(body)) return "Este flujo crea tareas personales. Para otro destinatario, usa el envío de GO.";
    const schedule = parseTaskPatch(body, localToday());
    const clock = taskClock(body);
    const label = (clock.matched ? body.replace(clock.matched, "") : body)
      .replace(/\b(?:pasado ma[ñn]ana|hoy|ma[ñn]ana|(?:el |este |pr[oó]ximo )?(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}(?:\/\d{4})?|sin hora)\b/gi, "")
      .trim().replace(/^(?:para\s+|[: ,]+)|[.!?,]+$/gi, "").trim();
    if (label.length > 200) return "El título puede tener hasta 200 caracteres.";
    const review = assessTaskCreation({ ...emptyGoAction(text, event ? "event" : "task"), title: label || null,
      date: schedule.date, time: schedule.time });
    if (review.question || review.times.length)
      return (review.question || "Esa hora es ambigua.") + " Repite la petición con una fecha y una hora claras, por ejemplo, «el viernes a las 16:00».";
    const action = review.action;
    const missing = personalActionMissing(action);
    if (missing) return missing + " Repite la petición completa para que pueda revisarla.";
    return propose(`Crear ${event ? "GO para ti" : "tarea personal"} · ${label} · ${schedule.date || "sin fecha"} · ${schedule.time || "sin hora"}${action.detail ? " · " + action.detail : ""}`,
      async () => describePersonalResult(await savePersonalAction(action, undefined, scope, assertActive)));
  }

  async function mutate(text: string, n: string, pool: GoEntry[]) {
    const removal = /^(?:elimina|borra)\b/.test(n);
    const status = /^(?:acepta\b|marca\b.*\b(?:como )?aceptad[ao]$)/.test(n) ? "aceptado"
      : /^(?:rechaza\b|marca\b.*\b(?:como )?rechazad[ao]$)/.test(n) ? "rechazado"
      : /^(?:marca|deja)\b.*\b(?:como )?pendiente$/.test(n) && !overdueReview ? "pendiente" : undefined;
    const completion = /^(?:realizada|marca\b.*\b(?:como )?realizad[ao]$)/.test(n) ? "done"
      : /^(?:sigue pendiente|(?:marca|deja)\b.*\b(?:como )?pendiente$)/.test(n) && overdueReview ? "pending" : undefined;
    const body = text.replace(/^(?:sigue pendiente|\S+)\s*/i, "");
    const edit = /^(?:edita|modifica|cambia)\b/.test(n) ? body.match(/\s+(?:titulo|título|nombre)\s+(?:a|por)\s+(.+)$/i) : null;
    const schedules = !removal && !status && !completion && !edit
      ? [...body.matchAll(/\s+(?=(?:al\s|a las?\s|para\s|sin (?:hora|fecha)\b))/ig)]
        .filter(match => resolveTarget(body.slice(0, match.index), pool).length > 0) : [];
    if (schedules.length > 1) return "Encontré más de una ficha posible. Selecciónala primero por su posición.";
    const schedule = schedules[0];
    const selector = edit ? body.slice(0, edit.index) : schedule ? body.slice(0, schedule.index)
      : body.replace(/\s+(?:como\s+)?(?:aceptad[ao]|rechazad[ao]|pendiente|realizad[ao])\s*[.!?]?$/i, "");
    const matches = resolveTarget(selector, pool);
    if (matches.length !== 1) return "Identifica una ficha propia por su título exacto o por su posición en una consulta reciente.";
    const [entry] = matches;
    const doc = await readCompletionDocument(scope);
    assertActive();
    if (completionDiscarded(entry, doc)) return "La ficha ya está en Eliminadas.";
    const emptyPatch = { date: null, time: null, clearDate: false, clearTime: false, times: [], question: null };
    if (completion) {
      if (!completionEligible(entry) || !entry.dateISO || entry.dateISO > localToday() || entry.dateISO === localToday() && !awaitingCompletion(entry, doc, Date.now()) && completionDecision(entry, doc)?.status !== "pending")
        return "La ficha aún no está disponible para resolver como vencida.";
      const decision = completionDecision(entry, doc);
      return propose(`${completion === "done" ? "Marcar realizada" : "Mantener pendiente"} · ${describe(entry)}`, async () => {
        await decideCompletion(scope, entry, completion, permitted, Date.now(), true,
          () => unchangedEntry(getGoLogSnapshot(), entry),
          currentDoc => {
            if (JSON.stringify(completionDecision(entry, currentDoc)) !== JSON.stringify(decision) || completionDiscarded(entry, currentDoc))
              throw Error("La resolución de la ficha cambió. Vuelve a consultarla.");
          });
        return completion === "done" ? "Ficha marcada como realizada." : "La ficha sigue en Pendientes.";
      });
    }
    if (isNote(entry) && !removal) {
      if (status && status !== "pendiente" || edit) return "Las notas mantienen sus destinos. Puedes editar su contenido o moverlas a Pendientes, al Calendario o al Archivo.";
      const instruction = status === "pendiente" ? "Mueve esta nota a Pendientes" : text;
      notes = centralNoteSession(scope, permitted, entry.id, undefined, true);
      followNote = true;
      return notes(instruction);
    }
    const replacement = edit?.[1].trim();
    if (replacement && replacement.length > 200) return "El título puede tener hasta 200 caracteres.";
    const patch = schedule && !replacement ? parseTaskPatch(body.slice(schedule.index), localToday()) : emptyPatch;
    if (patch.question || patch.times.length) return patch.times.length ? "Repite el cambio con una hora inequívoca, por ejemplo, «a las 16:00»." : patch.question;
    if (!removal && !status && !replacement && !patch.date && !patch.time && !patch.clearDate && !patch.clearTime)
      return "Indica una fecha, hora, título o estado compatible para la ficha.";
    const command: TaskCommand = { operation: removal ? "delete" : "update", source: text, query: "", selectorDate: null,
      period: "all", pendingOnly: false, invalidSelector: false, ...patch };
    const summary = removal ? "Mover a Eliminadas" : [
      status ? "Cambiar estado a " + status : "Editar ficha",
      replacement ? "Título nuevo " + replacement : null,
      patch.date || (patch.clearDate ? "Quitar fecha" : null),
      patch.time || (patch.clearTime ? "Quitar hora" : null),
    ].filter(Boolean).join(" · ");
    return propose(summary + " · " + describe(entry), async () => {
      if (isNote(entry)) {
        await updatePersonalGoLog(rows => {
          if (!unchangedEntry(rows, entry)) throw Error("La nota cambió. Vuelve a consultarla.");
          return { entries: rows.map(row => row.id === entry.id ? { ...row, deleted: true } : row), result: null };
        }, assertActive);
        return "Nota movida a Eliminadas.";
      }
      const saved = await changeTask({ command, owner: scope.userId, entries: [entry] }, entry, undefined, true,
        { status, title: replacement, assertActive });
      return removal ? "Ficha movida a Eliminadas." : "Guardado · " + describe(saved);
    });
  }

  async function run(query: string, turnSignal?: AbortSignal): Promise<string | null> {
    const text = centralNoteInstruction(query);
    const n = normalizeBookingText(text).replace(/[.!?]+$/, "");
    const confirm = n === "confirmo este cambio";
    const cancel = /^(?:cancela(?:r)?|descarta)(?: el cambio| la operacion)?$/.test(n) || n === "no" && (!!pending || followNote);
    const shopping = /\b(?:compras|lista de (?:la )?compra)\b/.test(n);
    const reservation = /\b(?:reservas?|citas?)\b/.test(n) && !subject.test(n);
    const noteCommand = /^(?:apunta|anota|escribe|crea|genera|guarda|archiva|edita|cambia|modifica|pasa|mueve|reprograma|avisa|busca|localiza|deshacer|deshaz)\b/.test(n)
      && /\b(?:notas?|recordatorios?|calendario)\b/.test(n);
    const isList = reading.test(n) && subject.test(n);
    const isCreate = /^(?:crea|genera) (?:un[ao]? )?(?:go|tarea)\b/.test(n);
    const isMutation = mutations.test(n) && (subject.test(n) || visibleEntries.length > 0);
    const shared = /\bnota (?:externa|compartida|para otr[ao])\b/.test(n) && noteCommand
      || /^(?:propon|propone)\b.*\b(?:go|tarjeta|ficha|cambio|segunda)\b/.test(n);
    const ownCommand = isList || isCreate || isMutation || noteCommand || shared;
    if (shopping || reservation || !ownCommand && !confirm && !followNote && !pending) {
      if (pending || followNote) reset();
      return existing(query, turnSignal);
    }
    if (busy) throw Error("Espera a que termine el cambio anterior.");
    busy = true;
    signal = turnSignal;
    turnRevision = revision;
    try {
      await checkAdmin();
      if (confirm) {
        const commit = pending;
        pending = null;
        if (commit) {
          return await commit();
        }
        if (followNote) {
          const result = await notes(text);
          if (!notes.pending()) followNote = false;
          return result;
        }
        return "No hay un cambio listo para confirmar.";
      }
      if (cancel) {
        pending = null;
        followNote = false;
        notes.discard();
        return "Cambio descartado.";
      }
      pending = null;
      if (multiAction.test(n) && ownCommand) {
        notes.discard();
        followNote = false;
        return "Vamos ficha por ficha. Indica el primer cambio para revisarlo y confirmarlo.";
      }
      if (shared || isList || isCreate || isMutation && !noteCommand) {
        notes.discard();
        followNote = false;
      }
      if (shared) return "Para una nota externa o una propuesta compartida, abre el envío de GO o la ficha de Comunicación y verifica los participantes.";
      if (isList) {
        const name = n.match(/^(?:lee(?:me)?|muestra|consulta) (?:la|una) nota(?: de)? (.+)$/)?.[1];
        if (name && !parseTaskPatch(name, localToday()).date && !/\b(?:ayer|pendiente|vencida)\b/.test(name))
          return notes("Busca la nota " + name);
        return list(text, n);
      }
      if (isCreate) return create(text, n);
      if (noteCommand || followNote && !isMutation) {
        followNote = true;
        return notes(text.replace(/^genera\b/i, "crea").replace(/^(crea (?:una )?nota) interna\b/i, "$1"));
      }
      if (isMutation) return mutate(text, n, await entries());
      return "Indica la instrucción corregida o selecciona otra ficha.";
    } catch (error) {
      pending = null;
      notes.discard();
      followNote = false;
      throw error;
    } finally {
      signal = undefined;
      busy = false;
    }
  }

  return { run, reset };
}
