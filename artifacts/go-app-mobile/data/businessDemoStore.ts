import type { BusinessConfig } from "@/contexts/GoBusinessConfigContext";
import type { FloorElement, FloorPlan, FloorReservation } from "./floorPlan";
import type { Booking, Staff } from "./booking";
import type { GoEntry } from "@/components/AgendaOperativa";
import { businessActivityUsesFloorPlan } from "./goSectorData";

export type DemoReservation = FloorReservation & {
  dateISO?: string; durationMinutes?: number; endDatetime?: string; serviceId?: string; staffId?: string;
  bookingId?: string; customerId?: string; professionalName?: string;
  changeProposal?: GoEntry["changeProposal"]; services?: Booking["services"]; designSelections?: Booking["designSelections"];
};
export type DemoBooking = Booking & { elementId?: string; professionalName?: string; serviceTitle?: string; createdAt?: number; source?: "floor" | "customer"; serverBookingId?: string };
export type DemoBusinessClient = { id: string; name: string; favorite: boolean; observations: string; servicePreferences: string };
type Storage = { getItem: (key: string) => Promise<string | null>; setItem: (key: string, value: string) => Promise<void> };
export type BusinessDemoData = {
  version: 1; ownerUserId: string; config: BusinessConfig; plan: FloorPlan | null;
  reservations: DemoReservation[]; bookings: DemoBooking[]; entries: GoEntry[]; preferences: Record<string, string>;
  demoClients: DemoBusinessClient[];
};
const queues = new Map<string, Promise<unknown>>();
/** Layout content only: live reservation status must never be replayed by a layout save. */
export function floorPlanPersistenceSignature(plan: FloorPlan | null | undefined): string {
  if (!plan) return "null";
  const { updatedAt: _time, persistenceRevision: _revision, ...content } = plan;
  const stable = (value: unknown): unknown => Array.isArray(value) ? value.map(stable)
    : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).sort(([a],[b]) => a.localeCompare(b)).map(([key,item]) => [key,stable(item)])) : value;
  return JSON.stringify(stable({ ...content, elements: plan.elements.map(({ status: _status, ...element }) => element) }));
}
const revisions = new Map<string, number>();
const preferenceKeys = new Set(["go_company_directory_reference_v1", "cal_density", "cal_show_hours", "go_cal_size_v1", "cal_day_night_mode_v1", "go_business_calendar_work_hours", "reservas_config_visible_v1"]);
const demoClientSeeds: DemoBusinessClient[] = [
  { id: "demo-client-sol", name: "Cliente Sol · DEMO", favorite: true, observations: "Cliente habitual.", servicePreferences: "Corte corto." },
  { id: "demo-client-luna", name: "Cliente Luna · DEMO", favorite: false, observations: "Prefiere atención por la mañana.", servicePreferences: "Peinado natural." },
  { id: "demo-client-brisa", name: "Cliente Brisa · DEMO", favorite: false, observations: "", servicePreferences: "" },
];
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const stamp = (dateISO: string, time: string) => `${dateISO}T${time}:00`;
const overlaps = (a: Booking, b: Booking) => a.startDatetime < b.endDatetime && a.endDatetime > b.startDatetime;
const blocking = (booking: Booking) => ["CONFIRMED", "ACCEPTED", "BLOCKED", "COMPLETED"].includes(booking.status)
  || booking.status === "HOLD" && (!booking.holdExpiresAt || Date.parse(booking.holdExpiresAt) > Date.now());
const addMinutes = (start: string, minutes: number) => {
  const date = new Date(start); date.setMinutes(date.getMinutes() + minutes);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}T${String(date.getHours()).padStart(2,"0")}:${String(date.getMinutes()).padStart(2,"0")}:00`;
};
/** Local wall-clock dates must survive parsing unchanged, including on DST transition days. */
export function isValidDemoLocalDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00`), [year,month,day] = value.split("-").map(Number);
  return date.getFullYear() === year && date.getMonth() === month-1 && date.getDate() === day;
}
export function isValidDemoLocalInterval(start: string, end: string, durationMinutes: number): boolean {
  const validStamp = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:00$/.test(value) || !isValidDemoLocalDate(value.slice(0,10))) return false;
    const date = new Date(value);
    return date.getHours() === Number(value.slice(11,13)) && date.getMinutes() === Number(value.slice(14,16));
  };
  if (!Number.isFinite(durationMinutes) || durationMinutes <= 0 || !validStamp(start) || !validStamp(end)) return false;
  const from = new Date(start), to = new Date(end);
  // No ambiguous clock transition is advertised as an ordinary local test slot.
  return to.getTime()-from.getTime() === durationMinutes*60000 && from.getTimezoneOffset() === to.getTimezoneOffset();
}
const normalizedDemoName = (value: string) => value.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const catalogServiceId=(businessId:string,service:BusinessConfig["services"][number])=>service.catalogId??demoNamedId(businessId,"service",service.name);
const demoNamedId = (businessId: string, kind: "staff" | "service", name: string) => businessId + "_" + kind + "_" + Array.from(name.normalize("NFKC").trim().toLowerCase()).map(char => char.codePointAt(0)!.toString(16)).join("_");

let staffSequence = 0;
/** Adopt legacy identities once; every later slot keeps its own persisted ID. */
export function ensureBusinessDemoStaffIds(items: BusinessConfig["plantillaItems"], businessId: string): BusinessConfig["plantillaItems"] {
  const used = new Set<string>(), prefix = businessId + "_staff_";
  return items.map(item => ({ ...item, staffIds: Array.from({ length: item.count }, (_, index) => {
    let id = item.staffIds?.[index];
    if (id && !id.startsWith(prefix)) throw new Error("Profesional DEMO de otra empresa.");
    if (!id && !item.staffIds) id = item.staffNames?.[index]?.trim()
      ? demoNamedId(businessId, "staff", item.staffNames[index])
      : prefix + "legacy_slot_" + encodeURIComponent(item.id) + "_" + index;
    if (!id || used.has(id)) id = prefix + "id_" + Date.now().toString(36) + "_" + (++staffSequence).toString(36) + "_" + Math.random().toString(36).slice(2);
    used.add(id); return id;
  }) }));
}

export const businessDemoElementRequiresReview = (element: FloorElement) => !element.demoKind && !element.demoStaffId && element.type === "silla" && element.height === 52;
export const visibleBusinessDemoElements = (plan: FloorPlan): FloorElement[] => plan.elements.filter(element => !element.demoArchived);
/** Use the real viewport, but never turn a tall phone into a single endless column. */
export const floorLayoutAspect = (width: number, height: number) => Math.max(0.9, Math.min(1.6, width / Math.max(1, height)));

/** Balanced rows keep configuration groups together; every item retains its proportions. */
function balancedFloorRows<T extends Pick<FloorElement, "x" | "y" | "width" | "height">>(items: T[], aspect: number): T[] {
  const gap = Math.max(10, Math.min(20, Math.round(Math.min(...items.map(e => Math.min(e.width,e.height))) * 0.15)));
  const groups = new Map<string,T[]>();
  for (const item of items) {
    const e = item as T & Partial<FloorElement>;
    const key = e.demoKind === "professional" || e.demoStaffId ? "professionals"
      : e.type && !["zona","custom"].includes(e.type) ? e.type
      : e.layoutGroup ?? e.demoSpaceId?.replace(/_\d+$/, "") ?? (e.type ?? "items") + ":" + (e.label ?? "").replace(/\s+\d+$/, "");
    const group = groups.get(key) ?? []; group.push(item); groups.set(key,group);
  }
  const candidates = new Set<number>();
  for (const group of groups.values()) {
    const maxW = Math.max(...group.map(e=>e.width));
    for (let cols=1;cols<=group.length;cols++) candidates.add(cols*maxW+(cols-1)*gap);
  }
  type Row = { items:T[]; width:number; height:number; y:number };
  let best:Row[] = [], bestW=0, bestScore=Infinity;
  for (const target of candidates) {
    const rows:Row[]=[];let y=10,used=0;
    for (const group of groups.values()) {
      const maxW=Math.max(...group.map(e=>e.width));
      if (target<maxW) { y=Infinity;break; }
      const columns=Math.max(1,Math.floor((target+gap)/(maxW+gap)));
      let left=group.length,index=0,rowCount=Math.ceil(left/columns);
      while(left){const count=Math.ceil(left/rowCount),part=group.slice(index,index+count);
        const width=part.reduce((sum,e)=>sum+e.width,0)+(count-1)*gap,height=Math.max(...part.map(e=>e.height));
        rows.push({items:part,width,height,y});used=Math.max(used,width);y+=height+gap;index+=count;left-=count;rowCount--;}
      y+=gap/2;
    }
    const height=y-10-gap*1.5,score=Math.max(used/aspect,height)**2+used*height*0.03;
    if(score<bestScore){bestScore=score;best=rows;bestW=used;}
  }
  const positions=new Map<T,{x:number;y:number}>();
  for(const row of best){let x=10+(bestW-row.width)/2;for(const item of row.items){positions.set(item,{x,y:row.y});x+=item.width+gap;}}
  return items.map(item=>({...item,...positions.get(item)!}));
}

