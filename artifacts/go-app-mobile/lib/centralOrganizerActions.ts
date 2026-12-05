import { normalizeBookingText } from "@workspace/api-zod";
import type { GoEntry } from "@/components/AgendaOperativa";
import { getAdminAccess } from "@/data/adminAccess";
import { centralNoteInstruction } from "./centralNoteActions";
import { centralReminderActions, isCentralReminderCommand } from "./centralReminderActions";
import { centralShoppingSession } from "./centralShoppingActions";
import { createShoppingList, openShoppingView, runShoppingOperation, shoppingListsView } from "./shoppingNoteStore";
import { shoppingEstimate, shoppingName, type ShoppingDocument } from "./shoppingNote";
import type { TaskScope } from "./goTaskReminders";

const shoppingAction = /^(?:crea|genera|muestra|consulta|lee|leeme|que|cuales|anade|agrega|apunta|anota|suma|quita|retira|saca|elimina|pon|fija|define|cambia|guarda|marca|prioriza|mueve|deseo|me gustaria|estoy pensando|comprado|cogido)\b/;
const shoppingSubject = /\b(?:compras?|listas? (?:de |de la )?compras?|favoritos?|presupuesto|productos? (?:por revisar|en consideracion))\b/;
const shoppingRead = /^(?:consulta|muestra|lee(?:me)?|que|cuales)\b/;
const wishlist = /^(?:apunta que )?(?:estoy pensando en comprar|deseo comprar|me gustaria comprar)\b/;

function listName(entry: GoEntry) { return entry.note?.title || "Compras"; }
function shoppingSummary(doc: ShoppingDocument, n: string) {
  if (/\bpresupuesto\b/.test(n)) {
    const estimate = shoppingEstimate(doc);
    return [
      doc.budget ? `Presupuesto guardado · ${doc.budget.amount} ${doc.budget.currency}` : "Presupuesto sin definir.",
      ...Object.entries(estimate.totals).map(([currency, value]) => `Estimación con precios guardados · ${value} ${currency}`),
      estimate.unknown ? `${estimate.unknown} posiciones sin precio.` : "",
    ].filter(Boolean).join("\n");
  }
  if (/\b(?:deseos|ideas|consideracion|por revisar)\b/.test(n)) {
    return doc.items.filter(item => !item.selected && !item.catalogHidden && item.intent)
      .map(item => item.name + (item.intent === "wish" ? " · deseo" : " · en consideración")).join("\n") || "No hay ideas ni deseos en esta lista.";
  }
  const lines = doc.items.filter(item => item.selected && !item.catalogHidden)
    .sort((a, b) => doc.categoryOrder.indexOf(a.category) - doc.categoryOrder.indexOf(b.category) || a.order - b.order)
    .map(item => `${item.name} · ${item.quantity} ${item.unit} · ${item.bought ? "comprado" : "por comprar"}`);
  return lines.join("\n") || "La compra activa está vacía.";
}

