import { normalizeBookingText, parseTaskPatch, stripGoAddress, taskClock } from "@workspace/api-zod";
import { localToday } from "./bookingAssistant";
import { assertTaskUser } from "./goTaskAccess";
import { readGoLog } from "./goLogStore";
import { prepareGoNote } from "./goNotePreparation";
import { saveUnifiedNote } from "./unifiedNoteStore";
import { noteDraft, noteEntryDestination, noteInScope, type NoteDestination, type UnifiedNoteDraft } from "./unifiedNotes";
import type { GoEntry } from "@/components/AgendaOperativa";
import type { TaskScope } from "./goTaskReminders";

const destinations: Record<string, NoteDestination> = { archivo:"archive", pendientes:"pending", calendario:"calendar" };
const title = (entry: GoEntry) => entry.note?.title || entry.notes || entry.note?.content?.split("\n")[0] || "Nota sin título";

/** A contextual command session. Pending choices and retry keys stay in memory, scoped to this presenter. */
export function centralNoteSession(scope: TaskScope, active: () => boolean, targetId?: string, onSaved?: (entry: GoEntry) => void) {
  let held: { text: string; draft: UnifiedNoteDraft; needs?: "date" | "time"; times?: string[] } | null = null;
  let undo: { before: GoEntry; saved: GoEntry } | null = null;
  const check = async () => { await assertTaskUser(scope.userId); if(!active())throw Error("La cuenta o el contexto han cambiado."); };
  async function commit(draft: UnifiedNoteDraft) {
    const result = await saveUnifiedNote(draft,scope,active).catch(error=>{
      if(error instanceof Error&&/La nota (?:se modificó durante|ha cambiado)/.test(error.message)) held=null;
      throw error;
    });
    await check();
    held = null;
    if(draft.original) undo={before:draft.original,saved:result.entry};
    else undo=null;
    onSaved?.(result.entry);
    const reminder = await result.reminderSync;
    return [result.message,reminder.message].filter(Boolean).join(" ");
  }
  return async (query: string) => {
    await check();
    const text=stripGoAddress(query), n=normalizeBookingText(text);
    if(/^(?:borra|elimina|descarta)\b/.test(n)) return "Abre la nota y usa Eliminar para revisar y confirmar la operación.";
    if(held?.needs || held?.times){
      const choice=parseTaskPatch(text,localToday());
      if(held.needs==="date"&&choice.date){held.draft.dateISO=choice.date;held.needs=undefined;}
      else if(held.times?.includes(text.trim())||(held.needs==="time"&&choice.time)){
        held.draft.time=held.times?.includes(text.trim())?text.trim():choice.time!;
        held.needs=undefined;held.times=undefined;
      }else if(held.needs==="time"&&choice.times.length){held.times=choice.times;held.needs=undefined;}
      else if(!/^(?:apunta|anota|crea|escribe|guarda|archiva|mueve|pasa|reprograma|edita|cambia|modifica|busca|localiza)\b/.test(n)){
        return held.times?`¿A las ${held.times.join(" o a las ")}?`:held.needs==="date"?"¿Para qué fecha quieres programarla?":"¿A qué hora quieres programarla?";
      }else held=null;
      if(held){
        if(held.times)return `¿A las ${held.times.join(" o a las ")}?`;
        if(held.draft.destination==="calendar"&&!held.draft.dateISO){held.needs="date";return "¿Para qué fecha quieres programarla?";}
        if(held.draft.destination==="calendar"&&held.draft.reminderMinutes!==null&&!held.draft.time){held.needs="time";return "¿A qué hora quieres programarla para activar el aviso?";}
        held.text=text;
        return commit(held.draft);
      }
    }
    if(held?.text===text) return commit(held.draft);
    if(/^(?:deshacer|deshaz)(?: ultimo cambio)?[.!]?$/.test(n)&&undo){
      const previous=noteDraft(undo.before), current=noteDraft(undo.saved);
      held={text,draft:{...previous,original:undo.saved,operationId:current.operationId}};
      const answer=await commit(held.draft);undo=null;return answer;
    }
    const entries=(await readGoLog()).filter(row=>noteInScope(row,scope)&&!row.deleted&&row.estado!=="rechazado"&&!!noteEntryDestination(row)&&!row.note?.shopping);
    await check();
    const create=/^(?:apunta|anota|crea|escribe|guarda una nota)\b/.test(n);
    const read=/^(?:busca|localiza|muestra|consulta|que notas)\b/.test(n);
    const change=/^(?:archiva|mueve|pasa|reprograma|edita|cambia|modifica|avisa)\b/.test(n);
    if(!read&&!create&&!change)return "Puedes pedirme crear, buscar, editar, archivar o reprogramar una nota.";
    const named=entries.filter(row=>{const key=normalizeBookingText(title(row));return key.length>1&&n.includes(key);});
    const selector=n.replace(/^(?:busca|localiza|muestra|consulta)\s+(?:(?:la|las|mis)\s+)?(?:notas?\s*(?:de|sobre)?\s*)?/,"");
    if(read){
      const matches=named.length?named:entries.filter(row=>!selector||selector===n||normalizeBookingText(`${title(row)} ${row.note?.content??row.detail??""}`).includes(selector));
      return matches.length ? matches.slice(0,8).map(row=>`${title(row)} · ${row.note?.schedule.dateISO||row.dateISO||"sin fecha"} ${row.note?.schedule.time||row.time||""}`).join("\n") : "No encontré notas con esa búsqueda.";
    }
    if(!create && named.length>1)return "Encontré varias notas con ese nombre. Abre la nota exacta y vuelve a pedir el cambio.";
    const existing=create?undefined:named[0]??(targetId?entries.find(row=>row.id===targetId):undefined);
    if(!create&&!existing)return "¿Qué nota quieres modificar? Indica el título completo o ábrela.";
    const content = text.replace(/^(?:apunta|anota|crea(?: una nota)?|escribe|guarda una nota)\s*[: ,]?\s*/i, "");
    const edit = text.match(/\b(?:contenido|texto)\s+(?:a|por)\s*[:]?\s*(.+)$/is)?.[1];
    const instruction=edit?text.slice(0,text.lastIndexOf(edit)):text;
    const scheduleText=existing&&named.length?normalizeBookingText(instruction).replace(normalizeBookingText(title(existing)),""):instruction;
    const patch=await prepareGoNote(scheduleText,{localOnly:true});
    await check();
    const schedule=parseTaskPatch(scheduleText,localToday());
    const draft=noteDraft(existing);
    const destination=Object.entries(destinations).find(([key])=>new RegExp(`\\b(?:a|en|al) ${key}\\b`).test(n))?.[1];
    if(create){draft.title=patch.patch.title||content.split(/\s+(?:mañana|hoy|a las?|y avísame)\b/i)[0].slice(0,200);draft.content=content;}
    if(edit&&!create)draft.content=edit;
    if(schedule.clearDate){draft.dateISO="";draft.destination="pending";}
    else if(schedule.date)draft.dateISO=schedule.date;
    if(patch.patch.reminderMinutes!==undefined&&draft.destination!== "go")draft.destination="calendar";
    if(schedule.clearTime)draft.time="";
    else if(schedule.time)draft.time=schedule.time;
    if(patch.patch.reminderMinutes!==undefined)draft.reminderMinutes=patch.patch.reminderMinutes;
    if(/\bsin (?:aviso|recordatorio|alarma)\b/.test(n))draft.reminderMinutes=null;
    draft.destination=/^archiva\b/.test(n)?"archive":destination??(schedule.date?"calendar":draft.destination??"pending");
    if(taskClock(scheduleText).invalid)return "¿A qué hora? Indica una hora válida.";
    if(!create&&!edit&&!destination&&!/^archiva\b/.test(n)&&!schedule.date&&!schedule.time&&!schedule.times.length&&!schedule.clearDate&&!schedule.clearTime&&draft.reminderMinutes===noteDraft(existing).reminderMinutes)
      return "Indica la fecha, la hora, el destino o el nuevo contenido de la nota.";
    held={text,draft,times:schedule.times.length?schedule.times:undefined};
    if(held.times)return `¿A las ${held.times.join(" o a las ")}?`;
    if((draft.destination==="calendar"||patch.patch.reminderMinutes!==undefined)&&!draft.dateISO){
      held.needs="date";return "¿Para qué fecha quieres programarla?";
    }
    if(draft.destination==="calendar"&&draft.reminderMinutes!==null&&!draft.time){
      held.needs="time";return "¿A qué hora quieres programarla para activar el aviso?";
    }
    return commit(draft);
  };
}