/** Automatic plans reflow and size uncustomized tables by capacity; manual plans keep saved geometry. */
export function arrangeAutomaticFloorPlan(plan: FloorPlan, aspect=plan.layout?.aspect ?? 1): FloorPlan {
  const ratio=floorLayoutAspect(aspect,1),automaticDimensions=plan.layout?.mode === "automatic";
  const visible=visibleBusinessDemoElements(plan).map(element => automaticDimensions && element.type === "mesa" && element.dimensionsCustomized !== true
    ? { ...element, ...newFloorElementSize(element.type, element.label, element.width, element.height, element.capacity) } : element);
  // Archived resources are hidden, retain their data, and rejoin the pack only on restoration.
  const placed=layoutNewFloorElements(visible,[],ratio);
  const byId=new Map(placed.map(e=>[e.id,e]));
  return {...plan,layout:{mode:"automatic",version:2,aspect:ratio},elements:plan.elements.map(e=>byId.get(e.id)??e)};
}
export function businessDemoProfessionalElement(data: BusinessDemoData, professional: { id: string }): FloorElement | undefined {
  return data.plan?.elements.find(element => !element.demoArchived && element.demoStaffId === professional.id);
}

/** Common placement for NEW floor resources. Occupied rectangles are read-only. */
export function layoutNewFloorElements<T extends Pick<FloorElement, "x" | "y" | "width" | "height">>(additions: T[], occupied: Pick<FloorElement, "x" | "y" | "width" | "height">[] = [], aspect = 1.25): T[] {
  if (!additions.length) return [];
  if (!occupied.length) return balancedFloorRows(additions, Number.isFinite(aspect) && aspect>0 ? aspect : 1.25);
  const all = [...occupied, ...additions], ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : 1.25;
  const gap = Math.max(10, Math.min(24, Math.round(Math.min(...all.map(item => Math.min(item.width, item.height))) * 0.17)));
  const largest = Math.max(...all.map(item => item.width));
  const area = all.reduce((sum, item) => sum + (item.width + gap) * (item.height + gap), 0);
  const candidates = new Set([largest, ...[0.8, 1, 1.25].map(factor => Math.max(largest, Math.sqrt(area * ratio) * factor))]);
  let prefix = -gap; for (const item of all.slice(0, 10)) { prefix += item.width + gap; candidates.add(Math.max(largest, prefix)); }
  let bestWidth = largest, bestScore = Infinity;
  for (const width of candidates) {
    let x = 0, y = 0, row = 0, used = 0;
    for (const item of all) {
      if (x > 0 && x + item.width > width + 0.01) { x = 0; y += row + gap; row = 0; }
      used = Math.max(used, x + item.width); x += item.width + gap; row = Math.max(row, item.height);
    }
    const height = y + row, score = used * height * (1 + Math.abs(Math.log((used / height) / ratio)));
    if (score < bestScore) { bestScore = score; bestWidth = width; }
  }
  const originX = occupied.length ? Math.min(...occupied.map(item => item.x)) : 10;
  const originY = occupied.length ? Math.min(...occupied.map(item => item.y)) : 10;
  const placed = occupied.map(item => ({ ...item }));
  return additions.map(item => {
    const xs = new Set([originX]);
    for (const obstacle of placed) { xs.add(obstacle.x); xs.add(obstacle.x + obstacle.width + gap); }
    const obstacles = [...placed].sort((a,b) => a.y - b.y || a.x - b.x);
    let best = { x: originX, y: Infinity };
    for (const x of [...xs].sort((a,b) => a-b)) {
      if (x < originX || x + item.width > originX + bestWidth + 0.01) continue;
      let y = originY;
      for (const obstacle of obstacles) if (x < obstacle.x + obstacle.width + gap && x + item.width + gap > obstacle.x
        && y < obstacle.y + obstacle.height + gap && y + item.height + gap > obstacle.y) y = obstacle.y + obstacle.height + gap;
      if (y < best.y || y === best.y && x < best.x) best = { x, y };
    }
    const next = { ...item, ...best }; placed.push(next); return next;
  });
}

/** View-only fit; it never changes resource coordinates or dimensions. */
export function floorViewportTransform(elements: Pick<FloorElement, "x" | "y" | "width" | "height">[], width: number, height: number, maxScale = 2.5) {
  const minX = elements.length ? Math.min(...elements.map(item => item.x)) : 0;
  const minY = elements.length ? Math.min(...elements.map(item => item.y)) : 0;
  const maxX = elements.length ? Math.max(...elements.map(item => item.x + item.width)) : 320;
  const maxY = elements.length ? Math.max(...elements.map(item => item.y + item.height)) : 320;
  const contentWidth = Math.max(60, maxX - minX), contentHeight = Math.max(60, maxY - minY);
  const scale = Math.min(maxScale, Math.min(width / contentWidth, height / contentHeight) * (elements.length ? 0.94 : 0.8));
  return { scale, panX: width / 2 - (minX + maxX) / 2 * scale, panY: height / 2 - (minY + maxY) / 2 * scale };
}

/** Generated tables scale by capacity only; other generated shapes also keep label-safe bounds. */
export function newFloorElementSize(type: FloorElement["type"], label: string, width: number, height: number, capacity?: number) {
  const longest = Math.max(1, ...label.split(/\s+/).map(word => Array.from(word).length));
  const textWidth = Math.ceil((longest * 6.4 + 22) / 4) * 4;
  if (type === "mesa") {
    const seats = typeof capacity === "number" && Number.isFinite(capacity) && capacity > 0 ? Math.min(capacity, 20) : 4;
    const diameter = Math.round(Math.max(60, Math.min(144, 80 * Math.sqrt(seats / 4))) / 2) * 2;
    return { width: diameter, height: diameter };
  }
  return { width: Math.max(width, textWidth), height: Math.max(height, label.length > 10 ? 76 : 64) };
}

/** Fit complete words inside an existing physical resource without changing its geometry. */
export function floorElementTextMetrics(element: Pick<FloorElement, "width" | "height" | "type" | "label" | "capacity">) {
  const width = Math.max(16, element.width * (element.type === "mesa" ? 0.76 : 0.88));
  const iconSize = Math.max(8, Math.min(element.width, element.height) * 0.20);
  const available = Math.max(8, element.height - iconSize - ((element.capacity ?? 0) > 0 ? 20 : 6) - 6);
  const words = element.label.split(/\s+/), longest = Math.max(1, ...words.map(word => Array.from(word).length));
  let fontSize = Math.min(13, Math.max(8, Math.min(element.width, element.height) * 0.155), width / (longest * 0.60));
  const lineCount = (font: number) => { let lines = 1, used = 0; for (const word of words) { const size = word.length * font * 0.60; if (used && used + font * 0.3 + size > width) { lines++; used = size; } else used += (used ? font * 0.3 : 0) + size; } return lines; };
  while (fontSize > 5 && lineCount(fontSize) * fontSize * 1.15 > available) fontSize -= 0.25;
  return { width, fontSize, lineHeight: fontSize * 1.15, iconSize };
}

