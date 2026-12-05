import { normalizeBookingText as clean } from "@workspace/api-zod";
import type { PlaceDraft } from "@/data/contactPlaces";
import { coordinateLabel, locationMessage, routeForPlace } from "@/data/contactPlaces";
import { entryCommunication, entryPhone, lateArrivalNotice, openEntryMaps } from "@/data/goEntryPresentation";
import type { LocalCommunicationReply } from "./centralCommunicationActions";

type Request =
  | { kind: "route" | "address" | "live" | "usage" }
  | { kind: "call"; recipient?: string }
  | { kind: "position" | "share-address"; recipient?: string; whatsapp: boolean }
  | { kind: "late"; minutes?: number; recipient?: string; recipientRequired?: boolean; whatsapp: boolean };

export type VisitContact = { id: string; name: string; phone: string };
export type NextVisit = VisitContact & { source: "reservation" | "go"; starts: number; address?: string; whatsapp?: string };
type Target = VisitContact & { whatsapp?: string; bookingId?: string; counterpartId?: string };
type Delivery = { channel: "go"; target: Target } | { channel: "whatsapp"; target: Target; phone: string };
type Draft =
  | { kind: "route"; visit: NextVisit; address: string }
  | { kind: "call"; recipient?: string; target: Target; visit?: NextVisit; phone: string }
  | { kind: "position" | "share-address" | "late"; recipient?: string; visit?: NextVisit; delivery: Delivery;
      text: string; details: string; snapshot?: PlaceDraft; capturedAt?: number; attempted?: boolean };

type Actions = {
  check: () => void;
  active: () => boolean;
  next: () => Promise<NextVisit[]>;
  contacts: (name: string, requestPermission: boolean) => Promise<Target[]>;
  visitTarget: (visit: NextVisit, readThread: boolean) => Promise<Target>;
  capture: (active: () => boolean) => Promise<PlaceDraft>;
  checkLocation: (place: PlaceDraft, active: () => boolean) => Promise<void>;
  send: (bookingId: string, body: string, kind: "text" | "location") => Promise<unknown>;
  open: (url: string) => Promise<unknown>;
  openWhatsApp: (phone: string, text: string) => Promise<unknown>;
};

const reply = (answer: string): LocalCommunicationReply => ({ answer, plain: true });
const nextVisit = /^(?:(?:mi|la) )?(?:(?:proxima|siguiente) (?:visita|cita)|(?:visita|cita) (?:proxima|siguiente))$/;
const small = ["cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez",
  "once", "doce", "trece", "catorce", "quince", "dieciseis", "diecisiete", "dieciocho", "diecinueve", "veinte"];
