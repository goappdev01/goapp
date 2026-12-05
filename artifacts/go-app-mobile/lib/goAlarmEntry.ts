import type { GoEntry } from "@/components/AgendaOperativa";
import { updateGoLog } from "./goLogStore";
import { assertReminderScope, reminderTaskInstant, type TaskScope } from "./goTaskReminders";

type AlarmInput = { id: string; title: string; content: string; label: string; dateISO: string;
  dateLabel: string; time: string; sound: boolean; phone?: string; offsets: number[] };

export function buildAlarmEntry(input: AlarmInput, scope: TaskScope): GoEntry {
  const { id, title, content, label, dateISO, dateLabel, time, sound, offsets } = input;
  const phone = input.phone || "";
  return { id, kind: "sent", intentKey: "general", intentLabel: label, color: "#7c3aed", place: "",
    dateISO, date: dateLabel, time: time.split(":").map(part => part.padStart(2, "0")).join(":"), duration: "", contactName: "",
    ownerUserId: scope.userId, taskContext: scope.context, goAlarmReminder: true,
    reminders: offsets, notificationsEnabled: true, reminderSound: sound,
    phone, senderPhone: phone, receiverPhone: phone, direction: "self",
    estado: "programado" as GoEntry["estado"], notes: title.trim() || content.trim() || label,
    detail: title.trim() ? content.trim() : "", createdAt: Date.now() };
}

export async function saveAlarmEntry(entry: GoEntry, scope: TaskScope, active: () => boolean, expected?: GoEntry) {
  await assertReminderScope(scope, active);
  return updateGoLog(async rows => {
    await assertReminderScope(scope, active);
    const matches = rows.filter(row => row.id === entry.id);
    if (expected ? matches.length !== 1 || JSON.stringify(matches[0]) !== JSON.stringify(expected) : matches.length)
      throw Error("El recordatorio cambió. Vuelve a consultarlo.");
    if (!entry.deleted && (entry.reminders || []).some(minutes => reminderTaskInstant(entry) - minutes * 60000 <= Date.now()))
      throw Error("El aviso quedaría en el pasado. Elige otra fecha, hora o anticipación.");
    return { entries: expected ? rows.map(row => row.id === entry.id ? entry : row) : [entry, ...rows], result: entry };
  }, () => { if (!active()) throw Error("El contexto del recordatorio ha cambiado."); });
}
