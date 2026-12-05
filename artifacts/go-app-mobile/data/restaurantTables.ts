import { supabaseApiRequest } from "./booking";
import type { BookingTimeline } from "./bookingTimeline";
import type { FloorElement } from "./floorPlan";

export type RestaurantTable = Pick<FloorElement, "id" | "type" | "label" | "number" | "capacity" | "zone" | "x" | "y" | "width" | "height"> & {
  available: boolean; reason?: string; plan: BookingTimeline | null;
};
export type RestaurantTableAvailability = { version: 1; timezone: string;
  slots: {startsAt: string; endsAt: string}[]; tables: RestaurantTable[] };

export async function getRestaurantTables(businessId: string, dateISO: string, partySize: number, startsAt?: string): Promise<RestaurantTableAvailability> {
  const query = new URLSearchParams({ business_id: businessId, dateISO, party_size: String(partySize), ...(startsAt ? { starts_at: startsAt } : {}) });
  const value = await supabaseApiRequest<RestaurantTableAvailability>("/supabase/restaurant-tables?" + query, {}, true);
  if (!value || value.version !== 1 || typeof value.timezone !== "string" || !Array.isArray(value.slots) || !Array.isArray(value.tables)
    || value.tables.some(table => !table || typeof table.id !== "string" || typeof table.available !== "boolean"
      || table.available && (!table.plan || table.plan.kind !== "restaurant-table" || table.plan.tableId !== table.id
        || table.plan.partySize !== partySize || table.plan.startsAt !== startsAt && Date.parse(table.plan.startsAt) !== Date.parse(startsAt ?? ""))))
    throw new Error("No se pudo verificar la disponibilidad de las mesas.");
  return value;
}
