import { bookingProposalDescription } from "@/data/bookingChangeAvailability";
/**
 * GoReservasConfigScreen — Panel Operativo GO Reservas
 * ═══════════════════════════════════════════════════════════════════════════
 * Panel de gestión de reservas en tiempo real. Tres vistas:
 *
 *   PLANO      → PlanoEmpresaScreen en pantalla completa
 *   DIVIDIDO   → Plano arriba + lista de reservas abajo (divisor arrastrable)
 *   CALENDARIO → AgendaBoard real (el mismo calendario de GO, sin duplicar)
 *                + selector de profesional: Todos · Empresa · Isa · Rosa · Juani · Antonio · Personal
 * ═══════════════════════════════════════════════════════════════════════════
 */
import type { ViewInstance } from "react-native";
import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  Animated,
  Alert,
  Dimensions,
  Platform,

  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type LayoutChangeEvent,
  useWindowDimensions,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useGoLog } from "@/hooks/useGoLog";
import { CONFIG_PANEL_KEYS, useConfigPanelPreference } from "@/hooks/useConfigPanelPreference";
import type { useBusinessBookings } from "@/hooks/useBusinessBookings";
import { getBusinessDemoProfessionals, type BusinessDemoStore } from "@/data/businessDemoStore";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useBusinessConfig } from "@/contexts/GoBusinessConfigContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { OwnerContextModal as Modal } from "@/components/debug/OwnerContextIndicator";
import type { TranslationKey } from "@/i18n/translations";
import { PlanoEmpresaScreen } from "./PlanoEmpresaScreen";
import { DraggableFAB } from "@/components/DraggableFAB";
import { AgendaBoard } from "@/components/AgendaOperativa";
import type { GoEntry, DensityKey, CalDayNightMode } from "@/components/AgendaOperativa";
import { GoCalConfigPanel } from "@/components/GoCalConfigPanel";
import { BusinessWorkHoursSwitch } from "@/components/ui/BusinessWorkHoursSwitch";
import { BusinessClientsScreen } from "@/components/empresa/BusinessClientsScreen";
import { businessCalendarClock, businessWorkHoursForDate } from "@/data/businessCalendarWorkHours";
import type { CalendarException } from "@/data/calendarExceptions";
import type { AvailabilityWindow, Booking } from "@/data/booking";
import { GoCloseButton } from "@/components/ui/GoCloseButton";
import { GoCalendarViewSelector } from "@/components/ui/GoCalendarViewSelector";
import type { CalSizeKey } from "@/constants/goSizes";
import {
  loadReservations,
  loadFloorPlan,
  STATUS_COLORS,
  type FloorReservation,
  type FloorElement,
} from "@/data/floorPlan";
import { formatISODate, getToday } from "@/lib/time";

// ─── Visual tokens ─────────────────────────────────────────────────────────────

const BG     = "#F7F8FA";
const CARD   = "#FFFFFF";
const BORDER = "rgba(0,0,0,0.08)";
const TEXT   = "#111827";
const GRAY   = "#6B7280";
const DIM    = "#9CA3AF";
const BLUE   = "#4A80BD";
const GREEN  = "#3D9A84";
import { GoAiIdentity } from "@/components/ai/GoAiIdentity";
import { GoPressable } from "@/components/ui/GoPressable";
import { useAdminAccess } from "@/contexts/GoAdminAccessContext";
import { PickupBusinessPanel } from "@/components/empresa/PickupBusinessPanel";
import { canonicalBookingActivity, FOOD_PICKUP_CATEGORIES } from "@workspace/api-zod";
import { businessActivityTheme } from "@/theme/businessActivityTheme";
import { SECTORS } from "@/data/goSectorData";

// ─── Date helpers ─────────────────────────────────────────────────────────────

const CFG_DAY_KEYS   = ["day_sun","day_mon","day_tue","day_wed","day_thu","day_fri","day_sat"] as const;
const CFG_MONTH_KEYS = ["month_jan","month_feb","month_mar","month_apr","month_may","month_jun","month_jul","month_aug","month_sep","month_oct","month_nov","month_dec"] as const;

function formatTodayLabel(tFn: ReturnType<typeof useLanguage>["t"], dateISO?: string): string {
  const d = dateISO ? new Date(dateISO + "T12:00:00") : getToday();
  return `${tFn(CFG_DAY_KEYS[d.getDay()])} ${d.getDate()} ${tFn(CFG_MONTH_KEYS[d.getMonth()]).slice(0, 3)}`;
}

function todayISO(): string {
  return formatISODate(getToday());
}

function getCurrentYearMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

// ─── Professionals ────────────────────────────────────────────────────────────
// Derived dynamically from config.plantillaItems — no hardcoded names.

// ─── View modes ───────────────────────────────────────────────────────────────

type ViewMode = "plano" | "split" | "calendario" | "clientes" | "pedidos";

const VIEW_MODES: { key: ViewMode; icon: keyof typeof Feather.glyphMap; label: string }[] = [
  { key: "plano",      icon: "map",      label: "Plano"      },
  { key: "split",      icon: "layout",   label: "Dividido"   },
  { key: "calendario", icon: "calendar", label: "Calendario" },
  { key: "clientes", icon: "users", label: "Clientes" },
  { key: "pedidos", icon: "shopping-bag", label: "Pedidos" },
];

// ─── Props ────────────────────────────────────────────────────────────────────

interface GoReservasConfigScreenProps {
  onClose:                () => void;
  onOpenMessage?: (entry:GoEntry,returnTo?:()=>void)=>void;
  onResolveEntry?: (entry:GoEntry,status:"done"|"pending"|"discard",current?:()=>GoEntry|undefined)=>void;
  canResolveEntry?: (entry:GoEntry)=>boolean;
  onDropBooking?: (entry:GoEntry,destination:{dateISO:string;time:string})=>void;
  onProposeBookingChange?: (entry:GoEntry,destination?:{dateISO:string;time:string})=>void;
  onOpenVerificacion?:    () => void;
  onOpenCalendarPanel?:   () => void;
  onOpenGo?:              () => void;
  onCreateTaskAtTime?:    (dateISO: string, timeHHMM: string) => void;
  onGoToLanding?:         () => void;
  dayNightMode?:          "claro" | "oscuro" | "mixto";
  onDayNightModeChange?:  (m: CalDayNightMode) => void;
  handedness?:            "right" | "left";
  hideFAB?:               boolean;
  onFooterHeightChange?:  (height: number) => void;
  navigateToDayISO?:      string | null;
  onNavigateDayConsumed?: () => void;
}

// ─── Theme tokens ─────────────────────────────────────────────────────────────

function computeIsDark(mode?: "claro" | "oscuro" | "mixto"): boolean {
  if (mode === "oscuro") return true;
  if (mode === "claro")  return false;
  const h = new Date().getHours();
  return h < 7 || h >= 20;
}

// ─── Main component ───────────────────────────────────────────────────────────

// Separate data wrappers share the same existing screen; DEMO never mounts the live agenda hook.
export function GoReservasConfigScreen(props: GoReservasConfigScreenProps) {
  const { demo, config } = useBusinessConfig();
  if (demo) throw new Error("GO Reservas DEMO requiere su adaptador aislado.");
  // Load the live adapter only after denying a DEMO context; importing the DEMO screen never loads real booking data.
  const {useBusinessBookings,mergeBusinessBookingEntries}:typeof import("@/hooks/useBusinessBookings")=require("@/hooks/useBusinessBookings");
  const [personalGoLog, setGoLog] = useGoLog();
  const bookings=useBusinessBookings(config.businessId,true);
  const allGoLog=useMemo(()=>mergeBusinessBookingEntries(personalGoLog,bookings.entries),[personalGoLog,bookings.entries]);
  useEffect(()=>{if(bookings.error)Alert.alert("GO",bookings.error);},[bookings.error]);
  return useGoReservasContent({ ...props, allGoLog, setGoLog,liveBookingMutate:bookings.mutate,
    liveClientsRead:{ bookings:bookings.bookings, loading:bookings.loading, error:bookings.error,
      authorized:!!bookings.ownerId && bookings.businessId===config.businessId } });
}
export function GoReservasDemoScreen(props: GoReservasConfigScreenProps) {
  const { demo } = useBusinessConfig();
  if (!demo) throw new Error("No hay un entorno DEMO autorizado.");
  const snapshot = useSyncExternalStore(demo.subscribe, demo.getSnapshot);
  const setGoLog = useCallback<React.Dispatch<React.SetStateAction<GoEntry[]>>>(update => {
    void demo.updateEntries(update).catch(error => Alert.alert("Reservas", String(error)));
  }, [demo]);
  return useGoReservasContent({ ...props,
    onOpenVerificacion: undefined, onOpenCalendarPanel: undefined, onOpenGo: undefined,
    onCreateTaskAtTime: undefined, onGoToLanding: undefined, onDayNightModeChange: undefined,
    allGoLog: snapshot.entries, setGoLog, demoStore: demo, demoSnapshot: snapshot,
  });
}

