import { captureAuthIdentity, isAuthIdentityCurrent } from "@/lib/authSession";
import { getOwnedBusinesses } from "./booking";
import AsyncStorage from "@react-native-async-storage/async-storage";

// ── Types ──────────────────────────────────────────────────────────────────────

export type FloorElementType =
  | "mesa"
  | "habitacion"
  | "sala"
  | "plaza"
  | "zona"
  | "silla"
  | "butaca"
  | "custom";

export type FloorElementStatus =
  | "disponible"
  | "reservado"
  | "ocupado"
  | "bloqueado"
  | "mantenimiento"
  | "pendiente";

export type FloorElement = {
  id: string;
  type: FloorElementType;
  label: string;
  number?: string;
  capacity?: number;
  zone?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  status: FloorElementStatus;
  reservable: boolean;
  color?: string;
  /** Local DEMO linkage; physical resources and historical representations stay distinct. */
  demoStaffId?: string;
  /** Stable configuration slot; older resource IDs and placed positions are retained. */
  demoSpaceId?: string;
  demoSpaceLabel?: string;
  /** Last group values applied; individual floor customizations survive unchanged group settings. */
  demoSpaceCapacity?: number;
  demoSpaceZone?: string;
  demoSpaceReservable?: boolean;
  demoKind?: "professional" | "physical";
  demoArchived?: boolean;
  /** Configuration group for layout only; never changes resource identity. */
  layoutGroup?: string;
  /** True after an owner resize; automatic table sizing must preserve these dimensions. */
  dimensionsCustomized?: boolean;
};

export type FloorPlan = {
  id: string;
  businessId: string;
  /** Absent on legacy plans: preserve them until their owner confirms arrangement. */
  layout?: { mode: "automatic" | "manual"; version?: number; aspect?: number };
  /** Optional legal/operational cap, never higher than the sum of free tables. */
  occupancyLimit?: number;
  backgroundImage?: string;
  elements: FloorElement[];
  updatedAt: number;
  /** Durable optimistic revision; independent from clocks and viewport fitting. */
  persistenceRevision?: number;
};

export type FloorReservation = {
  id: string;
  planId: string;
  elementId: string;
  customerName: string;
  date: string;
  time: string;
  notes?: string;
  status: "pendiente" | "confirmada" | "cancelada";
  createdAt: number;
};

// ── Defaults ───────────────────────────────────────────────────────────────────

export const STATUS_COLORS: Record<FloorElementStatus, string> = {
  disponible:   "#22C55E",
  reservado:    "#3B82F6",
  ocupado:      "#EF4444",
  bloqueado:    "#6B7280",
  mantenimiento:"#F59E0B",
  pendiente:    "#A78BFA",
};

export const STATUS_LABELS: Record<FloorElementStatus, string> = {
  disponible:   "Free",
  reservado:    "Reserved",
  ocupado:      "Occupied",
  bloqueado:    "Blocked",
  mantenimiento:"Manten.",
  pendiente:    "Pendiente",
};

export const ELEMENT_DEFAULTS: Record<FloorElementType, Partial<FloorElement>> = {
  mesa:       { width: 72,  height: 72,  capacity: 4  },
  habitacion: { width: 110, height: 80,  capacity: 2  },
  sala:       { width: 130, height: 95,  capacity: 10 },
  plaza:      { width: 90,  height: 55,  capacity: 1  },
  zona:       { width: 150, height: 110, capacity: 20 },
  silla:      { width: 48,  height: 48,  capacity: 1  },
  butaca:     { width: 52, height: 56, capacity: 1 },
  custom:     { width: 90,  height: 72,  capacity: 2  },
};

export const ELEMENT_ICONS: Record<FloorElementType, string> = {
  mesa:       "utensils",
  habitacion: "home",
  sala:       "grid",
  plaza:      "square",
  zona:       "map",
  silla:      "user",
  butaca:     "square",
  custom:     "star",
};

export const ELEMENT_LABELS: Record<FloorElementType, string> = {
  mesa:       "Mesa",
  habitacion: "Habitación",
  sala:       "Sala",
  plaza:      "Plaza",
  zona:       "Zona",
  silla:      "Silla",
  butaca:     "Butaca",
  custom:     "Custom",
};

/** Physical resource glyphs from the existing installed MaterialCommunityIcons set. */
export const PHYSICAL_ELEMENT_ICONS = { mesa: "table-furniture", silla: "chair-school", butaca: "seat" } as const;
export type PhysicalSeatType = keyof typeof PHYSICAL_ELEMENT_ICONS;

