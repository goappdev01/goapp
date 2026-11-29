import type { CompletionEntry, CompletionScope, Resolution } from "./goActionCompletion";
type Writer = { owner: string; active: () => boolean; complete: (entry: CompletionEntry, status: Resolution) => Promise<void> };
let writer: Writer | null = null;
export function registerBoardTaskWriter(value: Writer) { writer=value;return()=>{if(writer===value)writer=null;}; }
/** Adapter to the existing canonical board document, not a second task store. */
export async function writeBoardCompletion(scope: CompletionScope, entry: CompletionEntry, status: Resolution) {
  const current=writer;
  if(!current||!current.active()||current.owner!==scope.userId||entry.ownerUserId!==scope.userId
    ||!["ADMIN","live:ADMIN"].includes(scope.context))throw Error("No se pudo verificar el acceso ADMIN al tablero.");
  await current.complete(entry,status);
  if(writer!==current||!current.active())throw Error("La cuenta o el permiso ADMIN han cambiado.");
}