export function createCentralOrganizerActions(scope: TaskScope, active: () => boolean) {
  let signal: AbortSignal | undefined;
  let epoch = 0;
  let turnEpoch = 0;
  let busy = false;
  let pending: (() => Promise<string>) | null = null;
  let currentList: GoEntry | null = null;
  let listNameRequested: { favorite: boolean } | null = null;

  const permitted = () => active() && !signal?.aborted && epoch === turnEpoch;
  function assertActive() { if (!permitted()) throw Error("La conversación o la cuenta ha cambiado."); }
  async function checkAdmin() {
    assertActive();
    const access = await getAdminAccess();
    assertActive();
    if (!access.allowed || access.userId !== scope.userId || scope.context !== "live:ADMIN") throw Error("Esta acción requiere acceso ADMIN autorizado.");
  }
  function propose(review: string, commit: () => Promise<string>) {
    pending = commit;
    return review + "\nDi «Confirmo este cambio» para guardarlo o «Cancela» para descartarlo.";
  }

  const reminder = centralReminderActions(scope, permitted, propose);
  const shopping = centralShoppingSession(() => currentList, async command => {
    assertActive();
    if (!currentList) throw Error("Vuelve a seleccionar la lista.");
    return runShoppingOperation(scope, permitted, command, currentList.id);
  }, propose);

  function clear() { pending = null; currentList = null; listNameRequested = null; reminder.reset(); shopping.reset(); }
  function reset() { epoch++; clear(); }

  function reviewListName(name: string, favorite: boolean) {
    if (!name || name.length > 120) {
      listNameRequested = { favorite };
      return "¿Cómo quieres llamar a la lista?";
    }
    listNameRequested = null;
    return propose(`Crear lista «${name}»${favorite ? " y guardarla en Favoritos" : ""}.`, async () => {
      await createShoppingList(scope, permitted, name, { favorite, unique: true });
      return `Lista «${name}» creada${favorite ? " y guardada en Favoritos" : ""}.`;
    });
  }

  async function shop(text: string, n: string) {
    const create = text.match(/^(?:crea|genera) (?:una )?lista (?:de compras?|de la compra)(?: (?:llamada|titulada))?\s*(.*)$/i);
    if (create) {
      const ending = /(?:^|\s+)y gu[aá]rda(?:la)? en favoritos[.!]?$/i;
      return reviewListName(create[1].replace(ending, "").replace(/[.!?]+$/, "").trim(), ending.test(create[1]));
    }
    if (shoppingRead.test(n) && /\b(?:favoritos|mis listas)\b/.test(n)) {
      const view = await shoppingListsView(scope, permitted);
      if (view.recovery) return "Revisa las versiones de Compras antes de consultar esos datos.";
      const favorites = /\bfavoritos\b/.test(n);
      const lists = view.lists.filter(entry => !entry.deleted && entry.estado !== "rechazado" && (!favorites || entry.note?.shopping?.favorite));
      const names = lists.map(listName);
      if (favorites) {
        const products = [...new Set(view.lists.filter(entry => !entry.deleted && entry.estado !== "rechazado").flatMap(entry =>
          entry.note?.shopping?.items.filter(item => item.favorite && !item.catalogHidden).map(item => item.name) || []))];
        if (products.length) names.push("Productos favoritos · " + products.join(", "));
      }
      return names.slice(0, 20).join("\n") || (favorites ? "Todavía no hay listas ni productos favoritos." : "Todavía no tienes listas de compra.");
    }
    const named = text.match(/\b(?:de|en|a) la lista (?:llamada|titulada) (.+?)\s*[.!?]?$/i);
    const view = await openShoppingView(scope, permitted);
    assertActive();
    if (view.recovery) return "Revisa las versiones de Compras antes de cambiar la lista.";
    const matches = named ? view.lists.filter(entry => !entry.deleted && entry.estado !== "rechazado"
      && shoppingName(listName(entry)) === shoppingName(named[1])) : [];
    if (named && matches.length !== 1) return "Indica el nombre exacto de una lista de compra activa.";
    const entry = named ? matches[0] : view.entry;
    if (!entry?.note?.shopping) return "Crea o selecciona una lista de compra antes de guardar productos.";
    if (currentList && shopping.clarifying() && currentList.id !== entry.id) {
      shopping.reset();currentList = null;
      return "Cambió la lista activa. Repite la petición para revisarla.";
    }
    currentList = entry;
    if (shoppingRead.test(n)) return listName(entry) + "\n" + shoppingSummary(entry.note.shopping, n);
    const instruction = (named ? text.slice(0, named.index).trim() : text)
      .replace(/\s+(?:a|en|de|para) (?:mi |la )?lista de (?:la )?compras?\b(?=\s*[.!?]?$)/i, "");
    return shopping(instruction);
  }

  async function run(query: string, turnSignal?: AbortSignal): Promise<string | null> {
    const text = centralNoteInstruction(query);
    const n = normalizeBookingText(text).replace(/[.!?]+$/, "");
    const confirm = /^(?:confirmo|confirmar) este cambio$/.test(n);
    const cancel = /^(?:no|cancela(?:r)?|descarta)(?: el cambio)?$/.test(n);
    const isShopping = wishlist.test(n) || shoppingAction.test(n) && shoppingSubject.test(n)
      || !!currentList && /^(?:prioriza|cambia la cantidad|mueve .* al principio)/.test(n)
      || /^(?:consulta|muestra|lee(?:me)?)\b.*\b(?:deseos|ideas)\b/.test(n);
    const isReminder = !isShopping && isCentralReminderCommand(n);
    const awaiting = !!pending || !!listNameRequested || reminder.awaiting() || shopping.clarifying();
    if (!isShopping && !isReminder && !awaiting) return null;
    if (busy) throw Error("Espera a que termine el cambio anterior.");
    busy = true;
    signal = turnSignal;
    turnEpoch = epoch;
    try {
      await checkAdmin();
      if (confirm) {
        const commit = pending;
        pending = null;
        return commit ? await commit() : "Faltan datos para preparar esta confirmación.";
      }
      if (cancel) { clear(); return "Cambio descartado."; }
      if (!isShopping && !isReminder && pending) {
        pending = null;
        shopping.reset();
        return "Repite la instrucción corregida para revisarla de nuevo.";
      }
      pending = null;
      if (listNameRequested && !isShopping && !isReminder) return reviewListName(text.replace(/[.!?]+$/, "").trim(), listNameRequested.favorite);
      listNameRequested = null;
      if (isReminder || reminder.awaiting() && !isShopping) {
        currentList = null; shopping.reset();
        return await reminder.run(text, n);
      }
      reminder.reset();
      if (isShopping && shopping.clarifying()) shopping.reset();
      return await shop(text, n);
    } catch (error) {
      clear();throw error;
    } finally { signal = undefined; busy = false; }
  }
  return { run, reset };
}
