import { canonicalBookingActivity, emptyBookingRequest, parseBookingRequest } from "@workspace/api-zod";
import type { DemoBookingRepository } from "@/data/demoBookingRepository";
import { expandSearchTerms, normalize } from "@/data/goSearchAliases";
import { formatISODate } from "./time";

export type DemoBookingSuggestion = {
  businessId: string;
  business: string;
  serviceId: string;
  service: string;
  startsAt: string;
  dateISO: string;
  partySize?: number;
};

export function demoBookingSpeech(answer: string, suggestions: DemoBookingSuggestion[]) {
  return [answer, ...suggestions.map(({ business, service, startsAt, partySize }) =>
    `${business}. ${service}, a las ${startsAt.slice(11, 16)}${partySize ? `, para ${partySize} comensales` : ""}.`)].join(" ");
}

const bookingWords = /\b(?:demo|reserv\w*|cit(?:a|as)|huecos?|disponibilidad|peluquerias?|restaurantes?|mesas?)\b/;
const words = (value: string) => normalize(value).replace(/[^a-z0-9]+/g, " ").trim();
const hasPhrase = (text: string, phrase: string) => !!phrase && ` ${text} `.includes(` ${phrase} `);

export function isDemoBookingQuestion(text: string) {
  const query = words(text);
  return bookingWords.test(query) || !!query && expandSearchTerms(text.trim()).length > 1;
}

/** Read only from the same owner-scoped repository used by GO Reservas and its customer calendar. */
export async function suggestDemoBookings(
  repository: DemoBookingRepository,
  text: string,
  activityEnabled: (activity: string) => boolean,
  signal: AbortSignal,
  today = formatISODate(new Date()),
) {
  const query = words(text);
  const request = parseBookingRequest(text, emptyBookingRequest(), today);
  const dateISO = request.date;
  if (!dateISO) return { answer: "¿Para qué día quieres consultar las reservas DEMO?", suggestions: [], needsDate: true };
  const all = (await repository.getActiveBusinesses()).filter(business =>
    business.bookingActive !== false && activityEnabled(business.category));
  if (signal.aborted) throw new Error("Consulta interrumpida.");
  const named = all.filter(business => hasPhrase(query, words(business.name)));
  const activities = new Set(expandSearchTerms(text.trim()).slice(1).map(canonicalBookingActivity));
  if (/\b(?:mesa|mesas|comensales)\b/.test(query)) activities.add("restaurante");
  const matches = named.length ? named : all.filter(business => {
    const activity = canonicalBookingActivity(business.category);
    const label = words(activity);
    return hasPhrase(query, label) || hasPhrase(query, label + "s") || activities.has(activity);
  });
  if (!matches.length) return { answer: "No encontré establecimientos DEMO para esa búsqueda. Indícame la actividad o el nombre.", suggestions: [] };
  const restaurantActivity = "restaurante";
  const partyWord = [...query.matchAll(/\b(?:para (\d+|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\b|(\d+) comensales?\b)/g)].at(-1);
  const partyNames = ["", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez"];
  const partyValue = partyWord?.[1] ?? partyWord?.[2];
  const partySize = Number(partyValue) || partyNames.indexOf(partyValue ?? "");
  if (matches.every(business => canonicalBookingActivity(business.category) === restaurantActivity)
    && (partySize < 1 || partySize > 40)) {
    return { answer: "¿Para cuántos comensales? Indica un número entre 1 y 40.", suggestions: [], needsPartySize: true };
  }
  const suggestions: DemoBookingSuggestion[] = [];
  let unavailable = false;
  for (const business of matches) {
    if (suggestions.length === 6) break;
    if (signal.aborted) throw new Error("Consulta interrumpida.");
    const restaurant = canonicalBookingActivity(business.category) === restaurantActivity;
    if (restaurant && (partySize < 1 || partySize > 40)) continue;
    const staff = request.staffQuery ? (await repository.getStaff(business.id)).filter(member =>
      hasPhrase(words(member.name), words(request.staffQuery!))) : [];
    if (request.staffQuery && !staff.length) continue;
    const services = (await repository.getBookableItems(business.id)).filter(service => service.active && service.visible);
    const relevant = services.filter(service => {
      const title = words(service.title);
      const firstWord = title.split(" ")[0];
      return hasPhrase(query, title) || hasPhrase(title, words(request.serviceQuery ?? ""))
        || (firstWord.length > 3 && hasPhrase(query, firstWord));
    });
    for (const service of relevant.length ? relevant : services) {
      if (signal.aborted) throw new Error("Consulta interrumpida.");
      try {
        const quote = await repository.quoteCatalog(business.id, [service.id], []);
        if (!quote.ready) continue;
        const slots = (await Promise.all((staff.length ? staff.map(member => member.id) : [undefined]).map(staffId =>
          repository.getAllSlots(business.id, service.id, dateISO, staffId, quote.serviceIds, restaurant ? partySize : undefined)))).flat();
        const slot = slots.filter(candidate => {
          const time = candidate.startDatetime.slice(11, 16);
          return candidate.isAvailable && (!request.timeFrom || time >= request.timeFrom) && (!request.timeTo || time <= request.timeTo);
        }).sort((a, b) => a.startDatetime.localeCompare(b.startDatetime))[0];
        if (!slot) continue;
        suggestions.push({ businessId: business.id, business: business.name, serviceId: service.id, service: service.title, startsAt: slot.startDatetime, dateISO, ...(restaurant ? { partySize } : {}) });
        break;
      } catch (error) {
        if (__DEV__) console.info("[GO IA DEMO] No se pudo consultar el servicio", error);
        unavailable = true;
      }
    }
  }
  if (signal.aborted) throw new Error("Consulta interrumpida.");
  if (!suggestions.length && unavailable) throw new Error("No se pudo comprobar la disponibilidad DEMO. Inténtalo de nuevo.");
  if (!suggestions.length) return { answer: `No encontré huecos DEMO para ${dateISO} con esa búsqueda. Prueba otra fecha u hora.`, suggestions };
  return { answer: `Encontré estas opciones DEMO para ${dateISO}. Abre GO Reservas para elegir y confirmar.`, suggestions };
}