/** Recover the old plantilla-to-floor expansion, with persistent slot identities instead of random IDs. */
export function businessDemoSpaceType(label: string, sector: string, explicitType?: FloorElement["type"]): FloorElement["type"] {
  if (explicitType && ["mesa", "silla", "butaca", "habitacion", "sala", "plaza", "zona", "custom"].includes(explicitType)) return explicitType;
  const value = normalizedDemoName(label);
  if (/mesa/.test(value)) return "mesa";
  if (/terraza|zona|barra|mostrador/.test(value)) return "zona";
  if (/cabina|sala|salon/.test(value)) return "sala";
  if (/habitacion|cama/.test(value)) return "habitacion";
  if (/butaca/.test(value)) return "butaca";
  if (/puesto|silla/.test(value)) return "silla";
  const sectorTypes: Record<string, FloorElement["type"]> = { restauracion: "mesa", deportes: "plaza", hoteles: "habitacion", servicios: "sala", hogar: "custom", actividades: "plaza" };
  return sectorTypes[sector] ?? "custom";
}
/** Resolve linked bookings without deriving resource identity from its editable name. */
export function businessDemoGroupReservationState(data: Pick<BusinessDemoData, "config" | "plan" | "bookings" | "reservations">, itemId: string) {
  const item = data.config.plantillaItems.find(value => value.id === itemId);
  if (!item) return { active: false, history: false, uncertain: false };
  const staff = new Set(item.staffIds ?? []), prefix = data.config.businessId + "_space_" + encodeURIComponent(itemId) + "_";
  const elements = new Set((data.plan?.elements ?? []).filter(element => element.demoSpaceId?.startsWith(prefix)
    || element.demoStaffId && staff.has(element.demoStaffId)).map(element => element.id));
  const bookings = data.bookings.filter(booking => elements.has(booking.elementId ?? "") || staff.has(booking.staffId ?? ""));
  const reservations = data.reservations.filter(reservation => elements.has(reservation.elementId));
  const active = bookings.some(booking => blocking(booking) && Date.parse(booking.endDatetime) > Date.now())
    || reservations.some(reservation => reservation.status !== "cancelada" && (!reservation.dateISO
      || Date.parse(reservation.endDatetime ?? addMinutes(stamp(reservation.dateISO, reservation.time), reservation.durationMinutes ?? 30)) > Date.now()));
  const unlinked = new Set((data.plan?.elements ?? []).filter(element => !element.demoSpaceId && !element.demoStaffId).map(element => element.id));
  const uncertain = elements.size < item.count && (data.bookings.some(booking => !booking.elementId && !booking.staffId || unlinked.has(booking.elementId ?? ""))
    || data.reservations.some(reservation => unlinked.has(reservation.elementId)));
  return { active, history: bookings.length > 0 || reservations.length > 0, uncertain };
}
export const isPositiveResourceCapacity = (value: unknown): value is number => Number.isInteger(value) && Number(value) > 0 && Number(value) <= 2147483647;
export function reconcileBusinessDemoPhysicalPlan(data: Pick<BusinessDemoData, "config" | "plan" | "bookings" | "reservations">, createMissing: boolean) {
  if (!data.plan || !data.config.sectorId || ["belleza", "salud"].includes(data.config.sectorId)) return;
  const plan = data.plan, prefix = plan.businessId + "_space_";
  // In people-based configuration the count is a professional slot, not a separate physical resource.
  const groups = data.config.plantillaItems.filter(item => !item.staffNames?.some(name => name.trim()));
  const desired = new Map<string, { label: string; type: FloorElement["type"]; capacity?: number; zone?: string }>();
  const elements = plan.elements.map(element => ({ ...element }));
  const types = groups.map(item => {
    const groupPrefix = prefix + encodeURIComponent(item.id) + "_";
    const placed = [...new Set(elements.filter(element => element.demoSpaceId?.startsWith(groupPrefix)).map(element => element.type))];
    return placed.length === 1 ? placed[0] : businessDemoSpaceType(item.label, data.config.sectorId!, item.elementType);
  });
  const legacyType = businessDemoSpaceType("", data.config.sectorId);
  const typeNames = { mesa: "Mesa", habitacion: "Habitación", sala: "Sala", plaza: "Plaza", zona: "Zona", silla: "Silla", butaca: "Butaca", custom: "Elemento" };
  for (const item of groups) {
    if (item.capacity !== undefined && !isPositiveResourceCapacity(item.capacity)) throw new Error("La capacidad por puesto debe ser un número entero positivo.");
    if (item.zone !== undefined && (typeof item.zone !== "string" || !item.zone.trim())) throw new Error("Indica la zona del grupo.");
  }
  for (const [groupIndex, item] of groups.entries()) for (let index = 0; index < item.count; index++) {
    const id = prefix + encodeURIComponent(item.id) + "_" + index, type = types[groupIndex];
    const label = item.label + " " + (index + 1);
    desired.set(id, { label, type, capacity: item.capacity, zone: item.zone });
    if (elements.some(element => element.demoSpaceId === id)) continue;
    // A one-time, unambiguous legacy bridge. Never re-identify by name after a slot has an ID.
    const aliases = [label, item.emoji + " " + (index + 1), ...(index === 0 ? [item.emoji, item.label] : [])];
    if (types.filter(value => value === type).length === 1) aliases.push(typeNames[type] + " " + (index + 1));
    const grouped = elements.filter(element => element.layoutGroup === item.id && !element.demoStaffId && element.demoKind !== "professional")[index];
    const matches = grouped && !grouped.demoSpaceId ? [grouped] : elements.filter(element => !element.demoSpaceId && !element.demoStaffId && element.demoKind !== "professional"
      && !element.demoArchived && (element.type === type || element.type === legacyType || ["mesa", "silla", "butaca"].includes(element.type)) && aliases.some(value => value && normalizedDemoName(value) === normalizedDemoName(element.label)));
    if (matches.length === 1) {
      matches[0].demoSpaceId = id; matches[0].demoKind = "physical"; // Never convert a placed legacy resource.
      matches[0].demoSpaceLabel = label; // Preserve existing custom labels and geometry.
      types[groupIndex] = matches[0].type;
      desired.set(id, { label, type: matches[0].type, capacity: item.capacity, zone: item.zone });
    }
  }
  const hasActiveReservation = (elementId: string) => data.bookings.some(booking => booking.elementId === elementId
    && blocking(booking) && Date.parse(booking.endDatetime) > Date.now())
    || data.reservations.some(reservation => reservation.elementId === elementId && reservation.status !== "cancelada"
      && (!reservation.dateISO || Date.parse(reservation.endDatetime ?? addMinutes(stamp(reservation.dateISO, reservation.time), reservation.durationMinutes ?? 30)) > Date.now()));
  const assigned = new Set<string>();
  for (const element of elements) {
    if (!element.demoSpaceId) continue;
    if (!element.demoSpaceId.startsWith(prefix)) throw new Error("Espacio DEMO de otra empresa.");
    const slot = desired.get(element.demoSpaceId);
    if (!slot || assigned.has(element.demoSpaceId)) {
      // No real deletion, even without a current reservation. History and placed geometry remain recoverable.
      if (hasActiveReservation(element.id)) {
        if (createMissing) throw new Error("No se puede reducir este espacio: tiene una reserva activa. Gestiona esa reserva antes de cambiar su cantidad.");
        continue;
      }
      if (!element.demoArchived) element.demoSpaceReservable = element.reservable;
      element.demoArchived = true; element.reservable = false;
    } else {
      assigned.add(element.demoSpaceId);
      if (slot.capacity !== undefined && slot.capacity !== element.demoSpaceCapacity) {
        const activeBookings = data.bookings.filter(booking => booking.elementId === element.id && blocking(booking) && Date.parse(booking.endDatetime) > Date.now());
        if (activeBookings.some(booking => booking.peopleCount > slot.capacity! || booking.source === "floor" && slot.capacity! < (element.capacity ?? 1))
          || hasActiveReservation(element.id) && !activeBookings.length && slot.capacity < (element.capacity ?? 1))
          throw new Error("No se puede reducir la capacidad: el puesto tiene una reserva vinculada que debe protegerse.");
        element.capacity = slot.capacity; element.demoSpaceCapacity = slot.capacity;
        if (element.type === "mesa" && plan.layout?.mode === "automatic" && element.dimensionsCustomized !== true)
          Object.assign(element, newFloorElementSize(element.type, element.label, element.width, element.height, slot.capacity));
      }
      if (slot.zone !== undefined && slot.zone !== element.demoSpaceZone) { element.zone = slot.zone.trim(); element.demoSpaceZone = slot.zone.trim(); }
      element.zone ??= slot.label.replace(/ \d+$/, "");
      if (element.demoArchived && element.demoSpaceReservable !== undefined) {
        element.reservable = element.demoSpaceReservable; delete element.demoSpaceReservable;
      }
      element.demoArchived = false;
      if (element.label === element.demoSpaceLabel) element.label = slot.label;
      element.demoSpaceLabel = slot.label;
    }
  }
  if (createMissing) {
    const dimensions = { mesa: [72,72,4], habitacion: [110,80,2], sala: [130,95,10], plaza: [90,55,1], zona: [150,110,20], silla: [48,48,1], butaca: [52,56,1], custom: [90,72,2] };
    const additions: FloorElement[] = [];
    for (const [slotId, slot] of desired) if (!assigned.has(slotId)) {
      const [width, height, capacity] = dimensions[slot.type], resolvedCapacity = slot.capacity ?? capacity;
      const size = newFloorElementSize(slot.type, slot.label, width, height, resolvedCapacity);
      additions.push({ id: (plan.businessId.startsWith("demo_business_") ? "demo_space_element_" : "space_element_") + slotId, demoSpaceId: slotId, demoSpaceLabel: slot.label,
        ...(slot.capacity === undefined ? {} : { demoSpaceCapacity: slot.capacity }), ...(slot.zone === undefined ? {} : { demoSpaceZone: slot.zone.trim() }),
        demoKind: "physical", demoArchived: false, type: slot.type, label: slot.label, zone: slot.zone?.trim() ?? slot.label.replace(/ \d+$/, ""), x: 0, y: 0, ...size, capacity: resolvedCapacity,
        ...(slot.type === "mesa" ? { dimensionsCustomized: false } : {}), status: "disponible", reservable: true });
    }
    elements.push(...layoutNewFloorElements(additions, elements));
  }

  data.plan = { ...plan, elements };
}

