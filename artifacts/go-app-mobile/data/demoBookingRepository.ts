import { summarizeBookingServices, bookingServiceIds, staffSupportsBookingServices, bookingPaymentTerms, validateLocalBookingDesignSelections } from "./bookingServices";
import { localCatalogQuote } from "./bookingServices";
import type { CatalogAssociation, CatalogQuote } from "./catalogAssociations";
import type { BusinessConfig } from "@/contexts/GoBusinessConfigContext";
import type { Business, BookableItem, Staff, SlotWithStatus, Booking, BookingChangeInput } from "./booking";
import type { GoEntry } from "@/components/AgendaOperativa";
import type { BusinessDemoStore, BusinessDemoData, DemoBooking, DemoReservation } from "./businessDemoStore";
import { getBusinessDemoSetupState, isValidDemoLocalDate, isValidDemoLocalInterval, getBusinessDemoProfessionals, getBusinessDemoShifts, businessDemoProfessionalElement, businessDemoElementRequiresReview, isPositiveResourceCapacity } from "./businessDemoStore";

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const token = (value: string) => Array.from(value.normalize("NFKC").trim().toLowerCase()).map(char => char.codePointAt(0)!.toString(16)).join("_");
const normalized = (value: string) => value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const minutes = (time: string) => { const [h,m] = time.split(":").map(Number); return h * 60 + m; };
const time = (value: number) => `${String(Math.floor(value / 60)).padStart(2,"0")}:${String(value % 60).padStart(2,"0")}`;
const iso = (dateISO: string, value: number) => `${dateISO}T${time(value)}:00`;
const overlap = (a: { startDatetime: string; endDatetime: string }, b: { startDatetime: string; endDatetime: string }) => a.startDatetime < b.endDatetime && a.endDatetime > b.startDatetime;
const blocks = (booking: Booking, now: number) => ["CONFIRMED", "ACCEPTED", "COMPLETED", "BLOCKED"].includes(booking.status)
  || booking.status === "HOLD" && (!booking.holdExpiresAt || Date.parse(booking.holdExpiresAt) > now);
const dateValid = isValidDemoLocalDate;
type ClaimResult = { ok: true; booking: DemoBooking } | { ok: false; conflict: DemoBooking };
export type DemoBookingInput = Omit<Booking, "id" | "status" | "holdExpiresAt" | "paymentStatus">;
type BookingInput = DemoBookingInput;

/** An exact visual selection must never silently become “any resource”. */
export class ExactBookingResourceError extends Error {
  constructor(message: string, readonly code: "INVALID_RESOURCE_SELECTION" | "EXACT_RESOURCE_UNSUPPORTED") {
    super(message); this.name = "ExactBookingResourceError";
  }
}
const validateExactElementId = (id?: string) => {
  if (id !== undefined && (!id.trim() || id !== id.trim()))
    throw new ExactBookingResourceError("Selecciona un elemento válido del espacio.", "INVALID_RESOURCE_SELECTION");
};
const requireRegisteredResourceMapping = (id?: string) => {
  validateExactElementId(id);
  if (id !== undefined) throw new ExactBookingResourceError("La reserva de este elemento necesita una vinculación verificada con el motor de reservas.", "EXACT_RESOURCE_UNSUPPORTED");
};

