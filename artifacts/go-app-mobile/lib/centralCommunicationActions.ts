import { Linking } from "react-native";
import { normalizeBookingText, parseTaskPatch } from "@workspace/api-zod";
import type { GoEntry } from "@/components/AgendaOperativa";
import { getAdminAccess } from "@/data/adminAccess";
import { changeBookingRequest, getLiveCustomerBookings, type Booking } from "@/data/booking";
import { deliverBookingMessage, readBookingConversations, type BookingConversation } from "@/data/goMessages";
import { localToday } from "./bookingAssistant";
import { centralNoteInstruction } from "./centralNoteActions";
import { awaitingCompletion, ownedCompletionEntry, pendingCompletion, type CompletionEntry } from "./goActionCompletion";
import { readCompletionDocument } from "./goActionCompletionStore";
import { readGoLog } from "./goLogStore";
import { goAccountIdentity, normalizePhoneForWhatsApp, resolveProposalDestination } from "./goMessageIdentity";
import { readAuthSession } from "./authSession";
import { getNativeReminderReports } from "./goTaskReminderRuntime";
import type { TaskScope } from "./goTaskReminders";

export type LocalCommunicationReply = { answer: string; speech?: string; plain: true };
type Item = { key: string; kind: "mensaje" | "ficha" | "reserva" | "propuesta" | "aviso"; from: string; at?: number;
  body: string; thread?: BookingConversation; booking?: Booking; pending?: boolean };
type Draft =
  | { kind: "go"; thread: BookingConversation; text: string }
  | { kind: "whatsapp"; booking: Booking; phone: string; text: string }
  | { kind: "whatsapp-contact"; entry: GoEntry; phone: string; text: string }
  | { kind: "proposal"; item: Item; booking: Booking; decision: "accept" | "reject" };
const clean = normalizeBookingText;
const read = /^(?:lee(?:me)?|muestra(?:me)?|consulta|resume|resumeme|explica(?:me)?|que (?:he recibido|recibi|avisos?|notificaciones?|mensajes?))\b/;
const subject = /\b(?:recibido|recibi|recibidas?|mensajes?|notificaciones?|avisos? pendientes?|propuestas? de cambio|proxima visita|reservas?|bandeja|fichas? recibidas?)\b/;
const reply = /^(?:responde(?:le)?|redacta|prepara|escribe|envia|manda)\b/;
const decision = /^(acepta|rechaza) (?:la )?propuesta(?: de cambio)?(?:\s+(?:de )?(.+))?$/;
const ordinals = ["primero", "segundo", "tercero", "cuarto", "quinto", "sexto", "septimo", "octavo"];
const localDate = (at: number) => {
  const d = new Date(at);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
};
const when = (at?: number) => at ? new Date(at).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" }) : "fecha no disponible";
const stamp = (booking: Booking) => Date.parse(booking.startInstant || booking.startDatetime);
const place = (booking: Booking) => booking.receipt?.businessName || "Reserva GO";
const label = (item: Item) => `${item.kind} de ${item.from} · ${when(item.at)}`;
const safeReply = (answer: string, speech?: string): LocalCommunicationReply => ({ answer, speech, plain: true });
const available = (entry: GoEntry, scope: TaskScope) => ownedCompletionEntry(entry, scope) && !entry.deleted
  && !(entry as CompletionEntry).demoLocal && !entry.customerBooking && !entry.businessBooking && !entry.reservationId && !(entry as GoEntry & { boardId?: string }).boardId;
const named = (value: string) => clean(value.replace(/[.!?;,]+$/, "")).replace(/^a\s+|^de\s+/, "");

function dayFilter(n: string, today: string) {
  const yesterday = new Date(today + "T12:00:00Z");
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  if (/\bayer\b/.test(n)) return yesterday.toISOString().slice(0, 10);
  if (/\besta manana\b/.test(n)) return today;
  return parseTaskPatch(n, today).date;
}

