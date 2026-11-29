import { boardDocumentSchema, type BoardDocument } from "@workspace/api-zod";
import { newBoard, newBoardTask } from "./goBoards";
export type BoardImportPreview = { documents: BoardDocument[]; omitted: string[]; reused: string[]; source: "go" | "trello" };
export function exportBoards(documents: BoardDocument[]) {
  return JSON.stringify({ format: "go-boards", version: 1, exportedAt: new Date().toISOString(), documents }, null, 2);
}
/** Only parses an explicitly selected local file. No Trello request, attachment download or automatic write. */
export function previewBoardImport(raw: string, owner: string, current: BoardDocument[], uuid: () => string, today: string): BoardImportPreview {
  if (raw.length > 8000000) throw new Error("El archivo es demasiado grande para una revisión segura. Exporta una selección menor.");
  const input = JSON.parse(raw), result: BoardImportPreview = { documents: [], omitted: [], reused: [], source: "go" };
  if (input?.format === "go-boards" && input.version === 1 && Array.isArray(input.documents)) {
    for (const value of input.documents) {
      const original = boardDocumentSchema.parse(value), existing = current.find(d => d.id === original.id && d.ownerUserId === owner);
      const imported = current.find(d => d.importedFrom?.format === "go" && d.importedFrom.id === original.id);
      if (imported && !existing) { result.reused.push(imported.name); continue; }
      if (original.ownerUserId === owner) result.documents.push({ ...original, version: existing?.version || 0, removed: false });
      else {
        const bid = uuid(), columns = new Map(original.columns.map(c => [c.id, uuid()]));
        result.documents.push({ ...original, id: bid, ownerUserId: owner, version: 0, removed: false, origin: undefined,
          importedFrom: { format: "go", id: original.id }, cover: null, background: original.background ? { ...original.background, photo: null } : undefined,
          columns: original.columns.map(c => ({ ...c, id: columns.get(c.id)! })), cards: original.cards.map(c => {
            const eid = `go_board_${uuid()}`;
            return { ...c, columnId: columns.get(c.columnId)!, development: undefined, calendarLinked: false,
              entry: { ...c.entry, id: eid, ownerUserId: owner, messages: c.entry.messages?.map(m => ({ ...m, goId: eid, senderId: owner })) } };
          }) });
        result.omitted.push(`${original.name}: imágenes privadas de otra cuenta, vínculo de calendario y metadatos de desarrollo excluidos.`);
      }
    }
  } else if (typeof input?.id === "string" && typeof input?.name === "string" && Array.isArray(input.lists) && Array.isArray(input.cards)) {
    result.source = "trello";
    if (current.some(d => d.importedFrom?.format === "trello" && d.importedFrom.id === input.id)) { result.reused.push(input.name); return result; }
    const b = newBoard(uuid(), owner, input.name, uuid(), today), columns = new Map<string, string>();
    b.description = typeof input.desc === "string" ? input.desc : ""; b.importedFrom = { format: "trello", id: input.id };
    b.columns = [...input.lists].sort((a, b) => Number(a.pos || 0) - Number(b.pos || 0)).map(c => {
      if (typeof c.id !== "string" || typeof c.name !== "string") throw new Error("Columna de importación inválida.");
      const cid = uuid(); columns.set(c.id, cid); return { id: cid, title: c.name, archived: !!c.closed };
    });
    for (const c of [...input.cards].sort((a, b) => Number(a.pos || 0) - Number(b.pos || 0))) {
      if (typeof c.id !== "string" || typeof c.name !== "string" || !columns.has(c.idList)) { result.omitted.push(`Ficha sin columna válida: ${String(c.name || c.id).slice(0,160)}`); continue; }
      const entry = newBoardTask(`trello_${c.id}`, owner, c.name); entry.detail = typeof c.desc === "string" ? c.desc : "";
      if (c.due) { const at = new Date(c.due); if (!Number.isFinite(at.getTime())) throw new Error("Fecha de importación inválida.");
        entry.dateISO = /^\d{4}-\d{2}-\d{2}$/.test(c.due) ? c.due : `${at.getFullYear()}-${String(at.getMonth()+1).padStart(2,"0")}-${String(at.getDate()).padStart(2,"0")}`;
        entry.time = /T\d{2}:\d{2}/.test(c.due) ? `${String(at.getHours()).padStart(2,"0")}:${String(at.getMinutes()).padStart(2,"0")}` : "";
      }
      if (c.dueComplete === true) entry.localResolutionStatus = "done";
      entry.messages = (Array.isArray(input.actions) ? input.actions : []).filter((a: any) => a.type === "commentCard" && a.data?.card?.id === c.id)
        .map((a: any) => ({ id: `trello_${a.id}`, text: String(a.data.text || ""), goId: entry.id, senderId: owner,
          createdAt: new Date(a.date).getTime(), deliveryMode: "internal" as const })).sort((a: any,b: any) => a.createdAt - b.createdAt);
      if (Array.isArray(c.attachments) && c.attachments.length) result.omitted.push(`${c.name}: ${c.attachments.length} adjuntos externos referenciados en el original; no descargados.`);
      b.cards.push({ entry, columnId: columns.get(c.idList)!, calendarLinked: false, archived: !!c.closed });
    }
    result.documents.push(b);
    result.omitted.push("No se importan permisos, credenciales, automatizaciones ni miembros externos. La autoría original permanece en el archivo de origen; GO registra al importador y su historial real.");
  } else throw new Error("Formato no reconocido. Selecciona una exportación GO Tableros V1 o un JSON de tablero Trello.");
  result.documents = result.documents.map(d => boardDocumentSchema.parse(d));
  if (new Set(result.documents.map(d => d.id)).size !== result.documents.length) throw new Error("El archivo contiene tableros duplicados.");
  return result;
}