/** Local-only facade for the existing customer booking screen. Nothing delegates to a live repository. */
type RepositoryDisplayOptions = { includeIncomplete?: boolean; now?: () => number; customerIdentity?: () => Promise<{id:string;name:string;phone:string}> };
function createLocalDemoBookingRepository(store: BusinessDemoStore, options: RepositoryDisplayOptions = {}) {
  const now = options.now ?? Date.now;
  const serviceId = (name: string) => `${store.businessId}_service_${token(name)}`;
  const servicesFor = (config: BusinessConfig): BookableItem[] => {
    const seen = new Set<string>();
    return config.services.filter(service => service.name.trim() && service.duration > 0 && Number.isFinite(service.duration) && service.price >= 0).filter(service => {
      const id = (service.catalogId??serviceId(service.name)); if (seen.has(id)) return false; seen.add(id); return true;
    }).map(service => ({ id: (service.catalogId??serviceId(service.name)), businessId: store.businessId, title: service.name,
      ...(service.description ? { description: service.description } : {}),
      ...(service.photoUri ? { photoUri: service.photoUri } : {}),
      ...(service.photoUris ? {photoUris:service.photoUris} : {}),
      type: config.subId ?? config.sectorId ?? "demo", durationMinutes: service.duration, customerCapacity: service.capacity ?? 1,
      unitQuantity: 1, price: service.price, currency: "EUR", priceKnown: true, paymentRequired: false, active: true, visible: true }));
  };
  const staffFor = (config: BusinessConfig): Staff[] => getBusinessDemoProfessionals(config,store.businessId);
  const catalogFor = (config: BusinessConfig) => [...servicesFor(config), ...(config.catalogProducts ?? []).filter(item => item.businessId === store.businessId)];
  const quoteFor = (config: BusinessConfig, roots: string[], selected: string[] = []) => localCatalogQuote(store.businessId, catalogFor(config), config.catalogAssociations ?? [], roots, selected);
  const companyShifts = (config: BusinessConfig, dateISO: string) => getBusinessDemoShifts(config,dateISO);
  const professionalShifts = (config: BusinessConfig, dateISO: string, member?: Staff) => getBusinessDemoShifts(config,dateISO,member);
  const businessFor = (data: BusinessDemoData, includeIncomplete = false): Business | null => {
    const setup = getBusinessDemoSetupState(data.config, data.plan);
    if (!setup.ready && (!includeIncomplete || !data.config.subId && !data.config.businessName.trim())) return null;
    return ({
    id: store.businessId, name: data.config.businessName, category: data.config.subId ?? data.config.sectorId ?? "demo",
    location: data.config.address || (data.config.coordinates ? `${data.config.coordinates.latitude}, ${data.config.coordinates.longitude}` : ""),
    phone: data.config.phoneE164 ?? data.config.phone ?? "", whatsapp: data.config.whatsappE164 ?? data.config.whatsapp,
    bookingActive: setup.ready, ...(setup.ready ? {} : { setupMissingSteps: setup.steps.flatMap((done, index) => done ? [] : [index]) }), bookingColor: "#3D9A84", timezone: data.config.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Madrid", createdAt: "",
    paymentPolicy: data.config.paymentPolicy, bookingDepositPercent: data.config.bookingDepositPercent,
  }); };
  const requireBusiness = (id: string) => { if (id !== store.businessId) throw new Error("DEMO no puede consultar empresas reales."); };
  const resourceOptions = (data: BusinessDemoData, service: BookableItem, member?: Staff, serviceIds = [service.id]) => {
    const allElements = data.plan?.elements ?? [];
    const elements = allElements.filter(element => !element.demoArchived && !(data.config.sectorId && businessDemoElementRequiresReview(element)) && element.reservable && !["bloqueado", "ocupado", "mantenimiento"].includes(element.status));
    const allStaff = staffFor(data.config);
    const staff = member ? [member] : allStaff.filter(p => staffSupportsBookingServices(p, serviceIds));
    if (member && !staffSupportsBookingServices(member, serviceIds)) return [];
    if (!staff.length) return member || allStaff.length ? [] : elements.map(element => ({ elementId: element.id, staff: undefined as Staff | undefined }));
    return staff.flatMap(person => {
      const element = businessDemoProfessionalElement(data, person);
      return element && elements.some(value => value.id === element.id) ? [{ elementId: element.id, staff: person }] : [];
    });
  };
  const freeResource = (data: BusinessDemoData, service: BookableItem, candidate: { startDatetime: string; endDatetime: string; peopleCount?: number }, member?: Staff, excludeId?: string, elementId?: string, serviceIds = [service.id]) => {
    const dateISO = candidate.startDatetime.slice(0,10), start = minutes(candidate.startDatetime.slice(11,16)), end = minutes(candidate.endDatetime.slice(11,16));
    return resourceOptions(data, service, member, serviceIds).find(resource => {
      if (elementId && resource.elementId !== elementId) return false;
      if (data.config.sectorId === "restauracion") {
        const capacity = data.plan?.elements.find(element => element.id === resource.elementId)?.capacity;
        if (!isPositiveResourceCapacity(capacity) || capacity < (candidate.peopleCount ?? 1)) return false;
      }
      const shifts = professionalShifts(data.config, dateISO, resource.staff);
      if (!shifts.some(shift => start >= shift.from && end <= shift.to)) return false;
      return !data.bookings.some(booking => booking.id !== excludeId && blocks(booking, now()) && overlap(booking, candidate)
        && (booking.elementId === resource.elementId || resource.staff && booking.staffId === resource.staff.id));
    });
  };
  // The local continuous adapter must never advertise a phased plan it cannot validate.
  const requireSupportedTiming=(config:BusinessConfig,ids:string[])=>{if(config.services.some(service=>ids.includes((service.catalogId??serviceId(service.name)))&&(service.timing?.configurationStatus==="pending"||service.timing?.mode==="phases"||!!service.timing?.professionalTimings)))throw new Error("Las reservas por fases requieren el motor de servidor; la DEMO local no confirma estos horarios.");};
  const slotsFor = (data: BusinessDemoData, itemId: string, dateISO: string, id?: string, serviceIds = [itemId], peopleCount = 1, exactElementId?: string): SlotWithStatus[] => {
    validateExactElementId(exactElementId);
    if (!dateValid(dateISO) || !businessFor(data) || !Number.isInteger(peopleCount) || peopleCount < 1 || peopleCount > 40) return [];
    if (serviceIds[0] !== itemId) return [];
    requireSupportedTiming(data.config,serviceIds);

    let item: BookableItem;
    try { item = summarizeBookingServices(servicesFor(data.config), serviceIds).item; } catch { return []; }
    const member = id ? staffFor(data.config).find(person => person.id === id) : undefined; if (id && !member) return [];
    const shifts = companyShifts(data.config, dateISO), slots: SlotWithStatus[] = [], seen = new Set<string>();
    for (const shift of shifts) for (let start=shift.from; start+item.durationMinutes<=shift.to; start+=item.durationMinutes) {
      const candidate = { startDatetime: iso(dateISO,start), endDatetime: iso(dateISO,start+item.durationMinutes), peopleCount };
      if (!isValidDemoLocalInterval(candidate.startDatetime, candidate.endDatetime, item.durationMinutes) || Date.parse(candidate.startDatetime) <= now() || seen.has(candidate.startDatetime)) continue; seen.add(candidate.startDatetime);
      const candidates = resourceOptions(data,item,member,serviceIds).filter(resource => exactElementId === undefined || resource.elementId === exactElementId);
      const available = candidates.filter(resource => freeResource(data,item,candidate,resource.staff,undefined,resource.elementId,serviceIds));
      slots.push({ startDatetime: candidate.startDatetime, endDatetime: candidate.endDatetime, availableUnits: available.length, totalUnits: candidates.length,
        isAvailable: available.length > 0, isBlocked: false });
    }
    return slots;
  };
  const syncReservation = (data: BusinessDemoData, booking: DemoBooking) => {
    // Interactive HOLDs do not appear as confirmed company requests or consume the entire floor forever.
    if (booking.status === "HOLD" || booking.status === "EXPIRED") return;
    const index = data.reservations.findIndex(reservation => (store.reservationBookingId(reservation)) === booking.id);
    if (!booking.elementId || !data.plan?.elements.some(element => element.id === booking.elementId)) throw new Error("La reserva necesita un puesto DEMO persistido.");
    const reservation: DemoReservation = {
      ...(index >= 0 ? data.reservations[index] : {}), id: index >= 0 ? data.reservations[index].id : booking.id,
      planId: store.planId, elementId: booking.elementId, bookingId: booking.id, customerId: store.ownerUserId,
      customerName: booking.receipt?.customerName || (index >= 0 ? data.reservations[index].customerName : ""), date: booking.startDatetime.slice(0,10), dateISO: booking.startDatetime.slice(0,10),
      time: booking.startDatetime.slice(11,16), endDatetime: booking.endDatetime,
      durationMinutes: (Date.parse(booking.endDatetime)-Date.parse(booking.startDatetime))/60000,
      serviceId: booking.bookableItemId, services: booking.services && clone(booking.services), staffId: booking.staffId, professionalName: booking.professionalName,
      designSelections: booking.designSelections && clone(booking.designSelections),
      status: ["CANCELLED", "REJECTED"].includes(booking.status) ? "cancelada" : "confirmada", createdAt: booking.createdAt ?? now(), notes: booking.notes,
    };
    if (index >= 0) data.reservations[index] = reservation; else data.reservations.push(reservation);
  };
  const claim = async (input: Partial<DemoBooking> & BookingInput & { status: Booking["status"] }, exactElementId?: string): Promise<ClaimResult> => {
    validateExactElementId(exactElementId);
    if (exactElementId !== undefined && input.elementId !== undefined && input.elementId !== exactElementId)
      throw new ExactBookingResourceError("El elemento seleccionado no coincide con la reserva. Revisa la selección.", "INVALID_RESOURCE_SELECTION");
    const participant = input.status === "CONFIRMED" ? await options.customerIdentity?.() : undefined;
    if (participant && participant.id !== store.ownerUserId) throw new Error("La cuenta ha cambiado. Vuelve a confirmar la reserva.");
    return store.transactBookings(data => {
    if (store.serverBookings) requireRegisteredResourceMapping(exactElementId);
    requireBusiness(input.businessId);
    if (input.customerId !== store.ownerUserId) throw new Error("La reserva DEMO requiere el UUID de su propietario.");
    const serviceIds = bookingServiceIds(input);
    const designSelections = validateLocalBookingDesignSelections(servicesFor(data.config), serviceIds, input.notes, input.designSelections);
    const existing = input.id ? data.bookings.find(booking => booking.id === input.id) : undefined;
    if (existing && exactElementId !== undefined && existing.elementId !== exactElementId)
      throw new ExactBookingResourceError("No se puede cambiar el elemento de una reserva retenida al confirmarla.", "INVALID_RESOURCE_SELECTION");
    if (existing && (existing.bookableItemId !== input.bookableItemId || JSON.stringify(bookingServiceIds(existing)) !== JSON.stringify(bookingServiceIds(input)) || existing.startDatetime !== input.startDatetime || existing.endDatetime !== input.endDatetime
      || existing.staffId !== input.staffId || existing.elementId !== input.elementId || existing.unitsReserved !== input.unitsReserved
      || existing.peopleCount !== input.peopleCount || (existing.notes ?? "") !== (input.notes ?? "") || JSON.stringify(existing.designSelections ?? []) !== JSON.stringify(designSelections)))
      throw new Error("No se puede sustituir una reserva DEMO por otra selección.");
    if (existing?.status === "CONFIRMED" && input.status === "CONFIRMED") return { ok: true, booking: clone(existing) };
    if (!businessFor(data)) throw new Error("Completa la configuración DEMO antes de reservar.");

    requireSupportedTiming(data.config,serviceIds);
    let selection: ReturnType<typeof summarizeBookingServices>;
    try { selection = summarizeBookingServices(servicesFor(data.config), serviceIds); } catch { throw new Error("Servicio DEMO no disponible."); }
    let acceptedQuote: CatalogQuote | undefined;
    if (input.catalogSnapshot) {
      acceptedQuote = quoteFor(data.config, input.catalogSnapshot.rootIds, input.catalogSnapshot.selectedAssociationIds);
      if (JSON.stringify(acceptedQuote) !== JSON.stringify(input.catalogSnapshot) || JSON.stringify(acceptedQuote.serviceIds) !== JSON.stringify(serviceIds)) throw Error("El catálogo ha cambiado. Revisa la selección antes de confirmar.");
      selection.services = acceptedQuote.lines.filter(line => line.kind === "service").map(line => ({ id: line.itemId, title: line.name, durationMinutes: line.durationMinutes, price: line.charge, priceKnown: true, currency: line.currency }));
    } else if ((data.config.catalogAssociations ?? []).some(edge => edge.active && serviceIds.includes(edge.source_id))) throw Error("Revisa las opciones del servicio antes de reservar.");
    const item = selection.item;
    if (existing?.services && JSON.stringify(existing.services) !== JSON.stringify(selection.services)) throw new Error("Los servicios han cambiado. Vuelve a seleccionarlos antes de confirmar.");
    if (input.unitsReserved !== 1 || !Number.isInteger(input.peopleCount) || input.peopleCount < 1
      || input.peopleCount > (data.config.sectorId === "restauracion" ? 40 : item.customerCapacity) || (input.notes?.length ?? 0) > 4000)
      throw new Error("Cantidad de personas o notas DEMO no válidas.");
    const dateISO = input.startDatetime.slice(0,10), startDate = Date.parse(input.startDatetime);
    if (!dateValid(dateISO) || !isValidDemoLocalInterval(input.startDatetime, input.endDatetime, item.durationMinutes) || startDate <= now()
      || input.endDatetime.slice(0,10) !== dateISO)
      throw new Error("Elige una fecha futura y un horario válido para el servicio.");
    if (!["HOLD", "CONFIRMED"].includes(input.status)) throw new Error("Estado DEMO no permitido.");
    if (input.id && (!existing || existing.status !== "HOLD" || !blocks(existing,now()))) throw new Error("La selección de hora ha caducado. Elige otra vez.");

    const member = input.staffId ? staffFor(data.config).find(person => person.id === input.staffId) : undefined;
    if (input.staffId && !member) throw new Error("Profesional DEMO no disponible.");
    const resource = freeResource(data,item,input,member,input.id,existing?.elementId ?? exactElementId,serviceIds);
    if (!resource) {
      const conflict = data.bookings.find(booking => booking.id !== input.id && blocks(booking,now()) && overlap(booking,input)
        && (exactElementId === undefined || booking.elementId === exactElementId || member && booking.staffId === member.id));
      if (conflict) return { ok:false, conflict:clone(conflict) };
      throw new Error("Esta hora o puesto no está disponible en el horario configurado.");
    }
    const paymentTerms = bookingPaymentTerms(acceptedQuote?.totalPrice ?? selection.item.price, data.config.paymentPolicy, data.config.bookingDepositPercent);
    if (existing?.paymentTermsSnapshot && JSON.stringify(existing.paymentTermsSnapshot) !== JSON.stringify(paymentTerms))
      throw Error("Las condiciones de pago cambiaron. Revisa el importe antes de confirmar.");
    const id = existing?.id ?? `demo_booking_${store.businessId}_${now()}_${Math.random().toString(36).slice(2,10)}`;
    const booking: DemoBooking = { ...clone(input), ...(input.designSelections !== undefined ? {designSelections} : {}), ...(participant ? {receipt:{...input.receipt,customerName:participant.name,customerPhone:participant.phone}} : {}), id, customerId:store.ownerUserId, paymentStatus:"none", paymentTermsSnapshot:paymentTerms, elementId:existing?.elementId ?? resource.elementId,
      staffId:existing?.staffId ?? resource.staff?.id, professionalName:existing?.professionalName ?? resource.staff?.name,
      ...(serviceIds.length > 1 || acceptedQuote ? { services: clone(selection.services) } : {}),
      ...(acceptedQuote ? { catalogSnapshot: clone(acceptedQuote) } : {}),
      serviceTitle:item.title, source:"customer", createdAt:existing?.createdAt ?? now(), holdExpiresAt:input.status === "HOLD" ? new Date(now()+300000).toISOString() : undefined,
      goEntryId:`demo_customer_${id}`, slotKey:`${store.businessId}|${resource.staff?.id ?? "any"}|${dateISO}|${input.startDatetime.slice(11,16)}|${input.endDatetime.slice(11,16)}` };
    const index = data.bookings.findIndex(value => value.id === id); if (index>=0) data.bookings[index]=booking; else data.bookings.push(booking);
    syncReservation(data,booking); return { ok:true, booking:clone(booking) };
    });
  };
  // Negotiation is metadata on the existing booking, never another booking or occupied slot.
  const changeBooking = (id:string, businessId:string, actor:"customer"|"business", operation:"propose"|"accept"|"reject", input:BookingChangeInput = {}) => store.transactBookings(data => {
    requireBusiness(businessId);
    if(actor!=="customer" && actor!=="business")throw new Error("Participante no válido.");
    const reservation=data.reservations.find(r=>r.id===id || store.reservationBookingId(r)===id);
    const booking=data.bookings.find(b=>b.id===(reservation?store.reservationBookingId(reservation):id));
    if(!booking || booking.customerId!==store.ownerUserId || booking.businessId!==businessId || !["CONFIRMED","ACCEPTED"].includes(booking.status))throw new Error("Reserva confirmada no disponible.");
    const previous=booking.changeProposal;
    const history=(outcome:"accepted"|"rejected"|"countered")=>{
      if(previous)booking.changeHistory=[...(booking.changeHistory ?? []),{proposal:clone(previous),outcome,actor,at:now()}];
    };
    if(operation!=="propose"){
      if(!previous || previous.id!==input.proposalId){
        const completed=booking.changeHistory?.find(e=>e.proposal.id===input.proposalId && e.outcome===(operation==="accept"?"accepted":"rejected") && e.actor===actor);
        if(!previous && completed)return clone(booking);
        throw new Error("La propuesta ha cambiado. Actualiza la reserva.");
      }
      if(previous.proposedBy===actor)throw new Error("La otra parte debe responder a la propuesta.");
      if(previous.originalStartDatetime!==booking.startDatetime || previous.originalEndDatetime!==booking.endDatetime)throw new Error("La reserva original ha cambiado.");
      if(operation==="reject"){
        history("rejected");delete booking.changeProposal;syncReservation(data,booking);return clone(booking);
      }
      if(previous.financialAcceptanceRequired && (!previous.proposerAcceptedFinancialTerms || !input.acceptFinancialTerms))throw new Error("Las condiciones económicas requieren aceptación expresa. No se ha modificado el pago.");
    }
    const dateISO=operation==="propose"?input.dateISO:previous!.dateISO,timeHHMM=operation==="propose"?input.time:previous!.time;
    const choice=operation==="propose"?input.selection:previous?.selection;
    const serviceIds=choice?.serviceIds ?? bookingServiceIds(booking);
    requireSupportedTiming(data.config,serviceIds);
    const selected=summarizeBookingServices(servicesFor(data.config),serviceIds),item=selected.item;
    if(choice && booking.paymentStatus!=="none" && (booking.catalogSnapshot?.totalPrice ?? booking.totalPrice)!==choice.catalogSnapshot.totalPrice)
      throw Error("La reserva tiene pagos registrados. Cambiar su importe requiere revisión económica; se conserva el contrato original.");
    if(choice){
      const quote=quoteFor(data.config,choice.catalogSnapshot.rootIds,choice.catalogSnapshot.selectedAssociationIds);
      if(JSON.stringify(quote)!==JSON.stringify(choice.catalogSnapshot)||JSON.stringify(quote.serviceIds)!==JSON.stringify(serviceIds)||choice.durationMinutes!==item.durationMinutes)
        throw Error("El catálogo o la duración han cambiado. Revisa la propuesta; la reserva original se conserva.");
      selected.services=quote.lines.filter(line=>line.kind==="service").map(line=>({id:line.itemId,title:line.name,durationMinutes:line.durationMinutes,price:line.charge,priceKnown:true,currency:line.currency}));
    }
    const staffId=choice?choice.staffId:booking.staffId;
    const member=staffFor(data.config).find(person=>person.id===staffId);
    if(staffId && !member)throw Error("El profesional propuesto ya no está disponible.");
    const originalDuration=(Date.parse(booking.endDatetime)-Date.parse(booking.startDatetime))/60000;
    const duration=choice?choice.durationMinutes:originalDuration;
    if(!dateISO || !dateValid(dateISO) || !timeHHMM || !/^([01]\d|2[0-3]):[0-5]\d$/.test(timeHHMM))throw new Error("Elige una fecha y hora válidas.");
    const startDatetime=dateISO+"T"+timeHHMM+":00",end=new Date(Date.parse(startDatetime)+duration*60000);
    const endDatetime=end.getFullYear()+"-"+String(end.getMonth()+1).padStart(2,"0")+"-"+String(end.getDate()).padStart(2,"0")+"T"+String(end.getHours()).padStart(2,"0")+":"+String(end.getMinutes()).padStart(2,"0")+":00";
    if(!isValidDemoLocalInterval(startDatetime,endDatetime,duration) || Date.parse(startDatetime)<=now() || endDatetime.slice(0,10)!==dateISO)throw new Error("Elige una hora futura válida.");
    if (!item || item.durationMinutes !== duration) throw new Error("El servicio ya no admite la duración original de la reserva.");
    const start = minutes(timeHHMM);
    const covers = (shift: { from: number; to: number }) => start >= shift.from && start + duration <= shift.to;
    if (!companyShifts(data.config, dateISO).some(covers)) {
      throw new Error("El establecimiento está cerrado en la fecha u hora seleccionada");
    }
    if (staffId && (!member || !professionalShifts(data.config, dateISO, member).some(covers)
      || data.bookings.some(other => other.id !== booking.id && other.staffId === staffId
        && blocks(other, now()) && overlap(other, { startDatetime, endDatetime })))) {
      throw new Error("El profesional asignado a esta reserva no está disponible en la fecha y hora seleccionadas");
    }
    const resource=freeResource(data,item,{startDatetime,endDatetime,peopleCount:booking.peopleCount},member,booking.id,staffId===booking.staffId?booking.elementId:undefined,serviceIds);
    if (!resource) {
      throw new Error("El servicio o el puesto reservado no dispone de capacidad durante todo el intervalo.");
    }
    if(operation==="propose"){
      const financialAcceptanceRequired=booking.paymentStatus!=="none" || !!choice;
      if(financialAcceptanceRequired && !input.acceptFinancialTerms)throw new Error("Confirma las condiciones económicas. No se ha realizado ningún cobro ni devolución.");
      if(previous?.proposedBy===actor && previous.dateISO===dateISO && previous.time===timeHHMM && JSON.stringify(previous.selection)===JSON.stringify(choice && {...clone(choice),staffId:resource.staff?.id,professionalName:resource.staff?.name}))return clone(booking);
      history("countered");
      booking.changeProposal={id:"demo_change_"+now()+"_"+Math.random().toString(36).slice(2),proposedBy:actor,dateISO,date:input.date ?? dateISO,time:timeHHMM,duration:String(duration),proposedAt:now(),
        originalDateISO:booking.startDatetime.slice(0,10),originalDate:reservation?.date ?? booking.startDatetime.slice(0,10),originalTime:booking.startDatetime.slice(11,16),originalDuration:String(originalDuration),
        originalStartDatetime:booking.startDatetime,originalEndDatetime:booking.endDatetime,financialAcceptanceRequired,proposerAcceptedFinancialTerms:!!input.acceptFinancialTerms,
        ...(choice?{selection:{...clone(choice),staffId:resource.staff?.id,professionalName:resource.staff?.name}}:{})};
    }else{
      history("accepted");booking.startDatetime=startDatetime;booking.endDatetime=endDatetime;
      if(choice){
        booking.bookableItemId=serviceIds[0];booking.services=clone(selected.services);booking.catalogSnapshot=clone(choice.catalogSnapshot);
        booking.totalPrice=choice.catalogSnapshot.totalPrice;booking.currency=choice.catalogSnapshot.currency;
        booking.staffId=resource.staff?.id;booking.professionalName=resource.staff?.name;booking.elementId=resource.elementId;booking.serviceTitle=item.title;
      }
      booking.slotKey=store.businessId+"|"+(booking.staffId ?? "any")+"|"+dateISO+"|"+timeHHMM+"|"+endDatetime.slice(11,16);
      delete booking.changeProposal;
    }
    syncReservation(data,booking);return clone(booking);
  });
  return {
    ownerUserId:store.ownerUserId, businessId:store.businessId, store, projectReservation:syncReservation,
    usesServerBookings: (id:string) => { requireBusiness(id); return store.serverBookings === true; },
    // Use the same resource/schedule/occupancy checks as the local slot query.
    // These are dates with verified bookable slots, never an invented date range.
    getAvailableDates: async (id:string, serviceIds:string[], date:string, professional:string|undefined, days:number, peopleCount = 1, exactElementId?:string): Promise<string[]> => {
      requireBusiness(id);
      if (!dateValid(date) || !Number.isInteger(days) || days < 1 || days > 90) throw new Error("El intervalo de fechas no es válido.");
      const data = await store.load();
      if (!serviceIds.length) return [];
      const cursor = new Date(date + "T12:00:00"), available: string[] = [];
      for (let offset = 0; offset < days; offset++) {
        const day = [cursor.getFullYear(), String(cursor.getMonth()+1).padStart(2,"0"), String(cursor.getDate()).padStart(2,"0")].join("-");
        if (slotsFor(data,serviceIds[0],day,professional,serviceIds,peopleCount,exactElementId).some(slot => slot.isAvailable)) available.push(day);
        cursor.setDate(cursor.getDate()+1);
      }
      return available;
    },
    getActiveBusinesses: async () => { const data=await store.load(), business=businessFor(data, options.includeIncomplete); return business ? [business] : []; },
    searchBusinesses: async (query:string) => { const data=await store.load(), business=businessFor(data, options.includeIncomplete); if (!business) return [];
      const text=normalized([business.name,business.category,data.config.sectorId,data.config.address,...data.config.services.map(service=>service.name)].join(" "));
      return !query.trim() || normalized(query.trim()).split(/\s+/).every(term=>text.includes(term)) ? [business] : []; },
    getBookableItems: async (id:string) => { requireBusiness(id); return servicesFor((await store.load()).config); },
    getCatalogItems: async (id:string) => { requireBusiness(id); return catalogFor((await store.load()).config); },
    quoteCatalog: async (id:string, roots:string[], selected:string[] = []) => { requireBusiness(id); return quoteFor((await store.load()).config, roots, selected); },
    manageAssociations: async (operation: "list" | "create" | "update" | "delete", input: Partial<CatalogAssociation> & { sourceId?: string; targetId?: string } = {}) => {
      if (operation === "list") return clone((await store.load()).config.catalogAssociations ?? []);
      await store.transformConfig(config => {
        const rows = clone(config.catalogAssociations ?? []), previous = rows.find(row => row.id === input.id);
        if (input.mode && !["included", "optional", "recommended"].includes(input.mode)) throw Error("Tipo de asociación no válido.");
        if (operation !== "create" && (!previous || previous.revision !== input.revision)) throw Error("La asociación ha cambiado. Actualiza el catálogo.");
        if (operation === "delete") return { ...config, catalogAssociations: rows.filter(row => row.id !== input.id) };
        const edge: CatalogAssociation = operation === "create" ? { id: `${store.businessId}_association_${now()}_${Math.random().toString(36).slice(2)}`, business_id: store.businessId, source_id: input.sourceId!, target_id: input.targetId!, mode: input.mode!, revision: 1, active: true }
          : { ...previous!, mode: input.mode ?? previous!.mode, active: input.active ?? previous!.active, revision: previous!.revision + 1 };
        const catalog = catalogFor(config);
        if (!catalog.some(item => item.id === edge.source_id) || !catalog.some(item => item.id === edge.target_id) || edge.source_id === edge.target_id || rows.some(row => row.id !== edge.id && row.source_id === edge.source_id && row.target_id === edge.target_id)) throw Error("Asociación no válida para esta empresa.");
        const graph = [...rows.filter(row => row.id !== edge.id), edge], reached = new Set([edge.target_id]);
        for (let pass = 0; pass < graph.length; pass++) for (const row of graph) if (reached.has(row.source_id)) reached.add(row.target_id);
        if (reached.has(edge.source_id)) throw Error("Las asociaciones no pueden formar un ciclo.");
        return { ...config, catalogAssociations: graph };
      });
      return clone(store.getSnapshot().config.catalogAssociations ?? []);
    },
    saveCatalogProduct: (item: BookableItem) => store.transformConfig(config => {
      requireBusiness(item.businessId);
      if (!item.id.startsWith(store.businessId + "_product_") || !item.title.trim() || !Number.isFinite(item.price) || item.price < 0 || item.durationMinutes !== 0 || item.catalogKind !== "product") throw Error("Producto no válido.");
      return { ...config, catalogProducts: [...(config.catalogProducts ?? []).filter(row => row.id !== item.id), clone(item)] };
    }),
    getStaff: async (id:string) => { requireBusiness(id); return staffFor((await store.load()).config).filter(person => person.active); },
    getAllSlots: async (id:string,item:string,date:string,professional?:string,serviceIds?:string[],peopleCount?:number,exactElementId?:string) => { requireBusiness(id); const data=await store.load(); if(store.serverBookings)requireRegisteredResourceMapping(exactElementId); return slotsFor(data,item,date,professional,serviceIds,peopleCount,exactElementId); },
    changeBooking,
    createHold: (input:BookingInput,exactElementId?:string) => claim({...input,status:"HOLD"},exactElementId),
    claimSlot: (input:DemoBooking,exactElementId?:string) => claim(input,exactElementId),
    cancelBooking: (id:string) => store.transactBookings(data=> { const booking=data.bookings.find(value=>value.id===id);
      if (!booking) return; if(booking.changeProposal)booking.changeHistory=[...(booking.changeHistory ?? []),{proposal:clone(booking.changeProposal),outcome:"cancelled",actor:"customer",at:now()}]; delete booking.changeProposal; booking.status="CANCELLED"; syncReservation(data,booking); }),
    cancelCustomerEntry: (reservationId:string, businessId = store.businessId) => store.transactBookings(data => {
      requireBusiness(businessId);
      const reservation = data.reservations.find(value => value.id === reservationId);
      if (!reservation) throw new Error("Reserva DEMO no disponible.");
      const id = store.reservationBookingId(reservation);
      const booking = data.bookings.find(value => value.id === id);
      if (!booking) throw new Error("Reserva DEMO no disponible.");
      if(booking.changeProposal)booking.changeHistory=[...(booking.changeHistory ?? []),{proposal:clone(booking.changeProposal),outcome:"cancelled",actor:"customer",at:now()}];
      delete booking.changeProposal;booking.status = "CANCELLED"; syncReservation(data,booking);
    }),
    // Persisted reservation records only; this read never authorizes availability or a new booking.
    getPersistedBookings: (customerId=store.ownerUserId) => {
      if (customerId!==store.ownerUserId) throw new Error("Identidad de reserva diferente.");
      return store.getSnapshot().bookings.filter(booking=>booking.status!=="EXPIRED" && (booking.status!=="HOLD" || booking.source==="floor")).map(clone);
    },
    getMyBookings: async (customerId=store.ownerUserId) => { if (customerId!==store.ownerUserId) throw new Error("Identidad DEMO diferente.");
      return (await store.load()).bookings.filter(booking=>booking.status!=="EXPIRED" && (booking.status!=="HOLD" || booking.source==="floor")).map(clone); },
    getCustomerEntries: () => store.getSnapshot().entries.filter(entry=>!entry.deleted).map(entry=> ({ ...entry,
      id:`demo_customer_${entry.reservationId}`, type:"GO_BOOKING", kind:"received", businessBooking:false, bookingPerspective:"customer", contactName:store.getSnapshot().config.businessName,
      phone:store.getSnapshot().config.phoneE164 || store.getSnapshot().config.mobileE164 || store.getSnapshot().config.phone || store.getSnapshot().config.mobile || "", whatsapp:store.getSnapshot().config.whatsappE164 || store.getSnapshot().config.whatsapp,
      place:store.getSnapshot().config.address, intentKey:"generico", customerBooking:true, bookingStartsAt:store.getSnapshot().bookings.find(b=>b.id===store.reservationBookingId(store.getSnapshot().reservations.find(r=>r.id===entry.reservationId)!))?.startDatetime, bookingId:store.reservationBookingId(store.getSnapshot().reservations.find(r=>r.id===entry.reservationId)!),
      estado:entry.changeProposal ? (entry.changeProposal as import("./booking").BookingChangeProposal).proposedBy==="customer"?"propuesta_pendiente":"propuesto" : entry.estado, demoLocal:true } as GoEntry)),
  };
}
export type DemoBookingRepository = ReturnType<typeof createLocalDemoBookingRepository>;
/** A registered runtime never falls back to local availability or confirmation. */
export function createDemoBookingRepository(store:BusinessDemoStore,options:RepositoryDisplayOptions={}):DemoBookingRepository {
  const local=createLocalDemoBookingRepository(store,options);
  if(!store.serverBookings)return local;
  const registered=(require("./registeredBookingRepository") as typeof import("./registeredBookingRepository")).withRegisteredBookingAuthority(local,store,local.projectReservation);
  // The registered contract does not yet map arbitrary floor element IDs. Fail
  // before making a request rather than dropping the selected physical resource.
  return {...registered,
    getAllSlots:(id,item,date,professional,serviceIds,peopleCount,exactElementId)=>{
      requireRegisteredResourceMapping(exactElementId);
      return registered.getAllSlots(id,item,date,professional,serviceIds,peopleCount);
    },
    getAvailableDates:(id,services,date,staff,days,people,exactElementId)=>{requireRegisteredResourceMapping(exactElementId);return registered.getAvailableDates(id,services,date,staff,days,people);},
    createHold:(input,exactElementId)=>{requireRegisteredResourceMapping(exactElementId);return registered.createHold(input);},
    claimSlot:(input,exactElementId)=>{requireRegisteredResourceMapping(exactElementId);return registered.claimSlot(input);},
  };
}