function reviews(draft: Draft): LocalCommunicationReply {
  if (draft.kind === "proposal") {
    const verb = draft.decision === "accept" ? "Aceptar" : "Rechazar";
    return safeReply(`${verb} propuesta de cambio · ${place(draft.booking)}\n${draft.item.body}\nDi «Confirmo la propuesta» o «Cancela la comunicación».`);
  }
  if (draft.kind === "whatsapp-contact")
    return safeReply(`Abrir borrador de WhatsApp para ${draft.entry.contactName} · teléfono terminado en ${draft.phone.slice(-4)}
${draft.text}
Di «Confirmo abrir WhatsApp». El envío final se hace en WhatsApp.`);
  if (draft.kind === "whatsapp")
    return safeReply(`Abrir borrador de WhatsApp para ${place(draft.booking)} · teléfono terminado en ${draft.phone.slice(-4)} · visita ${when(stamp(draft.booking))}\n${draft.text}\nDi «Confirmo abrir WhatsApp». El envío final se hace en WhatsApp.`);
  return safeReply(`Enviar por GO a ${draft.thread.contactName} · reserva ${draft.thread.bookingId}\n${draft.text}\nDi «Confirmo enviar este mensaje» o «Cancela la comunicación».`);
}

export function createCentralCommunicationActions(scope: TaskScope, active: () => boolean) {
  let generation = 0;
  let busy = false;
  let selected: Item | null = null;
  let shown: Item[] = [];
  let draft: Draft | null = null;
  const reset = () => { generation++; selected = null; shown = []; draft = null; };

  async function run(query: string, signal?: AbortSignal): Promise<LocalCommunicationReply | null> {
    const text = centralNoteInstruction(query.replace(/^\s*(?:oye\s+)?kai\b[\s,:;.!¿?¡-]*/i, ""));
    const n = clean(text).replace(/[.!?]+$/, "");
    const confirm = /^(?:confirmo enviar este mensaje|confirmo abrir whatsapp|confirmo la propuesta)$/.test(n);
    const cancel = /^(?:cancela|descarta) la comunicacion$/.test(n) || !!draft && /^(?:cancela|no|descarta)$/.test(n);
    const correction = text.match(/^(?:corrige|cambia|reescribe) (?:el |mi )?(?:texto|mensaje) (?:a|por)\s*[: ,]*([^]+)$/i);
    const proposal = n.match(decision);
    const select = n.match(/^(?:lee(?:me)? (?:exactamente )?(?:el |la )?|selecciona (?:el |la )?)(?:mensaje |ficha |propuesta )?(primero|primera|segundo|segunda|tercero|tercera|cuarto|cuarta|quinto|quinta|sexto|sexta|septimo|septima|octavo|octava|\d+)$/);
    const replay = /^(?:repite(?: la lectura)?|lee(?:lo|la) completo|lee(?:me)? (?:el |la )?(?:mensaje|ficha|propuesta) complet[oa])$/.test(n);
    const isRead = read.test(n) && subject.test(n);
    const isWrite = reply.test(n) && (/\b(?:mensaje|whatsapp|nota de voz)\b/.test(n) || /^responde(?:le)?\b/.test(n));
    if (!confirm && !cancel && !correction && !proposal && !select && !replay && !isRead && !isWrite) {
      if (draft || selected || shown.length) reset();
      return null;
    }
    if (busy) throw Error("Espera a que termine la operación de Comunicación.");
    busy = true;
    const turn = generation;
    const valid = () => active() && !signal?.aborted && generation === turn;
    const check = () => { if (!valid()) throw Error("La conversación o la cuenta ha cambiado."); };
    const options = { signal };
    const inbox = (id?: string) => readBookingConversations(scope.userId, id, null, options);
    const bookings = () => getLiveCustomerBookings(options, scope.userId);
    const uniqueBooking = (rows: Booking[], id: string) => {
      const match = rows.filter(row => row.id === id && row.customerId === scope.userId);
      return match.length === 1 ? match[0] : undefined;
    };
    function readItem(item: Item) {
      selected = item;
      const heading = item.kind === "reserva" || item.kind === "propuesta" && item.booking ? "Datos registrados" : "Lectura literal";
      return safeReply(`${heading} · ${label(item)}\n${item.body}`, item.body);
    }
    try {
      check();
      const access = await getAdminAccess();
      check();
      if (scope.context !== "live:ADMIN" || !access.allowed || access.userId !== scope.userId) {
        reset();
        throw Error("Comunicación por GO IA requiere acceso ADMIN autorizado.");
      }
      if (cancel) { draft = null; return safeReply("Borrador descartado."); }
      if (confirm) {
        const reviewed = draft;
        if (!reviewed) return safeReply("No hay una comunicación lista para confirmar.");
        if (reviewed.kind === "go" && n === "confirmo enviar este mensaje") {
          const fresh = await inbox(reviewed.thread.bookingId);
          check();
          if (fresh.length !== 1 || fresh[0].counterpartId !== reviewed.thread.counterpartId
            || fresh[0].contactName !== reviewed.thread.contactName || fresh[0].businessId !== reviewed.thread.businessId) {
            draft = null; return safeReply("Cambió el destinatario. Vuelve a preparar el mensaje.");
          }
          await deliverBookingMessage(scope.userId, reviewed.thread.bookingId, reviewed.text, "text", options);
          check(); draft = null;
          return safeReply(`Mensaje guardado en Comunicación GO para ${reviewed.thread.contactName} en la misma reserva.`);
        }
        if (reviewed.kind === "whatsapp-contact" && n === "confirmo abrir whatsapp") {
          const contacts = await ownedWhatsAppContacts(scope, reviewed.entry.contactName);
          check();
          if (contacts.length !== 1 || contacts[0].entry.id !== reviewed.entry.id
            || contacts[0].entry.contactName !== reviewed.entry.contactName || contacts[0].phone !== reviewed.phone) {
            draft = null; return safeReply("Cambió el contacto. Vuelve a revisar el destinatario.");
          }
          await Linking.openURL(whatsappUrl(reviewed.phone, reviewed.text));
          check(); draft = null;
          return safeReply("Borrador abierto en WhatsApp. Revisa y envía desde WhatsApp.");
        }
        if (reviewed.kind === "whatsapp" && n === "confirmo abrir whatsapp") {
          const fresh = uniqueBooking(await bookings(), reviewed.booking.id);
          check();
          if (!fresh || fresh.status !== reviewed.booking.status || stamp(fresh) !== stamp(reviewed.booking)
            || place(fresh) !== place(reviewed.booking) || verifiedWhatsApp(fresh) !== reviewed.phone) {
            draft = null; return safeReply("Cambió la visita o su número. Vuelve a revisar el destinatario.");
          }
          await Linking.openURL(whatsappUrl(reviewed.phone, reviewed.text));
          check(); draft = null;
          return safeReply("Borrador abierto en WhatsApp. Revisa y envía desde WhatsApp.");
        }
        if (reviewed.kind === "proposal" && n === "confirmo la propuesta") {
          const fresh = uniqueBooking(await bookings(), reviewed.booking.id);
          check();
          if (!fresh || fresh.changeRevision !== reviewed.booking.changeRevision
            || JSON.stringify(fresh.changeProposal) !== JSON.stringify(reviewed.booking.changeProposal)) {
            draft = null; return safeReply("La propuesta cambió. Vuelve a consultarla.");
          }
          const saved = await changeBookingRequest(fresh.id, reviewed.decision, {
            proposalId: fresh.changeProposal!.id, expectedRevision: fresh.changeRevision,
          }, scope.userId, options);
          check();
          if (saved.id !== fresh.id || saved.changeRevision === fresh.changeRevision || saved.changeProposal?.id === fresh.changeProposal!.id)
            throw Error("GO Reservas aún no confirmó la decisión. Consulta de nuevo su estado.");
          draft = null; return safeReply(reviewed.decision === "accept" ? "Propuesta aceptada en GO Reservas." : "Propuesta rechazada en GO Reservas.");
        }
        return safeReply("Confirma el canal y el cambio que se muestran en el borrador.");
      }
      if (correction) {
        if (!draft || draft.kind === "proposal") return safeReply("Prepara el mensaje antes de corregirlo.");
        const corrected = correction[1].trim();
        if (!corrected || corrected.length > 1000) return safeReply("Indica el texto completo del mensaje, hasta 1000 caracteres.");
        draft = { ...draft, text: corrected };
        return reviews(draft);
      }
      draft = null;
      if (select) {
        const index = /^\d+$/.test(select[1]) ? Number(select[1]) - 1 : ordinals.indexOf(select[1].replace(/a$/, "o"));
        return shown[index] ? readItem(shown[index]) : safeReply("Consulta primero la bandeja y elige una de las referencias mostradas.");
      }
      if (replay) return selected ? readItem(selected) : safeReply("Selecciona primero el mensaje o la ficha que quieres leer.");
      if (proposal) {
        const available = (await bookings()).filter(row => row.customerId === scope.userId && row.changeProposal?.proposedBy === "business");
        check();
        const matches = available.filter(row => proposal[2] ? named(place(row)) === named(proposal[2]) : row.id === selected?.booking?.id);
        if (matches.length !== 1) return safeReply("Lee primero una propuesta concreta o indica el nombre exacto de la reserva.");
        const [booking] = matches;
        if (!Number.isSafeInteger(booking.changeRevision) || proposal[1] === "acepta" && booking.changeProposal?.financialAcceptanceRequired)
          return safeReply("Abre GO Reservas para revisar y confirmar las condiciones de esta propuesta.");
        const item = bookingItem(booking, true);
        draft = { kind: "proposal", item, booking, decision: proposal[1] === "acepta" ? "accept" : "reject" };
        return reviews(draft);
      }
      if (isWrite) {
        const to = text.match(/\b(?:a|para)\s+(.+?)\s+(?:diciendo(?: que)?|con el texto)\s*[: ,]*([^]+)$/i);
        const response = text.match(/^resp[oó]nde(?:le)?\s+que\s+([^]+)$/i);
        const channel = clean(to ? text.slice(0, to.index) : response ? "responde" : text);
        if (/\bnota de voz\b/.test(channel)) return safeReply("Este canal admite texto. Dicta el contenido y revísalo antes de enviar el mensaje GO.");
        const body = (to?.[2] ?? response?.[1])?.trim();
        if (!body || body.length > 1000) return safeReply("Indica destinatario y texto. Por ejemplo, «Prepara un mensaje para Taller Sur diciendo que llego a las cinco».");
        if (/\bwhatsapp\b/.test(channel)) {
          const contact = to?.[1].match(/^(?:el |mi )?contacto (.+)$/i)?.[1];
          if (contact) {
            const matches = await ownedWhatsAppContacts(scope, contact);
            check();
            if (matches.length !== 1) return safeReply("Indica un contacto inequívoco vinculado a una ficha propia con un teléfono válido.");
            draft = { kind: "whatsapp-contact", ...matches[0], text: body };
            return reviews(draft);
          }
          const visits = (await bookings()).filter(row => row.customerId === scope.userId && ["CONFIRMED", "ACCEPTED"].includes(row.status) && stamp(row) > Date.now())
            .sort((a, b) => stamp(a) - stamp(b));
          check();
          const isNext = /^(?:mi |la )?proxima visita$/.test(named(to?.[1] || ""));
          const candidates = isNext ? visits.filter(row => stamp(row) === stamp(visits[0]))
            : visits.filter(row => named(place(row)) === named(to?.[1] || ""));
          if (candidates.length !== 1) return safeReply("Identifica una próxima visita confirmada con un destinatario inequívoco.");
          const [booking] = candidates;
          const phone = verifiedWhatsApp(booking);
          if (!phone) return safeReply("Esta visita no tiene un número de WhatsApp verificado en su ficha.");
          draft = { kind: "whatsapp", booking, phone, text: body };
          return reviews(draft);
        }
        const threads = await inbox(to ? undefined : selected?.thread?.bookingId);
        check();
        const matches = to ? threads.filter(row => named(row.contactName) === named(to[1]))
          : threads.filter(row => row.bookingId === selected?.thread?.bookingId && row.counterpartId === selected?.thread?.counterpartId);
        if (matches.length !== 1) return safeReply("Selecciona un mensaje vinculado a una reserva o indica exactamente el contacto de una sola conversación.");
        draft = { kind: "go", thread: matches[0], text: body };
        return reviews(draft);
      }

      selected = null; shown = [];
      const next = /\bproxima visita\b/.test(n);
      const onlyMessages = /\bmensajes?\b/.test(n) && !/\b(?:recibido|bandeja)\b/.test(n);
      const onlyBookings = /\b(?:reservas?|propuestas? de cambio)\b/.test(n) && !onlyMessages
        && !/\b(?:recibido|bandeja)\b/.test(n);
      const onlyCards = /\b(?:fichas?|tarjetas?|go) recibid[oa]s?\b/.test(n);
      const onlyAlerts = /\b(?:avisos?|notificaciones?)\b/.test(n) && !/\b(?:recibido|bandeja)\b/.test(n);
      const runs = await Promise.allSettled([
        onlyBookings || onlyAlerts || onlyCards ? Promise.resolve([]) : inbox(),
        onlyAlerts || onlyCards || onlyMessages && !next ? Promise.resolve([]) : bookings(),
        next || onlyMessages || onlyBookings && !/\bpropuestas? de cambio\b/.test(n) ? Promise.resolve([]) : localItems(scope),
      ]);
      check();
      const threads = runs[0].status === "fulfilled" ? runs[0].value : [];
      let visits = runs[1].status === "fulfilled" ? runs[1].value.filter(row => row.customerId === scope.userId) : [];
      const locals = runs[2].status === "fulfilled" ? runs[2].value : [];
      if (next) {
        const upcoming = visits.filter(row => ["CONFIRMED", "ACCEPTED"].includes(row.status) && stamp(row) > Date.now()).sort((a,b) => stamp(a)-stamp(b));
        if (upcoming.length > 1 && stamp(upcoming[0]) === stamp(upcoming[1])) return safeReply("Hay varias visitas a la misma hora. Indica el nombre de la reserva.");
        visits = upcoming.slice(0,1);
      }
      const messageItems: Item[] = threads.filter(thread => !next || visits.some(booking => booking.id === thread.bookingId))
        .flatMap(thread => thread.messages.filter(message => message.senderId === thread.counterpartId)
          .map(message => ({ key: message.id, kind: "mensaje" as const, from: thread.contactName, at: message.createdAt, body: message.text, thread })));
      const received = !next && /\b(?:recibido|recibi|recibidas?|bandeja)\b/.test(n);
      const bookingItems = visits.flatMap(booking => [bookingItem(booking, false, received),
        ...(booking.changeProposal?.proposedBy === "business" ? [bookingItem(booking, true)] : [])]);
      const origin = n.match(/\b(?:mensajes?|fichas?|propuestas?) de (.+)$/)?.[1]
        ?.split(/\s+(?:por (?:fecha|origen|categoria|prioridad)|de (?:hoy|ayer|esta manana|el \d)|esta manana)\b/)[0];
      const day = dayFilter(n, localToday());
      const morning = /\besta manana\b/.test(n);
      const kind = /\bpropuestas? de cambio\b/.test(n) ? "propuesta" : onlyAlerts ? "aviso" : onlyMessages ? "mensaje" : onlyCards ? "ficha" : onlyBookings ? "reserva" : undefined;
      const all = [...messageItems, ...bookingItems, ...locals].filter(item => (!kind || item.kind === kind)
        && (!origin || /^(?:(?:la )?proxima visita|hoy|ayer|esta manana|manana|(?:el )?\d)/.test(origin) || named(item.from) === named(origin))
        && (!day || item.at && localDate(item.at) === day) && (!morning || item.at && new Date(item.at).getHours() < 12))
        .sort((a, b) => /\bprioridad\b/.test(n) ? Number(!!b.pending) - Number(!!a.pending) || (b.at ?? 0) - (a.at ?? 0) : (b.at ?? 0) - (a.at ?? 0));
      shown = all.slice(0, 8);
      const partial = runs.some(result => result.status === "rejected") ? "\nAlguna fuente no respondió. La consulta puede estar incompleta." : "";
      if (!shown.length) return safeReply("No encontré comunicaciones autorizadas para esa consulta." + partial);
      if (shown.length === 1 && !/\b(?:resumen|resume|resumeme|explica|explicame)\b/.test(n) && (origin || /\b(?:literal|exactamente)\b/.test(n))) return readItem(shown[0]);
      const aggregate = /\b(?:resume|resumen|resumeme|explica|explicame)\b/.test(n);
      const group = /\bpor origen\b/.test(n) ? (item: Item) => item.from
        : /\bpor categoria\b/.test(n) ? (item: Item) => item.kind
        : /\bpor prioridad\b/.test(n) ? (item: Item) => item.pending ? "Pendiente" : "Informativo"
        : /\bpor fecha\b/.test(n) ? (item: Item) => item.at ? localDate(item.at) : "Sin fecha" : undefined;
      const totals = new Map<string, number>();
      if (group) for (const item of all) totals.set(group(item), (totals.get(group(item)) || 0) + 1);
      const breakdown = totals.size ? [...totals].map(([key, count]) => `${key} · ${count}`).join("\n") + "\n" : "";
      const summary = shown.map((item, index) => {
        const snippet = aggregate ? " · " + item.body.replace(/\s+/g, " ").slice(0, 120) + (item.body.length > 120 ? "…" : "") : "";
        return `${index + 1}. ${label(item)}${item.pending ? " · pendiente" : ""}${snippet}`;
      }).join("\n");
      if (shown.length === 1) selected = shown[0];
      return safeReply(`${aggregate ? "Resumen por extractos" : "Comunicaciones disponibles"} · ${all.length}\n${breakdown}${summary}\nElige una referencia para leer el contenido literal.${partial}`);
    } finally { busy = false; }
  }
  return { run, reset };
}