const tens = ["treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];

function delayMinutes(words: string) {
  const match = words.match(/\b(\d{1,4}|[a-z]+(?: y [a-z]+)?|ciento (?:diez|veinte)) (?:minutos?|min)\b/);
  const number = match?.[1] || "";
  const parts = number.split(" y ");
  let value = /^\d+$/.test(number) ? Number(number) : small.indexOf(number);
  if (number === "un") value = 1;
  if (number.startsWith("veinti") && small.indexOf(number.slice(6)) > 0) value = 20 + small.indexOf(number.slice(6));
  if (tens.includes(parts[0]) && (parts.length === 1 || small.indexOf(parts[1]) > 0 && small.indexOf(parts[1]) < 10))
    value = 30 + tens.indexOf(parts[0]) * 10 + (parts.length === 1 ? 0 : small.indexOf(parts[1]));
  if (number === "cien") value = 100;
  if (number === "ciento diez") value = 110;
  if (number === "ciento veinte") value = 120;
  return value >= 1 && value <= 120 ? value : undefined;
}

function request(text: string): Request | null {
  const n = clean(text).replace(/[.!?]+$/, "");
  const where = "(?:(?:mi|la) )?(?:(?:proxima|siguiente) (?:visita|cita)|(?:visita|cita) (?:proxima|siguiente))";
  if (/^(?:muestra(?:me)?|dime|consulta)(?: el)? consumo de (?:ubicacion|visitas)(?: y llamadas)?$/.test(n)) return { kind: "usage" };
  if (new RegExp(`^(?:llevame|guiame|navega|vamos) (?:a|hasta) ${where}$`).test(n)
    || new RegExp(`^(?:abre|muestra) (?:la )?ruta (?:a|hasta|de) ${where}$`).test(n)) return { kind: "route" };
  if (new RegExp(`^(?:dime |consulta |muestra(?:me)? )?(?:la )?direccion de ${where}$`).test(n)) return { kind: "address" };
  if (/^(?:llama(?:me)?|marca)(?:\b|$)/.test(n))
    return { kind: "call", recipient: text.match(/^(?:llama(?:me)?|marca)(?: a| al)?\s+(.+?)\s*[.!?]*$/i)?.[1] };
  if (/^(?:avisa|comunica|di|dile)\b.*(?:\btarde\b|\bretraso\b)/.test(n)) {
    const recipient = text.match(/^(?:avisa|comunica|di|dile) (?:a|al) (.+?) (?:de )?que\b/i)?.[1];
    const recipientRequired = /^(?:avisa|comunica|di|dile) (?:a|al)\b/.test(n);
    return { kind: "late", minutes: delayMinutes(n), recipient, recipientRequired, whatsapp: /\bpor whatsapp\b/.test(n) };
  }
  if (!/^(?:envia|manda|comparte)\b/.test(n) || !/\b(?:ubicacion|direccion)\b/.test(n)) return null;
  if (/\b(?:tiempo real|en directo|en vivo)\b/.test(n)) return { kind: "live" };
  const address = new RegExp(`\\bdireccion de ${where}\\b`).test(n);
  if (!address && !/\b(?:mi ubicacion(?: actual)?|ubicacion actual|ubicacion de ahora)\b/.test(n)) return null;
  return { kind: address ? "share-address" : "position", whatsapp: /\bpor whatsapp\b/.test(n),
    recipient: text.match(/\s+(?:con|a|para)\s+(.+?)(?:\s+por WhatsApp)?[.!?]*$/i)?.[1] };
}

const confirmation = "confirmo la accion de visita";
const confirmations = {
  route: ["confirmo abrir la ruta", "confirmo la ruta"],
  call: ["confirmo abrir el marcador", "confirmo llamar"],
  position: ["confirmo compartir la ubicacion"],
  "share-address": ["confirmo compartir la direccion"],
  late: ["confirmo el aviso", "confirmo avisar del retraso"],
};
const isConfirmation = (text: string) => text === confirmation || Object.values(confirmations).some(words => words.includes(text));
const buttonWords = /^(?:si|vale|adelante|confirmo|confirmar)$/;
const shortCancel = /^(?:no|cancela|cancelar|descarta)$/;
const explicitCancel = /^(?:cancela|descarta) la accion de visita$/;

function description(draft: Draft) {
  if (draft.kind === "route") return `Abrir ruta a ${draft.visit.name} · ${draft.address}.`;
  if (draft.kind === "call") return `Abrir el marcador para ${draft.target.name} · teléfono terminado en ${draft.phone.slice(-4)}. El dispositivo controla la llamada.`;
  const name = draft.delivery.target.name;
  return draft.delivery.channel === "go" ? `Compartir con ${name} en Comunicación GO.\n${draft.details}`
    : `Abrir borrador para ${name} en WhatsApp · teléfono terminado en ${draft.delivery.phone.slice(-4)}.\n${draft.details}\nEl envío final se hace en WhatsApp.`;
}

function review(draft: Draft): LocalCommunicationReply {
  const close = "Di «Confirmo la acción de visita» o «Cancela la acción de visita».";
  const answer = `${description(draft)}\n${close}`;
  if (draft.kind !== "position" || !draft.snapshot) return reply(answer);
  const channel = draft.delivery.channel === "go" ? "Comunicación GO" : "un borrador de WhatsApp";
  return { ...reply(answer), speech: `Compartir la captura puntual${draft.snapshot.approximate ? " aproximada" : ""} con ${draft.delivery.target.name} mediante ${channel}. ${close}` };
}
const sameVisit = (a: NextVisit, b: NextVisit) => a.source === b.source && a.id === b.id && a.starts === b.starts
  && a.name === b.name && a.address === b.address && a.phone === b.phone && a.whatsapp === b.whatsapp;
const sameTarget = (a: Target, b: Target) => a.id === b.id && a.name === b.name && a.phone === b.phone
  && a.whatsapp === b.whatsapp && a.bookingId === b.bookingId && a.counterpartId === b.counterpartId;

export function createCentralVisitActions() {
  let draft: Draft | undefined;
  let awaiting: Request | undefined;
  const counts = { route: 0, address: 0, call: 0, position: 0, "share-address": 0, late: 0 };
  const reset = () => { draft = undefined; awaiting = undefined; };
  const handles = (text: string) => {
    const n = clean(text).replace(/[.!?]+$/, "");
    return !!request(text) || isConfirmation(n) || explicitCancel.test(n)
      || !!draft && (shortCancel.test(n) || buttonWords.test(n))
      || !!awaiting && (shortCancel.test(n) || !!delayMinutes(n)
        || "recipient" in awaiting && /^[\p{L}][\p{L}\p{M} .'-]{0,80}$/u.test(text));
  };

  async function run(text: string, actions: Actions): Promise<LocalCommunicationReply> {
    const n = clean(text).replace(/[.!?]+$/, "");
    if (explicitCancel.test(n) || shortCancel.test(n)) {
      reset();
      return reply("Acción descartada.");
    }
    const sendDraft = draft;
    if (sendDraft && buttonWords.test(n)) return review(sendDraft);
    if (isConfirmation(n)) {
      if (!sendDraft) return reply("No hay una acción de visita pendiente.");
      if (n !== confirmation && !confirmations[sendDraft.kind].includes(n)) return review(sendDraft);
      const changed = () => { reset(); return reply("Cambió la visita, el destinatario o su permiso. Vuelve a preparar la acción."); };
      if (sendDraft.visit) {
        const visits = await actions.next();
        actions.check();
        if (visits.length !== 1 || !sameVisit(visits[0], sendDraft.visit)) return changed();
      }
      if (sendDraft.kind === "route") {
        await openEntryMaps({ place: sendDraft.address }, actions.open);
        counts.route++; reset();
        return reply("Ruta abierta en Google Maps.");
      }
      const target = sendDraft.kind === "call" ? sendDraft.target : sendDraft.delivery.target;
      const named = sendDraft.recipient;
      const fresh = named ? await actions.contacts(named, false)
        : sendDraft.visit ? [await actions.visitTarget(sendDraft.visit, sendDraft.kind !== "call")] : [];
      actions.check();
      if (fresh.length !== 1 || !sameTarget(fresh[0], target)) return changed();
      if (sendDraft.kind === "call") {
        await actions.open(sendDraft.phone);
        counts.call++; reset();
        return reply("Marcador abierto. El dispositivo controla la llamada.");
      }
      if (sendDraft.snapshot) {
        if (!sendDraft.attempted && Date.now() - (sendDraft.capturedAt ?? 0) > 120_000) {
          reset();
          return reply("La captura ha caducado. Pide de nuevo tu ubicación para compartirla.");
        }
        try { await actions.checkLocation(sendDraft.snapshot, actions.active); }
        catch (error) { reset(); throw error; }
        actions.check();
      }
      if (sendDraft.delivery.channel === "go") {
        sendDraft.attempted = true;
        await actions.send(target.bookingId!, sendDraft.text, sendDraft.snapshot || sendDraft.kind === "share-address" ? "location" : "text");
        counts[sendDraft.kind]++; reset();
        return reply(`Guardado en Comunicación GO para ${target.name}.`);
      }
      await actions.openWhatsApp(sendDraft.delivery.phone, sendDraft.text);
      counts[sendDraft.kind]++; reset();
      return reply("Enlace del borrador de WhatsApp abierto. Revisa y envía desde WhatsApp.");
    }

    let command = request(text);
    if (!command && awaiting?.kind === "late" && !awaiting.minutes) command = { ...awaiting, minutes: delayMinutes(n) };
    if (!command && awaiting && "recipient" in awaiting) command = { ...awaiting, recipient: text };
    reset();
    if (!command) return reply("Indica la acción que quieres preparar.");
    if (command.kind === "usage") return reply(`Uso de esta sesión · Rutas ${counts.route} · Consultas de dirección ${counts.address} · Marcador ${counts.call} · Ubicación actual ${counts.position} · Dirección compartida ${counts["share-address"]} · Avisos de retraso ${counts.late}. No se generan cargos en GO.`);
    if (command.kind === "live") return reply("GO puede compartir una captura puntual. La ubicación en tiempo real no está disponible en este canal.");
    if (command.kind === "late" && !command.minutes) {
      awaiting = command;
      return reply("¿Cuántos minutos de retraso aproximado? Puedes indicar entre 1 y 120 minutos.");
    }
    const recipient = "recipient" in command ? command.recipient : undefined;
    if ((command.kind === "call" || command.kind === "position" || command.kind === "share-address"
      || command.kind === "late" && command.recipientRequired) && !recipient) {
      awaiting = command;
      return reply("¿A qué contacto o a tu próxima visita?");
    }
    const recipientIsVisit = !recipient || nextVisit.test(clean(recipient).replace(/[.!?]+$/, ""));
    const needsVisit = recipientIsVisit || command.kind === "share-address";
    let visit: NextVisit | undefined;
    if (needsVisit) {
      const visits = await actions.next();
      actions.check();
      if (visits.length !== 1) return reply(visits.length ? "Hay varias próximas visitas a la misma hora. Abre la ficha que quieres usar." : "No tienes una próxima visita confirmada.");
      [visit] = visits;
    }
    if (command.kind === "route" || command.kind === "address") {
      if (!visit?.address) return reply("Tu próxima visita no tiene una dirección registrada.");
      if (command.kind === "address") { counts.address++; return reply(`${visit.name} · ${visit.address}`); }
      draft = { kind: "route", visit, address: visit.address };
      return review(draft);
    }
    if (command.kind === "share-address" && !visit?.address) return reply("Tu próxima visita no tiene una dirección registrada.");
    const named = recipientIsVisit ? undefined : recipient;
    const matches = named ? await actions.contacts(named, true) : [await actions.visitTarget(visit!, command.kind !== "call")];
    actions.check();
    if (matches.length !== 1) {
      awaiting = command;
      return reply(matches.length ? "Hay varias coincidencias. Indica el nombre completo del contacto." : "No encontré ese contacto autorizado. Indica el nombre completo o tu próxima visita.");
    }
    const [target] = matches;
    if (command.kind === "call") {
      const phone = entryCommunication({ phone: target.phone }).call;
      if (!phone) return reply("El destinatario no tiene un número de teléfono utilizable.");
      draft = { kind: "call", recipient: named, target, visit, phone };
      return review(draft);
    }
    // A verified participant uses the existing chat. Contacts without one can only receive a reviewed external draft.
    const phone = target.whatsapp && entryPhone(target.whatsapp);
    const whatsapp = "whatsapp" in command && command.whatsapp;
    const delivery: Delivery | undefined = !whatsapp && target.bookingId && target.counterpartId ? { channel: "go", target }
      : phone ? { channel: "whatsapp", target, phone } : undefined;
    if (!delivery) return reply("Este destinatario no tiene un chat GO activo ni un número confirmado para preparar el borrador.");
    let point: PlaceDraft | undefined;
    let details: string;
    if (command.kind === "late") details = lateArrivalNotice(command.minutes!);
    else if (command.kind === "share-address") {
      point = { title: visit!.name, address: visit!.address!, source: "manual" };
      details = `Dirección de la visita · ${point.address}`;
    } else {
      point = await actions.capture(actions.active);
      actions.check();
      if (!point.coordinates) return reply("No pude obtener la ubicación actual. Puedes compartir la dirección de la visita.");
      details = `Captura puntual${point.approximate ? " aproximada" : ""} · ${coordinateLabel(point.coordinates)}`;
    }
    const body = point && delivery.channel === "go" ? locationMessage(point) : [details, point && routeForPlace(point)].filter(Boolean).join("\n");
    draft = { kind: command.kind, recipient: named, visit, delivery, text: body, details,
      ...(command.kind === "position" ? { snapshot: point, capturedAt: Date.now() } : {}) };
    return review(draft);
  }

  return { handles, run, reset };
}
