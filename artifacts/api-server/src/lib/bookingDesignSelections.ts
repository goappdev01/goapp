import type { Request, Response } from "express";
import { bearerHeader, supabaseRequest } from "./supabase";

export type BookingDesignSelection = { serviceId: string; photoRef: string };
const bookingDesignPrefix = "GO-DESIGN/1:";
const bookingDesignPhoto = /^(?:demo-catalog:[a-z0-9_-]{1,100}|go-storage:(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f-]{36}\.(?:jpg|png)|owner\/[0-9a-f-]{36}\/(?:legacy|[0-9a-f-]{36})\/[0-9a-f-]{36}\.(?:jpg|png)))$/i;
/** Untrusted read data never grants access to the referenced photo. */
export function normalizeBookingDesignSelections(value: unknown, serviceIds?: readonly string[]): BookingDesignSelection[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 32) return null;
  const seen = new Set<string>(), result: BookingDesignSelection[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry) || Object.keys(entry).length !== 2
      || Object.keys(entry).some(key => key !== "serviceId" && key !== "photoRef")
      || typeof entry.serviceId !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,1023}$/.test(entry.serviceId)
      || typeof entry.photoRef !== "string" || entry.photoRef.length > 400 || !bookingDesignPhoto.test(entry.photoRef)
      || seen.has(entry.serviceId) || serviceIds && !serviceIds.includes(entry.serviceId)) return null;
    seen.add(entry.serviceId); result.push({ serviceId: entry.serviceId, photoRef: entry.photoRef });
  }
  return result.sort((left, right) => left.serviceId < right.serviceId ? -1 : left.serviceId > right.serviceId ? 1 : 0);
}
export function encodeBookingDesignNotes(notes: unknown, value: unknown, serviceIds?: readonly string[]): string | null {
  if (notes != null && typeof notes !== "string") throw Error("Las notas de la reserva no son válidas.");
  const selections = normalizeBookingDesignSelections(value, serviceIds);
  if (!selections) throw Error("Revisa el diseño seleccionado para cada servicio.");
  const human = notes == null ? null : notes as string;
  const encoded = selections.length || human?.startsWith(bookingDesignPrefix)
    ? bookingDesignPrefix + JSON.stringify({ version: 1, notes: human, designSelections: selections }) : human;
  if (encoded !== null && encoded.length > 4000) throw Error("El diseño y las notas superan el límite de la reserva. Acorta las notas antes de confirmar.");
  return encoded;
}
export function decodeBookingDesignNotes(value: unknown): { notes?: string; designSelections: BookingDesignSelection[] } {
  const plain = { notes: typeof value === "string" ? value : undefined, designSelections: [] as BookingDesignSelection[] };
  if (typeof value !== "string" || value.length > 4000 || !value.startsWith(bookingDesignPrefix)) return plain;
  try {
    const parsed = JSON.parse(value.slice(bookingDesignPrefix.length));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || Object.keys(parsed).length !== 3
      || Object.keys(parsed).some(key => !["version", "notes", "designSelections"].includes(key))
      || parsed.version !== 1 || parsed.notes !== null && typeof parsed.notes !== "string") return plain;
    const selections = normalizeBookingDesignSelections(parsed.designSelections);
    if (!selections) return plain;
    return { notes: parsed.notes ?? undefined, designSelections: selections };
  } catch { return plain; }
}
export function getBookingDesignSelections(booking: { designSelections?: unknown; notes?: unknown }): BookingDesignSelection[] {
  return booking.designSelections !== undefined ? normalizeBookingDesignSelections(booking.designSelections) ?? []
    : decodeBookingDesignNotes(booking.notes).designSelections;
}


/** Current service membership is checked with the original JWT; no URL or photo access is granted. */
export async function prepareBookingDesignNotes(req: Request, res: Response, businessId: string,
  serviceIds: unknown, notes: unknown, input: unknown): Promise<{ ok: true; notes: string | null } | { ok: false }> {
  const invalid = (message = "Revisa el diseño seleccionado para cada servicio.") => {
    res.status(400).json({ code: "BOOKING_DESIGN_INVALID", error: message }); return { ok: false as const };
  };
  const selected = normalizeBookingDesignSelections(input);
  if (!selected) return invalid();
  let encoded: string | null;
  try { encoded = encodeBookingDesignNotes(notes, selected); } catch (error) { return invalid(error instanceof Error ? error.message : undefined); }
  if (!selected.length) return { ok: true, notes: encoded };
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!Array.isArray(serviceIds) || serviceIds.length > 32 || serviceIds.some(id => typeof id !== "string" || !uuid.test(id))
    || selected.some(choice => !uuid.test(choice.serviceId) || !serviceIds.includes(choice.serviceId))) return invalid();
  try {
    const headers = bearerHeader(req.header("authorization"));
    const query = new URLSearchParams({ id: "in.(" + selected.map(choice => choice.serviceId).join(",") + ")", business_id: "eq." + businessId,
      active: "eq.true", select: "id,business_id,active,ui_metadata" });
    const response = await supabaseRequest("/rest/v1/services?" + query, { headers });
    const rows = await response.json().catch(() => null) as { id: string; business_id: string; active: boolean; ui_metadata?: Record<string, unknown> }[] | null;
    if (!response.ok || !Array.isArray(rows)) throw Error("Unavailable catalogue");
    for (const choice of selected) {
      const service = rows.find(row => row?.id === choice.serviceId && row.business_id === businessId && row.active === true);
      const metadata = service?.ui_metadata;
      if (!service || metadata?.visible === false || metadata?.archived === true || metadata?.catalogKind === "product"
        || !(metadata?.photoUri === choice.photoRef || Array.isArray(metadata?.photoUris) && metadata.photoUris.includes(choice.photoRef))) return invalid();
      if (choice.photoRef.startsWith("demo-catalog:")) continue;
      if (choice.photoRef.startsWith("go-storage:" + businessId + "/")) continue;
      const owner = /^go-storage:owner\/([0-9a-f-]{36})\/(legacy|[0-9a-f-]{36})\//i.exec(choice.photoRef);
      if (!owner) return invalid();
      const expectedSource = "demo_business_" + owner[1] + (owner[2] === "legacy" ? "" : "_" + owner[2]);
      if (req.header("x-go-booking-source") !== expectedSource) return invalid();
      const businessQuery = new URLSearchParams({ id: "eq." + businessId, select: "id,owner_id,verified,booking_enabled", limit: "1" });
      const [businessResponse, userResponse] = await Promise.all([
        supabaseRequest("/rest/v1/businesses?" + businessQuery, { headers }), supabaseRequest("/auth/v1/user", { headers }),
      ]);
      const businesses = await businessResponse.json().catch(() => null), user = await userResponse.json().catch(() => null) as { id?: unknown } | null;
      if (!businessResponse.ok || !userResponse.ok || !Array.isArray(businesses) || businesses.length !== 1) throw Error("Unavailable owner");
      if (businesses[0].owner_id !== owner[1] || user?.id !== owner[1] || businesses[0].verified !== true || businesses[0].booking_enabled !== false) return invalid();
    }
    return { ok: true, notes: encoded };
  } catch {
    res.status(503).json({ code: "BOOKING_DESIGN_UNAVAILABLE", error: "No se pudo comprobar el diseño actual. Vuelve a elegirlo antes de confirmar." });
    return { ok: false };
  }
}