/** Reconcile identifiable representations; keep ambiguous legacy/physical elements and all history. */
export function reconcileBusinessDemoProfessionalPlan(data: BusinessDemoData, createMissing = false): void {
  if (!data.plan) return;
  const people = getBusinessDemoProfessionals(data.config, data.plan.businessId), ids = new Map(people.map(person => [person.id, person]));
  const elements = data.plan.elements.map(element => ({ ...element }));
  const claimed = new Set(elements.filter(element => element.demoStaffId && ids.has(element.demoStaffId)).map(element => element.demoStaffId));
  for (const element of elements) {
    if (element.demoStaffId && !element.demoStaffId.startsWith(data.plan.businessId + "_staff_")) throw new Error("Vínculo del plano DEMO de otra empresa.");
    if (element.demoStaffId || element.demoKind === "physical" || element.demoArchived) continue;
    const history = data.bookings.filter(booking => booking.elementId === element.id && booking.staffId);
    const historyIds = [...new Set(history.map(booking => booking.staffId!).filter(id => id.startsWith(data.plan!.businessId + "_staff_")))];
    let id = historyIds.length === 1 ? historyIds[0] : undefined;
    // Name matching is a one-time legacy bridge only, never the ongoing identity.
    if (!id) {
      const candidates = people.filter(person => !claimed.has(person.id) && normalizedDemoName(person.name) === normalizedDemoName(element.label));
      if (candidates.length === 1 && elements.filter(value => !value.demoStaffId && normalizedDemoName(value.label) === normalizedDemoName(element.label)).length === 1) id = candidates[0].id;
    }
    if (id) {
      element.demoStaffId = id;
      const historicalName = history.find(booking => booking.staffId === id)?.professionalName;
      element.demoKind = element.type === "silla" && element.height === 52
        && (ids.has(id) || historicalName && normalizedDemoName(historicalName) === normalizedDemoName(element.label)) ? "professional" : "physical";
      claimed.add(id);
    }
  }
  const assigned = new Set<string>();
  for (const element of elements) {
    if (!element.demoStaffId) continue;
    const person = ids.get(element.demoStaffId);
    if (!person || assigned.has(element.demoStaffId)) {
      if (element.demoKind === "professional") { element.demoArchived = true; element.reservable = false; }
      else { delete element.demoStaffId; }
      continue;
    }
    assigned.add(person.id);
    if (element.demoKind === "professional") { element.label = person.name; element.demoArchived = false; }
  }
  if (createMissing) {
    const additions: FloorElement[] = [];
    for (const person of people) if (!assigned.has(person.id)) {
      const width = Math.max(90, person.name.length * 8 + 30), id = "demo_professional_element_" + person.id;
      additions.push({ id, type: "silla", label: person.name, capacity: 1, x: 0, y: 0, width, height: 52,
        status: "disponible", reservable: true, demoStaffId: person.id, demoKind: "professional", demoArchived: false });
      assigned.add(person.id);
    }
    elements.push(...layoutNewFloorElements(additions, elements));
  }

  data.plan = { ...data.plan, elements };
  reconcileBusinessDemoPhysicalPlan(data, createMissing);
  if (data.plan?.layout?.mode === "automatic") data.plan = arrangeAutomaticFloorPlan(data.plan);
}

/** Shared company/professional rules used by both DEMO entry paths. */
export function getBusinessDemoProfessionals(config: BusinessConfig, businessId: string): Staff[] {
  const result: Staff[] = [], seen = new Set<string>();
  const services = config.services.filter(service => service.name.trim() && service.duration > 0 && Number.isFinite(service.duration) && service.price >= 0);
  for (const item of config.plantillaItems) for (let index = 0; index < Math.min(item.count, item.staffNames?.length ?? 0); index++) {
    const name = item.staffNames![index]?.trim();
    const id = item.staffIds?.[index] ?? demoNamedId(businessId, "staff", name ?? "");
    if (!name || seen.has(id)) continue;
    seen.add(id);
    const assigned = item.staffServices?.[index] ?? [];
    const serviceIds = assigned.length ? services.filter(service => assigned.some(value => normalizedDemoName(value) === normalizedDemoName(service.name))).map(service => catalogServiceId(businessId, service)) : [];
    result.push({ id, businessId, name, emoji: item.emoji,
      serviceIds, active: assigned.length === 0 || serviceIds.length > 0 });
  }
  return result;
}
export function getBusinessDemoShifts(config: BusinessConfig, dateISO: string, professional?: { id: string; name: string }): { from: number; to: number }[] {
  if (!isValidDemoLocalDate(dateISO)) return [];
  const day = String((new Date(dateISO + "T12:00:00").getDay() + 6) % 7);
  if (!config.activeDays.includes(Number(day))) return [];
  const parseMinutes = (value: string) => Number(value.slice(0,2))*60 + Number(value.slice(3,5));
  const validShifts = (source: Array<{ from: string; to: string; active: boolean }>) => source
    .filter(shift => shift?.active && /^([01]\d|2[0-3]):[0-5]\d$/.test(shift.from) && /^([01]\d|2[0-3]):[0-5]\d$/.test(shift.to))
    .map(shift => ({ from: parseMinutes(shift.from), to: parseMinutes(shift.to) })).filter(shift => shift.from < shift.to);
  const schedule = config.daySchedules?.[day];
  const company = validShifts(schedule ? [schedule.shift1, schedule.shift2] : [{ from: config.openFrom, to: config.openTo, active: true }]);
  if (!professional) return company;
  const legacyId = config.businessId + "_staff_" + professional.name.toLowerCase().replace(/\s+/g,"_").replace(/[^a-z0-9_]/g,"");
  const individual = config.staffSchedules?.[professional.id] ?? config.staffSchedules?.[legacyId];
  if (!individual || individual.useCompanySchedule) return company;
  const shifts = individual.daySchedules?.[day];
  if (!shifts) return [];
  return validShifts([shifts.shift1, shifts.shift2]).flatMap(shift => company
    .map(window => ({ from: Math.max(shift.from, window.from), to: Math.min(shift.to, window.to) }))).filter(shift => shift.from < shift.to);
}

