import { normalizeBookingText, parseTaskPatch, stripGoAddress, taskClock } from "@workspace/api-zod";
import { localToday } from "./bookingAssistant";
import { assertTaskUser } from "./goTaskAccess";
import { readGoLog } from "./goLogStore";
import { prepareGoNote } from "./goNotePreparation";
import { saveUnifiedNote } from "./unifiedNoteStore";
import { noteDraft, noteEntryDestination, noteInScope, validNoteDate, type NoteDestination, type UnifiedNoteDraft } from "./unifiedNotes";
import type { GoEntry } from "@/components/AgendaOperativa";
import type { TaskScope } from "./goTaskReminders";

const destinationLabels: Record<NonNullable<UnifiedNoteDraft["destination"]>, string> = { archive: "Archivo", pending: "Pendientes", calendar: "Calendario", go: "Ficha GO" };
const destinations: Record<string, NoteDestination> = { archivo:"archive", pendientes:"pending", calendario:"calendar" };
const title = (entry: GoEntry) => entry.note?.title || entry.notes || entry.note?.content?.split("\n")[0] || "Nota sin título";

/** Normalize an explicit spoken instruction without changing note content or consulting a provider. */
export function centralNoteInstruction(query: string) {
  let text = stripGoAddress(query).trim().replace(/^[¿¡]+/, "");
  for (let i = 0; i < 3; i++) text = text.replace(/^(?:por favor[, ]+|(?:me )?(?:puedes|podr[ií]as)\s+|(?:quiero|necesito) que\s+)/i, "");
  const verbs: Record<string, string> = { cambiar:"cambia", modificar:"modifica", mover:"mueve", pasar:"pasa", reprogramar:"reprograma", editar:"edita", crear:"crea", buscar:"busca", mostrar:"muestra" };
  text = text.replace(/^(cambiar|modificar|mover|pasar|reprogramar|editar|crear|buscar|mostrar)\b/i, verb => verbs[verb.toLowerCase()]);
  return text.replace(/^c[aá]mbia(?:la|lo|me)\b/i,"cambia").replace(/^mu[eé]ve(?:la|lo|me)\b/i,"mueve").replace(/^p[aá]sa(?:la|lo|me)\b/i,"pasa").replace(/^mu[eé]strame\b/i,"muestra");
}
function relativeNoteDate(text: string, base: string | undefined) {
  const n = normalizeBookingText(text), numbers: Record<string,number> = { un:1, uno:1, una:1, dos:2, tres:3, cuatro:4, cinco:5, seis:6, siete:7, ocho:8, nueve:9, diez:10 };
  const shifts = [...n.matchAll(/\b(un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|\d{1,3}) (dias?|semanas?) (despues|mas tarde|antes|mas adelante)\b/g)];
  const next = /\bal dia siguiente\b/.test(n);
  if (!shifts.length && !next) return { mentioned:false, date:null as string|null };
  if (shifts.length + Number(next) !== 1 || !base || !validNoteDate(base)) return { mentioned:true, date:null as string|null };
  const match = shifts[0], amount = next ? 1 : (numbers[match[1]] ?? Number(match[1])) * (match[2].startsWith("semana") ? 7 : 1) * (match[3] === "antes" ? -1 : 1);
  if (!Number.isSafeInteger(amount) || !amount) return { mentioned:true, date:null as string|null };
  const date = new Date(base + "T12:00:00"); date.setDate(date.getDate() + amount);
  const result = String(date.getFullYear()).padStart(4,"0") + "-" + String(date.getMonth()+1).padStart(2,"0") + "-" + String(date.getDate()).padStart(2,"0");
  return { mentioned:true, date:validNoteDate(result) ? result : null };
}