const whatsappUrl = (phone: string, text: string) => `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;

async function ownedWhatsAppContacts(scope: TaskScope, contact: string) {
  const identity = goAccountIdentity(await readAuthSession());
  if (identity.userId !== scope.userId) throw Error("La sesión de Comunicación ha cambiado.");
  const rows = await readGoLog();
  return rows.filter(entry => available(entry, scope) && !entry.recipients?.length && entry.estado !== "rechazado"
    && typeof entry.contactName === "string" && named(entry.contactName) === named(contact))
    .flatMap(entry => {
      const raw = (entry.kind === "received" ? entry.senderPhone : entry.receiverPhone) || entry.phone;
      const { targetPhone } = resolveProposalDestination(entry, identity);
      return targetPhone && verifiedWhatsAppNumber(raw) === targetPhone ? [{ entry, phone: targetPhone }] : [];
    });
}

function verifiedWhatsApp(booking: Booking): string | null {
  return verifiedWhatsAppNumber(booking.receipt?.businessWhatsapp);
}

function verifiedWhatsAppNumber(raw?: string): string | null {
  if (!raw || !/^\+?[\d\s().-]+$/.test(raw.trim())) return null;
  const digits = raw.replace(/\D/g, "");
  return digits.length >= 10 ? normalizePhoneForWhatsApp(raw) : null;
}

function bookingItem(booking: Booking, proposal: boolean, received = false): Item {
  const change = proposal ? booking.changeProposal : undefined;
  const body = change ? `Horario actual ${change.originalDateISO} ${change.originalTime}. Horario propuesto ${change.dateISO} ${change.time}. ${change.financialAcceptanceRequired ? "Requiere revisar las condiciones económicas." : ""}`.trim()
    : [booking.receipt?.serviceName || "Reserva", when(stamp(booking)), booking.receipt?.staffName, booking.serverStatus || booking.status].filter(Boolean).join(" · ");
  return { key: change?.id || booking.id, kind: change ? "propuesta" : "reserva", from: place(booking),
    at: change?.proposedAt ?? (received ? booking.createdInstant ? Date.parse(booking.createdInstant) : undefined : stamp(booking)),
    body, booking, pending: !!change };
}

async function localItems(scope: TaskScope): Promise<Item[]> {
  const [rows, completion] = await Promise.all([readGoLog(), readCompletionDocument(scope)]);
  const reports = getNativeReminderReports(scope);
  return rows.filter(row => available(row, scope)).flatMap(row => {
    const result: Item[] = [];
    if (row.kind === "received") {
      result.push({ key: row.id, kind: "ficha", from: row.contactName || "GO", at: row.createdAt,
        body: [row.notes, row.detail].filter(Boolean).join("\n") || row.intentLabel,
        pending: row.estado === "pendiente" });
      if (row.proposal?.note) result.push({ key: row.id + ":proposal", kind: "propuesta", from: row.contactName || "GO",
        at: row.proposal.proposedAt, body: row.proposal.note, pending: true });
    }
    const report = reports.find(item => item.taskId === row.id && ["scheduled", "quiet"].includes(item.status));
    if (report || pendingCompletion(row, completion) || awaitingCompletion(row, completion, Date.now()))
      result.push({ key: row.id + ":alert", kind: "aviso", from: "Agenda GO", at: report?.at ?? row.createdAt,
        body: row.notes || row.intentLabel, pending: true });
    return result;
  });
}