export function businessDemoStorageKey(ownerUserId: string, companyId?: string): string {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ownerUserId))
    throw new Error("La prueba DEMO requiere una identidad autenticada válida.");
  if (companyId !== undefined && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(companyId)) throw new Error("Identificador de empresa DEMO no válido.");
  return `go_owner_business_demo_v1:${ownerUserId.toLowerCase()}${companyId ? ":" + companyId.toLowerCase() : ""}`;
}
/** One owner-scoped local document. No live repositories, tokens or network fallbacks. */
export function createBusinessDemoStore(options: { ownerUserId: string; storage: Storage; canUse: () => boolean; initialConfig: BusinessConfig; companyId?: string; keepBackup?: boolean; serverBookings?: boolean; canonicalBookingActivities?: readonly string[] }) {
  const { ownerUserId, storage, canUse } = options;
  const key = businessDemoStorageKey(ownerUserId, options.companyId);
  const suffix = ownerUserId.toLowerCase() + (options.companyId ? "_" + options.companyId.toLowerCase() : "");
  const businessId = `demo_business_${suffix}`, planId = `demo_plan_${suffix}`;
  const configKeys = ["restaurantBooking", "businessName", "timezone", "address", "cartaUrl", "sectorId", "subId", "plantillaItems", "activeDays", "openFrom", "openTo", "daySchedules", "services", "paymentPolicy", "bookingDepositPercent", "approvalPolicy", "cancelPolicy", "bookingEnabled", "completedSteps", "paymentMethod", "phone", "whatsapp", "staffSchedules", "countryCode", "mobile", "coordinates", "phoneE164", "mobileE164", "whatsappE164"] as const;
  const freshConfig = (): BusinessConfig => ({ ...clone(options.initialConfig), businessId, isBusinessActive: false });
  const fresh = (): BusinessDemoData => ({ version: 1, ownerUserId, config: freshConfig(), plan: null, reservations: [], bookings: [], entries: [], preferences: {}, demoClients: clone(demoClientSeeds) });
  let snapshot = fresh(), loaded = false, observedRevision = -1;
  const usesServerBookings = (config = snapshot.config) => options.serverBookings === true || options.canonicalBookingActivities?.includes(config.subId ?? "") === true;
  type ConfigBatch = { patch: Partial<BusinessConfig>; applied?: Partial<BusinessConfig>; promise: Promise<void>; tail?: Promise<unknown> };
  let configBatch: ConfigBatch | undefined, failedConfigPatch: Partial<BusinessConfig> | undefined;
  let configFailure: unknown;
  let configSave: Promise<void> = Promise.resolve();
  const listeners = new Set<() => void>();
  const assertAllowed = () => { if (!canUse()) throw new Error("El contexto DEMO ya no está autorizado. Vuelve a seleccionar EMPRESA o USUARIO."); };
  const assertBusiness = (id: string) => { if (id !== businessId) throw new Error("La prueba DEMO no puede acceder a una empresa real."); };
  const assertPlan = (id: string) => { if (id !== planId) throw new Error("La prueba DEMO no puede acceder a un plano ajeno."); };
  const publish = (next: BusinessDemoData) => { snapshot = next; observedRevision = (revisions.get(key) ?? 0) + 1; revisions.set(key, observedRevision); for (const listener of listeners) listener(); };
  const enqueue = <T,>(operation: () => Promise<T>): Promise<T> => {
    // A read/transform/floor operation is an ordering barrier for text edits.
    configBatch = undefined;
    const next = (queues.get(key) ?? Promise.resolve()).catch(() => {}).then(async () => { assertAllowed(); return operation(); });
    queues.set(key, next.then(() => undefined, () => undefined)); return next;
  };
  const cleanConfig = (raw: Partial<BusinessConfig>): BusinessConfig => {
    if (raw.businessId !== undefined && raw.businessId !== businessId) assertBusiness(raw.businessId);
    const result = freshConfig();
    for (const field of configKeys) if (field in raw) Object.assign(result, { [field]: clone((raw as Record<string, unknown>)[field] ?? null) });
    result.businessId = businessId; result.isBusinessActive = false;
    if (result.sectorId === "restauracion") for (const item of result.plantillaItems) {
      if (item.capacity !== undefined && !isPositiveResourceCapacity(item.capacity)) throw new Error("La capacidad por puesto debe ser un número entero positivo.");
      if (item.zone !== undefined && (typeof item.zone !== "string" || !item.zone.trim())) throw new Error("Indica la zona del grupo.");
    }
    if (raw.catalogProducts) result.catalogProducts = clone(raw.catalogProducts);
    if (raw.catalogAssociations) result.catalogAssociations = clone(raw.catalogAssociations);
    result.plantillaItems = ensureBusinessDemoStaffIds(result.plantillaItems, businessId);
    // Preserve individual schedules stored under the older name-derived UI key.
    for (const person of getBusinessDemoProfessionals(result, businessId)) {
      const legacy = businessId + "_staff_" + person.name.toLowerCase().replace(/\s+/g, "_").replace(/[^a-z0-9_]/g, "");
      if (result.staffSchedules?.[legacy] && !result.staffSchedules[person.id]) result.staffSchedules[person.id] = clone(result.staffSchedules[legacy]);
    }
    return result;
  };
  const reservationBookingId = (reservation: DemoReservation) => reservation.bookingId ?? `demo_floor_booking_${options.companyId ? businessId + "_" : ""}${reservation.id}`;
  const bookingForReservation = (reservation: DemoReservation): DemoBooking => {
    const start = stamp(reservation.dateISO ?? "", reservation.time), duration = reservation.durationMinutes ?? 30;
    return { id: reservationBookingId(reservation), businessId,
      bookableItemId: reservation.serviceId ?? "demo_floor_service", services: reservation.services && clone(reservation.services), designSelections: reservation.designSelections && clone(reservation.designSelections), customerId: reservation.customerId ?? ownerUserId,
      staffId: reservation.staffId, elementId: reservation.elementId, professionalName: reservation.professionalName,
      startDatetime: start, endDatetime: reservation.endDatetime ?? addMinutes(start, duration), unitsReserved: 1, peopleCount: 1,
      status: reservation.status === "cancelada" ? "CANCELLED" : reservation.status === "confirmada" ? "CONFIRMED" : "HOLD",
      // A manual pending request is not an expiring interactive HOLD.
      ...(reservation.status === "pendiente" ? { holdExpiresAt: "9999-12-31T23:59:59.000Z" } : {}),
      paymentStatus: "none", notes: reservation.notes, createdAt: reservation.createdAt, source: "floor" };
  };
  const entryFor = (reservation: DemoReservation, data: BusinessDemoData): GoEntry => {
    const booking = data.bookings.find(item => item.id === reservation.bookingId || item.elementId === reservation.elementId && item.id === reservationBookingId(reservation));
    return { id: `demo_booking_${reservation.id}`, reservationId: reservation.id, type: "GO_RESERVA", kind: "received", intentKey: "reservas",
      intentLabel: booking?.serviceTitle ?? data.plan?.elements.find(element => element.id === reservation.elementId)?.label ?? "Reserva",
      color: "#3D9A84", place: data.config.address, date: reservation.date, dateISO: reservation.dateISO ?? "", time: reservation.time,
      endTime: (reservation.endDatetime ?? booking?.endDatetime)?.slice(11,16), duration: String(reservation.durationMinutes ?? 30),
      contactName: reservation.customerName === "Cliente DEMO local" ? "" : reservation.customerName, phone: booking?.receipt?.customerPhone || "", estado: booking?.changeProposal ? booking.changeProposal.proposedBy === "customer" ? "propuesto" : "propuesta_pendiente" : reservation.status === "confirmada" ? "aceptado" : reservation.status === "cancelada" ? "rechazado" : "pendiente",
      bookingCatalog: booking?.catalogSnapshot, bookingServices:booking?.services ?? reservation.services,
      bookingDesignSelections: booking?.designSelections ?? reservation.designSelections,
      bookingTotalPrice: booking?.totalPrice, bookingCurrency: booking?.currency, bookingPerspective:"business",
      bookingPaymentTerms: booking?.paymentTermsSnapshot, bookingPaymentStatus: booking?.paymentStatus,
      bookingStatus: reservation.status, changeProposal: booking?.changeProposal, createdAt: reservation.createdAt, notes: reservation.notes, businessId, ownerUserId,
      serviceId: reservation.serviceId ?? booking?.bookableItemId, staffId: reservation.staffId ?? booking?.staffId,
      professionalName: reservation.professionalName ?? booking?.professionalName, demoLocal: true,
      // Both calendar perspectives need the same current interval key. Historical
      // manual bookings derive it from their existing record, without writing it.
      slotKey: booking?.slotKey ?? (booking ? [businessId, booking.staffId ?? "any", booking.startDatetime.slice(0,10), booking.startDatetime.slice(11,16), booking.endDatetime.slice(11,16)].join("|") : undefined),
      startDatetime: booking?.startDatetime, endDatetime: reservation.endDatetime ?? booking?.endDatetime,
      ...(reservation.changeProposal ? {changeProposal:reservation.changeProposal,estado:"propuesta_pendiente"} : {}) } as GoEntry;
  };
  const refreshPlanStatuses = (data: BusinessDemoData) => {
    if (!data.plan) return;
    // Overview status only. Temporal availability is computed from dated intervals by the DEMO repository.
    data.plan.elements = data.plan.elements.map(element => {
      const booked = data.reservations.some(reservation => reservation.elementId === element.id && reservation.status !== "cancelada");
      return booked && ["disponible", "reservado"].includes(element.status) ? { ...element, status: "reservado" } : !booked && element.status === "reservado" ? { ...element, status: "disponible" } : element;
    });
  };
  const decode = (raw: string): BusinessDemoData => {
      const parsed = JSON.parse(raw) as BusinessDemoData;
      if (parsed.version !== 1 || parsed.ownerUserId !== ownerUserId || !parsed.config || !Array.isArray(parsed.config.services)
        || !Array.isArray(parsed.config.plantillaItems) || !Array.isArray(parsed.config.activeDays) || !Array.isArray(parsed.config.completedSteps)
        || !Array.isArray(parsed.reservations) || !Array.isArray(parsed.entries) || !parsed.preferences || typeof parsed.preferences !== "object"
        || parsed.bookings !== undefined && !Array.isArray(parsed.bookings)) throw new Error("Los datos DEMO no se pueden leer. Se conservan sin sobrescribir.");
      if (parsed.plan) { assertBusiness(parsed.plan.businessId); assertPlan(parsed.plan.id); }
      const clients = parsed.demoClients ?? clone(demoClientSeeds);
      if (!Array.isArray(clients) || clients.length !== demoClientSeeds.length || clients.some((client, index) =>
        !client || client.id !== demoClientSeeds[index].id || client.name !== demoClientSeeds[index].name
        || typeof client.favorite !== "boolean" || typeof client.observations !== "string" || client.observations.length > 500
        || typeof client.servicePreferences !== "string" || client.servicePreferences.length > 500
        || Object.keys(client).some(field => !["id", "name", "favorite", "observations", "servicePreferences"].includes(field))))
        throw new Error("Las fichas DEMO no se pueden leer. Se conservan sin sobrescribir.");
      for (const reservation of parsed.reservations) { assertPlan(reservation.planId); if (reservation.customerId !== undefined && reservation.customerId !== ownerUserId) throw new Error("Reserva DEMO de otra identidad."); }
      for (const entry of parsed.entries) { const value = entry as GoEntry & { ownerUserId?: string }; if (value.ownerUserId !== undefined && value.ownerUserId !== ownerUserId || value.businessId !== undefined && value.businessId !== businessId) throw new Error("Ficha DEMO de otra empresa o identidad."); }
      // Preserve IDs already persisted by earlier builds of the same DEMO company.
      if (options.companyId && parsed.bookings) for (const reservation of parsed.reservations) {
        const existing = parsed.bookings.find(booking => booking.id === `demo_floor_booking_${reservation.id}`);
        if (!reservation.bookingId && existing) reservation.bookingId = existing.id;
      }
      const bookings = parsed.bookings ?? parsed.reservations.filter(r => r.dateISO).map(bookingForReservation);
      for (const booking of bookings) { assertBusiness(booking.businessId); if (booking.customerId !== ownerUserId) throw new Error("Reserva DEMO de otra identidad."); }
      const data = { ...parsed, bookings, demoClients: clients, config: cleanConfig(parsed.config) };
      reconcileBusinessDemoProfessionalPlan(data);
      return data;
  };
  const ensureLoaded = async (refresh = false) => {
    // A previous bundle/store instance may have committed after our last notification.
    // Mutations and explicit reloads always read the durable document, not only this module's cache.
    if (loaded && !refresh) return;
    const raw = await storage.getItem(key); assertAllowed();
    if (raw !== null) {
      snapshot = decode(raw);
    } else if (refresh) snapshot = fresh();
    loaded = true; observedRevision = revisions.get(key) ?? 0;
  };
  const change = <T,>(update: (data: BusinessDemoData) => { data: BusinessDemoData; result: T }) => enqueue(async () => {
    // Refresh inside the per-owner queue: another mounted adapter cannot overwrite a newer committed document.
    const previous = snapshot;
    await ensureLoaded(true); const { data: next, result } = update(clone(snapshot)); assertAllowed();
    // Reconciliation and revisiting a completed step often produce no change.
    // Keep the fresh server snapshot, without another backup, PUT or notification.
    if (JSON.stringify(next) === JSON.stringify(snapshot)) {
      if (JSON.stringify(previous) !== JSON.stringify(next)) publish(next);
      return result;
    }
    const floorChanged = next.plan && floorPlanPersistenceSignature(next.plan) !== floorPlanPersistenceSignature(snapshot.plan);
    if (next.plan && floorChanged) {
      next.plan.persistenceRevision = (snapshot.plan?.persistenceRevision ?? 0) + 1;
    }
    if(usesServerBookings(next.config) && JSON.stringify(snapshot.bookings)!==JSON.stringify(next.bookings)){
      await (await import("./registeredBookingRepository")).validateRegisteredBookingChanges({ownerUserId,businessId},snapshot,next);assertAllowed();
    }
    if (options.keepBackup) { await storage.setItem(key + ":backup", JSON.stringify(snapshot)); assertAllowed(); }
    const serialized = JSON.stringify(next);
    await storage.setItem(key, serialized); assertAllowed();
    if (floorChanged) {
      const acknowledged = await storage.getItem(key); assertAllowed();
      if (acknowledged !== serialized) throw new Error("No se pudo verificar el plano almacenado. Tus cambios siguen pendientes en el editor.");
    }
    publish(next); return result;
  });
  const simpleChange = (update: (data: BusinessDemoData) => BusinessDemoData) => change(data => ({ data: update(data), result: undefined }));
  const syncEntries = (data: BusinessDemoData) => { data.entries = data.reservations.map(reservation => entryFor(reservation, data)); refreshPlanStatuses(data); };
  const copyPatch = (patch: Partial<BusinessConfig>): Partial<BusinessConfig> => Object.fromEntries(
    Object.entries(patch).map(([field, value]) => [field, value === undefined ? undefined : clone(value)]),
  );
  const updateConfig = (patch: Partial<BusinessConfig>): Promise<void> => {
    if (configBatch && queues.get(key) === configBatch.tail) { Object.assign(configBatch.patch, copyPatch(patch)); return configBatch.promise; }
    const batch: ConfigBatch = { patch: copyPatch(patch), promise: Promise.resolve() };
    const saving = simpleChange(data => {
      if (configBatch === batch) configBatch = undefined;
      batch.applied = { ...failedConfigPatch, ...batch.patch };
      data.config = cleanConfig({ ...data.config, ...batch.applied });
      reconcileBusinessDemoProfessionalPlan(data, true); syncEntries(data); return data;
    });
    batch.tail = queues.get(key);
    batch.promise = saving.then(() => { failedConfigPatch = undefined; configFailure = undefined; }, error => {
      // Retain failed edits for an explicit retry; never turn a failed save into
      // a successful navigation merely because the serialization queue drained.
      failedConfigPatch = { ...failedConfigPatch, ...(batch.applied ?? batch.patch) };
      configFailure = error;
      throw error;
    });
    configBatch = batch; configSave = batch.promise; return batch.promise;
  };
  const freezeSnapshot = <T,>(value: T): T => {
    if (value && typeof value === "object" && !Object.isFrozen(value)) {
      for (const child of Object.values(value)) freezeSnapshot(child);
      Object.freeze(value);
    }
    return value;
  };
  const api = {
    ownerUserId, businessId, planId, documentKey: options.companyId ?? "legacy", reservationBookingId, get serverBookings(){ return usesServerBookings(); },
    getSnapshot: () => { assertAllowed(); return freezeSnapshot(snapshot); },
    // Validate an old document without entering its I/O queue (the remote adapter may already be loading that key).
    validateSnapshot: (raw: string) => { assertAllowed(); return clone(decode(raw)); },
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    load: () => enqueue(async () => { await ensureLoaded(true); assertAllowed(); return clone(snapshot); }),
    updateConfig,
    flushConfig: async () => {
      for (;;) {
        const saving = configSave;
        configBatch = undefined;
        try { await saving; } catch { /* Retry the retained configuration patch below. */ }
        if (saving !== configSave) continue; // An edit arrived while awaiting its predecessor.
        if (failedConfigPatch) {
          // A conflict needs review, not an automatic overwrite of another device.
          if ((configFailure as { status?: number } | undefined)?.status === 409) throw configFailure;
          await updateConfig({});
          continue;
        }
        assertAllowed(); return;
      }
    },
    transformConfig: (update: (config: BusinessConfig) => BusinessConfig) => simpleChange(data => { data.config = cleanConfig(update(data.config)); reconcileBusinessDemoProfessionalPlan(data, true); syncEntries(data); return data; }),
    reset: () => simpleChange(() => fresh()),
    importSnapshot: (value: BusinessDemoData) => simpleChange(() => { const next = decode(JSON.stringify(value)); syncEntries(next); return next; }),
    restoreBackup: () => enqueue(async () => {
      const raw = await storage.getItem(key + ":backup"); assertAllowed();
      if (!raw) throw new Error("No hay una versión anterior guardada.");
      const previous = decode(raw); assertAllowed();
      await storage.setItem(key, JSON.stringify(previous)); assertAllowed(); publish(previous);
    }),
    loadFloorPlan: (id: string) => enqueue(async () => { assertBusiness(id); await ensureLoaded(true); assertAllowed(); return clone(snapshot.plan); }),
    saveFloorPlan: (plan: FloorPlan) => change(data => {
      assertBusiness(plan.businessId); assertPlan(plan.id);
      if (data.config.sectorId === "restauracion" && plan.elements.some(element => element.reservable && !element.demoArchived && !isPositiveResourceCapacity(element.capacity)))
        throw new Error("Cada puesto reservable necesita una capacidad entera y mayor que cero.");
      if (data.config.sectorId === "restauracion") {
        const active = data.bookings.filter(booking => blocking(booking) && Date.parse(booking.endDatetime) > Date.now());
        for (const booking of active) if (booking.elementId) {
          const next = plan.elements.find(element => element.id === booking.elementId);
          if (!next || !next.reservable || next.demoArchived || (next.capacity ?? 0) < booking.peopleCount
            || booking.source === "floor" && (next.capacity ?? 0) < (data.plan?.elements.find(element => element.id === booking.elementId)?.capacity ?? 1))
            throw new Error("La reserva vinculada impide eliminar el puesto o reducir su capacidad.");
        }
        for (const reservation of data.reservations) if (reservation.status !== "cancelada" && (!reservation.dateISO
          || Date.parse(reservation.endDatetime ?? addMinutes(stamp(reservation.dateISO,reservation.time),reservation.durationMinutes ?? 30)) > Date.now())
          && !active.some(booking => booking.elementId === reservation.elementId)) {
          const next = plan.elements.find(element => element.id === reservation.elementId), previous = data.plan?.elements.find(element => element.id === reservation.elementId);
          if (!next || !next.reservable || next.demoArchived || (next.capacity ?? 0) < (previous?.capacity ?? 1))
            throw new Error("La reserva vinculada impide eliminar el puesto o reducir su capacidad sin verificar sus comensales.");
        }
      }
      if ((plan.persistenceRevision ?? 0) !== (data.plan?.persistenceRevision ?? 0)) {
        if (floorPlanPersistenceSignature(plan) === floorPlanPersistenceSignature(data.plan)) return { data, result: data.plan! };
        throw Object.assign(new Error("El plano se ha actualizado desde otra pantalla. Tus cambios se conservan en el editor; vuelve a cargar la última versión antes de guardar."), { code: "FLOOR_PLAN_CONFLICT" });
      }
      const retained = data.plan?.elements.filter(element => element.demoArchived && !plan.elements.some(next => next.id === element.id)) ?? [];
      data.plan = { ...clone(plan), elements: [...clone(plan.elements), ...retained] };
      reconcileBusinessDemoProfessionalPlan(data, true); syncEntries(data); return { data, result: data.plan! };
    }).then(plan => clone(plan)),
    reconcileProfessionalPlan: () => change(data => {
      data.plan ??= { id: planId, businessId, layout: { mode: "automatic", version: 2, aspect: 1 }, elements: [], updatedAt: Date.now() };
      reconcileBusinessDemoProfessionalPlan(data, true); syncEntries(data); return { data, result: data.plan! };
    }).then(plan => clone(plan)),
    classifyLegacyElement: (elementId: string, kind: "professional" | "physical") => simpleChange(data => {
      const element = data.plan?.elements.find(value => value.id === elementId);
      if (!["professional", "physical"].includes(kind) || !element || element.demoStaffId) throw new Error("El elemento ya tiene una identidad asignada o no existe.");
      element.demoKind = kind;
      if (kind === "professional") { element.demoArchived = true; element.reservable = false; }
      syncEntries(data); return data;
    }),
    loadReservations: (id: string) => enqueue(async () => { assertPlan(id); await ensureLoaded(true); assertAllowed(); return clone(snapshot.reservations); }),
    saveReservations: (id: string, reservations: DemoReservation[]) => simpleChange(data => {
      assertPlan(id);
      const professionals = getBusinessDemoProfessionals(data.config, businessId);
      const normalizedReservations = reservations.map(reservation => {
        if (reservation.customerId !== undefined && reservation.customerId !== ownerUserId) throw new Error("Reserva DEMO de otra identidad.");
        const previous = data.reservations.find(value => value.id === reservation.id);
        const element = data.plan?.elements.find(value => value.id === reservation.elementId);
        const professional = professionals.find(person => businessDemoProfessionalElement(data, person)?.id === element?.id);
        return { ...clone(reservation), customerId: ownerUserId, serviceId: reservation.serviceId ?? previous?.serviceId, services: clone(reservation.services ?? previous?.services ?? null) ?? undefined, designSelections: clone(previous?.designSelections ?? reservation.designSelections ?? null) ?? undefined, durationMinutes: reservation.durationMinutes ?? previous?.durationMinutes ?? 30,
          staffId: reservation.staffId ?? previous?.staffId ?? (previous ? undefined : professional?.id),
          professionalName: reservation.professionalName ?? previous?.professionalName ?? (previous ? undefined : professional?.name) };
      });
      for (const reservation of normalizedReservations) {
        assertPlan(reservation.planId);
        if (!data.plan?.elements.some(element => element.id === reservation.elementId)) throw new Error("La reserva DEMO necesita un espacio guardado en su plano.");
        const proposed = bookingForReservation(reservation);
        if (!isValidDemoLocalInterval(proposed.startDatetime, proposed.endDatetime, reservation.durationMinutes ?? 30)) throw new Error("La reserva DEMO necesita una fecha y duración válidas.");
        const previous = data.reservations.find(existing => existing.id === reservation.id);
        const previousBooking = previous && bookingForReservation(previous);
        const selectionChanged = !previousBooking || proposed.startDatetime !== previousBooking.startDatetime || proposed.endDatetime !== previousBooking.endDatetime
          || proposed.bookableItemId !== previousBooking.bookableItemId || JSON.stringify(proposed.services ?? null) !== JSON.stringify(previousBooking.services ?? null) || proposed.staffId !== previousBooking.staffId || proposed.elementId !== previousBooking.elementId;
        const canonicalBooking=data.bookings.find(value=>value.id===proposed.id);
        if(selectionChanged && canonicalBooking?.source==="customer")throw new Error("Reserva de puesto DEMO: utiliza Proponer cambio para modificarla; conserva su horario hasta el acuerdo.");
        if (reservation.status !== "cancelada" && selectionChanged) {
          if (Date.parse(proposed.startDatetime) <= Date.now()) throw new Error("Elige una hora futura para la nueva reserva DEMO.");
          const element = data.plan!.elements.find(value => value.id === reservation.elementId)!;
          if (data.config.sectorId && businessDemoElementRequiresReview(element)) throw new Error("Revisa este elemento antiguo del plano antes de asignar nuevas reservas.");
          if (element.demoArchived || !element.reservable || ["bloqueado","ocupado","mantenimiento"].includes(element.status)) throw new Error("Este puesto DEMO no admite una nueva reserva.");
          const professional = proposed.staffId ? professionals.find(person => person.id === proposed.staffId)
            : professionals.find(person => businessDemoProfessionalElement(data, person)?.id === element.id);
          if (proposed.staffId && !professional || professional && !professional.active) throw new Error("Profesional DEMO no disponible para una nueva reserva.");
          if (professional) {
            // Bind old unassigned appointments only when their interval/resource changes, never for a state-only edit.
            reservation.staffId ??= professional.id;
            reservation.professionalName ??= professional.name;
            proposed.staffId = reservation.staffId;
            const assigned = businessDemoProfessionalElement(data, professional);
            if (assigned?.id !== element.id) throw new Error("El profesional no corresponde a este puesto DEMO.");
          }
          if (reservation.serviceId && reservation.serviceId !== "demo_floor_service") {
            const ids = reservation.services?.map(value => value.id) ?? [reservation.serviceId];
            const services = ids.map(id => data.config.services.find(value => catalogServiceId(businessId,value) === id));
            if(services.some(service=>service?.timing?.configurationStatus==="pending"||service?.timing?.mode==="phases"||service?.timing?.professionalTimings))throw new Error("Las reservas por fases requieren el motor de servidor; no se crea una reserva local incompatible.");
            if (!ids.length || ids[0] !== reservation.serviceId || new Set(ids).size !== ids.length
              || services.some(service => !service || service.price < 0)
              || services.reduce((total, service) => total + (service?.duration ?? 0), 0) !== reservation.durationMinutes
              || professional && professional.serviceIds?.length && ids.some(id => !professional.serviceIds!.includes(id)))
              throw new Error("Servicio o duración DEMO no disponible para este profesional.");
          }
          const start = Number(reservation.time.slice(0,2))*60 + Number(reservation.time.slice(3,5));
          const end = Number(proposed.endDatetime.slice(11,13))*60 + Number(proposed.endDatetime.slice(14,16));
          if (proposed.startDatetime.slice(0,10) !== proposed.endDatetime.slice(0,10)
            || !getBusinessDemoShifts(data.config,reservation.dateISO!,professional).some(shift => start >= shift.from && end <= shift.to))
            throw new Error("Esta hora no está dentro del turno configurado de la empresa y del profesional.");
        }
        if (reservation.status !== "cancelada") {
          const other = data.bookings.find(booking => booking.id !== proposed.id && blocking(booking)
            && (booking.elementId === proposed.elementId || proposed.staffId && booking.staffId === proposed.staffId) && overlaps(booking, proposed));
          if (other) throw new Error("Este espacio o profesional ya está reservado a esa hora.");
        }
      }
      const proposedBookings = normalizedReservations.filter(reservation => reservation.status !== "cancelada").map(bookingForReservation);
      for (let index = 0; index < proposedBookings.length; index++) for (const other of proposedBookings.slice(index + 1)) {
        const candidate = proposedBookings[index];
        if ((candidate.elementId === other.elementId || candidate.staffId && candidate.staffId === other.staffId) && overlaps(candidate, other))
          throw new Error("Este espacio o profesional ya está reservado a esa hora.");
      }
      // Preserve reservations committed concurrently through the customer adapter.
      const concurrent = data.reservations.filter(r => !normalizedReservations.some(next => next.id === r.id));
      data.reservations = [...normalizedReservations, ...concurrent];
      for (const reservation of data.reservations) {
        const proposed = bookingForReservation(reservation), index = data.bookings.findIndex(booking => booking.id === proposed.id);
        if (index < 0) data.bookings.push(proposed); else {
          const previous=data.bookings[index];
          data.bookings[index]={...previous,...proposed,source:previous.source ?? proposed.source,paymentStatus:previous.paymentStatus};
          if(proposed.status==="CANCELLED" && previous.changeProposal){data.bookings[index].changeHistory=[...(previous.changeHistory ?? []),{proposal:previous.changeProposal,outcome:"cancelled",actor:"business",at:Date.now()}];delete data.bookings[index].changeProposal;}
        }
      }
      syncEntries(data); return data;
    }),
    transactBookings: <T,>(update: (data: BusinessDemoData) => T) => change(data => {
      const result = update(data);
      for (const booking of data.bookings) { assertBusiness(booking.businessId); if (booking.customerId !== ownerUserId) throw new Error("Reserva DEMO de otra identidad."); }
      for (const reservation of data.reservations) assertPlan(reservation.planId);
      syncEntries(data); return { data, result };
    }),
    updateEntries: (update: GoEntry[] | ((entries: GoEntry[]) => GoEntry[])) => simpleChange(data => {
      const entries = typeof update === "function" ? update(clone(data.entries)) : update;
      const existing = new Set(data.entries.map(entry => entry.id));
      if (entries.some(entry => !existing.has(entry.id))) throw new Error("La agenda DEMO solo admite sus reservas locales.");
      data.reservations = data.reservations.map(reservation => {
        const entry = entries.find(item => item.reservationId === reservation.id);
        const negotiating = entry?.estado === "propuesto" || entry?.estado === "propuesta_pendiente";
        const status = !entry || entry.deleted || entry.estado === "rechazado" ? "cancelada" : negotiating ? reservation.status : entry.estado === "aceptado" ? "confirmada" : "pendiente";
        const id = reservationBookingId(reservation);
        data.bookings = data.bookings.map(booking => {
          if (booking.id !== id) return booking;
          const next = { ...booking, status: status === "cancelada" ? "CANCELLED" as const : negotiating ? booking.status : status === "confirmada" ? "CONFIRMED" as const : "HOLD" as const };
          if (status === "cancelada" && booking.changeProposal) {
            next.changeHistory = [...(booking.changeHistory ?? []), { proposal: clone(booking.changeProposal), outcome: "cancelled", actor: "business", at: Date.now() }];
            delete next.changeProposal;
          }
          return next;
        });
        return { ...reservation, status };
      });
      syncEntries(data); return data;
    }),
    preferences: {
      getItem: (name: string) => enqueue(async () => { if (!preferenceKeys.has(name)) throw new Error("Preferencia ajena al entorno DEMO."); await ensureLoaded(true); assertAllowed(); return snapshot.preferences[name] ?? null; }),
      setItem: (name: string, value: string) => simpleChange(data => { if (!preferenceKeys.has(name)) throw new Error("Preferencia ajena al entorno DEMO."); data.preferences[name] = value; return data; }),
    },
    updateDemoClient: (id: string, patch: Partial<Pick<DemoBusinessClient, "favorite" | "observations" | "servicePreferences">>) => simpleChange(data => {
      if (!demoClientSeeds.some(client => client.id === id) || !patch || Object.keys(patch).some(key => !["favorite", "observations", "servicePreferences"].includes(key))
        || patch.favorite !== undefined && typeof patch.favorite !== "boolean"
        || patch.observations !== undefined && (typeof patch.observations !== "string" || patch.observations.length > 500)
        || patch.servicePreferences !== undefined && (typeof patch.servicePreferences !== "string" || patch.servicePreferences.length > 500))
        throw new Error("Ficha DEMO no válida.");
      data.demoClients = data.demoClients.map(client => client.id === id ? { ...client, ...patch } : client);
      return data;
    }),
  };
  return api;
}
export type BusinessDemoStore = ReturnType<typeof createBusinessDemoStore>;


