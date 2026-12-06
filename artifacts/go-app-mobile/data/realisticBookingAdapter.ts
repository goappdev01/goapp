import type { SlotWithStatus } from "./booking";
import type { DemoBooking } from "./businessDemoStore";
import type { DemoBookingInput, DemoBookingRepository } from "./demoBookingRepository";
import { ExactBookingResourceError } from "./demoBookingRepository";

export type RealisticBookingInput = DemoBookingInput;
export type RealisticAvailabilityQuery = {
  businessId: string;
  elementId: string;
  bookableItemId: string;
  dateISO: string;
  staffId?: string;
  serviceIds?: string[];
  peopleCount?: number;
};
export type RealisticResourceAvailability =
  | { status: "ready"; elementId: string; slots: SlotWithStatus[] }
  | { status: "unknown"; elementId: string; reason: "registered_resource_mapping_required"; message: string };

/**
 * A representation adapter, not another availability or booking engine. Both
 * plan and realistic selections reserve the original FloorElement.id through
 * the same repository and its serialized mutation/confirmation path.
 */
export function createRealisticBookingAdapter(repository: DemoBookingRepository) {
  const requireElement = async (elementId: string, businessId: string) => {
    if (!elementId.trim() || elementId !== elementId.trim() || businessId !== repository.businessId)
      throw new ExactBookingResourceError("Selecciona un elemento de este establecimiento.", "INVALID_RESOURCE_SELECTION");
    const data = await repository.store.load();
    const element = data.plan?.elements.find(row => row.id === elementId && !row.demoArchived);
    if (!element || data.plan?.businessId !== businessId)
      throw new ExactBookingResourceError("Este elemento no está vinculado al plano del establecimiento.", "INVALID_RESOURCE_SELECTION");
    return element;
  };
  const requireLocalExactAuthority = () => {
    if (repository.store.serverBookings)
      throw new ExactBookingResourceError("La reserva de este elemento necesita una vinculación verificada con el motor de reservas.", "EXACT_RESOURCE_UNSUPPORTED");
  };
  return {
    getSlots: async (query: RealisticAvailabilityQuery): Promise<RealisticResourceAvailability> => {
      // Unknown is deliberately different from unavailable: a registered
      // resource without a verified mapping must never be shown in green.
      if (repository.store.serverBookings) return {
        status: "unknown", elementId: query.elementId, reason: "registered_resource_mapping_required",
        message: "La disponibilidad de este elemento necesita una vinculación verificada con el motor de reservas.",
      };
      await requireElement(query.elementId, query.businessId);
      const slots = await repository.getAllSlots(query.businessId, query.bookableItemId, query.dateISO,
        query.staffId, query.serviceIds, query.peopleCount, query.elementId);
      return { status: "ready", elementId: query.elementId, slots };
    },
    createHold: async (elementId: string, input: RealisticBookingInput) => {
      requireLocalExactAuthority();
      await requireElement(elementId, input.businessId);
      requireLocalExactAuthority();
      return repository.createHold(input, elementId);
    },
    confirmHold: async (elementId: string, hold: DemoBooking) => {
      requireLocalExactAuthority();
      if (hold.elementId !== elementId || !["HOLD", "CONFIRMED"].includes(hold.status))
        throw new ExactBookingResourceError("Confirma el mismo elemento y horario que seleccionaste.", "INVALID_RESOURCE_SELECTION");
      await requireElement(elementId, hold.businessId);
      requireLocalExactAuthority();
      // No success animation or local calendar write belongs here. The caller
      // receives the repository's real result after its confirmed persistence.
      return repository.claimSlot({ ...hold, status: "CONFIRMED" }, elementId);
    },
  };
}

/** Bind the existing reservation UI to one original resource, without another booking engine. */
export function exactRealisticBookingRepository(repository:DemoBookingRepository,elementId:string,onHeld?:(booking:DemoBooking)=>void):DemoBookingRepository{
 const adapter=createRealisticBookingAdapter(repository);
 return {...repository,
  getAllSlots:(business,item,date,staff,services,people)=>repository.getAllSlots(business,item,date,staff,services,people,elementId),
  getAvailableDates:(business,services,date,staff,days,people)=>repository.getAvailableDates(business,services,date,staff,days,people,elementId),
  createHold:async input=>{const result=await adapter.createHold(elementId,input);if(result.ok)onHeld?.(result.booking);return result;},
  claimSlot:input=>adapter.confirmHold(elementId,input),
 };
}
