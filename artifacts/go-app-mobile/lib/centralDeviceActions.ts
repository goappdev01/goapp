import { normalizeBookingText } from "@workspace/api-zod";
import { centralNoteInstruction, centralNoteSession } from "./centralNoteActions";
import { centralShoppingSession } from "./centralShoppingActions";
import { openShoppingNote, runShoppingOperation } from "./shoppingNoteStore";
import type { GoEntry } from "@/components/AgendaOperativa";
import type { TaskScope } from "./goTaskReminders";

/** Dispatch explicit personal requests into the same owned records as contextual GO.
 * Nothing is sent to a provider here. Null leaves ordinary conversation/reservation proposals untouched. */
export function createCentralDeviceActions(scope: TaskScope, active: () => boolean, options?: { shoppingOnly: boolean }) {
  let signal: AbortSignal | undefined;
  const permitted = () => active() && !signal?.aborted;
  const notes = centralNoteSession(scope, permitted);
  let currentList: GoEntry | null = null, mode: "notes" | "shopping" | null = null, selectingNote: string | null = null, busy = false;
  const shopping = centralShoppingSession(() => permitted() ? currentList : null, async command => {
    if (!permitted() || !currentList) throw Error("La cuenta o la lista han cambiado.");
    const saved = await runShoppingOperation(scope, permitted, command, currentList.id);
    currentList = saved; return saved;
  });
  return async (query: string, turnSignal?: AbortSignal): Promise<string | null> => {
    const text = centralNoteInstruction(query), n = normalizeBookingText(text);
    const explicitNote = /\b(?:nota|notas|tarea|tareas|recordatorio|recordatorios|calendario)\b/.test(n);
    const explicitShopping = /\b(?:compras|lista de (?:la )?compra|lista de compras)\b/.test(n);
    const action = /^(?:apunta|anota|crea|escribe|guarda|archiva|mueve|pasa|reprograma|edita|cambia|modifica|busca|localiza|muestra|consulta|que notas|avisa|a[nñ]ade|agrega|suma|pon|fija|marca|comprado|cogido)\b/.test(n);
    const cancel = /^(?:cancela|cancelar|descarta|olvidalo)(?: el cambio| la operacion)?[.!]?$/.test(n);
    const undo = /^(?:deshacer|deshaz)(?: (?:el )?ultimo cambio)?[.!]?$/.test(n);
    const reservation = /\b(?:reservas?|citas?|restaurantes?|peluqueria|establecimiento|servicios?)\b/.test(n);
    const conversational = /^(?:cuentame|explicame|hablame|que significa|como funciona|por que|hola)\b/.test(n);
    let target: typeof mode = explicitShopping && action ? "shopping" : !options?.shoppingOnly && explicitNote && action ? "notes" : null;
    if (!target && mode === "notes" && !reservation && !explicitShopping && !conversational && (undo || action || (notes.pending() || selectingNote) && (!action || cancel))) target = "notes";
    if (!target && mode === "shopping" && !conversational && shopping.pending() && !explicitNote) target = "shopping";
    if (!target) { mode = null; selectingNote = null; return null; }
    if (!active()) throw Error("La cuenta o el contexto han cambiado.");
    if (busy) throw Error("Espera a que termine el cambio anterior.");
    busy = true; signal = turnSignal;
    if (!permitted()) { busy = false; signal = undefined; throw Error("Acción interrumpida. Comprueba el registro antes de reintentar."); }
    try {
      if (target === "notes") {
        if (cancel && selectingNote) { selectingNote=null;mode=null;return "Solicitud descartada. No se ha modificado la nota."; }
        const instruction = selectingNote && !action && !cancel ? selectingNote + " " + text : text;
        selectingNote = null;
        const answer = await notes(instruction);
        if (answer.startsWith("¿Qué nota quieres modificar?")) selectingNote = instruction;
        mode = "notes"; return answer;
      }
      if (cancel) { mode = null; currentList = null; return "Cambio descartado. No se ha modificado la compra."; }
      const fresh = await openShoppingNote(scope, permitted);
      if (currentList && currentList.id !== fresh.id && shopping.pending()) { currentList = fresh; mode = null; throw Error("La lista activa cambió. Vuelve a indicar la orden."); }
      currentList = fresh;
      const instruction = text.replace(/\s+(?:a|en|de|para) (?:mi |la )?lista de (?:la )?compras?\b/ig, "").replace(/\s+(?:a|en|para) (?:mis |la )?compras\b/ig, "");
      const answer = await shopping(instruction);
      mode = "shopping"; return answer;
    } finally { busy = false; signal = undefined; }
  };
}