/** A contextual command session. Pending choices and retry keys stay in memory, scoped to this presenter. */
export function centralNoteSession(scope: TaskScope, active: () => boolean, targetId?: string, onSaved?: (entry: GoEntry) => void, review = false) {
  let held: { text: string; draft: UnifiedNoteDraft; needs?: "date" | "time"; times?: string[] } | null = null;
  let undo: { before: GoEntry; saved: GoEntry } | null = null;
  let focusId=targetId;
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
    focusId=result.entry.id;
    onSaved?.(result.entry);
    const reminder = await result.reminderSync;
    return [result.message,reminder.message].filter(Boolean).join(" ");
  }
  function finish(draft: UnifiedNoteDraft) {
    if (!review) return commit(draft);
    const operation = draft.original ? "Editar nota" : "Crear nota interna";
    return [operation, draft.title, draft.content, draft.destination ? destinationLabels[draft.destination] : null,
      (draft.dateISO || "Sin fecha") + " · " + (draft.time || "sin hora"),
      draft.reminderMinutes === null ? "Sin aviso" : `Aviso ${draft.reminderMinutes} min antes`,
      "Di «Confirmo este cambio» para guardar o «Cancela» para descartar.",
    ].filter(Boolean).join("\n");
  }
  const run = async (query: string) => {
    await check();
    const text=centralNoteInstruction(query), n=normalizeBookingText(text);
    if (review && /^confirmo este cambio[.!]?$/.test(n)) {
      if (!held || held.needs || held.times) return "No hay una nota lista para confirmar.";
      return commit(held.draft);
    }
    if(/^(?:cancela|cancelar|descarta|olvidalo)(?: el cambio| la operacion)?[.!]?$/.test(n)){const pending=!!held;held=null;return pending?"Cambio descartado. No se ha modificado la nota.":"No hay un cambio pendiente. Para revertir el anterior, di Deshacer.";}
    if(/^(?:borra|elimina|descarta)\b/.test(n)) { held=null;return "Abre la nota y usa Eliminar para revisar y confirmar la operación."; }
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
        return finish(held.draft);
      }
    }
    if(held?.text===text) return finish(held.draft);
    if(/^(?:deshacer|deshaz)(?: (?:el )?ultimo cambio)?[.!]?$/.test(n)&&undo){
      const previous=noteDraft(undo.before), current=noteDraft(undo.saved);
      held={text,draft:{...previous,original:undo.saved,operationId:current.operationId}};
      const answer=await finish(held.draft);if(!review)undo=null;return answer;
    }
    if (review) held = null;
    const entries=(await readGoLog()).filter(row=>noteInScope(row,scope)&&!row.deleted&&row.estado!=="rechazado"&&!!noteEntryDestination(row)&&!row.note?.shopping
      && (!review || row.kind === "sent" && !row.recipients?.length && !row.noteLinkedEntryId && (!!row.note || row.intentLabel !== "Tarea interna")));
    await check();
    const create=/^(?:apunta|anota|crea|escribe|guarda una nota)\b/.test(n);
    const read=/^(?:busca|localiza|muestra|consulta|que notas)\b/.test(n);
    const change=/^(?:archiva|mueve|pasa|reprograma|edita|cambia|modifica|avisa)\b/.test(n);
    if(!read&&!create&&!change)return "Puedes pedirme crear, buscar, editar, archivar o reprogramar una nota.";
    const named=entries.filter(row=>{const key=normalizeBookingText(title(row));return key.length>1
      && (review ? (" "+n.replace(/[.!?]+$/, "")+" ").includes(" "+key+" ") : n.includes(key));});
    const selector=n.replace(/^(?:busca|localiza|muestra|consulta)\s+(?:(?:la|las|mis)\s+)?(?:notas?\s*(?:de|sobre)?\s*)?/,"");
    if(read){
      const matches=named.length?named:entries.filter(row=>!selector||selector===n||normalizeBookingText(`${title(row)} ${row.note?.content??row.detail??""}`).includes(selector));
      focusId=matches.length===1?matches[0].id:targetId;
      return matches.length ? matches.slice(0,8).map(row=>`${title(row)} · ${row.note?.schedule.dateISO||row.dateISO||"sin fecha"} ${row.note?.schedule.time||row.time||""}`).join("\n") : "No encontré notas con esa búsqueda.";
    }
    if(!create && named.length>1 && !(review && targetId))return "Encontré varias notas con ese nombre. Abre la nota exacta y vuelve a pedir el cambio.";
    const focusAllowed = !review || !!targetId || /^(?:archiva|mueve|pasa|reprograma|edita|cambia|modifica|avisa) (?:esta|esa) nota\b/.test(n);
    const focused = focusAllowed && focusId ? entries.find(row=>row.id===focusId) : undefined;
    const existing = create ? undefined : targetId && review ? focused : named[0] ?? focused;
    if(!create&&!existing)return "¿Qué nota quieres modificar? Indica el título completo o ábrela.";
    const content = text.replace(/^(?:apunta|anota|crea(?: una nota)?|escribe|guarda una nota)\s*[: ,]?\s*/i, "");
    const edit = text.match(/\b(?:contenido|texto)\s+(?:a|por)\s*[:]?\s*(.+)$/is)?.[1];
    const instruction=edit?text.slice(0,text.lastIndexOf(edit)):text;
    const scheduleText=existing&&named.length?normalizeBookingText(instruction).replace(normalizeBookingText(title(existing)),""):instruction;
    const patch=await prepareGoNote(scheduleText,{localOnly:true});
    await check();
    const parsedSchedule=parseTaskPatch(scheduleText,localToday());
    const relative=relativeNoteDate(scheduleText,existing?noteDraft(existing).dateISO:undefined);
    if(relative.mentioned&&!relative.date)return "Indica una fecha concreta; no puedo desplazar una nota sin fecha o con un intervalo ambiguo.";
    const schedule={...parsedSchedule,date:relative.date??parsedSchedule.date};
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
    return finish(draft);
  };
  return Object.assign(run,{pending:()=>!!held?.needs||!!held?.times||review&&!!held,discard:()=>{held=null;undo=null;focusId=targetId;}});
}
