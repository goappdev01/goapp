import { randomUUID } from "node:crypto";
import { boardDocumentSchema, boardCommandSchema, boardDatePatch, type BoardDocument } from "@workspace/api-zod";
/** Pure adapter over the SAME GoEntry document. It produces a review, never performs a write or trusts model ownership. */
export async function prepareBoardCommand(input: unknown, owner: string, get: (id: string) => Promise<BoardDocument>, now = new Date(), timeZone?:string) {
  const command = boardCommandSchema.parse(input), documents: BoardDocument[] = [];
  const owned = async (id: string) => { const d = boardDocumentSchema.parse(await get(id)); if (d.ownerUserId !== owner || d.removed) throw Error("Tablero no disponible."); return structuredClone(d); };
  if (command.action === "createBoard") {
    const id = randomUUID(); documents.push({ id, ownerUserId: owner, profile: "ADMIN", name: command.name, description: command.description || "", cover: null,
      archived: false, position: now.getTime(), version: 0, columns: [{ id: randomUUID(), title: "Por hacer", archived: false }], cards: [], view: "columns", anchorDate: now.toISOString().slice(0,10) });
  } else if (command.action === "moveCard") {
    const source = await owned(command.sourceId), target = command.targetId === command.sourceId ? source : await owned(command.targetId);
    const card = source.cards.find(c => c.entry.id === command.taskId); if (!card) throw Error("Ficha no disponible.");
    if (!target.columns.some(c => c.id === command.columnId && !c.archived)) throw Error("Columna no disponible.");
    source.cards = source.cards.filter(c => c.entry.id !== command.taskId); card.columnId = command.columnId;
    const targets = target.cards.filter(c => c.columnId === command.columnId); if (command.position > targets.length) throw Error("Posición no disponible.");
    const before = targets[command.position], index = before ? target.cards.findIndex(c=>c.entry.id===before.entry.id) : target.cards.length;
    target.cards.splice(index,0,card); documents.push(source); if (target !== source) documents.push(target);
  } else {
    const d = await owned(command.boardId); documents.push(d);
    switch (command.action) {
      case "editBoard": Object.assign(d, { ...(command.name===undefined?{}:{name:command.name}), ...(command.description===undefined?{}:{description:command.description}), ...(command.archived===undefined?{}:{archived:command.archived}) }); break;
      case "createColumn": d.columns.push({ id: randomUUID(), title: command.title, archived: false }); break;
      case "editColumn": { const c = d.columns.find(c=>c.id===command.columnId); if (!c) throw Error("Columna no disponible."); if(command.title!==undefined)c.title=command.title;if(command.archived!==undefined)c.archived=command.archived; break; }
      case "reorderColumn": { const at=d.columns.findIndex(c=>c.id===command.columnId); if(at<0||command.position>=d.columns.length)throw Error("Posición no disponible."); d.columns.splice(command.position,0,d.columns.splice(at,1)[0]);break; }
      case "createCard": {
        if(!d.columns.some(c=>c.id===command.columnId&&!c.archived))throw Error("Columna no disponible.");
        if(command.time&&!timeZone)throw Error("Confirma la zona horaria de la tarea.");
        d.cards.push({ columnId:command.columnId,calendarLinked:false,archived:false,entry:{id:`go_board_${randomUUID()}`,ownerUserId:owner,taskContext:"ADMIN",actionContext:"ADMIN",kind:"sent",type:"TAREA",intentKey:"tarea",intentLabel:"Tarea",color:"#a78bfa",place:"",...boardDatePatch(command.dateISO||"",command.time||""),...(command.time?{boardTimeZone:timeZone}:{}),duration:"",contactName:"",phone:"",estado:"pendiente",notes:command.title,detail:command.description||"",visibility:"privado",createdAt:now.getTime()} });break;
      }
      case "editCard": {
        const c=d.cards.find(c=>c.entry.id===command.taskId);if(!c)throw Error("Ficha no disponible.");
        if(command.title!==undefined)c.entry.notes=command.title;if(command.description!==undefined)c.entry.detail=command.description;
        if(command.dateISO!==undefined||command.time!==undefined){const day=command.dateISO??c.entry.dateISO,clock=day?(command.time??c.entry.time):"",zone=c.entry.boardTimeZone||timeZone;
          if(clock&&!zone)throw Error("Confirma la zona horaria de la tarea.");Object.assign(c.entry,boardDatePatch(day,clock),{snoozeUntil:undefined},clock?{boardTimeZone:zone}:{});}
        if(command.completed!==undefined)c.entry.localResolutionStatus=command.completed?"done":"pending";
        if(command.archived!==undefined)c.archived=command.archived;if(command.calendarLinked!==undefined)c.calendarLinked=command.calendarLinked;break;
      }
      case "comment": {const c=d.cards.find(c=>c.entry.id===command.taskId);if(!c)throw Error("Ficha no disponible.");c.entry.messages=[...(c.entry.messages||[]),{id:randomUUID(),text:command.text,goId:c.entry.id,senderId:owner,createdAt:now.getTime(),deliveryMode:"internal"}];break;}
    }
  }
  const checked = documents.map(d=>boardDocumentSchema.parse(d));
  // Exact command text and destination, including full comments/instructions, stay reviewable in GO.
  const summary = JSON.stringify({ operation:command, destinations:checked.map(d=>({id:d.id,name:d.name,expectedVersion:d.version})) },null,2);
  return { documents:checked, summary };
}
