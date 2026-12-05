import { normalizeBookingText, parseTaskPatch, taskClock } from "@workspace/api-zod";
import type { GoEntry } from "@/components/AgendaOperativa";
import { localToday } from "./bookingAssistant";
import { decideCompletion, readCompletionDocument } from "./goActionCompletionStore";
import { completionDecision } from "./goActionCompletion";
import { buildAlarmEntry, saveAlarmEntry } from "./goAlarmEntry";
import { getGoLogSnapshot, readGoLog } from "./goLogStore";
import { nativeReminderTaskInScope, type NativeReminderReport } from "./goNativeReminderScheduler";
import { refreshNativeTaskReminders } from "./goTaskReminderRuntime";
import { changeReminder, describeReminders, parseReminderCommand, reminderIntervals, reminderOffsets, reminderTaskInstant, selectReminderTasks, type TaskScope } from "./goTaskReminders";
import { noteDraft } from "./unifiedNotes";
import { saveUnifiedNote } from "./unifiedNoteStore";

const starts = /^(?:recuerdame|avisame|(?:crea|pon|anade|programa) (?:un[ao]? )?(?:recordatorio|alarma|aviso))\b/;
const select = /^(?:aplaza|mueve|reprograma|completa|cancela|elimina|borra|quita|cambia|modifica)\s+(?:(?:el|la|un|una)\s+)?(?:recordatorio|alarma|aviso)\b/;
const list = /^(?:muestra(?:me)?|consulta|lee(?:me)?|que|cuales|tengo|ver)\b.*\b(?:recordatorios?|alarmas?|avisos?)\b/;
const summary = (entry: GoEntry) => `${entry.goAlarmReminder ? "Recordatorio" : entry.note ? "Nota" : entry.type === "GO_INTERNO" ? "Evento" : "Tarea"} · ${entry.notes || "Sin título"} · ${entry.dateISO || "sin fecha"} · ${entry.time || "sin hora"} · ${reminderOffsets(entry)
  .map(offset => offset ? offset + " min antes" : "a la hora indicada").join(", ") || "sin aviso"}`;

export function isCentralReminderCommand(n: string) {
  return starts.test(n) || select.test(n) || list.test(n)
    || /^(?:pon|anade|cambia|quita|consulta|elimina)\b.*\b(?:avisos?|alarmas?)\b.*\btareas?\b/.test(n);
}