function useGoReservasContent({ onOpenMessage,onResolveEntry,canResolveEntry, onProposeBookingChange, onDropBooking, onClose, onOpenVerificacion, onOpenCalendarPanel, onOpenGo, onCreateTaskAtTime, onGoToLanding, dayNightMode, onDayNightModeChange, handedness = "right", hideFAB = false, onFooterHeightChange, navigateToDayISO, onNavigateDayConsumed, allGoLog, setGoLog, demoStore, demoSnapshot, liveBookingMutate, liveClientsRead }: GoReservasConfigScreenProps & {
  allGoLog: GoEntry[];
  setGoLog: React.Dispatch<React.SetStateAction<GoEntry[]>>;
  demoStore?: BusinessDemoStore;
  demoSnapshot?: unknown;
  liveBookingMutate?: ReturnType<typeof useBusinessBookings>["mutate"];
  liveClientsRead?: { bookings:Booking[]; loading:boolean; error:string; authorized:boolean };
}) {
  const respondToDemoProposal=async(entry:GoEntry,operation:"accept"|"reject",acceptFinancialTerms=false)=>{
    if(!demoStore && liveBookingMutate)return liveBookingMutate(entry,operation,{proposalId:entry.changeProposal?.id,acceptFinancialTerms});
    if(!demoStore || !entry.changeProposal)throw new Error("Reserva DEMO no disponible.");
    const proposal=entry.changeProposal as import("@/data/booking").BookingChangeProposal;
    const {createDemoBookingRepository}=await import("@/data/demoBookingRepository");
    await createDemoBookingRepository(demoStore).changeBooking(String(entry.reservationId),String(entry.businessId),"business",operation,{proposalId:proposal.id,acceptFinancialTerms});
  };
  const insets    = useSafeAreaInsets();
  const { width: viewportWidth, height: viewportHeight } = useWindowDimensions();
  const [floorFooterHeight, setFloorFooterHeight] = useState(0);
  // iPhone keeps the compact layout in landscape; tablets retain the split view.
  const isPhone = Platform.OS === "ios" ? !Platform.isPad : viewportWidth < 600;
  const { config, calendarWorkHours } = useBusinessConfig();
  const pickupAdmin = useAdminAccess();
  const pickupActivity = canonicalBookingActivity(config.subId ?? config.sectorId ?? "");
  const canReceivePickup = !demoStore && pickupAdmin.allowed && !pickupAdmin.checking && !!config.businessId
    && (pickupActivity === "restaurante" || FOOD_PICKUP_CATEGORIES.some(c=>c.id===pickupActivity));
  const { lang, t }  = useLanguage();
  const [professionalState, setProfessionalState] = useState<{businessId?:string;rows:import("@/data/booking").Staff[]}>({rows:[]});
  const liveProfessionals = professionalState.businessId === config.businessId ? professionalState.rows : [];
  useEffect(() => {
    let current = true; setProfessionalState({businessId:config.businessId,rows:[]});
    if (!demoStore && config.businessId) {
      void (async () => {
        try { const {getOwnedStaff}=require("@/data/booking") as typeof import("@/data/booking");
          const staff=await getOwnedStaff(config.businessId!); if(current)setProfessionalState({businessId:config.businessId,rows:staff.filter(person=>person.active)});
        } catch { /* canonical bookings remain readable; no alternate account cache */ }
      })();
    }
    return () => { current = false; };
  }, [demoStore, config.businessId]);

  // ── Professional list — built from real plantillaItems, no hardcoded names ──
  const demoProfessionals = useMemo(() => demoStore ? getBusinessDemoProfessionals(config, demoStore.businessId) : [],
    [demoStore, config.plantillaItems, config.services]);
  const professionals = useMemo<string[]>(() => {
    if (demoStore) return ["Todos", "Sin asignar", ...demoProfessionals.map(person => person.id)];
    if (liveProfessionals.length) return ["Todos", "Sin asignar", ...liveProfessionals.map(person => person.id)];
    const names: string[] = ["Todos", "Sin asignar"];
    for (const item of config.plantillaItems) {
      if (item.staffNames && item.staffNames.length > 0) {
        for (const name of item.staffNames) {
          if (name && !names.includes(name)) names.push(name);
        }
      }
    }
    return names;
  }, [config.plantillaItems, demoStore, demoProfessionals, liveProfessionals]);

  const [demoDayNightMode, setDemoDayNightMode] = useState<CalDayNightMode>("mixto");
  const actualDayNightMode = demoStore ? demoDayNightMode : dayNightMode;
  const calendarStorage = demoStore?.preferences ?? AsyncStorage;
  const reportStorageError = (error: unknown) => { if (demoStore) Alert.alert("Calendario", String(error)); };
  const isDark = computeIsDark(actualDayNightMode);
  const tk = isDark ? {
    bg:     "#0a0a0f",
    card:   "#16161e",
    border: "rgba(255,255,255,0.10)",
    text:   "#f0f0f5",
    gray:   "rgba(255,255,255,0.55)",
    dim:    "rgba(255,255,255,0.30)",
  } : {
    bg:     BG,
    card:   CARD,
    border: BORDER,
    text:   TEXT,
    gray:   GRAY,
    dim:    DIM,
  };

  // ── Gesto de cierre horizontal — misma zona pulgar que el calendario ────────
  const handednessRef = useRef(handedness);
  const onCloseRef    = useRef(onClose);
  useEffect(() => { handednessRef.current = handedness; }, [handedness]);
  useEffect(() => { onCloseRef.current    = onClose;    }, [onClose]);
  const screenWRef = useRef(Dimensions.get("window").width);
  screenWRef.current = viewportWidth;
  const swipeExclusions = useRef({ footer: 0, height: viewportHeight, filters: { y: 0, height: 0 } });
  swipeExclusions.current.height = viewportHeight;

  const swipeGestureRef = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (e, g) => {
        const startY = g.y0 ?? e.nativeEvent.pageY;
        const { footer, height, filters } = swipeExclusions.current;
        // Horizontal tools own their scroll in both directions, including the thumb edge.
        if (footer > 0 && startY >= height - footer) return false;
        if (filters.height > 0 && startY >= filters.y && startY <= filters.y + filters.height) return false;
        const h  = handednessRef.current;
        const sw = screenWRef.current;
        const tx = e.nativeEvent.pageX;
        // Sólo captura movimiento claramente horizontal
        if (Math.abs(g.dx) < 8 || Math.abs(g.dx) <= Math.abs(g.dy)) return false;
        // Diestro: zona derecha 25% + dirección derecha
        if (h === "right") return tx >= sw * 0.75 && g.dx > 0;
        // Zurdo: zona izquierda 25% + dirección izquierda
        return tx <= sw * 0.25 && g.dx < 0;
      },
      onPanResponderRelease: (_e, g) => {
        const h = handednessRef.current;
        const triggered =
          (h === "right" && g.dx >  120) ||
          (h === "left"  && g.dx < -120);
        if (triggered) {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
          onCloseRef.current();
        }
      },
      onPanResponderTerminationRequest: () => false,
    })
  ).current;

  const [viewMode, setViewMode] = useState<ViewMode>(isPhone ? "plano" : "split");
  if (viewMode !== "calendario") swipeExclusions.current.filters.height = 0;
  const [todayListVisible, setTodayListVisible] = useState(false);
  const [calendarFocus, setCalendarFocus] = useState<{dateISO:string;timeHHMM:string;entryId?:string;token:number}>();
  useEffect(() => { if (isPhone && viewMode === "split") setViewMode("plano"); }, [isPhone, viewMode]);
  const [calInnerView, setCalInnerView] = useState<"semana" | "mes_lineal" | "dia">("semana");
  // Día seleccionado en el calendario de Reservas (navegación pura, sin flujo GO)
  const [reservasNavSelectedDay, setReservasNavSelectedDay] = useState<string | null>(null);
  const [workHoursStart, setWorkHoursStart] = useState<string>();
  const [exceptionRead, setExceptionRead] = useState<{
    businessId: string; since: string; timezone: string;
    exceptions: Pick<CalendarException, "dateISO" | "staffId" | "intervals">[];
  }>();
  const [weeklyRead, setWeeklyRead] = useState<{ businessId: string; windows: AvailabilityWindow[] }>();
  const workHoursEnabled = calendarWorkHours?.value ?? true;
  const liveWorkHoursId = !demoStore && calendarWorkHours?.ready && workHoursEnabled && viewMode === "calendario"
    ? config.businessId : undefined;
  useEffect(() => {
    setWeeklyRead(undefined);
    if (!liveWorkHoursId) return;
    let active = true;
    void (async () => {
      try {
        const { getOwnedAvailabilityWindows, getAuthenticatedUserId, isCloudId } = await import("@/data/booking");
        if (!isCloudId(liveWorkHoursId)) return;
        const owner = await getAuthenticatedUserId();
        if (!owner || !active) return;
        const windows = await getOwnedAvailabilityWindows(liveWorkHoursId);
        if (active && await getAuthenticatedUserId() === owner && active)
          setWeeklyRead({ businessId: liveWorkHoursId, windows });
      } catch { /* The saved company schedule remains available offline. */ }
    })();
    return () => { active = false; };
  }, [liveWorkHoursId]);
  useEffect(() => {
    if (!liveWorkHoursId || !workHoursStart) return;
    let active = true;
    void (async () => {
      try {
        const { getAuthenticatedUserId, isCloudId } = await import("@/data/booking");
        if (!isCloudId(liveWorkHoursId)) return;
        const owner = await getAuthenticatedUserId();
        if (!owner || !active) return;
        const { getCalendarExceptions } = await import("@/data/calendarExceptions");
        const result = await getCalendarExceptions(liveWorkHoursId, workHoursStart, null, workHoursStart, owner);
        if (active) setExceptionRead({
          businessId: liveWorkHoursId, since: workHoursStart, timezone: result.timezone,
          exceptions: result.exceptions.filter(row => row.businessId === liveWorkHoursId)
            .map(({ dateISO, staffId, intervals }) => ({ dateISO, staffId, intervals })),
        });
      } catch { /* An unavailable exceptions endpoint leaves the weekly display intact. */ }
    })();
    return () => { active = false; };
  }, [liveWorkHoursId, workHoursStart]);
  const calendarExceptions = !demoStore && calendarWorkHours?.ready && exceptionRead?.businessId === config.businessId
    ? exceptionRead : undefined;
  const calendarTimezone = calendarExceptions?.timezone ?? config.timezone;
  const businessToday = businessCalendarClock(calendarTimezone)?.dateISO;

  // ── Month picker — self-contained Modal (evita conflictos z-order con calOpen) ──
  const [monthPickerOpen, setMonthPickerOpen] = useState(false);
  const calendarDragOverlay = useRef<ViewInstance>(null);
  const [pickerYear,  setPickerYear]  = useState(() => new Date().getFullYear());
  const [pickerMonth, setPickerMonth] = useState(() => new Date().getMonth());
  const pickerSlide = useRef(new Animated.Value(700)).current;

  const [calViewMonth, setCalViewMonth] = useState<string>(() => businessToday?.slice(0, 7) ?? getCurrentYearMonth());

  const openMonthPicker = useCallback(() => {
    const [y, m] = calViewMonth.split("-").map(Number);
    setPickerYear(y);
    setPickerMonth(m - 1);
    setMonthPickerOpen(true);
    pickerSlide.setValue(700);
    Animated.timing(pickerSlide, { toValue: 0, duration: 260, useNativeDriver: true }).start();
  }, [calViewMonth, pickerSlide]);

  const closeMonthPicker = useCallback((onDone?: () => void) => {
    Animated.timing(pickerSlide, { toValue: 700, duration: 200, useNativeDriver: true }).start(() => {
      setMonthPickerOpen(false);
      onDone?.();
    });
  }, [pickerSlide]);

  const handlePickerDayTap = useCallback((dayNum: number) => {
    Haptics.selectionAsync().catch(() => {});
    const iso = `${pickerYear}-${String(pickerMonth + 1).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`;
    closeMonthPicker(() => {
      setCalViewMonth(iso.slice(0, 7));
      setCalInnerView("semana");
      setReservasNavSelectedDay(iso);
    });
  }, [pickerYear, pickerMonth, closeMonthPicker]);

  const navigatePickerMonth = useCallback((delta: number) => {
    Haptics.selectionAsync().catch(() => {});
    setPickerMonth(prev => {
      let m = prev + delta;
      let y = pickerYear;
      if (m < 0)  { m = 11; y -= 1; }
      if (m > 11) { m = 0;  y += 1; }
      setPickerYear(y);
      return m;
    });
  }, [pickerYear]);

  useEffect(() => {
    if (!navigateToDayISO) return;
    setViewMode("calendario");
    setCalViewMonth(navigateToDayISO.slice(0, 7));
    setReservasNavSelectedDay(navigateToDayISO);
    onNavigateDayConsumed?.();
  }, [navigateToDayISO]);

  // ── Floor plan data ───────────────────────────────────────────────────────
  const [storedReservations, setReservas] = useState<FloorReservation[]>([]);
  const [storedElements, setElements] = useState<FloorElement[]>([]);
  const [floorBusinessId,setFloorBusinessId] = useState<string|null>(null);
  const [loading,   setLoading]   = useState(true);

  const businessId   = demoStore?.businessId ?? config.businessId ?? "";
  const reservas = floorBusinessId === businessId ? storedReservations : [];
  const elements = floorBusinessId === businessId ? storedElements : [];
  const businessName = config.businessName?.trim() || "Mi negocio";
  const templateId   = config.subId ?? undefined;
  const [floorReadRevision, setFloorReadRevision] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    (async () => {
      const plan = await (demoStore ? demoStore.loadFloorPlan(businessId) : loadFloorPlan(businessId))
        .catch(error => { reportStorageError(error); return null; });
      const planId = plan?.id ?? demoStore?.planId;
      const res = planId
        ? await (demoStore ? demoStore.loadReservations(planId) : loadReservations(planId, businessId))
          .catch(error => { reportStorageError(error); return [] as FloorReservation[]; })
        : [];
      if (!active) return;
      setReservas(res);
      setElements(plan?.elements ?? []); setFloorBusinessId(businessId);
    })().finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [businessId, demoStore, demoSnapshot, floorReadRevision]);

  // Calendar entries are supplied by the live wrapper or the owner-local DEMO adapter.

  // ── Config panel — mismos controles que el Calendario normal ──────────────
  const [configVisible, setConfigVisible] = useConfigPanelPreference(CONFIG_PANEL_KEYS.reservations, false, calendarStorage);
  useEffect(() => { if (viewMode !== "calendario" && configVisible) setConfigVisible(false); }, [viewMode, configVisible, setConfigVisible]);
  const [calDensity,    setCalDensity]    = useState<DensityKey>("auto");
  const [calShowHours,  setCalShowHours]  = useState<boolean>(true);
  const [calSize,       setCalSize]       = useState<CalSizeKey>("GO_CAL_SMALL");

  // Normal calendar preferences remain shared; DEMO preferences stay inside its own document.
  useEffect(() => {
    calendarStorage.getItem("cal_density").then(v => {
      if (v && (["auto","1h","30min","15min"] as const).includes(v as DensityKey)) setCalDensity(v as DensityKey);
    }).catch(() => {});
    calendarStorage.getItem("cal_show_hours").then(v => {
      if (v !== null) setCalShowHours(v !== "false");
    }).catch(() => {});
    calendarStorage.getItem("go_cal_size_v1").then(v => {
      if (v && (["GO_CAL_SMALL","GO_CAL_MEDIUM","GO_CAL_LARGE"] as const).includes(v as CalSizeKey)) setCalSize(v as CalSizeKey);
    }).catch(() => {});
    if (demoStore) calendarStorage.getItem("cal_day_night_mode_v1").then(value => {
      if (value === "claro" || value === "oscuro" || value === "mixto") setDemoDayNightMode(value);
    }).catch(reportStorageError);
  }, [demoStore]);

  const goLog = useMemo(() => {
    // Empresa calendar: each booking generates two go_log_v1 entries (cli + prv).
    // Keep only ONE card per reservationId — prefer kind="sent" (provider card).
    const seenById = new Map<string, { idx: number; isSent: boolean }>();
    const deduped: GoEntry[] = [];
    for (const e of allGoLog) {
      const rid = (e as any).reservationId as string | undefined;
      if (e.type === "GO_BOOKING" && rid) {
        const existing = seenById.get(rid);
        if (!existing) {
          seenById.set(rid, { idx: deduped.length, isSent: e.kind === "sent" });
          deduped.push(e);
        } else if (e.kind === "sent" && !existing.isSent) {
          // Upgrade: replace received card with the provider (sent) card
          deduped[existing.idx] = e;
          seenById.set(rid, { idx: existing.idx, isSent: true });
        }
        // else: skip duplicate
      } else {
        deduped.push(e);
      }
    }
    return deduped;
  }, [allGoLog]);

  // ── Professional selector ─────────────────────────────────────────────────
  const [selectedPro, setSelectedPro] = useState<string>("Todos");
  useEffect(() => {
    if (demoStore && !professionals.includes(selectedPro)) setSelectedPro("Todos");
  }, [demoStore, professionals, selectedPro]);

  const calendarProfessional = (demoStore ? demoProfessionals : liveProfessionals).find(person => person.id === selectedPro)
    ?? (selectedPro !== "Todos" && selectedPro !== "Sin asignar" && professionals.includes(selectedPro) && !liveProfessionals.length && !demoStore
      ? { id: selectedPro, name: selectedPro } : undefined);
  const activeStaffIds = useMemo(() => new Set(liveProfessionals.map(person => person.id)), [liveProfessionals]);
  const intervalsForDate = (dateISO: string) => businessWorkHoursForDate(config, dateISO, calendarProfessional,
    calendarExceptions && dateISO >= calendarExceptions.since
      ? calendarExceptions.exceptions : [],
    liveWorkHoursId && weeklyRead?.businessId === liveWorkHoursId ? weeklyRead.windows : [], activeStaffIds);

  // ── Booking action handlers — persisten en go_log_v1 ──────────────────────
  const handleChangeEstado = useCallback(async (id: string, estado: GoEntry["estado"]) => {
    if(allGoLog.some(entry=>entry.id===id && entry.businessBooking)){Alert.alert("GO",lang==="en"?"Use the reservation actions. No local status is changed.":"Utiliza las acciones de la reserva. No se cambia su estado localmente.");return;}
    setGoLog(prev => {
      const next = prev.map(e => e.id === id ? { ...e, estado } : e);
      return next;
    });
  }, [setGoLog,allGoLog,lang]);

  const handleDeleteItem = useCallback(async (id: string) => {
    const entry=allGoLog.find(row=>row.id===id);
    if(entry?.businessBooking && liveBookingMutate){Alert.alert(lang==="en"?"Cancel reservation":"Cancelar reserva",lang==="en"?"No automatic charge or refund is made.":"No se realiza ningún cobro ni devolución automática.",[{text:lang==="en"?"Back":"Volver",style:"cancel"},{text:lang==="en"?"Cancel reservation":"Cancelar reserva",style:"destructive",onPress:()=>void liveBookingMutate(entry,"cancel").catch(error=>Alert.alert("GO",error.message))}]);return;}
    setGoLog(prev => {
      const next = prev.filter(e => e.id !== id);
      return next;
    });
  }, [setGoLog,allGoLog,liveBookingMutate,lang]);

  const filteredLog = useMemo<GoEntry[]>(() => {
    if (selectedPro === "Todos") return goLog;
    if (demoStore) return goLog.filter(entry => {
      const id = (entry as GoEntry & { staffId?: string }).staffId;
      return selectedPro === "Sin asignar" ? !id : id === selectedPro;
    });
    if (selectedPro === "Sin asignar") {
      return goLog.filter(e => {
        const entry = e as GoEntry & { assignedTo?: string };
        const hasProf = !!(entry.professionalName?.trim() || entry.assignedTo?.trim());
        return !hasProf;
      });
    }
    return goLog.filter(e => {
      const entry = e as GoEntry & { assignedTo?: string };
      if (liveProfessionals.some(person => person.id === selectedPro)) {
        return entry.staffId === selectedPro || !!entry.bookingTimeline?.workIntervals.some(interval => interval.staffId === selectedPro);
      }
      // professionalName se guarda con emoji prefix ("👤 Isa") pero el pill usa
      // el nombre plano de staffNames ("Isa") — normalizamos antes de comparar.
      const rawName = (entry.professionalName ?? "").replace(/^[\p{Emoji}\s]+/u, "").trim();
      return (
        rawName                  === selectedPro ||
        entry.professionalName   === selectedPro ||
        entry.assignedTo         === selectedPro
      );
    });
  }, [goLog, selectedPro, demoStore, liveProfessionals]);

  // ── Split drag handle ─────────────────────────────────────────────────────
  const containerH     = useRef(0);
  const topFlexRef     = useRef(0.45);
  const startFlexRef   = useRef(0.45);
  const [topFlex, setTopFlex] = useState(0.45);

  const panRef = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        startFlexRef.current = topFlexRef.current;
      },
      onPanResponderMove: (_, gs) => {
        if (containerH.current <= 0) return;
        const next = Math.max(0.2, Math.min(0.75,
          startFlexRef.current + gs.dy / containerH.current
        ));
        topFlexRef.current = next;
        setTopFlex(next);
      },
      onPanResponderRelease: () => {
        startFlexRef.current = topFlexRef.current;
      },
    })
  );

  const onContainerLayout = useCallback((e: LayoutChangeEvent) => {
    containerH.current = e.nativeEvent.layout.height;
  }, []);

  const selectMode = (m: ViewMode) => {
    if (isPhone && m === "split") return;
    Haptics.selectionAsync().catch(() => {});
    setCalendarFocus(undefined);
    setViewMode(m);
  };

  const reportFloorFooterHeight = useCallback((height: number) => {
    const protectedHeight = viewMode === "plano" ? height : 0;
    swipeExclusions.current.footer = protectedHeight;
    setFloorFooterHeight(protectedHeight);
    onFooterHeightChange?.(protectedHeight);
  }, [viewMode, onFooterHeightChange]);
  useEffect(() => {
    if (viewMode !== "plano") reportFloorFooterHeight(0);
  }, [viewMode, reportFloorFooterHeight]);

  const openTodayReservation = (reservation: FloorReservation) => {
    const dateISO = (reservation as FloorReservation & { dateISO?: string }).dateISO ?? reservation.date;
    const entryId = goLog.find(entry => entry.reservationId === reservation.id)?.id;
    setCalViewMonth(dateISO.slice(0, 7));
    setReservasNavSelectedDay(dateISO);
    setCalInnerView("dia");
    setSelectedPro("Todos");
    setCalendarFocus({ dateISO, timeHHMM: reservation.time, entryId, token: Date.now() });
    setTodayListVisible(false);
    setViewMode("calendario");
  };

  return (
    <View style={[g.root, { backgroundColor: tk.bg }]} {...swipeGestureRef.panHandlers}>

      {/* The panel owns its safe area; settings floats over the header's text inset. */}
      <View testID="go-reservas-compact-header" style={[g.header, { backgroundColor: tk.card, borderBottomColor: tk.border, paddingTop: insets.top + 2, paddingLeft: insets.left + 10, paddingRight: insets.right + 8 }]}>
        <View style={g.headerLabels}>
          <Text style={[g.headerTitle, { color: tk.text }]} numberOfLines={1}>{lang === "en" ? "Operations panel" : "Panel operativo"}</Text>
          <Text style={[g.headerBusiness, { color: tk.gray }]} numberOfLines={1} ellipsizeMode="tail">{businessName}</Text>
        </View>
        {viewMode === "calendario" && <GoCloseButton level="settings" touchSize={44} preserveTouchSize iconSize={22} cornerRadius={14}
          style={{ position: "absolute", top: insets.top + 2, right: insets.right + 8 }}
          accessibilityLabel={lang === "en" ? "Booking settings" : "Configuración de reservas"} onPress={() => { Haptics.selectionAsync(); setConfigVisible(v => !v); }}/>}
      </View>

      {/* ── Panel de config — mismos controles que el Calendario normal ── */}
      {viewMode === "calendario" && configVisible && (
        <View style={{ backgroundColor: tk.card, borderBottomWidth: 1, borderBottomColor: tk.border, paddingHorizontal: 12, paddingBottom: 10 }}>
          <GoCalConfigPanel
            density={calDensity}
            onDensityChange={(d) => { setCalDensity(d); calendarStorage.setItem("cal_density", d).catch(reportStorageError); }}
            timedTaskCount={goLog.filter(e => !e.deleted && e.estado !== "rechazado" && !!e.time).length}
            showHours={calShowHours}
            onShowHoursChange={(v) => { setCalShowHours(v); calendarStorage.setItem("cal_show_hours", String(v)).catch(reportStorageError); }}
            dayNightMode={(actualDayNightMode ?? "mixto") as CalDayNightMode}
            onDayNightModeChange={(m) => { if (demoStore) setDemoDayNightMode(m); else onDayNightModeChange?.(m); calendarStorage.setItem("cal_day_night_mode_v1", m).catch(reportStorageError); }}
            calSize={calSize}
            onCalSizeChange={(s) => { setCalSize(s); calendarStorage.setItem("go_cal_size_v1", s).catch(reportStorageError); }}
            viewMode={calInnerView}
            onViewModeChange={(v) => setCalInnerView(v)}
          />
          {calendarWorkHours && <BusinessWorkHoursSwitch preference={calendarWorkHours} lang={lang} color={tk.text} />}
        </View>
      )}

      {/* ── View mode tabs ── */}
      <View style={[g.modeTabs, { backgroundColor: tk.card, borderBottomColor: tk.border, paddingLeft: insets.left + 8, paddingRight: insets.right + 8 }]}>
        {VIEW_MODES.filter(m => (!isPhone || m.key !== "split") && (m.key !== "pedidos" || canReceivePickup)).map(m => {
          const active = m.key === viewMode;
          return (
            <GoPressable
              key={m.key}
              onPress={() => selectMode(m.key)}
              style={[g.modeTab, { backgroundColor: tk.bg, borderColor: tk.border }, active && { backgroundColor: BLUE, borderColor: BLUE }]}
            >
              {!isPhone && <Feather name={m.icon} size={14} color={active ? "#fff" : tk.gray} />}
              <Text style={[g.modeTabTxt, { color: tk.gray }, active && { color: "#fff" }]} adjustsFontSizeToFit minimumFontScale={0.8} numberOfLines={1}>
                {m.key === "plano" ? t("view_mode_plano") : m.key === "split" ? t("view_mode_dividido") : m.key === "calendario" ? t("view_mode_calendario") : m.key === "pedidos" ? lang === "en" ? "Orders" : "Pedidos" : lang === "en" ? "Clients" : "Clientes"}
              </Text>
            </GoPressable>
          );
        })}
        {isPhone && (
          <TouchableOpacity
            testID="go-reservas-today-open"
            accessibilityRole="button"
            accessibilityLabel={lang === "en" ? "Today's reservations" : "Reservas de hoy"}
            activeOpacity={0.8}
            onPress={() => { Haptics.selectionAsync().catch(() => {}); setFloorReadRevision(value => value + 1); setTodayListVisible(true); }}
            style={[g.modeTab, g.todayTab, { backgroundColor: tk.bg, borderColor: tk.border }]}
          >
            <Text style={[g.modeTabTxt, { color: tk.gray }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
              {t("status_today")} · {reservas.filter(r => ((r as FloorReservation & { dateISO?: string }).dateISO ?? r.date) === (businessToday ?? todayISO()) && r.status !== "cancelada").length}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {/* ── Professional selector — solo visible en Calendario ── */}
      {viewMode === "calendario" && (
        <View style={[g.proBar, { backgroundColor: tk.card, borderBottomColor: tk.border, paddingLeft: insets.left, paddingRight: insets.right }]}
          onLayout={event => { const { y, height } = event.nativeEvent.layout; swipeExclusions.current.filters = { y, height }; }}>
          <ScrollView
            testID="go-reservas-calendar-filters"
            horizontal
            style={g.proScrollViewport}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={g.proScroll}
          >
            <GoCalendarViewSelector compact inlineOptions value={calInnerView} onChange={setCalInnerView} />
            {professionals.map(pro => {
              const active = pro === selectedPro;
              return (
                <TouchableOpacity
                  key={pro}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  activeOpacity={0.8}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    setSelectedPro(pro);
                  }}
                  style={[g.proChip, { backgroundColor: tk.bg, borderColor: tk.border }, active && { backgroundColor: GREEN, borderColor: GREEN }]}
                >
                  <Text numberOfLines={1} style={[g.proChipTxt, { color: tk.gray }, active && { color: "#fff" }]}>
                    {pro === "Todos" ? t("filter_todos") : pro === "Sin asignar" ? t("biz_unassigned_filter") : demoStore ? demoProfessionals.find(person => person.id === pro)?.name : liveProfessionals.find(person => person.id === pro)?.name ?? pro}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}

      {/* ── Content area ── */}
      <View testID="go-reservas-workspace" style={[g.contentArea, viewMode === "calendario" && { paddingLeft: insets.left, paddingRight: insets.right }]} onLayout={onContainerLayout}>

        {viewMode === "plano" && (
          <PlanoEmpresaScreen
            businessId={businessId}
            businessName={businessName}
            templateId={templateId}
            onClose={onClose}
            hideFAB
            embeddedInBookingPanel
            onFooterHeightChange={reportFloorFooterHeight}
          />
        )}

        {viewMode === "split" && (
          <>
            <View style={{ flex: topFlex }}>
              <PlanoEmpresaScreen
                businessId={businessId}
                businessName={businessName}
                templateId={templateId}
                onClose={() => selectMode("calendario")}
                hideFAB
                embeddedInBookingPanel
              />
            </View>

            {/* Drag handle */}
            <View {...panRef.current.panHandlers} style={[g.dragHandle, { backgroundColor: tk.card, borderColor: tk.border }]}>
              <View style={[g.dragBar, { backgroundColor: tk.dim }]} />
            </View>

            <View style={{ flex: 1 - topFlex }}>
              <ReservasList
                reservas={reservas}
                elements={elements}
                loading={loading}
                compact
                isDark={isDark}
              />
            </View>
          </>
        )}

        {viewMode === "calendario" && (
          <AgendaBoard dragEnabled={!monthPickerOpen} dragOverlayRef={calendarDragOverlay} onDropBooking={onDropBooking ?? onProposeBookingChange} onOpenMessage={onOpenMessage} onResolveEntry={onResolveEntry} canResolveEntry={canResolveEntry} handedness={handedness}
            goLog={filteredLog}
            bookingProfessionalId={liveProfessionals.some(person=>person.id===selectedPro)?selectedPro:undefined}
            embedded
            bottomContentInset={insets.bottom}
            viewMode={calInnerView}
            calViewMonth={calViewMonth}
            selectedDateISO={reservasNavSelectedDay ?? businessToday}
            scrollToDateToken={calendarFocus}
            businessWorkHours={{
              timezone: calendarTimezone,
              intervalsForDate: workHoursEnabled ? intervalsForDate : undefined,
              onStartDateChange: workHoursEnabled ? setWorkHoursStart : undefined,
            }}
            density={calDensity}
            showHours={calShowHours}
            calSizeKey={calSize}
            calDayNightMode={(actualDayNightMode ?? "mixto") as CalDayNightMode}
            onCreateTaskAtTime={onCreateTaskAtTime}
            onChangeEstado={handleChangeEstado}
            onConfirmBooking={liveBookingMutate?id=>{const entry=allGoLog.find(e=>e.id===id);if(!entry)return;Alert.alert(lang==="en"?"Accept reservation":"Aceptar reserva",lang==="en"?"Confirm this reservation without changing its financial conditions.":"Confirmar esta reserva sin modificar sus condiciones económicas.",[{text:lang==="en"?"Back":"Volver",style:"cancel"},{text:lang==="en"?"Accept":"Aceptar",onPress:()=>void liveBookingMutate(entry,"confirm").catch(error=>Alert.alert("GO",error.message))}]);}:undefined}
            onDeleteItem={handleDeleteItem}
            onProposeItem={onProposeBookingChange ? id=>{const entry=allGoLog.find(e=>e.id===id);if(entry)onProposeBookingChange(entry);} : undefined}
            onAcceptProposal={demoStore || liveBookingMutate ? id=>{const entry=allGoLog.find(e=>e.id===id),proposal=entry?.changeProposal as import("@/data/booking").BookingChangeProposal|undefined;if(!entry || !proposal)return;Alert.alert(lang==="en"?"Accept proposal":"Aceptar propuesta",bookingProposalDescription(proposal,lang),[{text:lang==="en"?"Back":"Volver",style:"cancel"},{text:lang==="en"?"Accept":"Aceptar",onPress:()=>void respondToDemoProposal(entry,"accept",true).catch(error=>Alert.alert("GO",error.message))}]);} : undefined}
            onRejectProposal={demoStore || liveBookingMutate ? id=>{const entry=allGoLog.find(e=>e.id===id),proposal=entry?.changeProposal as import("@/data/booking").BookingChangeProposal|undefined;if(entry && proposal)void respondToDemoProposal(entry,"reject").catch(error=>Alert.alert("GO",error.message));} : undefined}
            onProposeProposal={onProposeBookingChange ? id=>{const entry=allGoLog.find(e=>e.id===id);if(entry)onProposeBookingChange(entry);} : undefined}
            onChangeMonth={dir => {
              setCalViewMonth(prev => {
                const [y, m] = prev.split("-").map(Number);
                const d = new Date(y, m - 1 + dir, 1);
                return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
              });
            }}
            onSelectDay={(iso) => {
              // Navegación pura: ir al día en vista semanal (nunca inicia flujo GO)
              setCalViewMonth(iso.slice(0, 7));
              setCalInnerView("semana");
              setReservasNavSelectedDay(iso);
            }}
          />
        )}

        {viewMode === "clientes" && (demoStore
          ? <BusinessClientsScreen mode="demo" isDark={isDark} demoClients={demoStore.getSnapshot().demoClients} onUpdateDemoClient={demoStore.updateDemoClient} />
          : <BusinessClientsScreen mode="real" businessId={config.businessId} bookings={liveClientsRead?.bookings ?? []} loading={liveClientsRead?.loading ?? false} error={liveClientsRead?.error ?? ""} authorized={liveClientsRead?.authorized ?? false} isDark={isDark} />)}

        {viewMode === "pedidos" && canReceivePickup && <ScrollView testID="go-reservas-pickup-reception"
          contentContainerStyle={{padding:12,paddingBottom:insets.bottom+180}}>
          <PickupBusinessPanel key={config.businessId+":"+pickupAdmin.userId} businessId={config.businessId!}
            color={businessActivityTheme(config.sectorId,SECTORS.find(s=>s.id===config.sectorId)?.color).accent}
            activity={pickupActivity==="restaurante"?"restaurant":"food"} mode="orders" />
        </ScrollView>}

      </View>

      {/* ── Franja gestual — misma sombra blanca que el calendario ── */}
      <LinearGradient
        colors={
          handedness === "left"
            ? ["rgba(255,255,255,0.18)", "transparent"]
            : ["transparent", "rgba(255,255,255,0.18)"]
        }
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        pointerEvents="none"
        style={{
          position: "absolute",
          [handedness === "left" ? "left" : "right"]: 0,
          top: "40%",
          bottom: 0,
          width: "25%",
        }}
      />

      {/* ── FABs flotantes — botones redondos, mismo sistema visual que el calendario ── */}
      {!hideFAB && !monthPickerOpen && (
        <DraggableFAB navigation screenKey="go_reservas"
          buttonKey="main"
          initialRight={20}
          initialBottom={Math.max(insets.bottom + 24, floorFooterHeight + 8)}
          avoidRects={floorFooterHeight > 0 ? [{ x: 0, y: viewportHeight - floorFooterHeight, width: viewportWidth, height: floorFooterHeight }] : undefined}
          maxH={168} buttonWidth={64}>
          <View ref={calendarDragOverlay} collapsable={false} style={{ gap: 8, alignItems: "center" }}>
          {/* ↑ Abre el selector mensual — solo en pestaña Calendario.
               Usa Modal propio para evitar conflictos z-order con el Modal padre. */}
          {viewMode === "calendario" && (
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => { Haptics.selectionAsync().catch(() => {}); openMonthPicker(); }}
              hitSlop={2}
              accessibilityLabel={t("floor_month_open")}
              style={g.fabBtn}
            >
              <Feather name="calendar" size={15} color="rgba(255,255,255,0.85)" />
            </TouchableOpacity>
          )}
          {onOpenGo && (
            <TouchableOpacity onPress={onOpenGo} accessibilityRole="button" accessibilityLabel={lang === "en" ? "Open GO" : "Abrir GO"}
              hitSlop={2} activeOpacity={0.8}
              style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" }}>
              <GoAiIdentity size={44}/>
            </TouchableOpacity>
          )}
          {/* No internal panel is open here: only the container exit is shown. */}
          <GoCloseButton
            level="container"
            onPress={() => { Haptics.selectionAsync().catch(() => {}); onClose(); }}
            accessibilityLabel={lang === "en" ? "Close GO Bookings" : "Cerrar GO Reservas"}
          />
          </View>
        </DraggableFAB>
      )}

      {/* The existing reservation list remains reachable without dividing the floor plan. */}
      {isPhone && (
        <Modal visible={todayListVisible} transparent animationType="slide" onRequestClose={() => setTodayListVisible(false)}>
          <View style={g.todayModal}>
            <Pressable style={g.todayBackdrop} onPress={() => setTodayListVisible(false)} accessibilityLabel={lang === "en" ? "Close today's reservations" : "Cerrar reservas de hoy"} />
            <View testID="go-reservas-today-sheet" style={[g.todaySheet, { backgroundColor: tk.card, paddingBottom: insets.bottom + 8, paddingLeft: insets.left + 12, paddingRight: insets.right + 12 }]}>
              <View style={g.todaySheetHeader}>
                <Text style={[g.todaySheetTitle, { color: tk.text }]}>{lang === "en" ? "Today's reservations" : "Reservas de hoy"}</Text>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={lang === "en" ? "Close list" : "Cerrar listado"} onPress={() => setTodayListVisible(false)} style={g.todayClose}>
                  <Feather name="x" size={22} color={tk.text} />
                </TouchableOpacity>
              </View>
              <View style={g.todayList}>
                <ReservasList reservas={reservas} elements={elements} loading={loading} isDark={isDark} todayOnly dateISO={businessToday ?? todayISO()} onOpenReservation={openTodayReservation} />
              </View>
            </View>
          </View>
        </Modal>
      )}

      {/* ── Month Picker Modal — self-contained, evita conflictos z-order ───────── */}
      <Modal
        visible={monthPickerOpen}
        transparent
        animationType="none"
        onRequestClose={() => closeMonthPicker()}
      >
        {(() => {
          // El picker mensual es SIEMPRE oscuro — coherencia visual con el
          // resto de calendarios de la app (independiente de la hora del día).
          const isDark     = true;
          const MONTHS_ES = CFG_MONTH_KEYS.map(k => t(k).slice(0, 3));
          const DAY_NAMES  = [t("day_mon"),t("day_tue"),t("day_wed"),t("day_thu"),t("day_fri"),t("day_sat"),t("day_sun")];
          const todayStr   = formatISODate(getToday());
          const daysInMonth = new Date(pickerYear, pickerMonth + 1, 0).getDate();
          const firstDow    = new Date(pickerYear, pickerMonth, 1).getDay();
          const offset      = (firstDow + 6) % 7;
          const cells: Array<number | null> = [
            ...Array(offset).fill(null),
            ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
          ];
          while (cells.length % 7 !== 0) cells.push(null);

          return (
            <>
              {/* Dark backdrop */}
              <Pressable
                style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.55)" }}
                onPress={() => closeMonthPicker()}
              />

              {/* Sliding panel */}
              <Animated.View
                style={{
                  position: "absolute",
                  left: 0, right: 0, bottom: 0,
                  backgroundColor: isDark ? "#1a1a1f" : "#ffffff",
                  borderTopLeftRadius: 22,
                  borderTopRightRadius: 22,
                  paddingBottom: insets.bottom + 104,
                  transform: [{ translateY: pickerSlide }],
                  shadowColor: "#000",
                  shadowOpacity: 0.4,
                  shadowRadius: 20,
                  shadowOffset: { width: 0, height: -4 },
                }}
              >
                {/* Handle */}
                <View style={{ alignItems: "center", paddingTop: 20, paddingBottom: 4 }}>
                  <View style={{ width: 38, height: 4, borderRadius: 2, backgroundColor: isDark ? "rgba(255,255,255,0.18)" : "rgba(0,0,0,0.15)" }} />
                </View>

                {/* Month header */}
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingVertical: 14 }}>
                  <TouchableOpacity onPress={() => navigatePickerMonth(-1)} hitSlop={12} activeOpacity={0.7}>
                    <Feather name="chevron-left" size={22} color={isDark ? "rgba(255,255,255,0.7)" : "rgba(0,0,0,0.6)"} />
                  </TouchableOpacity>
                  <Text style={{ fontSize: 16, fontWeight: "700", color: isDark ? "#ffffff" : "#111111", letterSpacing: 0.3 }}>
                    {MONTHS_ES[pickerMonth]} {pickerYear}
                  </Text>
                  <TouchableOpacity onPress={() => navigatePickerMonth(1)} hitSlop={12} activeOpacity={0.7}>
                    <Feather name="chevron-right" size={22} color={isDark ? "rgba(255,255,255,0.7)" : "rgba(0,0,0,0.6)"} />
                  </TouchableOpacity>
                </View>

                {/* Day name row */}
                <View style={{ flexDirection: "row", paddingHorizontal: 12, marginBottom: 4 }}>
                  {DAY_NAMES.map(d => (
                    <View key={d} style={{ flex: 1, alignItems: "center" }}>
                      <Text style={{ fontSize: 11, fontWeight: "700", color: isDark ? "rgba(255,255,255,0.35)" : "rgba(0,0,0,0.35)", letterSpacing: 0.5 }}>{d}</Text>
                    </View>
                  ))}
                </View>

                {/* Day grid */}
                <View style={{ paddingHorizontal: 12, paddingBottom: 8 }}>
                  {Array.from({ length: Math.ceil(cells.length / 7) }, (_, row) => (
                    <View key={row} style={{ flexDirection: "row" }}>
                      {cells.slice(row * 7, row * 7 + 7).map((dayNum, col) => {
                        if (!dayNum) return <View key={col} style={{ flex: 1, height: 40 }} />;
                        const dayISO = `${pickerYear}-${String(pickerMonth + 1).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`;
                        const isToday    = dayISO === todayStr;
                        const isSelected = dayISO === reservasNavSelectedDay;
                        const isWeekend  = col >= 5;
                        return (
                          <TouchableOpacity
                            key={col}
                            onPress={() => handlePickerDayTap(dayNum)}
                            activeOpacity={0.7}
                            style={{
                              flex: 1, height: 40, alignItems: "center", justifyContent: "center",
                              borderRadius: 20,
                              backgroundColor: isSelected ? "#4A80BD" : isToday ? (isDark ? "rgba(74,128,189,0.22)" : "rgba(74,128,189,0.12)") : "transparent",
                            }}
                          >
                            <Text style={{
                              fontSize: 14,
                              fontWeight: isToday || isSelected ? "800" : "500",
                              color: isSelected
                                ? "#ffffff"
                                : isToday
                                  ? "#4A80BD"
                                  : isWeekend
                                    ? (isDark ? "rgba(255,255,255,0.45)" : "rgba(0,0,0,0.35)")
                                    : (isDark ? "rgba(255,255,255,0.85)" : "rgba(0,0,0,0.80)"),
                            }}>
                              {dayNum}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  ))}
                </View>

                {/* ── Botones flotantes de cierre — esquina inferior derecha ─── */}
                <View style={{
                  position: "absolute",
                  bottom: insets.bottom + 20,
                  right: 20,
                  gap: 8,
                  alignItems: "center",
                }}>
                  {/* ↓ Cerrar solo el calendario mensual → vuelve a GO Reservas */}
                  <GoCloseButton
                    level="panel"
                    onPress={() => { Haptics.selectionAsync().catch(() => {}); closeMonthPicker(); }}
                    accessibilityLabel={t("floor_month_close")}
                  />
                  {/* ↓↓ Salir directamente a Landing/Home */}
                  <GoCloseButton
                    level="container"
                    onPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      closeMonthPicker(() => { onGoToLanding ? onGoToLanding() : onClose(); });
                    }}
                    accessibilityLabel={t("floor_home")}
                  />
                </View>
              </Animated.View>
            </>
          );
        })()}
      </Modal>

    </View>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// RESERVAS LIST
// ═══════════════════════════════════════════════════════════════════════════════

function ReservasList({
  reservas,
  elements,
  loading,
  compact = false,
  isDark  = false,
  todayOnly = false,
  dateISO,
  onOpenReservation,
}: {
  reservas:  FloorReservation[];
  elements:  FloorElement[];
  loading:   boolean;
  compact?:  boolean;
  isDark?:   boolean;
  todayOnly?: boolean;
  dateISO?: string;
  onOpenReservation?: (reservation: FloorReservation) => void;
}) {
  const insets    = useSafeAreaInsets();
  const { t }     = useLanguage();
  const today     = dateISO ?? todayISO();

  const todayReservas = useMemo(() =>
    reservas
      .filter(r => ((r as FloorReservation & { dateISO?: string }).dateISO ?? r.date) === today && r.status !== "cancelada")
      .sort((a, b) => a.time.localeCompare(b.time)),
    [reservas, today]
  );

  const upcomingReservas = useMemo(() =>
    reservas
      .filter(r => ((r as FloorReservation & { dateISO?: string }).dateISO ?? r.date) > today && r.status !== "cancelada")
      .sort((a, b) => ((a as FloorReservation & { dateISO?: string }).dateISO ?? a.date).localeCompare((b as FloorReservation & { dateISO?: string }).dateISO ?? b.date) || a.time.localeCompare(b.time))
      .slice(0, 8),
    [reservas, today]
  );

  const getElementById = (id: string) => elements.find(e => e.id === id);

  const byStatus = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const el of elements) {
      counts[el.status] = (counts[el.status] ?? 0) + 1;
    }
    return counts;
  }, [elements]);

  if (loading) {
    return (
      <View style={rl.centered}>
        <Text style={rl.dimTxt}>{t("floor_loading_bookings")}</Text>
      </View>
    );
  }

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      contentContainerStyle={[rl.content, { paddingBottom: compact ? 8 : insets.bottom + 24 }]}
    >

      {/* Espacios overview — solo en vista completa dentro del split */}
      {!compact && !todayOnly && elements.length > 0 && (
        <>
          <Text style={rl.sectionTitle}>ESPACIOS HOY</Text>

          <View style={rl.statusRow}>
            {Object.entries(byStatus).map(([st, count]) => (
              <View key={st} style={[rl.statusPill, { borderColor: STATUS_COLORS[st as keyof typeof STATUS_COLORS] + "50" }]}>
                <View style={[rl.statusDot, { backgroundColor: STATUS_COLORS[st as keyof typeof STATUS_COLORS] }]} />
                <Text style={[rl.statusPillTxt, { color: STATUS_COLORS[st as keyof typeof STATUS_COLORS] }]}>
                  {count} {t(`floor_status_${st}` as TranslationKey)}
                </Text>
              </View>
            ))}
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={rl.elementsScroll}
          >
            {elements.map(el => (
              <View key={el.id} style={[rl.elementChip, { borderColor: STATUS_COLORS[el.status] + "40" }]}>
                <View style={[rl.elementDot, { backgroundColor: STATUS_COLORS[el.status] }]} />
                <Text style={rl.elementLabel}>{el.label}</Text>
                <Text style={[rl.elementStatus, { color: STATUS_COLORS[el.status] }]}>
                  {t(`floor_status_${el.status}` as TranslationKey)}
                </Text>
              </View>
            ))}
          </ScrollView>
        </>
      )}

      <Text style={rl.sectionTitle}>
        {todayOnly ? formatTodayLabel(t, today).toUpperCase() : `${t("status_today").toUpperCase()} — ${formatTodayLabel(t, today).toUpperCase()}`}
        {todayReservas.length > 0 && (
          <Text style={[rl.sectionTitle, { color: BLUE }]}> · {todayReservas.length}</Text>
        )}
      </Text>

      {todayReservas.length === 0 ? (
        <View style={rl.emptyCard}>
          <Feather name="calendar" size={compact ? 18 : 24} color={DIM} />
          <Text style={rl.emptyCardTxt}>
            {compact ? t("biz_no_bookings_today_short") : t("biz_no_bookings_today_long")}
          </Text>
        </View>
      ) : (
        todayReservas.map(r => (
          <ReservaRow
            key={r.id}
            reserva={r}
            element={getElementById(r.elementId)}
            compact={compact}
            isDark={isDark}
            onPress={onOpenReservation ? () => onOpenReservation(r) : undefined}
          />
        ))
      )}

      {!compact && !todayOnly && upcomingReservas.length > 0 && (
        <>
          <Text style={[rl.sectionTitle, { marginTop: 16 }]}>{t("floor_upcoming_bookings").toUpperCase()}</Text>
          {upcomingReservas.map(r => (
            <ReservaRow
              key={r.id}
              reserva={r}
              element={getElementById(r.elementId)}
              showDate
              isDark={isDark}
            />
          ))}
        </>
      )}

    </ScrollView>
  );
}

// ─── Single reserva row ───────────────────────────────────────────────────────

const STATUS_ROW_COLORS: Record<string, string> = {
  confirmada:       "#3D9A84",
  pendiente:        "#C4883A",
  cancelada:        "#EF4444",
  completada:       "#6B7280",
  cambio_pendiente: "#f97316",
};

function ReservaRow({
  reserva,
  element,
  showDate = false,
  compact  = false,
  isDark   = false,
  onPress,
}: {
  reserva:   FloorReservation;
  element:   FloorElement | undefined;
  showDate?: boolean;
  compact?:  boolean;
  isDark?:   boolean;
  onPress?: () => void;
}) {
  const { t } = useLanguage();
  const color = STATUS_ROW_COLORS[reserva.status] ?? DIM;
  const bookingDate = (reserva as FloorReservation & { dateISO?: string }).dateISO ?? reserva.date;
  const dateShort = /^\d{4}-\d{2}-\d{2}$/.test(bookingDate) ? bookingDate.slice(5).replace("-", "/") : bookingDate;

  const rowBg      = isDark ? "#1e1e2e" : CARD;
  const rowBorder  = isDark ? "rgba(255,255,255,0.10)" : BORDER;
  const timeColor  = isDark ? "#f0f0f5" : TEXT;
  const guestColor = isDark ? "rgba(255,255,255,0.70)" : GRAY;
  const dimColor   = isDark ? "rgba(255,255,255,0.38)" : DIM;

  return (
    <TouchableOpacity accessibilityRole={onPress ? "button" : undefined} disabled={!onPress} onPress={onPress} activeOpacity={0.8} style={[rl.row, { backgroundColor: rowBg, borderColor: rowBorder }]}>
      <View style={[rl.rowAccent, { backgroundColor: color }]} />
      <View style={rl.rowBody}>
        <View style={rl.rowTopLine}>
          <Text style={[rl.rowTime, { color: timeColor }]}>{reserva.time}</Text>
          {showDate && <Text style={[rl.rowDate, { color: dimColor }]}>{dateShort}</Text>}
          <View style={[rl.statusBadge, { backgroundColor: color + "22", borderColor: color + "55" }]}>
            <Text style={[rl.statusBadgeTxt, { color }]}>{t(`floor_reservation_${reserva.status}` as TranslationKey)}</Text>
          </View>
        </View>
        <Text style={[rl.rowGuest, { color: guestColor }]}>{reserva.customerName || t("floor_client")}</Text>
        {element && !compact && (
          <Text style={[rl.rowElement, { color: dimColor }]}>📍 {element.label}</Text>
        )}
        {reserva.notes ? (
          <Text style={[rl.rowNotes, { color: dimColor }]} numberOfLines={1}>{reserva.notes}</Text>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const g = StyleSheet.create({
  root:         { flex: 1, backgroundColor: BG },

  header:       {
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: 10,
    borderBottomWidth: 1, borderBottomColor: BORDER, backgroundColor: CARD,
  },
  headerLabels: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingRight: 52 },
  headerTitle:  { flexShrink: 1, fontSize: 15, fontWeight: "800", color: TEXT },
  headerBusiness: { flex: 1, minWidth: 0, textAlign: "right", fontSize: 13, fontWeight: "600" },

  modeTabs: {
    flexDirection: "row", gap: 4, backgroundColor: CARD,
    paddingHorizontal: 8, paddingVertical: 0,
    borderBottomWidth: 1, borderBottomColor: BORDER,
  },
  modeTab: {
    flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 5, minHeight: 44, paddingVertical: 7, paddingHorizontal: 6,
    borderRadius: 10, borderWidth: 1, borderColor: BORDER, backgroundColor: BG,
  },
  modeTabTxt:    { fontSize: 12, fontWeight: "700", color: GRAY, flexShrink: 1, textAlign: "center" },
  todayTab: { flex: 0.8 },

  proBar: {
    flexDirection: "row", alignItems: "center", zIndex: 20,
    backgroundColor: CARD,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  proScrollViewport: { flex: 1, minWidth: 0 },
  proScroll: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 0,
  },
  proChip: {
    minHeight: 44,
    flexShrink: 0,
    justifyContent: "center",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: BG,
  },
  proChipTxt: {
    fontSize: 12,
    fontWeight: "700",
    color: GRAY,
  },

  contentArea:   { flex: 1, minHeight: 0 },

  todayModal: { flex: 1, justifyContent: "flex-end" },
  todayBackdrop: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: "rgba(0,0,0,0.55)" },
  todaySheet: { height: "65%", maxHeight: 640, borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingTop: 8 },
  todaySheetHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 4 },
  todaySheetTitle: { fontSize: 16, fontWeight: "800" },
  todayClose: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  todayList: { flex: 1, minHeight: 0 },

  dragHandle: {
    height: 28, backgroundColor: CARD,
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    borderTopWidth: 1, borderBottomWidth: 1, borderColor: BORDER,
  },
  dragBar: { width: 36, height: 4, borderRadius: 2, backgroundColor: DIM + "50" },

  fabBtn: {
    width:           36,
    height:          36,
    borderRadius:    10,
    backgroundColor: "#0e0e10",
    borderWidth:     1.5,
    borderColor:     "rgba(255,255,255,0.40)",
    alignItems:      "center",
    justifyContent:  "center",
    shadowColor:     "#000",
    shadowOpacity:   0.40,
    shadowRadius:    10,
    shadowOffset:    { width: 0, height: 4 },
    elevation:       10,
  },

});

const rl = StyleSheet.create({
  content:     { padding: 14 },
  centered:    { flex: 1, alignItems: "center", justifyContent: "center" },
  dimTxt:      { fontSize: 13, color: DIM },

  sectionTitle: {
    fontSize: 10, fontWeight: "900", color: DIM,
    letterSpacing: 1.8, marginBottom: 10,
  },

  statusRow:    { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 10 },
  statusPill:   {
    flexDirection: "row", alignItems: "center", gap: 5,
    borderRadius: 99, borderWidth: 1,
    paddingHorizontal: 9, paddingVertical: 4,
    backgroundColor: CARD,
  },
  statusDot:    { width: 7, height: 7, borderRadius: 4 },
  statusPillTxt:{ fontSize: 11, fontWeight: "700" },

  elementsScroll: { gap: 8, paddingBottom: 12 },
  elementChip: {
    alignItems: "center", gap: 4,
    backgroundColor: CARD, borderRadius: 12, borderWidth: 1,
    padding: 10, minWidth: 72,
  },
  elementDot:    { width: 8, height: 8, borderRadius: 4 },
  elementLabel:  { fontSize: 11, fontWeight: "700", color: TEXT, textAlign: "center" },
  elementStatus: { fontSize: 10, fontWeight: "600", textAlign: "center" },

  emptyCard: {
    flexDirection: "row", alignItems: "center", gap: 10,
    padding: 16, backgroundColor: CARD, borderRadius: 14,
    borderWidth: 1, borderColor: BORDER, marginBottom: 10,
  },
  emptyCardTxt:  { fontSize: 13, color: DIM },

  row: {
    flexDirection: "row", alignItems: "stretch",
    backgroundColor: CARD, borderRadius: 12, borderWidth: 1, borderColor: BORDER,
    marginBottom: 8, overflow: "hidden",
  },
  rowAccent:   { width: 4, flexShrink: 0 },
  rowBody:     { flex: 1, padding: 10, gap: 3 },
  rowTopLine:  { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  rowTime:     { fontSize: 13, fontWeight: "700", color: TEXT },
  rowDate:     { fontSize: 11, fontWeight: "600", color: DIM },
  rowGuest:    { fontSize: 13, fontWeight: "600", color: GRAY },
  rowElement:  { fontSize: 11, color: DIM },
  rowNotes:    { fontSize: 11, color: DIM, fontStyle: "italic" },

  statusBadge: {
    borderRadius: 6, borderWidth: 1,
    paddingHorizontal: 6, paddingVertical: 2,
    marginLeft: "auto",
  },
  statusBadgeTxt: { fontSize: 10, fontWeight: "700" },
});