/** Valid persisted setup, shared by Landing, company UI and the private DEMO catalogue. */
export function getBusinessDemoSetupState(config: BusinessConfig, plan?: FloorPlan | null) {
  const marked = new Set(config.completedSteps ?? []);
  const usesFloorPlan = businessActivityUsesFloorPlan(config.sectorId);
  // Persisted step IDs remain stable: 6 is the historical plan step, 5 policy, 7 review.
  const stepOrder = usesFloorPlan ? [0, 1, 2, 3, 4, 6, 5, 7] : [0, 1, 2, 3, 4, 5, 7];
  const validTime = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
  const validShift = (shift?: { from: string; to: string; active: boolean }) => !!shift?.active && validTime(shift.from) && validTime(shift.to) && shift.from < shift.to;
  const coordinates = config.coordinates;
  const located = !!config.address?.trim() || !!coordinates && Number.isFinite(coordinates.latitude) && Number.isFinite(coordinates.longitude)
    && Math.abs(coordinates.latitude) <= 90 && Math.abs(coordinates.longitude) <= 180;
  const schedule = !!config.activeDays?.length && config.activeDays.every(day => {
    if (!Number.isInteger(day) || day < 0 || day > 6) return false;
    const entry = config.daySchedules?.[String(day)];
    return entry ? [entry.shift1,entry.shift2].filter(shift=>shift?.active).length > 0 && [entry.shift1,entry.shift2].filter(shift=>shift?.active).every(validShift) : validTime(config.openFrom) && validTime(config.openTo) && config.openFrom < config.openTo;
  });
  // Existing requirements, individually identified; optional fields stay optional.
  const missingFields: string[][] = [[], [], [], [], [], [], [], []];
  const requireField = (step: number, valid: boolean, field: string) => { if (!valid) missingFields[step].push(field); };
  requireField(0, !!config.businessName?.trim(), "businessName");
  requireField(0, !!config.sectorId, "sector");
  requireField(0, !!config.subId, "activity");
  requireField(1, located, "location");
  requireField(2, !!config.activeDays?.length, "activeDays");
  if (config.activeDays?.length) requireField(2, schedule, "schedule");
  const foodPickup = config.sectorId === "alimentacion";
  if (!foodPickup) requireField(3, !!config.services?.length, "services");
  for (const [index, service] of (foodPickup ? [] : config.services ?? []).entries()) {
    const field = (name: string) => name + ":" + (index + 1);
    requireField(3, !!service.name?.trim(), field("serviceName"));
    requireField(3, Number.isFinite(service.duration) && service.duration > 0, field("serviceDuration"));
    requireField(3, Number.isFinite(service.price) && service.price >= 0, field("servicePrice"));
    requireField(3, service.capacity === undefined || Number.isInteger(service.capacity) && service.capacity > 0, field("serviceCapacity"));
  }
  if (!foodPickup) requireField(4, !!config.plantillaItems?.some(item => item.count > 0), "spaces");
  requireField(5, marked.has(5), "bookingReview");
  for (const [index, value] of [config.paymentPolicy, config.approvalPolicy, config.cancelPolicy].entries())
    requireField(5, Number.isInteger(value) && value >= 0 && value <= (index === 0 || index === 2 ? 2 : 1), ["paymentPolicy", "approvalPolicy", "cancelPolicy"][index]);
  if (config.paymentPolicy === 2) requireField(5, Number.isInteger(config.bookingDepositPercent) && config.bookingDepositPercent! >= 1 && config.bookingDepositPercent! <= 99, "deposit");
  if (usesFloorPlan)
    requireField(6, plan === undefined ? marked.has(6) : !!plan?.elements.length && plan.businessId === config.businessId, "floorPlan");
  requireField(7, marked.has(7), "publishReview");
  const validSteps = missingFields.map(fields => fields.length === 0);
  // Suggested defaults are not completed work: each DEMO step must be reviewed
  // and saved for this business. A checkmark alone never makes invalid data ready.
  const steps = validSteps.map((valid, index) => valid && (!config.businessId?.startsWith("demo_business_") || marked.has(index) || index === 6 && !usesFloorPlan));
  const completed = stepOrder.filter(index => steps[index]).length;
  const total = stepOrder.length;
  const firstIncomplete = stepOrder.find(index => !steps[index]);
  const nextStep = firstIncomplete ?? 0;
  return { steps, stepOrder, missingFields, completed, total, ready: completed === total, nextStep,
    nextStepPosition: Math.max(0, stepOrder.indexOf(nextStep)) };
}