/** Aggregate the existing repositories; every mutation dispatches to an isolated DEMO document. */
export function createDemoCatalogBookingRepository(catalog: import("./businessDemoCatalog").BusinessDemoCatalog, options: RepositoryDisplayOptions = {}): DemoBookingRepository {
  const repositories = () => catalog.getStores().map(store => createDemoBookingRepository(store, options));
  const forBusiness = (id: string) => { const repo = repositories().find(value => value.businessId === id); if (!repo) throw new Error("Empresa ajena al catálogo DEMO."); return repo; };
  const forBooking = async (id: string) => {
    const candidates = [];
    for (const repo of repositories()) if ((await repo.store.load()).bookings.some(booking => booking.id === id)) candidates.push(repo);
    if (candidates.length !== 1) throw new Error("Reserva DEMO no disponible o ambigua."); return candidates[0];
  };
  const selected = createDemoBookingRepository(catalog.getSelectedStore(), options);
  return { ...selected, store: { ...selected.store, subscribe: catalog.subscribe },
    usesServerBookings: id => forBusiness(id).usesServerBookings(id),
    getActiveBusinesses: async () => (await Promise.all(repositories().map(repo => repo.getActiveBusinesses()))).flat(),
    searchBusinesses: async query => (await Promise.all(repositories().map(repo => repo.searchBusinesses(query)))).flat(),
    getBookableItems: id => forBusiness(id).getBookableItems(id), getStaff: id => forBusiness(id).getStaff(id),
    getCatalogItems: id => forBusiness(id).getCatalogItems(id),
    quoteCatalog: (id, roots, selected) => forBusiness(id).quoteCatalog(id, roots, selected),
    getAllSlots: (id, item, date, professional, serviceIds, peopleCount,exactElementId) => forBusiness(id).getAllSlots(id, item, date, professional, serviceIds, peopleCount,exactElementId),
    getAvailableDates: async (id,services,date,professional,days,peopleCount,exactElementId) => forBusiness(id).getAvailableDates(id,services,date,professional,days,peopleCount,exactElementId),
    changeBooking: (id,businessId,actor,operation,input) => forBusiness(businessId).changeBooking(id,businessId,actor,operation,input),
    createHold: (input,exactElementId) => forBusiness(input.businessId).createHold(input,exactElementId), claimSlot: (input,exactElementId) => forBusiness(input.businessId).claimSlot(input,exactElementId),
    cancelBooking: async id => (await forBooking(id)).cancelBooking(id),
    cancelCustomerEntry: async (id, businessId) => {
      const candidates = repositories().filter(value => (!businessId || value.businessId === businessId) && value.store.getSnapshot().reservations.some(reservation => reservation.id === id));
      if (candidates.length !== 1) throw new Error("Reserva DEMO no disponible o ambigua. Selecciona su empresa.");
      await candidates[0].cancelCustomerEntry(id);
    },
    getPersistedBookings: (customerId = catalog.ownerUserId) => repositories().flatMap(repo => repo.getPersistedBookings(customerId)),
    getMyBookings: async (customerId = catalog.ownerUserId) => (await Promise.all(repositories().map(repo => repo.getMyBookings(customerId)))).flat(),
    getCustomerEntries: () => repositories().flatMap(repo => repo.getCustomerEntries().map(entry => ({ ...entry, id: entry.id + "@" + repo.businessId }))),
  };
}
