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

export const loadFloorPlan = async (businessId: string): Promise<FloorPlan | null> => {
  const raw = await AsyncStorage.getItem(`${STORAGE_KEY}_${businessId}`);
  if (!raw) return null;
  return JSON.parse(raw) as FloorPlan;
};

export const saveFloorPlan = async (plan: FloorPlan): Promise<void> => {
  const key = `${STORAGE_KEY}_${plan.businessId}`, serialized = JSON.stringify(plan);
  await AsyncStorage.setItem(key, serialized);
  if (await AsyncStorage.getItem(key) !== serialized) throw new Error("No se pudo verificar el plano almacenado en el dispositivo.");
};

export const loadReservations = async (planId: string): Promise<FloorReservation[]> => {
  try {
    const raw = await AsyncStorage.getItem(`${RESERVATIONS_KEY}_${planId}`);
    if (!raw) return [];
    return JSON.parse(raw) as FloorReservation[];
  } catch { return []; }
};

export const saveReservations = async (planId: string, reservations: FloorReservation[]): Promise<void> => {
  try {
    await AsyncStorage.setItem(`${RESERVATIONS_KEY}_${planId}`, JSON.stringify(reservations));
  } catch { /* silent */ }
};

export const makeFloorId = () => `fp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
export const makeElementId = () => `el_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
export const makeReservationId = () => `rv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