// ── Storage ────────────────────────────────────────────────────────────────────

const STORAGE_KEY = "go_floor_plan_v1";
const RESERVATIONS_KEY = "go_floor_reservations_v1";

async function ownedFloorScope(businessId: string) {
  const identity = await captureAuthIdentity();
  if (!identity || !businessId || businessId === "my_business") throw new Error("Selecciona una empresa autorizada para consultar su plano.");
  const owned = await getOwnedBusinesses(identity.userId);
  if (!owned.some(b => b.id === businessId) || !await isAuthIdentityCurrent(identity)) throw new Error("No tienes acceso a esta empresa.");
  return { identity, key: STORAGE_KEY + ":" + encodeURIComponent(identity.userId) + ":" + encodeURIComponent(businessId) };
}
async function currentFloorIdentity(identity: NonNullable<Awaited<ReturnType<typeof captureAuthIdentity>>>) {
  if (!await isAuthIdentityCurrent(identity)) throw new Error("La sesión ha cambiado. Vuelve a abrir el plano.");
}
export const loadFloorPlan = async (businessId: string): Promise<FloorPlan | null> => {
  const scope = await ownedFloorScope(businessId);
  // Adopt a historical cache only after server ownership is verified. Keep its original key intact.
  const scoped = await AsyncStorage.getItem(scope.key); await currentFloorIdentity(scope.identity);
  const raw = scoped ?? await AsyncStorage.getItem(STORAGE_KEY + "_" + businessId); await currentFloorIdentity(scope.identity);
  if (!raw) return null;
  const plan = JSON.parse(raw) as FloorPlan;
  if (!plan || plan.businessId !== businessId || !plan.id || !Array.isArray(plan.elements)) throw new Error("El plano almacenado pertenece a otra empresa o no se pudo validar.");
  if (!scoped) { await AsyncStorage.setItem(scope.key, raw); await currentFloorIdentity(scope.identity); }
  return plan;
};
export const saveFloorPlan = async (plan: FloorPlan): Promise<void> => {
  const scope = await ownedFloorScope(plan.businessId), serialized = JSON.stringify(plan);
  await currentFloorIdentity(scope.identity); await AsyncStorage.setItem(scope.key, serialized);
  const confirmed = await AsyncStorage.getItem(scope.key); await currentFloorIdentity(scope.identity);
  if (confirmed !== serialized) throw new Error("No se pudo verificar el plano almacenado en el dispositivo.");
};
async function reservationScope(planId: string, businessId?: string) {
  if (!businessId) throw new Error("Selecciona la empresa del plano antes de consultar sus reservas.");
  const scope = await ownedFloorScope(businessId), plan = await loadFloorPlan(businessId);
  await currentFloorIdentity(scope.identity);
  if (!plan || plan.id !== planId) throw new Error("Las reservas no corresponden al plano de esta empresa.");
  return { ...scope, key: RESERVATIONS_KEY + ":" + encodeURIComponent(scope.identity.userId) + ":" + encodeURIComponent(planId) };
}
export const loadReservations = async (planId: string, businessId?: string): Promise<FloorReservation[]> => {
  const scope = await reservationScope(planId,businessId);
  const scoped = await AsyncStorage.getItem(scope.key); await currentFloorIdentity(scope.identity);
  const raw = scoped ?? await AsyncStorage.getItem(RESERVATIONS_KEY + "_" + planId); await currentFloorIdentity(scope.identity);
  if (!raw) return [];
  const rows = JSON.parse(raw) as FloorReservation[];
  if (!Array.isArray(rows) || rows.some(row => row.planId !== planId)) throw new Error("Las reservas almacenadas no corresponden a este plano.");
  if (!scoped) { await AsyncStorage.setItem(scope.key, raw); await currentFloorIdentity(scope.identity); }
  return rows;
};
export const saveReservations = async (planId: string, reservations: FloorReservation[], businessId?: string): Promise<void> => {
  const scope = await reservationScope(planId,businessId);
  if (reservations.some(row=>row.planId!==planId)) throw new Error("No se pueden guardar reservas de otro plano.");
  const raw = JSON.stringify(reservations);
  await currentFloorIdentity(scope.identity); await AsyncStorage.setItem(scope.key,raw); await currentFloorIdentity(scope.identity);
};

export const makeFloorId = () => `fp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
export const makeElementId = () => `el_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
export const makeReservationId = () => `rv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