export function centralReminderActions(scope: TaskScope, active: () => boolean,
  propose: (review: string, commit: () => Promise<string>) => string) {
  let focused: string | null = null;
  let clarification: { title: string; date: string; time: string; offset: number; sound: boolean } | null = null;
  const owned = (entry: GoEntry) => nativeReminderTaskInScope(entry, scope) && !(entry as GoEntry & { boardId?: string }).boardId
    && !entry.deleted && entry.estado !== "rechazado" && !entry.recipients?.length && !entry.reservationId
    && !entry.assignedTo && !entry.noteLinkedEntryId && !entry.note?.shopping && entry.kind === "sent";
  function report(saved: GoEntry, reports: NativeReminderReport[]) {
    const offsets = reminderOffsets(saved);
    const relevant = reports.filter(item => !item.taskId || item.taskId === saved.id);
    if (offsets.length && offsets.every(minutes => relevant.some(item => item.taskId === saved.id && item.minutes === minutes
      && (item.status === "scheduled" || item.status === "quiet"))))
      return relevant.some(item => item.status === "quiet") ? "Guardado. El sistema lo programó sin sonido." : "Guardado. El sistema programó el aviso.";
    if (relevant.some(item => item.status === "denied")) return "Guardado. Activa los permisos de notificación para programar el aviso.";
    if (relevant.some(item => item.status === "unsupported")) return "Guardado. Este entorno no admite programar avisos locales.";
    return offsets.length ? "Guardado. El sistema aún no confirmó la programación del aviso." : "Aviso retirado.";
  }
  async function save(entry: GoEntry, expected?: GoEntry) {
    await saveAlarmEntry(entry, scope, active, expected);
    focused = entry.id;
    return report(entry, await refreshNativeTaskReminders(scope, !entry.deleted && !!entry.reminders?.length));
  }
  function reviewCreation(draft: NonNullable<typeof clarification>) {
    if (!draft.title || !draft.date || !draft.time) {
      clarification = draft;
      return !draft.title ? "¿Qué quieres recordar?" : !draft.date ? "¿Qué día quieres el recordatorio?" : "¿A qué hora? Por ejemplo, a las 17:00.";
    }
    clarification = null;
    const entry = buildAlarmEntry({ id: "alarm_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2),
      title: draft.title, content: "", label: "Recordatorio", dateISO: draft.date, dateLabel: draft.date,
      time: draft.time, sound: draft.sound, offsets: [draft.offset] }, scope);
    if (reminderTaskInstant(entry) - draft.offset * 60000 <= Date.now()) return "El aviso quedaría en el pasado. Repite el recordatorio con otra fecha, hora o anticipación.";
    return propose("Crear recordatorio · " + summary(entry), () => save(entry));
  }
  function editAlarm(entry: GoEntry, destination: string) {
    if (/\bantes\b/i.test(destination)) {
      const offsets = reminderIntervals(destination);
      if (offsets.length !== 1 || !Number.isInteger(offsets[0]) || offsets[0] < 1 || offsets[0] > 525600)
        return "Indica una anticipación válida, por ejemplo, dos horas antes.";
      if (reminderTaskInstant(entry) - offsets[0] * 60000 <= Date.now()) return "El aviso quedaría en el pasado.";
      if (entry.note?.version === 1) {
        if (reminderOffsets(entry).length > 1) return "Abre la nota para elegir cuál de sus avisos quieres cambiar.";
        return propose("Cambiar anticipación · " + summary({ ...entry, reminders: offsets }), async () => {
          const result = await saveUnifiedNote({ ...noteDraft(entry), reminderMinutes: offsets[0] }, scope, active);
          return [result.message, (await result.reminderSync).message].filter(Boolean).join(" ");
        });
      }
      if (!entry.goAlarmReminder) return "Indica el aviso de la tarea que quieres sustituir.";
      const proposed = { ...entry, reminders: offsets, firedReminderMins: [], notificationsEnabled: true };
      return propose("Cambiar anticipación · " + summary(proposed), () => save(proposed, entry));
    }
    const patch = parseTaskPatch(destination, localToday());
    if (patch.question || patch.times.length || patch.clearDate || patch.clearTime)
      return "Indica una fecha u hora inequívoca para el nuevo aviso.";
    const dateISO = patch.date || entry.dateISO;
    const time = patch.time || entry.time;
    const proposed = { ...entry, dateISO, date: dateISO, time, notificationsEnabled: true, firedReminderMins: [], snoozeUntil: undefined };
    if (reminderOffsets(proposed).some(offset => reminderTaskInstant(proposed) - offset * 60000 <= Date.now())) return "El aviso quedaría en el pasado.";
    if (entry.note?.version === 1) {
      const draft = { ...noteDraft(entry), dateISO, time };
      return propose("Reprogramar · " + summary(proposed), async () => {
        const result = await saveUnifiedNote(draft, scope, active);
        const receipt = await result.reminderSync;
        return [result.message, receipt.message].filter(Boolean).join(" ");
      });
    }
    if (!entry.goAlarmReminder) return "Abre la tarea en Agenda para reprogramar su fecha y mantener su horario completo.";
    return propose("Reprogramar · " + summary(proposed), () => save(proposed, entry));
  }

  async function run(text: string, n: string): Promise<string> {
    if (/\b(?:cada\s+|repite\s+|todos los\s+|(?:diari[oa]|semanal|mensual|recurrente)\b)/.test(n)) {
      clarification = null;
      return "El programador actual admite avisos individuales. ¿Para qué fecha quieres programar el próximo?";
    }
    const explicit = isCentralReminderCommand(n);
    if (!explicit && clarification) {
      const patch = parseTaskPatch(text, localToday());
      const draft = clarification;
      if (!draft.title) return reviewCreation({ ...draft, title: text });
      if (!draft.date && !patch.date) return "Indica un día, por ejemplo, mañana.";
      if (draft.date && !patch.time) return patch.times.length ? "¿A las " + patch.times.join(" o a las ") + "?" : "Indica una hora como 17:00.";
      return reviewCreation({ ...draft, date: draft.date || patch.date || "", time: patch.time || draft.time });
    }
    clarification = null;
    if (/\btareas?\b/.test(n) && /\b(?:avisos?|alarmas?)\b/.test(n)) {
      const command = parseReminderCommand(text, localToday());
      if (command) {
        const tasks = (await selectReminderTasks(command, scope, focused, active)).filter(owned);
        if (tasks.length !== 1) return "Indica el título exacto y la fecha de una tarea propia.";
        const [task] = tasks;
        focused = task.id;
        if (command.operation === "read") return summary(task);
        if (command.question) return command.question;
        if (task.note?.version === 1) {
          const offsets = reminderOffsets(task);
          if (command.operation === "remove" && (!offsets.length
            || !command.all && command.minutes !== null && !offsets.includes(command.minutes)))
            return "La nota no tiene un aviso con esa anticipación.";
          if (command.operation === "replace" && (!offsets.length
            || command.previousMinutes !== null && !offsets.includes(command.previousMinutes)))
            return "Indica la anticipación actual del aviso que quieres sustituir.";
          if (offsets.length > 1 || command.operation === "add" && task.note.reminderMinutes !== null)
            return "Abre la nota en Calendario para revisar sus avisos existentes.";
          const draft = { ...noteDraft(task), reminderMinutes: command.operation === "remove" ? null : command.minutes };
          if (draft.reminderMinutes !== null && reminderTaskInstant(task) - draft.reminderMinutes * 60000 <= Date.now()) return "Ese aviso quedaría en el pasado.";
          return propose(summary({ ...task, reminders: draft.reminderMinutes === null ? [] : [draft.reminderMinutes] }), async () => {
            const result = await saveUnifiedNote(draft, scope, active);
            return [result.message, (await result.reminderSync).message].filter(Boolean).join(" ");
          });
        }
        const offset = command.minutes === null ? "" : ` · ${command.minutes} min antes`;
        const operation = { add: "Añadir aviso", replace: "Cambiar aviso", remove: "Retirar aviso" }[command.operation];
        return propose(operation + offset + " · " + summary(task), async () => {
          const saved = await changeReminder(command, task, scope, active, true);
          return report(saved, await refreshNativeTaskReminders(scope, command.operation !== "remove"));
        });
      }
    }
    if (starts.test(n)) {
      const body = text.replace(/^(?:recu[eé]rdame|av[ií]same|(?:crea|pon|a[ñn]ade|programa) (?:un[ao]? )?(?:recordatorio|alarma|aviso))\s*[:,]?\s*/i, "");
      const suffix = body.match(/(?:\s+y)?\s+av[ií]same\s+(.+)$/i);
      const offsets = suffix ? reminderIntervals(suffix[1]) : [0];
      if (suffix && (!/\bantes\b/i.test(suffix[1]) || offsets.length !== 1 || !Number.isInteger(offsets[0]) || offsets[0] < 1 || offsets[0] > 525600))
        return "Indica una anticipación válida, por ejemplo, «avísame treinta minutos antes».";
      const request = suffix ? body.slice(0, suffix.index) : body;
      const patch = parseTaskPatch(request, localToday());
      const clock = taskClock(request);
      const content = (clock.matched ? request.replace(clock.matched, "") : request)
        .replace(/\b(?:pasado ma[ñn]ana|hoy|ma[ñn]ana|(?:el |este |pr[oó]ximo )?(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}(?:\/\d{4})?)\b/gi, "")
        .trim().replace(/^(?:para|que)\s+|[.!?]+$/g, "").trim();
      if (content.length > 200) return "Resume el contenido del recordatorio en 200 caracteres o menos.";
      const draft = { title: content, date: patch.date || "", time: patch.time || "", offset: offsets[0], sound: /\balarma\b/.test(n) };
      if (content && patch.date && patch.times.length) {
        clarification = draft;
        return "¿A las " + patch.times.join(" o a las ") + "?";
      }
      return reviewCreation(draft);
    }
    const [rows, completed] = await Promise.all([readGoLog(), readCompletionDocument(scope)]);
    const eligible = rows.filter(owned);
    if (list.test(n)) {
      const date = parseTaskPatch(text, localToday()).date;
      const withoutAlert = /\bsin (?:aviso|alarma|notificacion)\b/.test(n);
      const matches = eligible.filter(entry => (withoutAlert ? !reminderOffsets(entry).length : !!reminderOffsets(entry).length)
        && (!date || entry.dateISO === date) && completionDecision(entry, completed)?.status !== "done");
      focused = matches.length === 1 ? matches[0].id : null;
      if (!matches.length) return "No encontré avisos propios para esa consulta.";
      const reports = await refreshNativeTaskReminders(scope);
      return matches.slice(0, 8).map(entry => summary(entry) + " · " + describeReminders(entry, reports)).join("\n");
    }
    const selectRows = (part: string) => {
      const target = normalizeBookingText(part).replace(select, "").replace(/^\s+de\s+/, "").trim().replace(/[.!?]+$/, "");
      return eligible.filter(entry => target ? normalizeBookingText(entry.notes || "") === target : entry.id === focused);
    };
    const editing = /^(?:aplaza|mueve|reprograma|cambia|modifica)\b/.test(n);
    const splits = editing ? [...text.matchAll(/\s+(?=(?:al\s|a\s|para\s))/ig)]
      .filter(match => selectRows(text.slice(0, match.index)).length > 0) : [];
    if (splits.length > 1) return "Indica el título de un único recordatorio.";
    const split = splits[0];
    const suffix = split ? text.slice(split.index) : "";
    const matches = selectRows(split ? text.slice(0, split.index) : text);
    if (matches.length !== 1) return "Indica el título exacto de un recordatorio propio.";
    const [entry] = matches;
    focused = entry.id;
    if (editing) return editAlarm(entry, suffix);
    if (/^completa\b/.test(n)) {
      if (reminderTaskInstant(entry) > Date.now()) return "El recordatorio aún es futuro. Puedes aplazarlo o cancelar su aviso.";
      return propose("Marcar realizado · " + summary(entry), async () => {
        await decideCompletion(scope, entry, "done", active, Date.now(), true,
          () => {
            const current = getGoLogSnapshot().filter(row => row.id === entry.id);
            return current.length === 1 && JSON.stringify(current[0]) === JSON.stringify(entry) ? current[0] : undefined;
          });
        return "Recordatorio marcado como realizado.";
      });
    }
    if (entry.note?.version === 1) return propose("Retirar aviso conservando la nota · " + summary(entry), async () => {
      const result = await saveUnifiedNote({ ...noteDraft(entry), reminderMinutes: null }, scope, active);
      await result.reminderSync;
      return "Aviso retirado. La nota sigue en Calendario.";
    });
    if (!entry.goAlarmReminder) return "Para retirar solo el aviso, di «Quita el aviso de la tarea» seguido de su título.";
    return propose("Cancelar recordatorio · " + summary(entry), async () => {
      await saveAlarmEntry({ ...entry, deleted: true, notificationsEnabled: false }, scope, active, entry);
      const reports = await refreshNativeTaskReminders(scope);
      return reports.some(item => (!item.taskId || item.taskId === entry.id) && ["failed", "unsupported", "inactive"].includes(item.status))
        ? "Recordatorio cancelado. El sistema aún no confirmó que se retirara el aviso." : "Recordatorio cancelado.";
    });
  }
  return { run, awaiting: () => !!clarification, reset: () => { focused = null; clarification = null; } };
}
