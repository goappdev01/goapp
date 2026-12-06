import { BookingScreenBoundary } from "./BookingScreenBoundary";
import { GoScreenModal as Modal } from "@/components/ui/GoScreenModal";
import { PickupScreen } from "./PickupScreen";
import {GoPressable} from "@/components/ui/GoPressable";
import { RestaurantBookingEntry } from "./RestaurantBookingEntry";
import {GoNavigationFloating} from "@/components/ui/GoNavigationFloating";
import {GoCloseButton} from "@/components/ui/GoCloseButton";
import {GoNavigationHand} from "@/components/ui/GoNavigationHand";
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { LinearGradient } from "expo-linear-gradient";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Dimensions,
  Keyboard,
  PanResponder,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { CatalogComplementSelector, CatalogQuoteBreakdown } from "./CatalogComplementSelector";
import { groupCatalogMenuProducts } from "@/data/catalogMenu";
import {BookingDesignPhotos} from "./BookingDesignPhotos";
import {chooseCatalogDesign,reviewCatalogDesigns} from "@/data/bookingDesignChoice";
import type {BookingDesignSelection} from "@/data/booking";
import { CatalogItemPhoto, CatalogPhotoToggle, hasCatalogPhoto, useCatalogPhotoPreference } from "./CatalogPhotoView";
import { PartialPaymentSummary } from "./PartialPaymentSummary";
import { catalogBookingServices, isCatalogService, type CatalogQuote } from "@/data/catalogAssociations";
import { getBookingDiscountPrices, quoteBookingDiscount, type BookingDiscountPrices } from "@/data/bookingDiscounts";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  SlotWithStatus,
  AvailableSlot,
  BookableItem,
  Booking,
  BookingApiError,
  Business,
  Staff,
  cancelBooking,
  claimSlot,
  computeRefundInfo,
  createHold,
  getAllSlots,
  getTimelineAvailability,
  getActivebusinesses,
  getBookableItems,
  getStaff,
  searchBusinesses,
} from "@/data/booking";
import {
  getRecentBusinessIds,
  recordBusinessVisit,
} from "@/data/goRecentBusinesses";
import { customerBookingEntry } from "@/data/customerBookingProjection";
import { SECTORS } from "@/data/goSectorData";
import { trSector } from "@/data/goSectorTranslations";
import { syncBookingToGoLog } from "@/lib/goLogBridge";
import { formatISODate, getToday } from "@/lib/time";
import { useLanguage } from "@/contexts/LanguageContext";
import type { DemoBookingRepository } from "@/data/demoBookingRepository";
import { bookingPaymentTerms, summarizeBookingServices, staffSupportsBookingServices, type BookingService } from "@/data/bookingServices";
import { compactTimelineOptions, timelineOptionLabel } from "@/data/bookingTimeline";
import { bookingActivityEnabled, canonicalBookingActivity, visibleBookingSectors } from "@workspace/api-zod";
import { useBookingModulePublication } from "@/hooks/useBookingModulePublication";
import { type BookingProposalDraft, type BookingChangeSelection } from "@/data/bookingChangeAvailability";

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get("window");

// ── Staff schedule helpers ──────────────────────────────────────────────────────
//
// Reads `go_business_config_v1` and returns the custom shifts for a specific staff
// member on a given JS weekday (0=Sun…6=Sat).
//
// Returns:
//   null  → staff has no custom schedule (or useCompanySchedule=true) → show all slots
//   []    → staff works CUSTOM schedule but this day is closed → no slots
//   [{fromMin, toMin}, …] → allowed shift windows for this day
//
async function getStaffShiftsForDay(
  businessId: string,
  staffName: string,
  weekdayJS: number,
): Promise<{ fromMin: number; toMin: number }[] | null> {
  try {
    const raw = await AsyncStorage.getItem("go_business_config_v1");
    if (!raw) return null;
    const cfg = JSON.parse(raw) as {
      staffSchedules?: Record<string, {
        useCompanySchedule: boolean;
        daySchedules?: Record<string, {
          shift1?: { active?: boolean; from?: string; to?: string };
          shift2?: { active?: boolean; from?: string; to?: string };
        }>;
      }>;
    };
    // Stable key used by GoBusinessConfigContext: businessId_staff_normalized_name
    const stableKey = `${businessId}_staff_${staffName.toLowerCase().replace(/\s+/g, "_").replace(/[^a-z0-9_]/g, "")}`;
    const staffSched = cfg.staffSchedules?.[stableKey];
    if (!staffSched || staffSched.useCompanySchedule) return null; // fallback to company
    // configDay: GoBusinessConfigContext uses Mon=0…Sun=6
    const configDay = (weekdayJS + 6) % 7;
    const ds = staffSched.daySchedules?.[String(configDay)];
    // Custom schedule: missing day key = closed for this professional (never fall back to company)
    if (!ds) return [];
    const parseMin = (t: string) => {
      const [h, m] = t.split(":").map(Number);
      return h * 60 + (m || 0);
    };
    const shifts: { fromMin: number; toMin: number }[] = [];
    if (ds.shift1?.active !== false && ds.shift1?.from && ds.shift1?.to) {
      shifts.push({ fromMin: parseMin(ds.shift1.from), toMin: parseMin(ds.shift1.to) });
    }
    if (ds.shift2?.active && ds.shift2?.from && ds.shift2?.to) {
      shifts.push({ fromMin: parseMin(ds.shift2.from), toMin: parseMin(ds.shift2.to) });
    }
    // Custom schedule: no active shifts on this day = closed (never fall back to company hours)
    if (shifts.length === 0) return [];
    return shifts;
  } catch {
    return null;
  }
}

/** Filter slots to only those that fit entirely within one of the given shift windows. */
function filterSlotsByShifts<T extends { startDatetime: string; endDatetime: string }>(
  slots: T[],
  shifts: { fromMin: number; toMin: number }[],
): T[] {
  if (shifts.length === 0) return [];
  return slots.filter((slot) => {
    const sH = parseInt(slot.startDatetime.slice(11, 13), 10);
    const sM = parseInt(slot.startDatetime.slice(14, 16), 10);
    const eH = parseInt(slot.endDatetime.slice(11, 13), 10);
    const eM = parseInt(slot.endDatetime.slice(14, 16), 10);
    const startMin = sH * 60 + sM;
    const endMin   = eH * 60 + eM;
    return shifts.some((sh) => startMin >= sh.fromMin && endMin <= sh.toMin);
  });
}

/** Category identity only: contractual status colors remain independent. */
export function bookingCategoryAccent(business?:Pick<Business,"category"|"bookingColor">|null):string {
  const beauty=SECTORS.find(sector=>sector.id==="belleza");
  const activity=canonicalBookingActivity(business?.category??"");
  return activity==="belleza"||beauty?.subs.some(sub=>sub.id===activity) ? beauty?.color||"#eab308" : business?.bookingColor||"#00e5ff";
}

const RESULT_CARD_H     = 80;  // paddingVertical 32 + content ~40 + marginBottom 8
const MAX_VISIBLE_RESULTS = 4; // más de 4 → scroll interno

// ── Display helpers ────────────────────────────────────────────────────────────

/** Extract city from a Spanish address: "Calle X, 30500 Molina de Segura, Murcia" → "Molina de Segura" */
function extractCity(location: string): string {
  if (!location) return "";
  // Skip raw GPS coordinates
  if (/^[-\d.]+,\s*[-\d.]+$/.test(location)) return "";
  const postalMatch = location.match(/\d{5}\s+([^,]+)/);
  if (postalMatch) return postalMatch[1].trim();
  const parts = location.split(",").map(s => s.trim()).filter(Boolean);
  // If the first part looks like a street, return the second; else return the first
  return parts.length > 1 ? parts[1] : parts[0] || "";
}

/** Human-readable label for a sector or sub-sector id, translated when lang==="en" */
function catLabel(id: string, lang: string): string {
  for (const s of SECTORS) {
    if (s.id === id) return trSector(s.label, lang as any);
    for (const sub of s.subs) {
      if (sub.id === id) return trSector(sub.name, lang as any);
    }
  }
  return trSector(id, lang as any);
}

function formatTime(isoDatetime: string): string {
  const d = new Date(isoDatetime);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

const DATE_DAY_KEYS   = ["day_sun","day_mon","day_tue","day_wed","day_thu","day_fri","day_sat"] as const;
const DATE_MONTH_KEYS = ["month_jan","month_feb","month_mar","month_apr","month_may","month_jun","month_jul","month_aug","month_sep","month_oct","month_nov","month_dec"] as const;

function formatDateLabel(dateISO: string, t: ReturnType<typeof useLanguage>["t"]): string {
  const today = formatISODate(getToday());
  const todayDate = getToday();
  const tomorrow = formatISODate(new Date(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate() + 1, 12));
  if (dateISO === today) return t("status_today");
  if (dateISO === tomorrow) return t("status_tomorrow");
  const d = new Date(dateISO + "T00:00:00");
  return `${t(DATE_DAY_KEYS[d.getDay()])} ${d.getDate()} ${t(DATE_MONTH_KEYS[d.getMonth()]).slice(0, 3).toLowerCase()}`;
}

function getDaysRange(count = 21, timezone?: string): string[] {
  const days: string[] = [];
  if (timezone) {
    const parts = new Intl.DateTimeFormat("en-CA", {timeZone: timezone, year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
    const get=(key:string)=>parts.find(part=>part.type===key)!.value;
    const first = new Date(`${get("year")}-${get("month")}-${get("day")}T12:00:00Z`);
    for(let i=0;i<count;i++) days.push(new Date(first.getTime()+i*86400000).toISOString().slice(0,10));
    return days;
  }
  const today = getToday();
  for (let i = 0; i < count; i++) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i, 12);
    days.push(formatISODate(d));
  }
  return days;
}

function isValidBookingDateISO(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day, 12);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

function withSelectedBookingDate(days: string[], selectedDate: string): string[] {
  if (!isValidBookingDateISO(selectedDate) || days.includes(selectedDate)) return days;
  return [...days, selectedDate].sort();
}

// ── Breadcrumb strip ────────────────────────────────────────────────────────────

function BreadcrumbStrip({
  business,
  item,
  date,
  accentColor,
}: {
  business: Business | null;
  item: BookableItem | null;
  date?: string;
  accentColor: string;
}) {
  const { t, lang } = useLanguage();
  if (!business) return null;
  return (
    <View style={bc.row}>
      <View style={[bc.pill, { borderColor: `${accentColor}40`, backgroundColor: `${accentColor}12` }]}>
        <Text style={[bc.text, { color: accentColor }]} numberOfLines={1}>
          {business.name}
        </Text>
      </View>
      {item && (
        <>
          <Feather name="chevron-right" size={12} color="rgba(255,255,255,0.20)" />
          <View style={bc.pillDim}>
            <Text style={bc.textDim} numberOfLines={1}>{trSector(item.title, lang)}</Text>
          </View>
        </>
      )}
      {item && date && (
        <>
          <Feather name="chevron-right" size={12} color="rgba(255,255,255,0.20)" />
          <View style={bc.pillDim}>
            <Text style={bc.textDim}>{formatDateLabel(date, t)}</Text>
          </View>
        </>
      )}
    </View>
  );
}

const bc = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 20,
    paddingBottom: 14,
    flexWrap: "wrap",
  },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
    borderWidth: 1,
    maxWidth: 140,
  },
  pillDim: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    maxWidth: 120,
  },
  text: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  textDim: {
    color: "rgba(255,255,255,0.40)",
    fontSize: 12,
    fontWeight: "600",
  },
});

// ── Main overlay ───────────────────────────────────────────────────────────────

export type BookingSearchOverlayProps = {
  thumbSearch?: boolean;
  /** Prefill the normal booking flow; its final action negotiates the original reservation. */
  changeSelection?: BookingChangeSelection;
  onProposalSubmit?: (draft: BookingProposalDraft) => Promise<void>;
  /** Owner-authorized local test data. Never falls back to live booking or agenda writes. */
  demoRepository?: DemoBookingRepository;
  initialBusinessId?: string;
  initialDemoServiceId?: string;
  initialDemoPartySize?: number;
  /** Optional local calendar date to preselect without changing the existing booking steps. */
  initialDateISO?: string;
  onDemoGoToBooking?: (dateISO: string, timeHHMM: string, entryId: string) => void | Promise<void>;
  visible: boolean;
  onClose: () => void;
  /** ↓↓ Cierra TODO el flujo y vuelve al Landing directamente (sin pasos intermedios). */
  onDismissAll?: () => void;
  onBookingConfirmed?: (booking: Booking, business: Business, item: BookableItem, professionalName?: string) => void | Promise<void>;
  /** Use the existing calendar focus/glow after authoritative confirmation. */
  openCalendarOnConfirmation?: boolean;
  /** The caller projects its calendar/list/Landing directly from the reservation repository. */
  canonicalCustomerBookings?: boolean;
  externalBorderColor?: string;
  onProviderSelected?: (business: Business | null) => void;
  /** Llamado inmediatamente cuando se crea un HOLD — permite refrescar contadores sin esperar al polling */
  onHoldCreated?: () => void;
  /** Llamado al pulsar OK en RESERVA CONFIRMADA — cierra el overlay y navega al calendario */
  onGoToBooking?: (dateISO: string, timeHHMM: string, entryId: string) => void | Promise<void>;
};

type Step = "search" | "item" | "professional" | "slots" | "hold" | "confirmed";

const STEP_ORDER: Step[] = ["search", "item", "professional", "slots", "hold", "confirmed"];

export function BookingSearchOverlay({
  visible,
  onClose,
  onDismissAll,
  onBookingConfirmed,
  openCalendarOnConfirmation = false,
  canonicalCustomerBookings = false,
  onProviderSelected,
  onHoldCreated,
  onGoToBooking,
  demoRepository,
  initialBusinessId,
  initialDemoServiceId,
  initialDemoPartySize,
  initialDateISO,
  onDemoGoToBooking,
  thumbSearch = false,
  changeSelection,
  onProposalSubmit,
}: BookingSearchOverlayProps) {
  const { publication, internalAccess, remoteInternalAccess } = useBookingModulePublication(visible, !!demoRepository);
  const visibleSectors = visibleBookingSectors(SECTORS, publication, internalAccess).filter(sector => sector.id !== "alimentacion" || remoteInternalAccess);
  const businessVisible = (business: Business) => bookingActivityEnabled(business.category, publication, internalAccess);
  const cancelSelectedBooking = (id: string) => demoRepository
    ? demoRepository.cancelBooking(id).catch(() => undefined)
    : cancelBooking(id);
  const { t, lang } = useLanguage();
  const { showPhotos, choose: choosePhotoView, ready: photoPreferenceReady } = useCatalogPhotoPreference(!!demoRepository);
  const insets = useSafeAreaInsets();
  const handedness = useContext(GoNavigationHand);
  const { fontScale, width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [servicesGuideBottom, setServicesGuideBottom] = useState(0);
  const servicesLayout = useRef({ sheetHeight: 0, headerBottom: 0, footerTop: Infinity, scrollOffset: 0 });
  const updateServicesLayout = (layout: Partial<typeof servicesLayout.current>) => {
    const metrics = Object.assign(servicesLayout.current, layout);
    setServicesGuideBottom(Math.max(0, metrics.sheetHeight - metrics.headerBottom - metrics.footerTop + metrics.scrollOffset));
  };
  const slideAnim = useRef(new Animated.Value(SCREEN_H)).current;
  const dragAnim  = useRef(new Animated.Value(0)).current;
  const stepAnim  = useRef(new Animated.Value(0)).current;
  const currentStep = useRef<Step>("search");

  const handleCloseRef   = useRef<() => void>(() => {});
  const handleBackRef    = useRef<() => void>(() => {});
  const dismissAllRef    = useRef<() => void>(() => {});

  // ── PanResponder botón "retroceder un nivel" (flecha simple) ─────────────
  const closePan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponderCapture: () => true,
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {},
      onPanResponderRelease: () => { handleBackRef.current(); },
      onPanResponderTerminate: () => {},
    })
  ).current;

  // ── PanResponder botón "ir al Landing" (doble flecha) ────────────────────
  const landingPan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponderCapture: () => true,
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {},
      onPanResponderRelease: () => { dismissAllRef.current(); },
      onPanResponderTerminate: () => {},
    })
  ).current;



  // ── Gesto derecho de cierre ─────────────────────────────────────────────
  // Usa onMoveShouldSetPanResponder (NO Capture) para que el sheet NO pueda
  // robar el responder del botón de cierre cuando closePan ya lo tiene.


  // ── Keyboard awareness ────────────────────────────────────────────────────
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    const showEvt = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvt = "keyboardDidHide";
    const onShow = Keyboard.addListener(showEvt, (e) => {
      setKeyboardVisible(true);
      setKeyboardHeight(Math.max(0,SCREEN_H-(e.endCoordinates.screenY??(SCREEN_H-e.endCoordinates.height))));
    });
    const onHide = Keyboard.addListener(hideEvt, () => {
      setKeyboardVisible(false);
      setKeyboardHeight(0);
    });
    return () => { onShow.remove(); onHide.remove(); };
  }, []);

  const [step, setStep] = useState<Step>("search");
  currentStep.current = step;
  useEffect(() => { updateServicesLayout({ scrollOffset: 0 }); }, [step]);
  const [query, setQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedSubCategory, setSelectedSubCategory] = useState<string | null>(null);
  const [results, setResults] = useState<Business[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedBusiness, setSelectedBusiness] = useState<Business | null>(null);
  const [partyText, setPartyText] = useState("2");
  const serverBookings = demoRepository && selectedBusiness ? demoRepository.usesServerBookings(selectedBusiness.id) : !!demoRepository?.store.serverBookings;
  const restaurantBooking = !serverBookings && canonicalBookingActivity(selectedBusiness?.category) === "restaurante";
  const partySize = restaurantBooking ? (changeSelection?.peopleCount ?? Number(partyText)) : 1;
  const restaurantTableTimeChange = changeSelection?.isRestaurantTable === true;
  const validPartySize = Number.isInteger(partySize) && partySize >= 1 && partySize <= 40;
  const [recentBizs, setRecentBizs] = useState<Business[]>([]);
  const [items, setItems] = useState<BookableItem[]>([]);
  const [selectedItem, setSelectedItem] = useState<BookableItem | null>(null);
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [designSelections,setDesignSelections]=useState<BookingDesignSelection[]>([]);
  const [designError,setDesignError]=useState("");
  useEffect(()=>{setDesignSelections(current=>{const next=current.filter(choice=>selectedServiceIds.includes(choice.serviceId));return next.length===current.length?current:next;});},[selectedServiceIds]);
  const [catalogQuote, setCatalogQuote] = useState<CatalogQuote | null>(null);
  const [selectedServices, setSelectedServices] = useState<BookingService[]>([]);
  const [availableDates, setAvailableDates] = useState<string[] | null>(null);
  const [slotError, setSlotError] = useState("");
  const slotGeneration = useRef(0);
  let serviceSelection: ReturnType<typeof summarizeBookingServices> | null = null;
  try { if (selectedServiceIds.length) serviceSelection = summarizeBookingServices(items, selectedServiceIds); } catch { /* catalogue changed: keep selection, disallow continuation */ }
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [selectedStaff, setSelectedStaff] = useState<Staff | null | "none">(null);
  const [selectedDate, setSelectedDate] = useState(isValidBookingDateISO(initialDateISO) ? initialDateISO : formatISODate(getToday()));
  const selectionScope = `${selectedBusiness?.id ?? ""}|${selectedServiceIds.join(",")}|${selectedStaff && selectedStaff !== "none" ? selectedStaff.id : "any"}|${restaurantBooking ? partySize : ""}|${changeSelection?.bookingId ?? ""}|${changeSelection?.restaurantTableId ?? ""}`;
  const slotScope = `${selectionScope}|${selectedServices.map(service=>service.id).join(",")}|${catalogQuote?.selectedAssociationIds.join(",") ?? ""}|${catalogQuote?.totalPrice ?? ""}|${selectedDate}|${visible}|${step}|${JSON.stringify(designSelections)}`;
  const currentSlotScope = useRef(""); currentSlotScope.current = slotScope;
  const [slots, setSlots] = useState<SlotWithStatus[]>([]);
  useEffect(() => () => { currentSlotScope.current = ""; slotGeneration.current++; }, []);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [activeHold, setActiveHoldState] = useState<Booking | null>(null);
  const currentHold = useRef<Booking | null>(null);
  const submittedHoldId = useRef<string | null>(null);
  const setActiveHold = (hold: Booking | null) => { currentHold.current=hold; setActiveHoldState(hold); };
  const [proposalReview, setProposalReview] = useState<BookingProposalDraft | null>(null);
  const [confirmedBooking, setConfirmedBooking] = useState<Booking | null>(null);
  const [confirming, setConfirming] = useState(false);
  const confirmInFlight = useRef(false);
  // Anti-doble-reserva: true cuando claimSlot o isSlotOccupied detectan conflicto
  const [slotTakenError, setSlotTakenError] = useState(false);

  const availabilityDays = useMemo(() => getDaysRange(21, demoRepository && !serverBookings ? undefined : selectedBusiness?.timezone), [demoRepository, serverBookings, selectedBusiness?.timezone]);
  const daysWithInitialDate = withSelectedBookingDate(availabilityDays, isValidBookingDateISO(initialDateISO) ? initialDateISO : "");
  const days = withSelectedBookingDate(daysWithInitialDate, selectedDate);

  const goToStep = (next: Step, direction: "forward" | "back" = "forward") => {
    const offset = direction === "forward" ? SCREEN_W : -SCREEN_W;
    stepAnim.setValue(offset);
    setStep(next);
    Animated.spring(stepAnim, {
      toValue: 0,
      useNativeDriver: true,
      damping: 26,
      stiffness: 260,
      mass: 0.8,
    }).start();
    currentStep.current = next;
  };

  useEffect(() => {
    let current = true;
    if (visible) {
      if (demoRepository) setPartyText(String(initialDemoPartySize ?? 1));
      setSelectedDate(isValidBookingDateISO(initialDateISO) ? initialDateISO : formatISODate(getToday()));
      setStep("search");
      setQuery("");
      setSelectedCategory(null);
      setSelectedSubCategory(null);
      setResults([]);
      setSelectedBusiness(null);
      setSelectedItem(null);
      setSelectedServiceIds([]);setDesignSelections([]);setDesignError(""); setSelectedServices([]); setAvailableDates(null); setSlotError("");
      setStaffList([]);
      setSelectedStaff(null);
      setActiveHold(null); setProposalReview(null); setCatalogQuote(null);
      setConfirmedBooking(null);
      dragAnim.setValue(0);
      stepAnim.setValue(0);
      // Same business and the same Services > Professional > Slots > Review steps as Reservar.
      if (changeSelection) {
        setSelectedBusiness(changeSelection.business); setSelectedItem(null);
        setDesignSelections(changeSelection.designSelections??[]);setSelectedServices(changeSelection.services); setSelectedServiceIds(changeSelection.rootIds ?? changeSelection.services.map(service => service.id));
        setSelectedStaff(changeSelection.isRestaurantTable ? null : changeSelection.staff ?? "none"); setSlots([]);
        const nextStep: Step = changeSelection.isRestaurantTable ? "slots" : "item";
        currentStep.current = nextStep; setStep(nextStep);
      } else if (demoRepository) {
        demoRepository.getActiveBusinesses().then(all => {
          if (!current) return;
          const available = all.filter(businessVisible);
          setRecentBizs(available);
          const initial = initialBusinessId && available.find(business => business.id === initialBusinessId);
          if (initial && !initial.setupMissingSteps?.length) {
            setSelectedBusiness(initial);
            setSelectedDate(isValidBookingDateISO(initialDateISO) ? initialDateISO : getDaysRange(1)[0]);
            if (initialDemoServiceId) setSelectedServiceIds([initialDemoServiceId]);
            setStep("item");
          }
        }).catch(() => { if (current) setRecentBizs([]); });
      } else {
        getRecentBusinessIds(5).then(async (ids) => {
          if (!current) return;
          if (ids.length === 0 && !initialBusinessId) { setRecentBizs([]); return; }
          const all = await getActivebusinesses();
          const ordered = ids.map(id => all.find(business => business.id === id && businessVisible(business))).filter((business): business is Business => !!business);
          if (current) {
            setRecentBizs(ordered);
            const initial = initialBusinessId && all.find(business => business.id === initialBusinessId && businessVisible(business));
            if (initial) { setSelectedBusiness(initial); setSelectedDate(isValidBookingDateISO(initialDateISO) ? initialDateISO : getDaysRange(1, initial.timezone)[0]); setStep("item"); }
          }
        }).catch(() => { if (current) setRecentBizs([]); });
      }
      Animated.spring(slideAnim, {
        toValue: 0,
        useNativeDriver: true,
        damping: 24,
        stiffness: 220,
        mass: 0.85,
      }).start();
    } else {
      Animated.timing(slideAnim, {
        toValue: SCREEN_H,
        duration: 260,
        useNativeDriver: true,
      }).start();
    }
    return () => { current = false; };
  }, [visible, demoRepository, initialBusinessId, initialDemoServiceId, initialDemoPartySize, initialDateISO, changeSelection]);

  useEffect(() => {
    if (!visible || step !== "search") return;
    // Search triggers with ≥1 char typed OR a subcategory selected.
    // Browsing categories (madre) only shows subcategories — no search yet.
    if (query.length < 1 && !selectedSubCategory) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    let current = true;
    const timer = setTimeout(async () => {
      try {
        const r = (await (demoRepository ? demoRepository.searchBusinesses(query) : searchBusinesses(query))).filter(businessVisible);
        // Client-side sub-category filter
        const filtered = selectedSubCategory
          ? r.filter(b => {
              if (canonicalBookingActivity(b.category) === selectedSubCategory) return true;
              // Also match businesses whose category is the parent sector id
              const parentSector = visibleSectors.find(s => s.subs.some(sub => sub.id === selectedSubCategory));
              return !!(parentSector && b.category === parentSector.id);
            })
          : r;
        if (current) setResults(filtered);
      } catch (error) {
        if (current) {
          setResults([]);
          Alert.alert("No se pudieron cargar negocios", error instanceof Error ? error.message : "Comprueba la conexión e inténtalo de nuevo.");
        }
      } finally {
        if (current) setSearching(false);
      }
    }, 300);
    return () => { current = false; clearTimeout(timer); };
  }, [query, visible, step, selectedSubCategory, demoRepository, publication, internalAccess]);

  useEffect(() => {
    // A role/release change removes stale discoverable choices without touching stored data.
    setRecentBizs(current => current.filter(businessVisible));
    setResults(current => current.filter(businessVisible));
    if (selectedCategory && !visibleSectors.some(sector => sector.id === selectedCategory)) {
      setSelectedCategory(null); setSelectedSubCategory(null);
    }
    if (selectedSubCategory && !visibleSectors.some(sector => sector.subs.some(sub => sub.id === selectedSubCategory))) setSelectedSubCategory(null);
    if (!changeSelection && selectedBusiness && !businessVisible(selectedBusiness)) {
      setSelectedBusiness(null); setSelectedItem(null); setSelectedServiceIds([]);setDesignSelections([]);setDesignError(""); setStep("search");
    }
  }, [publication, internalAccess]);

  useEffect(() => {
    if (!selectedBusiness) return;
    let current = true;
    setItems([]); setStaffList([]);
    if (changeSelection?.isRestaurantTable) return () => { current = false; };
    (demoRepository ? demoRepository.getBookableItems(selectedBusiness.id) : getBookableItems(selectedBusiness.id, true)).then((its) => {
      if (current) {
        const available=its.filter(i=>i.active&&i.visible);setItems(available);
        if(changeSelection){
          const roots=changeSelection.rootIds ?? changeSelection.services.map(service=>service.id);
          if(!roots.length || roots.some(id=>!available.some(item=>item.id===id)))setSlotError(lang==="en"?"Some original items cannot be preselected. Review the catalogue; the original booking is unchanged.":"No se pueden precargar todos los elementos originales. Revisa el catálogo; la reserva original se conserva.");
          setSelectedServiceIds(ids=>ids.filter(id=>available.some(item=>item.id===id)));
        }
      }
    }).catch((error) => {
      if (!current) return;
      setItems([]);
      Alert.alert("No se pudieron cargar servicios", error instanceof Error ? error.message : "Comprueba la conexión e inténtalo de nuevo.");
    });
    (demoRepository ? demoRepository.getStaff(selectedBusiness.id) : getStaff(selectedBusiness.id)).then((all) => {
      if (!current) return;
      // ── Limpieza defensiva antes de pintar profesionales ──────────────────
      // 1. Eliminar registros sin id o con nombre < 3 chars (parciales legacy)
      // 2. Deduplicar por nombre normalizado
      const seenNorm = new Set<string>();
      const clean = all.filter((s) => {
        if (!s.id) return false;
        const name = (s.name ?? "").trim();
        if (name.length < 3) return false;
        const norm = s.id; // identity, never collapse two professionals with the same name
        if (seenNorm.has(norm)) return false;
        seenNorm.add(norm);
        return true;
      });
      console.log("PROFESSIONALS_SOURCE = " + (demoRepository ? "owner_demo" : "go_staff_v1") + " businessId=" + selectedBusiness.id);
      console.log("PROFESSIONALS_RENDERED =", clean.map((s) => s.name));
      setStaffList(clean);
    }).catch(() => {});
    return () => { current = false; };
  }, [selectedBusiness, demoRepository, changeSelection]);

  const loadSlots = useCallback(async () => {
    if (!selectedBusiness || !selectedItem && !restaurantTableTimeChange || currentHold.current || slotScope !== currentSlotScope.current) return;
    const generation = ++slotGeneration.current;
    const scope = slotScope;
    // Preserve a failed revalidation's explanation when returning from review.
    setSlots([]);
    setLoadingSlots(true);
    // Pass staffId so the slot engine uses staff-specific AvailabilityWindows when
    // they exist (created by syncWithBookingSystem). Falls back to business-level
    // windows automatically when no staff windows are found for that day.
    const staffId = selectedStaff && selectedStaff !== "none" ? selectedStaff.id : undefined;
    console.log("[loadSlots] businessId →", selectedBusiness.id,
      "| itemId →", selectedItem?.id ?? (restaurantTableTimeChange ? "restaurant-table-change" : "(none)"),
      "| date →", selectedDate,
      "| staffId usado →", staffId ?? "(sin profesional)");
    try {
    if (restaurantBooking && !validPartySize) throw new Error("Indica entre 1 y 40 comensales.");
    const raw = restaurantTableTimeChange
      ? await getTimelineAvailability(selectedBusiness.id, [], selectedDate, undefined, { changeBookingId:changeSelection!.bookingId }).then(result=>result.slots)
      : demoRepository ? await demoRepository.getAllSlots(
      selectedBusiness.id,
      selectedItem!.id,
      selectedDate,
      staffId,
      selectedServices.map(service => service.id),
      restaurantBooking ? partySize : undefined,
    ) : changeSelection
      ? (await getTimelineAvailability(selectedBusiness.id, selectedServices.map(service => service.id), selectedDate, staffId, { changeBookingId:changeSelection.bookingId, ...(restaurantBooking?{partySize}:{}) })).slots
      : restaurantBooking
      ? (await getTimelineAvailability(selectedBusiness.id, selectedServices.map(service => service.id), selectedDate, staffId, { partySize })).slots
      : await getAllSlots(selectedBusiness.id, selectedItem!.id, selectedDate, staffId, selectedServices.map(service => service.id));
    if (generation !== slotGeneration.current || scope !== currentSlotScope.current) return;
    console.log("[loadSlots] slots totales →", raw.length,
      "| disponibles →", raw.filter(s => s.isAvailable).length,
      "| bloqueados →", raw.filter(s => !s.isAvailable).length);
    console.log("[loadSlots] slots bloqueados (ocupados):",
      raw.filter(s => !s.isAvailable).map(s => s.startDatetime.substring(11, 16)));

    // ── Horario personalizado del profesional ──────────────────────────────
    // Si el cliente seleccionó un profesional concreto (no "Sin preferencia"),
    // y ese profesional tiene horario propio (useCompanySchedule=false),
    // filtramos los slots para que solo aparezcan los que caben dentro de
    // sus turnos. Los slots fuera de esos turnos no se muestran.
    // No second schedule filter: live results already validate the full sequence
    // against company, professional and resource windows in the database.

    setSlots(raw);
    } catch (error) {
      if (generation === slotGeneration.current && scope === currentSlotScope.current) {
        setSlots([]); setSlotError(error instanceof Error ? error.message : "No se pudo consultar la disponibilidad.");
      }
    } finally { if (generation === slotGeneration.current && scope === currentSlotScope.current) setLoadingSlots(false); }
  }, [selectedBusiness, selectedItem, selectedDate, selectedStaff, selectedServices, demoRepository, changeSelection, restaurantTableTimeChange, restaurantBooking, partySize, validPartySize, lang, slotScope]);

  useEffect(() => {
    let current = true;
    setAvailableDates(null);
    if (!visible || step !== "slots" || !selectedBusiness || !selectedItem && !restaurantTableTimeChange) return;
    const staffId = selectedStaff && selectedStaff !== "none" ? selectedStaff.id : undefined;
    if (restaurantBooking && !validPartySize) return;
    void Promise.resolve().then(() => restaurantTableTimeChange
      ? getTimelineAvailability(selectedBusiness.id, [], availabilityDays[0], undefined, { days: availabilityDays.length, datesOnly: true, changeBookingId:changeSelection!.bookingId })
      : demoRepository ? demoRepository.getAvailableDates(selectedBusiness.id, selectedServices.map(service => service.id), availabilityDays[0], staffId, availabilityDays.length, restaurantBooking ? partySize : undefined).then(availableDates=>({availableDates})) : getTimelineAvailability(selectedBusiness.id, selectedServices.map(service => service.id), availabilityDays[0], staffId, { days: availabilityDays.length, datesOnly: true, ...(restaurantBooking ? { partySize } : {}), ...(changeSelection?{changeBookingId:changeSelection.bookingId}:{}) }))
      .then(result => { if (current) setAvailableDates(result.availableDates); })
      .catch(error => { if (current) { setAvailableDates([]); setSlotError(error instanceof Error ? error.message : "No se pudo consultar la disponibilidad."); } });
    return () => { current = false; };
  }, [visible, step, selectionScope, demoRepository, selectedBusiness, selectedItem, restaurantTableTimeChange, changeSelection, selectedDate, selectedStaff, selectedServices, restaurantBooking, partySize, availabilityDays]);

  useEffect(() => {
    if (step === "slots") loadSlots();
  }, [step, loadSlots]);

  const missingSetup = (business: Business) => (business.setupMissingSteps ?? []).map(index => (lang === "en"
    ? ["Name and activity", "Location", "Opening hours", "Services", "Tables / resources", "Booking settings", "Floor plan", "Final review"]
    : ["Nombre y actividad", "Ubicación", "Horarios", "Servicios", "Mesas / recursos", "Condiciones de reserva", "Plano", "Revisión final"])[index]).join(", ");
  const handleSelectBusiness = (b: Business) => {
    if (!businessVisible(b)) return;
    if (demoRepository && b.setupMissingSteps?.length) {
      Alert.alert(lang === "en" ? "Complete this test business" : "Completa este negocio de prueba", missingSetup(b)); return;
    }
    Keyboard.dismiss();
    Haptics.selectionAsync().catch(() => {});
    setSelectedBusiness(b);
    setSelectedDate(isValidBookingDateISO(initialDateISO) ? initialDateISO : getDaysRange(1, demoRepository && !demoRepository.usesServerBookings(b.id) ? undefined : b.timezone)[0]);
    setItems([]); setSelectedItem(null); setSelectedServiceIds([]);setDesignSelections([]);setDesignError(""); setSelectedServices([]); setSelectedStaff(null); setSlots([]);
    if (!demoRepository) {
      onProviderSelected?.(b);
      recordBusinessVisit(b.id).catch(() => {});
    }
    goToStep("item", "forward");
  };

  const handleSelectItem = (item: BookableItem) => {
    Haptics.selectionAsync().catch(() => {});
    setSelectedServiceIds(ids => ids.includes(item.id) ? ids.filter(id => id !== item.id) : [...ids, item.id]);
  };

  const handleChooseDesign=(item:BookableItem,photoRef?:string)=>{
    const next=chooseCatalogDesign(designSelections,item,photoRef);setDesignSelections(next);setDesignError("");
    if(photoRef)setSelectedServiceIds(ids=>ids.includes(item.id)?ids:[...ids,item.id]);
  };

  const handleSaveServices = () => {
    if (!serviceSelection || restaurantBooking && !validPartySize) return;
    try{if(!changeSelection)reviewCatalogDesigns(designSelections,items,selectedServiceIds);setDesignError("");}catch(error){setDesignError(error instanceof Error?error.message:"Revisa el diseño elegido.");return;}
    {
      if (!catalogQuote?.ready || catalogQuote.businessId !== selectedBusiness?.id || JSON.stringify(catalogQuote.rootIds) !== JSON.stringify(selectedServiceIds)) return;
      const services = catalogBookingServices(catalogQuote);
      setSelectedItem({ ...serviceSelection.item, price: catalogQuote.totalPrice, durationMinutes: services.reduce((minutes, service) => minutes + service.durationMinutes, 0) }); setSelectedServices(services);
    }
    if(!changeSelection)setSelectedStaff(null);
    else setSelectedStaff(current=>current && current!=="none" && staffList.length
      ? staffList.find(person=>person.id===current.id&&staffSupportsBookingServices(person,catalogBookingServices(catalogQuote!).map(service=>service.id))) ?? null : current);
    setSlots([]);setProposalReview(null);setSlotError("");setSlotTakenError(false);
    goToStep("professional", "forward");
  };

  const handleSelectStaff = (staff: Staff | "none") => {
    Haptics.selectionAsync().catch(() => {});
    setSlotError("");setSlotTakenError(false);
    setSelectedStaff(staff);
    goToStep("slots", "forward");
  };

  const useCatalogOfferPricing = !demoRepository && (canonicalBookingActivity(selectedBusiness?.category) === "peluqueria" || catalogQuote?.editorStructureRevision !== undefined);
  const [comparison, setComparison] = useState<{ scope: string; prices: BookingDiscountPrices }>();
  useEffect(() => {
    let active = true;
    setComparison(undefined);
    if (step !== "slots" || !useCatalogOfferPricing || !catalogQuote || !slots.length) return;
    const scope = currentSlotScope.current;
    const starts = [...new Set(compactTimelineOptions(slots.filter(slot => slot.isAvailable)).flatMap(slot =>
      slot.startInstant ? [new Date(slot.startInstant).toISOString()] : []))];
    if (!starts.length || starts.length > 112) return;
    const staffId=selectedStaff&&selectedStaff!=="none"?selectedStaff.id:undefined;
    void getBookingDiscountPrices(catalogQuote, starts, staffId, restaurantBooking?partySize:undefined).then(prices => {
      if (active && currentSlotScope.current === scope && Object.values(prices).some(price => price.available!==false && price.totalPrice!==null
        && (price.discountTotal > 0 || Math.abs(price.totalPrice-catalogQuote.totalPrice)>0.001))) {
        setComparison({ scope, prices });
      }
    }).catch(() => {}); // Optional comparison; the selected quote still gates confirmation.
    return () => { active = false; };
  }, [slots, step, useCatalogOfferPricing, catalogQuote, selectedDate, selectionScope, selectedStaff, restaurantBooking, partySize]);
  const showSlotPrice = (slot: AvailableSlot) => {
    if (!slot.startInstant || comparison?.scope !== currentSlotScope.current || !catalogQuote) return null;
    const price = comparison.prices[new Date(slot.startInstant).toISOString()];
    if (!price || price.available === false || price.totalPrice === null) return null;
    const money = new Intl.NumberFormat(lang === "en" ? "en-GB" : "es-ES", { style: "currency", currency: catalogQuote.currency });
    return <Text style={[s.slotUnitsAvail, {color:price.discountTotal > 0 ? accentColor : "#fff"}]}>{money.format(price.totalPrice)}</Text>;
  };
  const reviewingSlot = useRef(false);
  const handleSelectSlot = async (slot: AvailableSlot) => {
    if (!selectedBusiness || (!selectedItem && !restaurantTableTimeChange) || reviewingSlot.current || currentStep.current !== "slots"
      || slotScope !== currentSlotScope.current || (!changeSelection && currentHold.current)) return;
    reviewingSlot.current = true;
    const scope = slotScope;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    try {
      if (changeSelection) {
        setSlotTakenError(false);setSlotError("");
        // "No preference" can return a different professional on every read.
        // Revalidate the chosen plan, rather than asking for another assignment.
        const staffId=restaurantTableTimeChange?undefined:selectedStaff && selectedStaff!=="none"?selectedStaff.id:slot.staffId;
        const fresh=restaurantTableTimeChange
          ? (await getTimelineAvailability(selectedBusiness.id,[],selectedDate,undefined,{changeBookingId:changeSelection.bookingId})).slots
          : demoRepository
          ? await demoRepository.getAllSlots(selectedBusiness.id,selectedItem!.id,selectedDate,staffId,selectedServices.map(service=>service.id),restaurantBooking?partySize:undefined)
          : (await getTimelineAvailability(selectedBusiness.id,selectedServices.map(service=>service.id),selectedDate,staffId,{...(restaurantBooking?{partySize}:{}),changeBookingId:changeSelection.bookingId})).slots;
        if(scope!==currentSlotScope.current)return;
        setSlots(fresh);
        const selected=fresh.find(candidate=>candidate.isAvailable&&!candidate.isBlocked
          && (candidate.startInstant??candidate.startDatetime)===(slot.startInstant??slot.startDatetime)
          && candidate.staffId===slot.staffId && candidate.endDatetime===slot.endDatetime
          && (!restaurantTableTimeChange || candidate.timingSnapshot?.kind==="restaurant-table"
            && candidate.timingSnapshot.tableId===changeSelection.restaurantTableId
            && candidate.timingSnapshot.partySize===changeSelection.peopleCount));
        if(!selected){setSlotError(lang==="en"?"That slot is no longer available. Choose another.":"Esta franja ya no está disponible. Elige otra.");return;}
        if(restaurantTableTimeChange){setProposalReview({slot:selected});goToStep("hold","forward");return;}
        if(!selectedItem)throw new Error("No se pudo identificar el servicio original; la reserva se mantiene sin cambios.");
        if(!catalogQuote?.ready)throw Error("Revisa los servicios y el precio antes de proponer.");
        const quote=useCatalogOfferPricing&&selected.startInstant?await quoteBookingDiscount(catalogQuote,selected.startInstant,staffId,restaurantBooking?partySize:undefined):catalogQuote;
        if(scope!==currentSlotScope.current)return;
        setProposalReview({slot:selected,selection:{serviceIds:selectedServices.map(service=>service.id),staffId,
          professionalName:staffList.find(person=>person.id===staffId)?.name ?? (selectedStaff && selectedStaff!=="none"?selectedStaff.name:undefined),
          durationMinutes:(Date.parse(selected.endInstant??selected.endDatetime)-Date.parse(selected.startInstant??selected.startDatetime))/60000,
          catalogSnapshot:quote}});
        goToStep("hold","forward");
        return;
      }
      if(!selectedItem)throw new Error("No se pudo identificar el servicio original; no se ha creado ninguna reserva.");
      const staffId = slot.staffId ?? (selectedStaff && selectedStaff !== "none" ? selectedStaff.id : undefined);
      console.log("[BOOKING_CHECK_INPUT] handleSelectSlot →", {
        businessId:    selectedBusiness.id,
        staffId,
        selectedStaffRaw: selectedStaff === null ? "null" : selectedStaff === "none" ? "none" : `${(selectedStaff as any).id} (${(selectedStaff as any).name})`,
        startDatetime: slot.startDatetime,
        endDatetime:   slot.endDatetime,
        serviceId:     selectedItem.id,
        serviceTitle:  selectedItem.title,
      });
      setSlotTakenError(false);
      // createHold llama a claimSlotOrReject internamente — READ→CHECK→WRITE atómico.
      // No hay pre-check por UI: el bloqueo vive en la capa de storage.
      const timedQuote = useCatalogOfferPricing && catalogQuote && slot.startInstant
        ? await quoteBookingDiscount(catalogQuote, slot.startInstant, staffId, restaurantBooking?partySize:undefined)
        : catalogQuote;
      if (scope !== currentSlotScope.current) return;
      const result = await (demoRepository?.createHold ?? createHold)({
        businessId: selectedBusiness.id,
        bookableItemId: selectedItem.id,
        designSelections:reviewCatalogDesigns(designSelections,items,selectedServiceIds),
        ...(selectedServices.length ? { services: selectedServices } : {}),
        ...(timedQuote ? { catalogSnapshot: timedQuote } : {}),
        startInstant: slot.startInstant, endInstant: slot.endInstant, timingSnapshot: slot.timingSnapshot,
        customerId: demoRepository?.ownerUserId ?? "me",
        staffId,
        startDatetime: slot.startDatetime,
        endDatetime: slot.endDatetime,
        unitsReserved: 1,
        peopleCount: partySize,
        ...(restaurantBooking && !demoRepository ? { restaurantPartySize: partySize } : {}),
      });
      if (scope !== currentSlotScope.current) {
        if (result.ok) await cancelSelectedBooking(result.booking.id).catch(() => {});
        return;
      }
      if (!result.ok) {
        // El slot ya estaba ocupado en el momento de escribir el HOLD
        setSlotTakenError(true);
        loadSlots();
        return;
      }
      setActiveHold(result.booking);
      goToStep("hold", "forward");
      // Notifica inmediatamente — sin esperar al polling de 3 min
      if (!demoRepository) onHoldCreated?.();
    } catch (error) {
      if (scope === currentSlotScope.current) setSlotError(error instanceof Error ? error.message : "No se pudo comprobar el horario. No se ha creado ninguna reserva.");
    } finally {
      reviewingSlot.current = false;
    }
  };

  const handleConfirm = async () => {
    if(changeSelection){
      if(!proposalReview || !selectedBusiness || (!selectedItem && !restaurantTableTimeChange) || confirmInFlight.current)return;
      const scope=currentSlotScope.current;confirmInFlight.current=true;setConfirming(true);setSlotError("");
      try {
        const staffId=proposalReview.selection?.staffId;
      const fresh=restaurantTableTimeChange
          ? (await getTimelineAvailability(selectedBusiness.id,[],selectedDate,undefined,{changeBookingId:changeSelection.bookingId})).slots
          : demoRepository
          ? await demoRepository.getAllSlots(selectedBusiness.id,selectedItem!.id,selectedDate,staffId,selectedServices.map(service=>service.id),restaurantBooking?partySize:undefined)
          : (await getTimelineAvailability(selectedBusiness.id,selectedServices.map(service=>service.id),selectedDate,staffId,{...(restaurantBooking?{partySize}:{}),changeBookingId:changeSelection.bookingId})).slots;
        if(scope!==currentSlotScope.current)return;
        const slot=proposalReview.slot;
        if(!fresh.some(candidate=>candidate.isAvailable&&!candidate.isBlocked
          && (candidate.startInstant??candidate.startDatetime)===(slot.startInstant??slot.startDatetime)
          && candidate.staffId===slot.staffId&&candidate.endDatetime===slot.endDatetime
          && (!restaurantTableTimeChange || candidate.timingSnapshot?.kind==="restaurant-table"
            && candidate.timingSnapshot.tableId===changeSelection.restaurantTableId
            && candidate.timingSnapshot.partySize===changeSelection.peopleCount))){
          setSlotTakenError(true);setProposalReview(null);setSlots(fresh);
          setSlotError(lang==="en"?"That slot is no longer available. Choose another.":"Esta franja ya no está disponible. Elige otra.");
          goToStep("slots","back");return;
        }
        if(!onProposalSubmit)throw Error("No se puede enviar la propuesta en este contexto.");
        await onProposalSubmit(proposalReview);
      } catch(error){if(scope===currentSlotScope.current)setSlotError(error instanceof Error?error.message:"No se pudo enviar la propuesta. La reserva original se conserva.");}
      finally{confirmInFlight.current=false;setConfirming(false);}
      return;
    }
    console.log("[ENTER_FUNCTION] BookingSearchOverlay.handleConfirm ENTERED", {
      hasActiveHold: !!activeHold,
      holdId:        activeHold?.id,
      holdStatus:    activeHold?.status,
      businessId:    selectedBusiness?.id,
      itemId:        selectedItem?.id,
      step,
    });
    console.log("[CONFIRM_PATH_REACHED] BookingSearchOverlay.handleConfirm ENTERED", {
      hasActiveHold: !!activeHold,
      hasSelectedBusiness: !!selectedBusiness,
      hasSelectedItem: !!selectedItem,
    });
    if (!activeHold || !selectedBusiness || !selectedItem || confirmInFlight.current
      || currentHold.current?.id !== activeHold.id || slotScope !== currentSlotScope.current) return;
    const confirmationScope=slotScope;
    let reviewHold=activeHold;
    confirmInFlight.current = true;
    try {
      setConfirming(true);
      setSlotTakenError(false);

      console.log("[BOOKING_CHECK_INPUT] handleConfirm (HOLD→CONFIRMED) →", {
        holdId:        activeHold.id,
        businessId:    activeHold.businessId,
        staffId:       activeHold.staffId,
        startDatetime: activeHold.startDatetime,
        endDatetime:   activeHold.endDatetime,
      });

      // ── BLOQUEO ATÓMICO: claimSlot con self-replace (HOLD → CONFIRMED) ────────
      // Pasa el mismo ID del HOLD → claimSlot lo salta en el check de conflictos
      // y lo reemplaza en storage (upsert). Si otro booking coincide, devuelve ok:false.
      let result;
      try {
        // A local HOLD may expire while its chosen slot is still free. Renew the
        // same selection internally; remote review IDs stay stable for retries.
        // Never replace an ID after an uncertain confirmation attempt.
        if (demoRepository && !serverBookings && reviewHold.holdExpiresAt
          && Date.parse(reviewHold.holdExpiresAt) <= Date.now() && submittedHoldId.current !== reviewHold.id) {
          const {id,status,holdExpiresAt,paymentStatus,...selection}=reviewHold;
          const renewed=await demoRepository.createHold(selection);
          if (confirmationScope !== currentSlotScope.current || currentHold.current?.id !== reviewHold.id) {
            if(renewed.ok)void cancelSelectedBooking(renewed.booking.id).catch(()=>{});
            return;
          }
          if(renewed.ok){reviewHold=renewed.booking;setActiveHold(reviewHold);}else result=renewed;
        }
        if(!result){
          submittedHoldId.current=reviewHold.id;
          result = await (demoRepository?.claimSlot ?? claimSlot)({
            ...reviewHold,
            status: "CONFIRMED",
            holdExpiresAt: undefined,
          });
        }
        if (confirmationScope !== currentSlotScope.current || currentHold.current?.id !== reviewHold.id) return;
      } catch (error) {
        if (confirmationScope !== currentSlotScope.current || currentHold.current?.id !== reviewHold.id) return;
        setConfirming(false);
        if (error instanceof BookingApiError && error.code === "CATALOG_QUOTE_STALE") {
          cancelSelectedBooking(reviewHold.id).catch(() => {});
          setActiveHold(null);
          goToStep("slots", "back");
          Alert.alert(lang === "en" ? "Price changed" : "El precio ha cambiado",
            lang === "en" ? "Choose the time again and review the updated price." : "Vuelve a elegir el horario y revisa el nuevo precio.");
          return;
        }
        if (
          error instanceof BookingApiError &&
          (error.status === 409 || ["23P01","BOOKING_CONFLICT","BOOKING_OUTSIDE_AVAILABILITY","BOOKING_STAFF_UNAVAILABLE","BOOKING_GAP_NOT_MULTIPLE"].includes(error.code ?? ""))
        ) {
          cancelSelectedBooking(reviewHold.id).catch(() => {});
          setActiveHold(null);
          setSlotTakenError(true);
          goToStep("slots", "back");
          loadSlots();
          return;
        }
        if (error instanceof Error) {
          Alert.alert("No se pudo confirmar", error.message);
        } else {
          Alert.alert("No se pudo confirmar", "Inicia sesión e inténtalo de nuevo.");
        }
        return;
      }

      setConfirming(false);

      if (!result.ok) {
        // Expired local drafts already release capacity; cancelling one would
        // incorrectly project an unconfirmed draft into reservation history.
        const expiredLocalHold=demoRepository && !serverBookings && reviewHold.holdExpiresAt
          && Date.parse(reviewHold.holdExpiresAt)<=Date.now();
        if(!expiredLocalHold)void cancelSelectedBooking(reviewHold.id).catch(() => {});
        setActiveHold(null);
        setSlotTakenError(true);
        goToStep("slots", "back");
        loadSlots();
        return;
      }

      const confirmed = result.booking;
      setConfirmedBooking(confirmed);
      // Derive professional info BEFORE callback so caller also receives it
      const proNameForLog =
        selectedStaff === null   ? undefined :
        selectedStaff === "none" ? t("biz_no_preference") :
        `${selectedStaff.emoji ?? "👤"} ${selectedStaff.name}`;
      const proIdForLog =
        selectedStaff === null || selectedStaff === "none" ? undefined :
        selectedStaff.id;
      setActiveHold(null);
      if (!demoRepository || openCalendarOnConfirmation) {
        try { await onBookingConfirmed?.(confirmed, selectedBusiness, selectedItem, proNameForLog); }
        catch { setSlotError(lang === "en" ? "Your reservation is saved. Its calendar could not be refreshed yet." : "Tu reserva está guardada. No se pudo actualizar su calendario todavía."); }
        if (!demoRepository && !canonicalCustomerBookings) syncBookingToGoLog(confirmed, selectedBusiness, selectedItem, proNameForLog, proIdForLog).catch(() => {});
      }
      goToStep("confirmed", "forward");
      if (openCalendarOnConfirmation && ["CONFIRMED", "ACCEPTED"].includes(confirmed.status) && await openConfirmedBookingInCalendar(confirmed)) return;
      if (["CONFIRMED", "ACCEPTED"].includes(confirmed.status)) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } finally {
      confirmInFlight.current = false;
      setConfirming(false);
    }
  };

  // This is the original calendar route, shared by automatic completion and OK.
  // Read an existing persisted projection; never manufacture a local card.
  const openConfirmedBookingInCalendar = async (booking: Booking): Promise<boolean> => {
    if (!selectedBusiness || !selectedItem) return false;
    try {
      const savedEntry = demoRepository
        ? demoRepository.getCustomerEntries().find(entry => (entry.bookingId === booking.id || entry.reservationId === booking.id) && entry.businessId === booking.businessId)
        : customerBookingEntry(booking, selectedBusiness, selectedItem, proShortName ?? undefined);
      if (!savedEntry?.dateISO || !savedEntry.time) throw new Error("Missing saved calendar entry");
      const open = demoRepository ? onDemoGoToBooking : onGoToBooking;
      if (!open) throw new Error("Missing calendar destination");
      await open(savedEntry.dateISO, savedEntry.time, demoRepository || canonicalCustomerBookings ? savedEntry.id : `go_booking_cli_${booking.id}`);
      handleClose();
      return true;
    } catch {
      setSlotError(lang === "en" ? "Your reservation is saved. Its calendar could not be opened. You can try again." : "Tu reserva está guardada. No se pudo abrir su ficha. Puedes reintentarlo.");
      return false;
    }
  };

  const handleBack = () => {
    if(changeSelection){
      if(step==="hold"){setProposalReview(null);goToStep("slots","back");return;}
      if(step==="slots" && restaurantTableTimeChange){onClose();return;}
      if(step==="slots"){goToStep("professional","back");return;}
      if(step==="professional"){goToStep("item","back");return;}
      onClose();return;
    }
    if (step === "item") { goToStep("search", "back"); if (!demoRepository) onProviderSelected?.(null); }
    else if (step === "slots") goToStep("item", "back");
    else if (step === "hold") {
      if (activeHold) cancelSelectedBooking(activeHold.id);
      setActiveHold(null);
      goToStep("slots", "back");
    }
  };

  const handleBackToCategories = () => {
    Haptics.selectionAsync().catch(() => {});
    setSelectedCategory(null);
    setSelectedSubCategory(null);
    setResults([]);
  };

  const handleBackToSubcategories = () => {
    Haptics.selectionAsync().catch(() => {});
    setSelectedSubCategory(null);
    setResults([]);
  };

  const handleClose = () => {
    setDesignSelections([]);setDesignError("");
    if (activeHold) cancelSelectedBooking(activeHold.id);
    if (!demoRepository) onProviderSelected?.(null);
    onClose();
  };
  handleCloseRef.current = handleClose;

  // ↓↓ Ir al Landing — cierre total del flujo.
  // 1. Para cualquier animación en curso para evitar callbacks pendientes.
  // 2. Cancela hold activo.
  // 3. Resetea todo el estado interno de este overlay.
  // 4. Llama onDismissAll (el caller secuencia el cierre del modal exterior).
  // Si no se proveyó onDismissAll, cae a handleClose como fallback.
  const handleDismissAll = () => {
    // Parar animaciones en curso
    slideAnim.stopAnimation();
    dragAnim.stopAnimation();
    stepAnim.stopAnimation();
    // Cancelar hold activo si existe
    if (activeHold) cancelSelectedBooking(activeHold.id);
    if (!demoRepository) onProviderSelected?.(null);
    // Reset completo de estado interno para no dejar nada bloqueante en memoria
    setStep("search");
    setQuery("");
    setSelectedCategory(null);
    setSelectedSubCategory(null);
    setResults([]);
    setSearching(false);
    setSelectedBusiness(null);
    setSelectedItem(null);
    setSelectedServiceIds([]);setDesignSelections([]);setDesignError(""); setSelectedServices([]); setSlots([]); setAvailableDates(null);
    setStaffList([]);
    setSelectedStaff(null);
    setActiveHold(null);setProposalReview(null);
    setConfirmedBooking(null);
    setConfirming(false);
    dragAnim.setValue(0);
    stepAnim.setValue(0);
    if (onDismissAll) { onDismissAll(); } else { onClose(); }
  };
  dismissAllRef.current = handleDismissAll;

  // ── Retroceso de un nivel — estado-máquina del flujo ─────────────────────
  // confirmed            → cerrar overlay
  // hold                 → cancelar hold + volver a slots
  // slots                → volver a item
  // item                 → volver a search
  // search + subcat      → limpiar subcategoría
  // search + categoria   → limpiar categoría
  // search raíz / con query → cerrar overlay
  //   (el estado de resultados es el mismo nivel conceptual que "Nueva Reserva raíz";
  //    no existe un paso intermedio "limpiar búsqueda")
  const handleBackOneLevel = () => {
    if (keyboardVisible || Keyboard.isVisible()) { Keyboard.dismiss(); return; }
    if(changeSelection){handleBack();return;}
    Haptics.selectionAsync().catch(() => {});
    if (step === "confirmed") { handleClose(); return; }
    if (step === "hold") {
      if (activeHold) cancelSelectedBooking(activeHold.id);
      setActiveHold(null);
      goToStep("slots", "back");
      return;
    }
    if (step === "slots") {
      // Volver al paso de profesional si hubo staff disponible, si no al de servicio
      const eligible = selectedItem
        ? staffList.filter((s) => !s.serviceIds || s.serviceIds.length === 0 || s.serviceIds.includes(selectedItem.id))
        : [];
      goToStep(eligible.length > 0 ? "professional" : "item", "back");
      return;
    }
    if (step === "professional") { goToStep("item", "back"); return; }
    if (step === "item") { goToStep("search", "back"); if (!demoRepository) onProviderSelected?.(null); return; }
    // step === "search"
    if (selectedSubCategory) { setSelectedSubCategory(null); setResults([]); return; }
    if (selectedCategory)    { setSelectedCategory(null); setSelectedSubCategory(null); setResults([]); return; }
    // Sin navegación de categorías activa → cierra siempre (incluido estado de resultados)
    handleClose();
  };
  handleBackRef.current = handleBackOneLevel;

  const beauty=SECTORS.find(sector=>sector.id==="belleza");
  const beautySelection=selectedCategory==="belleza"||beauty?.subs.some(sub=>sub.id===selectedSubCategory)||visibleSectors.length===1&&visibleSectors[0].id==="belleza";
  const accentColor = selectedBusiness?bookingCategoryAccent(selectedBusiness):beautySelection?beauty?.color||"#eab308":"#00e5ff";
  const compactServices = canonicalBookingActivity(selectedBusiness?.category) === "peluqueria";
  const simpleHairConfirmation = step === "hold" && compactServices && !changeSelection;
  const servicesFooterVisible = step === "item" && compactServices && items.length > 0;
  const proposalBusinessName = (selectedBusiness?.name || changeSelection?.business.name || "").trim().toLocaleUpperCase(lang);
  const reviewedSlot = proposalReview?.slot ?? activeHold;
  const reviewedQuote = proposalReview?.selection?.catalogSnapshot ?? activeHold?.catalogSnapshot;
  // Only the local booking adapter can preserve these terms today. Cloud bookings
  // must wait for a server-owned immutable payment snapshot before showing a split.
  const paymentTerms = confirmedBooking ? confirmedBooking.paymentTermsSnapshot
    : demoRepository && reviewedQuote && selectedBusiness?.paymentPolicy !== undefined
      ? bookingPaymentTerms(reviewedQuote.totalPrice, selectedBusiness.paymentPolicy, selectedBusiness.bookingDepositPercent)
      : undefined;
  const reviewedPlan = confirmedBooking?.timingSnapshot ?? reviewedSlot?.timingSnapshot;
  const summaryItem = selectedItem && reviewedPlan ? { ...selectedItem,
    title: (confirmedBooking?.catalogSnapshot ?? reviewedQuote)?.lines.map(line => line.name).join(" + ") || reviewedPlan.serviceDetails.map(service => service.title).join(" + "),
    durationMinutes: reviewedPlan.totalClientMinutes,
    price: (confirmedBooking?.catalogSnapshot ?? reviewedQuote)?.totalPrice ?? reviewedPlan.totalPrice ?? selectedItem.price,
  } : selectedItem && proposalReview ? {...selectedItem,price:reviewedQuote?.totalPrice ?? selectedItem.price,durationMinutes:proposalReview.selection?.durationMinutes ?? selectedItem.durationMinutes} : selectedItem;
  const reviewedDurationMinutes = summaryItem?.durationMinutes ?? reviewedPlan?.totalClientMinutes ?? changeSelection?.durationMinutes;
  const reviewedPartySize = restaurantTableTimeChange ? changeSelection?.peopleCount : partySize;
  const discountDetails = reviewedQuote?.originalTotal !== undefined && (() => {
    const quote = reviewedQuote;
    const money = new Intl.NumberFormat(lang === "en" ? "en-GB" : "es-ES", { style: "currency", currency: quote.currency });
    const detailStyle = [s.summaryRowText, simpleHairConfirmation && { color: "#FFFFFF" }];
    return <View style={{ gap: 3, marginTop: 6 }}>
      <Text style={detailStyle}>{lang === "en" ? "Original price" : "Precio original"} · {money.format(quote.originalTotal ?? quote.totalPrice)}</Text>
      {quote.lines.filter(line => line.discountBasisPoints !== undefined).map(line =>
        <Text key={line.itemId} style={detailStyle}>{line.name} · {line.discountBasisPoints! / 100} % · −{money.format(line.discountAmount ?? 0)}</Text>)}
      <Text style={detailStyle}>{lang === "en" ? "Total discount" : "Descuento total"} · −{money.format(quote.discountTotal ?? 0)}</Text>
      {(!simpleHairConfirmation || (quote.discountTotal ?? 0) > 0) && <Text style={[s.summaryRowText, {color:accentColor}]}>{lang === "en" ? "Final price" : "Precio final"} · {money.format(quote.totalPrice)}</Text>}
    </View>;
  })();

  // Sheet compacto (sin flex:1) siempre en el paso "search" y cuando el teclado está visible.
  // El paso "search" se autoajusta a su contenido real (categorías + recientes + buscador).
  // Los pasos post-selección (item, professional, slots, hold, confirmed) usan flex:1.
  const isCompactSheet = keyboardVisible || step === "search";

  // Profesionales elegibles para el servicio seleccionado
  const eligibleStaff = selectedItem
    ? staffList.filter((s) => staffSupportsBookingServices(s, selectedServices.length ? selectedServices.map(service => service.id) : [selectedItem.id]))
    : staffList;

  // Etiqueta del profesional elegido — siempre definida cuando hay selección
  const proLabel: string | null =
    selectedStaff === null   ? null :
    selectedStaff === "none" ? t("biz_no_preference") :
    `${selectedStaff.emoji ?? "👤"} ${selectedStaff.name}`;

  // Nombre corto para el paso CONFIRMED (sin emoji si hay nombre)
  const proShortName: string | null =
    selectedStaff === null   ? null :
    selectedStaff === "none" ? t("biz_no_preference") :
    selectedStaff.name;
  const bookingAccepted=confirmedBooking?.status==="CONFIRMED"||confirmedBooking?.status==="ACCEPTED";
  const confirmationColor=bookingAccepted?"#22c55e":"#FFD700";

  // Keep the original actions and drag recognizer; only Services gives them a local lane.
  const navigationControls = (
    <GoNavigationFloating screenKey="booking-search" width={136} safeArea={false} keyboardResponsive handedness={handedness}
      protectedTop={servicesFooterVisible ? 0 : insets.top+8}
      protectedBottom={servicesFooterVisible ? 0 : keyboardHeight+(keyboardVisible?12:insets.bottom+24)}
      avoidRects={step === "hold" ? [{ x: 0, y: Math.max(0, windowHeight-insets.top-insets.bottom-32-174), width: windowWidth, height: 174 }] : undefined}>
      <GoCloseButton level="panel" testID="booking-back" keyboardVisible={keyboardVisible} accessibilityLabel={keyboardVisible?(lang==="en"?"Hide keyboard":"Ocultar teclado"):(lang==="en"?"Back":"Volver")} hitSlop={4} style={s.fabClose} onPress={handleBackOneLevel} activeOpacity={0.7}/>
      <GoCloseButton level="container" testID="booking-exit" accessibilityLabel={lang==="en"?"Return to GO":"Volver a GO"} hitSlop={4} style={s.fabClose} onPress={handleDismissAll} activeOpacity={0.7}/>
    </GoNavigationFloating>
  );
  const searchCategories = <>
                  {/* Grid de categorías / subcategorías — prioridad principal */}
                  {!keyboardVisible && query.length === 0 && (
                    <>
                      {/* ── Vista de subcategorías (categoría madre seleccionada) ── */}
                      {selectedCategory ? (() => {
                        const sector = visibleSectors.find(s => s.id === selectedCategory);
                        if (!sector) return null;
                        const subs = sector.subs;
                        // Build rows of 3
                        const rows: (typeof subs[0])[][] = [];
                        for (let i = 0; i < subs.length; i += 3) rows.push(subs.slice(i, i + 3));
                        return (
                          <View style={{ gap: 8 }}>
                            {/* Cabecera de subcategorías — sin botón volver (la navegación es por el FAB inferior) */}
                            <View style={s.subCatHeader}>
                              <View style={[s.subCatTitleRow]}>
                                <Text style={s.subCatEmoji}>{sector.emoji}</Text>
                                <Text style={[s.subCatTitle, { color: "#FFFFFF" }]}>{sector.label}</Text>
                              </View>
                            </View>
                            {/* Grid de subcategorías */}
                            <View style={s.categoryGrid}>
                              {rows.map((row, rowIdx) => (
                                <View key={rowIdx} style={[s.categoryRow,subs.length===1&&{justifyContent:"center"}]}>
                                  {row.map((sub) => {
                                    const active = selectedSubCategory === sub.id;
                                    return (
                                      <TouchableOpacity
                                        key={sub.id} testID={"booking-subcategory-"+sub.id} accessibilityRole="button" accessibilityState={{selected:active}}
                                        activeOpacity={0.72}
                                        onPress={() => {
                                          Haptics.selectionAsync().catch(() => {});
                                          setSelectedSubCategory(sub.id);
                                        }}
                                        style={[
                                          s.categoryChip,
                                          subs.length===1&&{flex:0,width:140,minHeight:88},
                                          {
                                            borderColor:     active ? sector.color : sector.color + "90",
                                            backgroundColor: active ? "rgba(255,255,255,0.10)" : "rgba(255,255,255,0.04)",
                                          },
                                        ]}
                                      >
                                        <Text style={s.categoryChipEmoji}>{sub.emoji}</Text>
                                        <Text style={[
                                          s.categoryChipLabel,
                                          { color: active ? "#FFFFFF" : "rgba(255,255,255,0.72)" },
                                        ]} numberOfLines={2}>
                                          {trSector(sub.name, lang)}
                                        </Text>
                                      </TouchableOpacity>
                                    );
                                  })}
                                  {/* Rellena celdas vacías para mantener el grid */}
                                  {subs.length > 1 && row.length < 3 && Array.from({ length: 3 - row.length }).map((_, i) => (
                                    <View key={`empty-${i}`} style={[s.categoryChip, { opacity: 0 }]} />
                                  ))}
                                </View>
                              ))}
                            </View>
                          </View>
                        );
                      })() : (
                        /* ── Categorías publicadas; alimentación es piloto interno. ── */
                        <View style={s.categoryGrid}>
                          {Array.from({ length: Math.ceil(SECTORS.length / 3) }, (_, rowIdx) => SECTORS.slice(rowIdx * 3, rowIdx * 3 + 3))
                            .filter(row => row.some(sector => visibleSectors.some(visible => visible.id === sector.id))).map((row) => (
                            <View key={row[0].id} testID="booking-category-row" style={s.categoryRow}>
                              {row.map((sector) => visibleSectors.some(visible => visible.id === sector.id) ? (
                                <GoPressable
                                  key={sector.id} testID={"booking-category-"+sector.id} accessibilityRole="button"
                                  onPress={() => {
                                    Haptics.selectionAsync().catch(() => {});
                                    setSelectedCategory(sector.id);
                                    setSelectedSubCategory(null);
                                  }}
                                  style={[
                                    s.categoryChip,
                                    { borderColor: sector.color },
                                  ]}
                                >
                                  <Text style={s.categoryChipEmoji}>{sector.emoji}</Text>
                                  <Text style={[s.categoryChipLabel, { color: "#FFFFFF" }]}>
                                    {trSector(sector.label, lang)}
                                  </Text>
                                </GoPressable>
                              ) : <View key={sector.id} pointerEvents="none" accessible={false} style={{flex:1}} />)}
                              {row.length < 3 && Array.from({length:3-row.length},(_,i)=><View key={"empty-"+i} pointerEvents="none" accessible={false} style={{flex:1}} />)}
                            </View>
                          ))}
                        </View>
                      )}
                    </>
                  )}

  </>;
  const saveServicesControl = (
    <TouchableOpacity testID="booking-save-services" accessibilityRole="button" accessibilityState={{ disabled: !serviceSelection || !catalogQuote?.ready }} disabled={!serviceSelection || !catalogQuote?.ready} onPress={handleSaveServices}
      style={compactServices
        ? [s.servicesSaveButton, { opacity: serviceSelection && catalogQuote?.ready ? 1 : 0.45 }]
        : [s.serviceCard, { borderColor: accentColor, opacity: serviceSelection && catalogQuote?.ready ? 1 : 0.45 }]}>
      <Text style={compactServices ? s.servicesSaveText : s.serviceTitle}>{t("save")}</Text>
    </TouchableOpacity>
  );

  if (visible && internalAccess && !demoRepository && !changeSelection && selectedBusiness
    && canonicalBookingActivity(selectedBusiness.category) === "restaurante") {
    return <Modal closeGestureEnabled={!confirming} visible presentationStyle="fullScreen" animationType="none" onRequestClose={handleDismissAll}>
      <BookingScreenBoundary resetKey={visible} onBack={handleDismissAll}>
      <RestaurantBookingEntry key={selectedBusiness.id} business={selectedBusiness}
        onBack={() => {setSelectedBusiness(null);setSelectedItem(null);setSelectedServiceIds([]);setStep("search");}}
        onClose={handleDismissAll}/>
      </BookingScreenBoundary>
    </Modal>;
  }

  // Common pickup intent never creates a service HOLD.
  if (selectedCategory === "alimentacion" && remoteInternalAccess) return (
    <Modal closeGestureEnabled={!confirming} visible={visible} presentationStyle="fullScreen" animationType="none" onRequestClose={() => setSelectedCategory(null)}>
      <PickupScreen onBack={() => setSelectedCategory(null)} onClose={onDismissAll ?? onClose} />
    </Modal>
  );

  return (
    <Modal closeGestureEnabled={!confirming} visible={visible} transparent={false} presentationStyle="fullScreen" animationType="none" onGradientClose={()=>handleBackRef.current()} onRequestClose={handleClose}>
      <BookingScreenBoundary resetKey={visible} onBack={handleClose}>
      <View testID="booking-overlay-frame" style={[s.overlay, {
        paddingTop: insets.top,
        paddingBottom: keyboardVisible ? keyboardHeight : insets.bottom,
        paddingLeft: insets.left, paddingRight: insets.right,
      }]}>
        <Animated.View
          testID="booking-sheet"
          onLayout={servicesFooterVisible ? event => updateServicesLayout({ sheetHeight: event.nativeEvent.layout.height }) : undefined}
          style={[
            s.sheet,
            { flex: 1 },
            { transform: [{ translateY: Animated.add(slideAnim, dragAnim) }] },
          ]}

        >
          {/* Accent glow border — softer intensity */}
          <View
            testID="booking-frame-border"
            style={[s.glowBorder, { borderColor: accentColor + "99", shadowColor: accentColor }]}
            pointerEvents="none"
          />

          {/* Drag handle */}
          <View style={s.handleZone} >
            <View style={s.handlePill} />
          </View>

          {/* Header — también recibe dragHandlePan para que el arrastre hacia abajo
              funcione desde aquí (los navBtn son Views de layout, sin toques) */}
          {!simpleHairConfirmation && <View onLayout={servicesFooterVisible ? event => updateServicesLayout({ headerBottom: event.nativeEvent.layout.y + event.nativeEvent.layout.height }) : undefined} style={[s.header, step === "item" && compactServices && s.serviceHeader, step === "hold" && s.holdHeader]} >
            {step === "item" && compactServices ? <>
              <Text testID="booking-service-context" style={[s.serviceContext, { color: accentColor }]}>{selectedBusiness?.name}</Text>
              <Text style={[s.headerTitle, s.serviceHeading]}>{t("biz_step_service_label").toUpperCase()}</Text>
            </> : <>
            <View style={[s.navBtn, step === "hold" && s.holdNavSpacer]} />

            <View style={s.headerCenter}>
              {step === "search" && (
                <Text testID="booking-search-heading" style={[s.headerTitle,s.stepHeading]}>{lang==="en"?"Find your business":"Busca tu empresa"}</Text>
              )}
              {step === "item" && <Text style={s.headerTitle}>{t("biz_step_service_label").toUpperCase()}</Text>}
              {step === "professional" && (
                <Text testID="booking-professional-heading" style={[s.headerTitle,s.stepHeading]}>{lang==="en"?"Choose your professional":"Elige tu profesional"}</Text>
              )}
              {step === "slots" && (
                <Text style={s.headerTitle}>{t("biz_step_datetime_label").toUpperCase()}</Text>
              )}
              {step === "hold" && (
                <Text style={[s.headerTitle, { color: "#f59e0b" }]}>{changeSelection?(lang==="en"?"REVIEW PROPOSAL":"REVISAR PROPUESTA"):t("accion_confirmar").toUpperCase()}</Text>
              )}
              {step === "confirmed" && (
                <Text style={[s.headerTitle, { color: confirmationColor }]}>{t(bookingAccepted?"biz_booked_label":"booking_state_pending").toUpperCase()}</Text>
              )}
            </View>

            <View style={[s.navBtn, step === "hold" && s.holdNavSpacer]} />
            </>}
          </View>}

          {/* Animated step content */}
          <Animated.View
            style={[s.stepContainer, { flex: 1 }, { transform: [{ translateX: stepAnim }] }]}
          >
            {/* ── STEP: SEARCH ── */}
            {step === "search" && (
              <View style={[s.stepWrap, s.searchStepInner, thumbSearch && {flexDirection:"column-reverse"}]}>

                {/* ── Dock de interacción — primero en DOM → fondo visual con column-reverse ── */}
                <View style={[s.actionDock, { paddingBottom: keyboardVisible ? 8 : thumbSearch ? 104 : 16 }]}>

                  {!thumbSearch && searchCategories}
                  {/* Accesos rápidos — negocios recientes (acceso secundario, debajo de categorías) */}
                  {query.length === 0 && recentBizs.length > 0 && (
                    <View style={s.recentSection}>
                      <Text style={s.recentLabel}>{t("biz_recent_label")}</Text>
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={s.recentList}
                        keyboardShouldPersistTaps="handled"
                      >
                        {recentBizs.map((b) => (
                          <TouchableOpacity
                            key={b.id}
                            style={s.recentPill}
                            onPress={() => handleSelectBusiness(b)}
                            activeOpacity={0.72}
                          >
                            <View style={[s.recentDot, { backgroundColor: bookingCategoryAccent(b) }]} />
                            <Text style={s.recentPillText} numberOfLines={1}>{b.name}</Text>
                          </TouchableOpacity>
                        ))}
                      </ScrollView>
                    </View>
                  )}

                  {/* Buscador — siempre visible al fondo del dock */}
                  <View testID="booking-business-search" style={s.searchBar}>
                    <Feather name="search" size={16} color="rgba(255,255,255,0.85)" />
                    <TextInput
                      style={s.searchInput}
                      placeholder={t("biz_search_business_service_ph")}
                      placeholderTextColor="rgba(255,255,255,0.75)"
                      accessibilityLabel={lang==="en"?"Find your business":"Busca tu empresa"}
                      value={query}
                      onChangeText={setQuery}
                      returnKeyType="search"
                      onSubmitEditing={() => Keyboard.dismiss()}
                    />
                    {query.length > 0 && (
                      <TouchableOpacity onPress={() => setQuery("")} hitSlop={8}>
                        <Feather name="x" size={16} color="rgba(255,255,255,0.35)" />
                      </TouchableOpacity>
                    )}
                  </View>

                  {thumbSearch && searchCategories}
                </View>

                {/* Resultados — segundo en DOM → aparece ENCIMA del dock con column-reverse */}
                {(query.length >= 1 || !!selectedSubCategory) && (
                  <View testID="booking-search-results" style={s.resultsZone}>
                    {searching ? (
                      <View style={s.loaderWrap}>
                        <ActivityIndicator color="rgba(255,255,255,0.4)" />
                      </View>
                    ) : results.length === 0 ? (
                      <View style={s.emptyWrap}>
                        <Feather name="search" size={28} color="rgba(255,255,255,0.08)" />
                        <Text style={s.emptyText}>
                          {query.length >= 1
                            ? (lang==="en"?"We couldn’t find that business.":"No encontramos esa empresa.")
                            : t("biz_no_businesses_subcategory")}
                        </Text>
                      </View>
                    ) : (
                      <ScrollView
                        style={[
                          s.listResults,
                          {
                            // Altura exacta al número de tarjetas (máx 4), luego scroll
                            flex:1, minHeight:0,
                          },
                        ]}
                        showsVerticalScrollIndicator={false}
                        contentContainerStyle={{ paddingBottom: 112, paddingHorizontal: 20 }}
                        keyboardDismissMode="on-drag"
                        keyboardShouldPersistTaps="handled"
                      >
                        <Text style={s.resultsLabel}>
                          {results.length} {results.length !== 1 ? t("biz_business_plural") : t("biz_business_singular")}
                        </Text>
                        {results.map((b) => {
                          const city = extractCity(b.location);
                          const cat  = catLabel(b.category, lang);
                          return (
                            <TouchableOpacity
                              key={b.id}
                              testID={"booking-business-"+b.id} style={[s.businessCard,{borderColor:bookingCategoryAccent(b)+"90"}]}
                              onPress={() => handleSelectBusiness(b)}
                              activeOpacity={0.72}
                            >
                              <View style={[s.bizColorDot, { backgroundColor: bookingCategoryAccent(b) }]} />
                              <View style={{ flex: 1 }}>
                                <Text style={s.businessName}>{b.name || (lang === "en" ? "Unnamed test business" : "Negocio de prueba sin nombre")}</Text>
                                {!!b.setupMissingSteps?.length && <Text testID={"booking-business-requirements-" + b.id} style={s.businessMeta}>DEMO · {lang === "en" ? "Missing: " : "Falta: "}{missingSetup(b)}</Text>}
                                <Text style={s.businessMeta}>
                                  {cat}{city ? ` · ${city}` : ""}
                                </Text>
                              </View>
                              <Feather name="chevron-right" size={18} color="rgba(255,255,255,0.20)" />
                            </TouchableOpacity>
                          );
                        })}
                      </ScrollView>
                    )}
                  </View>
                )}

              </View>
            )}

            {/* ── STEP: SELECT ITEM ── */}
            {step === "item" && (
              <View style={s.stepWrap}>
                {changeSelection && !!slotError && <Text accessibilityRole="alert" style={s.emptyText}>{slotError}</Text>}
                {!compactServices && <BreadcrumbStrip business={selectedBusiness} item={null} accentColor={accentColor} />}
                {restaurantBooking && <View style={{ marginHorizontal: 16, marginBottom: 10, gap: 5 }}>
                  <Text style={[s.serviceTitle, { color: accentColor }]}>{lang === "en" ? "Diners" : "Comensales"}</Text>
                  <TextInput testID="restaurant-party-size" accessibilityLabel={lang === "en" ? "Number of diners" : "Número de comensales"}
                    keyboardType="number-pad" value={String(changeSelection?.peopleCount ?? partyText)} editable={!changeSelection}
                    onChangeText={setPartyText} maxLength={2} style={[s.serviceCard, { color: "#FFFFFF", minHeight: 44 }]}/>
                  {!validPartySize && <Text accessibilityRole="alert" style={s.emptyText}>{lang === "en" ? "Enter 1 to 40 diners." : "Indica entre 1 y 40 comensales."}</Text>}
                </View>}
                <CatalogPhotoToggle showPhotos={showPhotos} choose={choosePhotoView} ready={photoPreferenceReady} />
                {items.length === 0 ? (
                  <View style={s.emptyWrap}>
                    <Feather name="package" size={32} color="rgba(255,255,255,0.08)" />
                    <Text style={s.emptyText}>{t("biz_no_active_services")}</Text>
                  </View>
                ) : (
                  <ScrollView testID="booking-services-list" style={[s.list, compactServices && s.servicesList]} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: compactServices ? 0 : 32 }} keyboardShouldPersistTaps="handled"
                    onScroll={compactServices ? event => updateServicesLayout({ scrollOffset: event.nativeEvent.contentOffset.y }) : undefined} scrollEventThrottle={16}>
                    {items.filter(isCatalogService).map((item) => (
                      <TouchableOpacity
                        key={item.id}
                        testID={"booking-service-" + item.id}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: selectedServiceIds.includes(item.id) }}
                        style={[s.serviceCard, compactServices && s.compactServiceCard, { borderColor: selectedServiceIds.includes(item.id) ? accentColor : `${accentColor}90`, borderWidth:selectedServiceIds.includes(item.id)?2:1, backgroundColor:selectedServiceIds.includes(item.id)?`${accentColor}18`:"rgba(255,255,255,0.04)", paddingLeft: showPhotos && hasCatalogPhoto(item) ? 128 : undefined, minHeight: showPhotos && hasCatalogPhoto(item) ? 124 : undefined }]}
                        onPress={() => handleSelectItem(item)}
                        activeOpacity={0.72}
                      >
                        <CatalogItemPhoto item={item} enabled={showPhotos} absolute size={108} selectedPhotoRef={designSelections.find(choice=>choice.serviceId===item.id)?.photoRef} onChooseDesign={!changeSelection&&(canonicalBookingActivity(item.type)==="unas"||canonicalBookingActivity(selectedBusiness?.category)==="unas")?ref=>handleChooseDesign(item,ref):undefined} />
                        {!changeSelection&&designSelections.some(choice=>choice.serviceId===item.id)&&<GoPressable testID={"booking-design-clear-"+item.id} accessibilityRole="button" accessibilityLabel={"Continuar sin diseño elegido para "+item.title} onPress={event=>{event.stopPropagation();handleChooseDesign(item);}} style={{minHeight:44,paddingVertical:8}}><Text style={{color:"#FFF",fontSize:12}}>Diseño elegido · Quitar selección</Text></GoPressable>}
                        {compactServices ? <>
                        <View style={s.compactServiceRow}>
                          <Text style={[s.serviceTitle, s.compactServiceName]}>{trSector(item.title, lang)}</Text>
                          {item.price > 0 ? (
                            <Text style={[s.servicePrice, s.compactServicePrice, { color: accentColor }]}>{item.price}€</Text>
                          ) : (
                            <Text style={[s.servicePriceFree, s.compactServicePrice, { color: accentColor }]}>{t("biz_free")}</Text>
                          )}
                        </View>
                        <View style={s.compactServiceRow}>
                          <View style={s.compactServiceDetails}>
                            <View style={s.serviceMetaRow}>
                              <View style={s.metaBadge}>
                                <Feather name="clock" size={11} color="rgba(255,255,255,0.40)" />
                                <Text style={s.metaBadgeText}>{item.durationMinutes} min</Text>
                              </View>
                              {item.customerCapacity > 1 && <View style={s.metaBadge}>
                                <Feather name="users" size={11} color="rgba(255,255,255,0.40)" />
                                <Text style={s.metaBadgeText}>{item.customerCapacity} pers.</Text>
                              </View>}
                            </View>
                            {!!item.description && <Text style={s.metaBadgeText}>{item.description}</Text>}
                          </View>
                          <View style={s.serviceSelectionMark} pointerEvents="none">
                            <Feather name={selectedServiceIds.includes(item.id) ? "check-square" : "square"} size={18} color={selectedServiceIds.includes(item.id) ? "#168753" : "#E6C44A"} />
                          </View>
                        </View>
                        </> : <>
                        <View style={{ flex: 1, gap: 8 }}>
                          <Text style={s.serviceTitle}>{trSector(item.title, lang)}</Text>
                          {!!item.description && <Text style={s.metaBadgeText}>{item.description}</Text>}
                          <View style={s.serviceMetaRow}>
                            <View style={s.metaBadge}>
                              <Feather name="clock" size={11} color="rgba(255,255,255,0.40)" />
                              <Text style={s.metaBadgeText}>{item.durationMinutes} min</Text>
                            </View>
                            {item.customerCapacity > 1 && (
                              <View style={s.metaBadge}>
                                <Feather name="users" size={11} color="rgba(255,255,255,0.40)" />
                                <Text style={s.metaBadgeText}>{item.customerCapacity} pers.</Text>
                              </View>
                            )}
                          </View>
                        </View>
                        <View style={{ alignItems: "flex-end", gap: 6 }}>
                          {item.price > 0 ? (
                            <Text style={[s.servicePrice, { color: accentColor }]}>
                              {item.price}€
                            </Text>
                          ) : (
                            <Text style={[s.servicePriceFree,{color:accentColor}]}>{t("biz_free")}</Text>
                          )}
                          <Feather name={selectedServiceIds.includes(item.id) ? "check-square" : "chevron-right"} size={18} color={accentColor} />
                        </View>
                        </>}
                      </TouchableOpacity>
                    ))}
                    {items.some(item => item.catalogKind === "product") && <View testID="booking-public-catalog-products" style={{ gap: 8, marginTop: 12 }}>
                      <Text style={[s.serviceTitle, { color: accentColor }]}>{lang === "en" ? "Catalogue products" : "Productos del catálogo"}</Text>
                      {groupCatalogMenuProducts(items.filter(item=>item.catalogKind==="product")).map(section=><View key={`${section.order}:${section.category}`} testID={`booking-public-menu-section-${section.order}`} style={{gap:7}}>
                        <Text accessibilityRole="header" style={[s.serviceTitle,{color:accentColor,marginTop:5}]}>{section.category}</Text>
                        {section.items.map(item=><View key={item.id}
                          style={[s.serviceCard, { borderColor: `${accentColor}70`, backgroundColor: "rgba(255,255,255,0.04)", minHeight: showPhotos && hasCatalogPhoto(item) ? 124 : 58, paddingLeft: showPhotos && hasCatalogPhoto(item) ? 128 : undefined }]}>
                          <CatalogItemPhoto item={item} enabled={showPhotos} absolute size={108} />
                          <View style={{ flex: 1 }}>
                            <Text style={s.serviceTitle}>{item.title}</Text>
                            {typeof item.catalogMetadata?.variant === "string" && !!item.catalogMetadata.variant &&
                              <Text style={s.metaBadgeText}>{item.catalogMetadata.variant}</Text>}
                            {!!item.description && <Text style={s.metaBadgeText}>{item.description}</Text>}
                          </View>
                          <Text style={[s.servicePrice, { color: accentColor }]}>{new Intl.NumberFormat(lang === "en" ? "en-GB" : "es-ES", { style: "currency", currency: "EUR" }).format(item.price)}</Text>
                        </View>)}
                      </View>)}
                    </View>}
                    {!!designError&&<Text accessibilityRole="alert" style={s.emptyText}>{designError}</Text>}
                    {selectedBusiness && <CatalogComplementSelector initialSelected={changeSelection && JSON.stringify(selectedServiceIds)===JSON.stringify(changeSelection.rootIds ?? changeSelection.services.map(service=>service.id))?changeSelection.selectedAssociationIds:undefined} businessId={selectedBusiness.id} rootIds={selectedServiceIds} onChange={setCatalogQuote} repository={demoRepository} accentColor={accentColor} showTotal={!compactServices} showPhotos={showPhotos} />}
                    {serviceSelection && (compactServices ? <View testID="booking-services-total" style={s.servicesTotal}>
                      <Text style={[s.serviceTitle, s.servicesTotalPrice, { color: accentColor }]}>
                        TOTAL: {((catalogQuote?.ready ? catalogQuote.totalPrice : serviceSelection.item.priceKnown === false ? null : serviceSelection.item.price) == null)
                          ? (lang === "en" ? "Price to confirm" : "Precio por confirmar")
                          : new Intl.NumberFormat(lang === "en" ? "en-GB" : "es-ES", { style: "currency", currency: catalogQuote?.ready ? catalogQuote.currency : serviceSelection.item.currency }).format(catalogQuote?.ready ? catalogQuote.totalPrice : serviceSelection.item.price)}
                      </Text>
                      <Text style={[s.metaBadgeText, { color: accentColor }]}>{catalogQuote?.ready ? catalogBookingServices(catalogQuote).reduce((minutes, service) => minutes + service.durationMinutes, 0) : serviceSelection.item.durationMinutes} min</Text>
                    </View> : <Text testID="booking-services-total" style={[s.metaBadgeText,{color:accentColor}]}>
                      {catalogQuote?.ready ? catalogBookingServices(catalogQuote).reduce((minutes, service) => minutes + service.durationMinutes, 0) : serviceSelection.item.durationMinutes} min · {(catalogQuote?.ready ? catalogQuote.totalPrice : serviceSelection.item.priceKnown === false ? null : serviceSelection.item.price) ?? (lang === "en" ? "Price to confirm" : "Precio por confirmar")} {serviceSelection.item.currency}
                    </Text>)}
                    {compactServices ? (
                      <View testID="booking-services-footer"
                        onLayout={event => updateServicesLayout({ footerTop: event.nativeEvent.layout.y })}
                        style={[s.servicesFooter, { flexDirection: handedness === "left" ? "row-reverse" : "row" }]}>
                        <View testID="booking-services-save-lane" style={[s.servicesSaveLane, { flexBasis: 112 * Math.max(1, fontScale),minWidth:128,alignItems:handedness==="left"?"flex-start":"flex-end",paddingHorizontal:8 }]}>
                          {saveServicesControl}
                        </View>
                        <View testID="booking-services-navigation-lane" style={s.servicesNavigationLane}>
                          {navigationControls}
                        </View>
                      </View>
                    ) : saveServicesControl}
                  </ScrollView>
                )}
              </View>
            )}

            {/* ── STEP: PROFESSIONAL ── */}
            {step === "professional" && (
              <View style={s.stepWrap}>
                <BreadcrumbStrip business={selectedBusiness} item={selectedItem} accentColor={accentColor} />
                <ScrollView style={s.list} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 32 }}>

                  {/* Opción Sin preferencia */}
                  <TouchableOpacity
                    testID="booking-professional-any" accessibilityRole="button" accessibilityState={{selected:selectedStaff==="none",disabled:staffList.length>0&&!eligibleStaff.length}} disabled={staffList.length>0&&!eligibleStaff.length}
                    style={[s.serviceCard, { borderColor: selectedStaff==="none"?accentColor:`${accentColor}90`,borderWidth:selectedStaff==="none"?2:1,backgroundColor:selectedStaff==="none"?`${accentColor}18`:"rgba(255,255,255,0.04)",opacity:staffList.length>0&&!eligibleStaff.length?0.45:1 }]}
                    onPress={() => handleSelectStaff("none")}
                    activeOpacity={0.72}
                  >
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text style={s.serviceTitle}>{t("biz_no_preference")}</Text>
                      <Text style={[s.metaBadgeText, { color:"rgba(255,255,255,0.9)", fontSize: 12 }]}>
                        {t("biz_any_professional_available")}
                      </Text>
                    </View>
                    <Feather name={selectedStaff==="none"?"check-circle":"circle"} size={20} color={accentColor} />
                  </TouchableOpacity>

                  {/* Staff elegibles */}
                  {eligibleStaff.length === 0 && (
                    <View style={[s.emptyWrap, { marginTop: 24 }]}>
                      <Feather name="user-x" size={28} color="rgba(255,255,255,0.08)" />
                      <Text style={s.emptyText}>{t("biz_no_professionals_available")}</Text>
                    </View>
                  )}
                  {staffList.map((member) => {
                    const available=eligibleStaff.some(person=>person.id===member.id),selected=selectedStaff!==null&&selectedStaff!=="none"&&selectedStaff.id===member.id;
                    // Nombres de servicios que puede realizar este profesional
                    const svcNames = (member.serviceIds?.length?member.serviceIds:items.filter(isCatalogService).map(item=>item.id))
                      .map((id) => items.find((it) => it.id === id)?.title)
                      .filter((title): title is string => !!title)
                      .map((title) => trSector(title, lang));
                    return (
                      <TouchableOpacity
                        key={member.id}
                        testID={"booking-professional-"+member.id} accessibilityRole="button" accessibilityState={{selected,disabled:!available}} disabled={!available}
                        style={[s.serviceCard, { borderColor:available?(selected?accentColor:`${accentColor}90`):"#666666",borderWidth:selected?2:1,backgroundColor:selected?`${accentColor}18`:"rgba(255,255,255,0.04)",opacity:available?1:0.45 }]}
                        onPress={() => handleSelectStaff(member)}
                        activeOpacity={0.72}
                      >
                        <View style={s.staffAvatar}>
                          <Text style={{ fontSize: 18 }}>{member.emoji ?? "👤"}</Text>
                        </View>
                        <View style={{ flex: 1, gap: 4, marginLeft: 12 }}>
                          <Text style={s.serviceTitle}>{member.name}</Text>
                          {svcNames.length > 0 && (
                            <Text style={[s.metaBadgeText, { color:"rgba(255,255,255,0.9)", fontSize: 12 }]} numberOfLines={2}>
                              {svcNames.join(" · ")}
                            </Text>
                          )}
                        </View>
                        <Feather name={!available?"x-circle":selected?"check-circle":"circle"} size={20} color={available?accentColor:"#aaaaaa"} />
                      </TouchableOpacity>
                    );
                  })}

                </ScrollView>
              </View>
            )}

            {/* ── STEP: SLOTS ── */}
            {step === "slots" && (
              <View style={s.stepWrap}>
                <BreadcrumbStrip business={selectedBusiness} item={selectedItem} accentColor={accentColor} />

                {changeSelection && <Text testID="booking-change-slot-notice" style={[s.emptyText, { marginHorizontal: 16, marginBottom: 10, fontSize: 12, lineHeight: 18, fontWeight: "700" }]}>
                  {lang === "en" ? `THE CURRENT BOOKING REMAINS\nUNTIL ACCEPTED${proposalBusinessName ? " BY " + proposalBusinessName : ""}`
                    : `LA RESERVA ACTUAL SE MANTIENE\nHASTA LA ACEPTACIÓN${proposalBusinessName ? " DE " + proposalBusinessName : ""}`}
                </Text>}

                {/* ── ERROR: slot ya reservado — claimSlot o isSlotOccupied detectaron conflicto ── */}
                {slotTakenError && (
                  <View style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                    backgroundColor: "rgba(239,68,68,0.12)",
                    borderWidth: 1,
                    borderColor: "rgba(239,68,68,0.45)",
                    borderRadius: 10,
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                    marginHorizontal: 16,
                    marginBottom: 8,
                  }}>
                    <Feather name="alert-circle" size={15} color="#ef4444" />
                    <Text style={{ color: "#ef4444", fontSize: 12, fontWeight: "700", flex: 1 }}>
                      {t("biz_slot_taken_error")}
                    </Text>
                    <TouchableOpacity hitSlop={8} onPress={() => setSlotTakenError(false)}>
                      <Feather name="x" size={14} color="rgba(239,68,68,0.7)" />
                    </TouchableOpacity>
                  </View>
                )}

                {/* Day selector */}
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={s.dayScroll}
                  contentContainerStyle={s.dayScrollContent}
                >
                  {days.map((d) => {
                    const isActive = d === selectedDate;
                    const dateObj = new Date(d + "T00:00:00");
                    const dayNames = DATE_DAY_KEYS.map(k => t(k));
                    return (
                      <TouchableOpacity
                        testID={`booking-date-${d}`}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isActive, disabled: !demoRepository && (availableDates === null || !availableDates.includes(d)) }}
                        key={d}
                        disabled={!demoRepository && (availableDates === null || !availableDates.includes(d))}
                        onPress={() => {
                          if (d === selectedDate) return;
                          Haptics.selectionAsync().catch(() => {});
                          setSlots([]); setActiveHold(null); setSlotError("");setSlotTakenError(false);setSelectedDate(d);
                        }}
                        style={[
                          s.dayChip,
                          {borderColor:`${accentColor}90`},
                          !demoRepository && (availableDates === null || !availableDates.includes(d)) && { opacity: 0.35 },
                          isActive && {
                            borderColor: accentColor,
                            backgroundColor: `${accentColor}18`,
                          },
                        ]}
                        activeOpacity={0.7}
                      >
                        <Text style={[s.dayChipWeekday, isActive && { color: accentColor }]}>
                          {dayNames[dateObj.getDay()]}
                        </Text>
                        <Text style={[s.dayChipNum, isActive && { color: "#ffffff" }]}>
                          {dateObj.getDate()}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                {!!slotError && <Text accessibilityRole="alert" style={[s.emptyText, { marginHorizontal: 20 }]}>{slotError}</Text>}

                {loadingSlots ? (
                  <View style={s.loaderWrap}>
                    <ActivityIndicator color={accentColor} />
                  </View>
                ) : ((): React.ReactElement => {
                  const available = demoRepository ? slots.filter((sl) => sl.isAvailable) : compactTimelineOptions(slots.filter((sl) => sl.isAvailable));

                  if (available.length === 0) {
                    return (
                      <View style={s.emptyWrap}>
                        <Feather name="calendar" size={32} color="rgba(255,255,255,0.08)" />
                        <Text style={s.emptyText}>{t("biz_no_availability_day")}</Text>
                      </View>
                    );
                  }

                  // Single slot left — show it large and centred
                  if (available.length === 1) {
                    const sl = available[0];
                    const isPartial = sl.availableUnits < sl.totalUnits && sl.totalUnits > 1;
                    return (
                      <View style={s.singleSlotWrap}>
                        <Text style={s.singleSlotLabel}>{t("biz_only_slot")}</Text>
                        <TouchableOpacity
                          style={[s.singleSlotBtn, { borderColor: accentColor, backgroundColor: `${accentColor}18` }]}
                          onPress={() => handleSelectSlot(sl)}
                          activeOpacity={0.75}
                        >
                          <Text style={[s.singleSlotTime, { color: accentColor }]}>
                            {timelineOptionLabel(sl, slots)}
                          </Text>
                          {showSlotPrice(sl)}
                          {isPartial && (
                            <Text style={[s.singleSlotUnits, { color: `${accentColor}BB` }]}>
                              {sl.availableUnits === 1
                                ? t("biz_units_free_one")
                                : t("biz_units_free_other").replace("__N__", String(sl.availableUnits))}
                            </Text>
                          )}
                          <View style={[s.singleSlotPill, { backgroundColor: accentColor }]}>
                            <Text style={s.singleSlotPillTxt}>{t("biz_book_btn").toUpperCase()}</Text>
                          </View>
                        </TouchableOpacity>
                      </View>
                    );
                  }

                  // Multiple available slots — grid of available only
                  return (
                    <ScrollView
                      style={s.list}
                      showsVerticalScrollIndicator={false}
                      contentContainerStyle={{ paddingBottom: 32 }}
                    >
                      <View style={[s.slotsGrid,{justifyContent:handedness==="left"?"flex-start":"flex-end"}]}>
                        {available.map((sl, idx) => {
                          const isPartial = sl.availableUnits < sl.totalUnits && sl.totalUnits > 1;
                          return (
                            <TouchableOpacity
                              key={sl.startInstant ?? `${sl.startDatetime}|${sl.staffId ?? "any"}`}
                              style={[s.slotChipAvail, { borderColor: `${accentColor}90`, backgroundColor: "rgba(255,255,255,0.09)" }]}
                              onPress={() => handleSelectSlot(sl)}
                              activeOpacity={0.7}
                            >
                              <Text style={[s.slotTimeAvail, { color: "#FFFFFF" }]}>
                                {timelineOptionLabel(sl, slots)}
                              </Text>
                              {showSlotPrice(sl)}
                              {isPartial && (
                                <Text style={[s.slotUnitsAvail, { color: `${accentColor}CC` }]}>
                                  {sl.availableUnits === 1
                                    ? t("biz_units_free_one")
                                    : t("biz_units_free_other").replace("__N__", String(sl.availableUnits))}
                                </Text>
                              )}
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </ScrollView>
                  );
                })()}
              </View>
            )}

            {step==="confirmed"&&confirmedBooking&&<BookingDesignPhotos businessId={confirmedBooking.businessId} designSelections={confirmedBooking.designSelections} services={confirmedBooking.services}/>}
            {/* ── STEP: HOLD ── */}
            {step === "hold" && reviewedSlot && selectedBusiness && (selectedItem || restaurantTableTimeChange) && (
              <View style={s.stepWrap}>
                <ScrollView
                  testID="booking-review-scroll"
                  style={{ flex: 1, minHeight: 0 }}
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={s.holdContent}
                >
                  <View style={s.holdDetails}>
                  <View style={[s.promptWrap, s.holdPrompt]} >
                    <Text style={[s.promptText, simpleHairConfirmation && { fontSize: 20, lineHeight: 25 }]}>{changeSelection?(lang==="en"?"Review change proposal":"Revisar propuesta de cambio"):t(simpleHairConfirmation ? "biz_confirm_booking_btn" : "biz_confirm_booking_title")}</Text>
                  </View>

                  {/* Summary card */}
                  <View style={[s.summaryCard, { borderColor: `${accentColor}30` }]}>
                    <View style={[s.summaryAccentBar, { backgroundColor: accentColor }]} />
                    <View style={[s.summaryBody, simpleHairConfirmation && { padding: 16, gap: 5 }]}>
                      <Text style={[s.summaryBizLabel, { color: accentColor }]}>
                        {selectedBusiness.name}
                      </Text>
                      {(restaurantBooking || restaurantTableTimeChange) && <View style={s.summaryRow} testID="restaurant-review-party-size">
                        <Feather name="users" size={15} color="#FFFFFF" />
                        <Text style={[s.summaryRowText, { color: "#FFFFFF" }]}>
                          {reviewedPartySize} {lang === "en" ? (reviewedPartySize === 1 ? "diner" : "diners") : (reviewedPartySize === 1 ? "comensal" : "comensales")}
                        </Text>
                      </View>}
                      {restaurantTableTimeChange
                        ? <Text style={s.summaryServiceName}>{lang === "en" ? "Table reservation" : "Reserva de mesa"}</Text>
                        : !simpleHairConfirmation && summaryItem && <Text style={s.summaryServiceName}>{trSector(summaryItem.title, lang)}</Text>}
                      {reviewedQuote && <CatalogQuoteBreakdown quote={reviewedQuote} showTotal={!simpleHairConfirmation} individual={simpleHairConfirmation} accentColor={accentColor} />}
                      {simpleHairConfirmation && !reviewedQuote && <View testID="booking-review-service-lines" style={{ gap: 4 }}>
                        {(reviewedPlan?.serviceDetails?.length ? reviewedPlan.serviceDetails : [selectedItem!]).map(service =>
                          <View key={service.id} style={{ flexDirection: "row", justifyContent: "space-between", gap: 10 }}>
                            <Text style={{ color: "#FFFFFF", fontSize: 15, fontWeight: "600", flex: 1, minWidth: 0 }}>{service.title}</Text>
                            <Text style={{ color: "#FFFFFF", fontSize: 15, fontWeight: "700" }}>
                              {service.price == null ? (lang === "en" ? "No price" : "Sin precio")
                                : new Intl.NumberFormat(lang === "en" ? "en-GB" : "es-ES", { style: "currency", currency: service.currency ?? "EUR" }).format(service.price)}
                            </Text>
                          </View>)}
                      </View>}
                      {simpleHairConfirmation && discountDetails}
                      {simpleHairConfirmation && <View testID="booking-review-total" style={[s.summaryRow, { marginTop: 6 }]}>
                        <Feather name="tag" size={15} color={accentColor} />
                        <Text style={[s.summaryRowText, { color: accentColor, fontWeight: "800" }]}>
                          {`Total · ${new Intl.NumberFormat(lang === "en" ? "en-GB" : "es-ES", { style: "currency", currency: reviewedQuote?.currency ?? "EUR" }).format(summaryItem!.price)}`}
                        </Text>
                      </View>}
                      {paymentTerms && (simpleHairConfirmation || paymentTerms.bookingPercent > 0 && paymentTerms.bookingPercent < 100)
                        ? <PartialPaymentSummary terms={paymentTerms} lang={lang} />
                        : paymentTerms && <View style={{ gap: 3, marginTop: 6 }}>
                        <Text style={s.summaryRowText}>{lang === "en" ? "Due at booking" : "Previsto al reservar"} ({paymentTerms.bookingPercent} %) · {(paymentTerms.dueAtBookingCents / 100).toFixed(2)} €</Text>
                        <Text style={s.summaryRowText}>{lang === "en" ? "Due at the venue" : "Previsto en el establecimiento"} ({paymentTerms.venuePercent} %) · {(paymentTerms.dueAtVenueCents / 100).toFixed(2)} €</Text>
                        <Text style={s.summaryRowText}>{lang === "en" ? "Payment requested" : "Pago solicitado"} · 0,00 € · {lang === "en" ? "unavailable" : "no disponible"}</Text>
                        <Text style={s.summaryRowText}>{lang === "en" ? "Payment confirmed" : "Pago confirmado"} · 0,00 €</Text>
                        <Text style={s.summaryRowText}>{lang === "en" ? "Total outstanding" : "Total pendiente"} · {(paymentTerms.totalCents / 100).toFixed(2)} €</Text>
                      </View>}
                      {!simpleHairConfirmation && discountDetails}
                      {!restaurantTableTimeChange && <BookingDesignPhotos businessId={selectedBusiness.id} designSelections={proposalReview?designSelections:activeHold?.designSelections} services={selectedServices}/>}
                      {/* Profesional — siempre visible si fue elegido */}
                      {proLabel && (
                        <View style={[s.summaryRow, { marginTop: 6 }]}>
                          <Feather name="user" size={15} color="rgba(255,255,255,0.40)" />
                          <Text style={[s.summaryRowText, simpleHairConfirmation && { color: "#FFFFFF" }]}>{proLabel}</Text>
                        </View>
                      )}
                      <View style={[s.summaryDivider, simpleHairConfirmation && { marginVertical: 2 }]} />
                      <View style={s.summaryRow}>
                        <Feather name="calendar" size={15} color="rgba(255,255,255,0.40)" />
                        <Text style={[s.summaryRowText, simpleHairConfirmation && { color: "#FFFFFF" }]}>
                          {formatDateLabel(reviewedSlot.startDatetime.slice(0, 10), t)}
                        </Text>
                      </View>
                      <View style={s.summaryRow}>
                        <Feather name="clock" size={15} color="rgba(255,255,255,0.40)" />
                        <Text style={[s.summaryRowText, simpleHairConfirmation && { color: "#FFFFFF" }]}>
                          {formatTime(reviewedSlot.startDatetime)} — {formatTime(reviewedSlot.endDatetime)}
                          {reviewedDurationMinutes ? `  ·  ${reviewedDurationMinutes} min` : ""}
                        </Text>
                      </View>
                      {!restaurantTableTimeChange && !simpleHairConfirmation && summaryItem && summaryItem.price > 0 && (
                        <View style={s.summaryRow}>
                          <Feather name="tag" size={15} color="rgba(255,255,255,0.40)" />
                          <Text style={[s.summaryRowText, { color: accentColor, fontWeight: "800" }]}>
                            {summaryItem!.price}€
                          </Text>
                        </View>
                      )}
                    </View>
                  </View>

                  {/* Cancellation Policy — solo si el negocio tiene una política explícita */}
                  {changeSelection ? <View style={{gap:6}}><Text style={s.policyNote}>{lang==="en"?"Only a proposal is sent. The original reservation and recorded payments remain unchanged until agreement.":"Solo se envía una propuesta. La reserva original y los pagos registrados se mantienen hasta el acuerdo."}</Text>
                    {(!demoRepository||serverBookings)&&<Text style={s.policyNote}>{lang==="en"?"This server currently negotiates date/time only. Changes to services, professional or price cannot be sent yet.":"Este servidor solo negocia fecha y hora. Los cambios de servicios, profesional o precio todavía no pueden enviarse."}</Text>}</View> : selectedBusiness.cancellationPolicy ? (() => {
                    const policy = selectedBusiness.cancellationPolicy;
                    const price  = summaryItem!.price;
                    const info   = computeRefundInfo(policy, activeHold!, price);
                    return (
                      <View style={[
                        s.policyCard,
                        { borderColor: info.isFree ? "rgba(34,197,94,0.25)" : "rgba(245,158,11,0.22)" },
                      ]}>
                        <View style={s.policyRow}>
                          <Feather
                            name={info.isFree ? "check-circle" : "alert-circle"}
                            size={13}
                            color={info.isFree ? "#22C55E" : "#f59e0b"}
                          />
                          <Text style={[s.policyLabel, { color: info.isFree ? "#22C55E" : "#f59e0b" }]}>
                            {info.isFree
                              ? (policy.freeUntilHours > 0
                                  ? t("biz_refund_free_until").replace("__H__", String(policy.freeUntilHours))
                                  : t("biz_refund_always_free"))
                              : policy.refundType === "full"    ? t("biz_refund_full")
                              : policy.refundType === "half"    ? t("biz_refund_half")
                              : policy.refundType === "partial" ? t("biz_refund_partial").replace("__PCT__", String(policy.refundPercent ?? 0))
                              : policy.refundType === "fixed_fee" ? t("biz_refund_fixed_fee").replace("__FEE__", String(policy.fixedFee ?? 0)).replace("__REFUND__", Math.max(0, (summaryItem!.price ?? 0) - (policy.fixedFee ?? 0)).toFixed(0))
                              : t("biz_refund_none")}
                          </Text>
                        </View>
                        {policy.freeUntilHours > 0 && (
                          <Text style={[s.policyNote, simpleHairConfirmation && { color: "#FFFFFF" }]}>
                            {info.isFree
                              ? t("biz_refund_free_until").replace("__H__", String(policy.freeUntilHours))
                              : t("biz_refund_cancel_window_passed").replace("__H__", String(policy.freeUntilHours))
                            }
                          </Text>
                        )}
                      </View>
                    );
                  })() : null}

                  {/* Confirmation revalidates the selected slot; expiry never navigates. */}
                  </View>

                  {/* Preserve the approved gap while space permits; long content scrolls
                      together with both actions rather than clipping a fixed footer. */}
                  <View style={s.holdSpacer} />

                <View style={s.holdActions}>
                  {!!slotError && <Text accessibilityRole="alert" style={s.policyNote}>{slotError}</Text>}
                  <TouchableOpacity
                    style={[s.confirmBtn, { backgroundColor: `${accentColor}15`, borderColor: accentColor }]}
                    onPress={handleConfirm}
                    activeOpacity={0.8}
                    disabled={confirming}
                  >
                    {confirming ? (
                      <ActivityIndicator color={accentColor} />
                    ) : (
                      <Text style={[s.confirmBtnText, { color: accentColor }]}>
                        {changeSelection?(lang==="en"?"SEND PROPOSAL":"ENVIAR PROPUESTA"):t("biz_confirm_booking_btn").toUpperCase()}
                      </Text>
                    )}
                  </TouchableOpacity>
                  <TouchableOpacity style={s.cancelBtn} onPress={handleBack} activeOpacity={0.7}>
                    <Text style={s.cancelBtnText}>{t("biz_change_time")}</Text>
                  </TouchableOpacity>
                </View>
                </ScrollView>
              </View>
            )}

            {/* ── STEP: CONFIRMED ── */}
            {step === "confirmed" && confirmedBooking && selectedBusiness && selectedItem && (
              <View style={{
                flex: 1,
                alignItems: "center",
                justifyContent: "center",
                paddingHorizontal: 28,
                paddingBottom: 28,
                backgroundColor: "#050505",
              }}>
                {/* Aro de confirmación — VERDE: correcto/hecho */}
                <View style={{
                  width: 100, height: 100, borderRadius: 50,
                  borderWidth: 2.5, borderColor: confirmationColor,
                  backgroundColor: confirmationColor+"12",
                  alignItems: "center", justifyContent: "center",
                  marginBottom: 26,
                  shadowColor: confirmationColor, shadowOpacity: 0.35, shadowRadius: 24, elevation: 10,
                }}>
                  <Feather name={bookingAccepted?"check":"clock"} size={48} color={confirmationColor} />
                </View>

                {/* RESERVA CONFIRMADA — VERDE */}
                <Text testID="booking-confirmed-state" style={{ fontSize: 11, fontWeight: "900", letterSpacing: 3.5, color: confirmationColor, marginBottom: 14 }}>
                  {t(bookingAccepted?"biz_booking_confirmed":"booking_state_pending").toUpperCase()}
                </Text>

                {/* Nombre del negocio — blanco */}
                <Text style={{ fontSize: 22, fontWeight: "900", color: "#FFFFFF", textAlign: "center", marginBottom: 6 }}>
                  {selectedBusiness.name}
                </Text>

                {/* Servicio contratado — blanco puro + check de estado */}
                <View style={{ flexDirection: "row", alignItems: "center", gap: 7, marginBottom: proShortName ? 10 : 22 }}>
                  <Feather name="check" size={14} color="#FFFFFF" />
                  <Text style={{ fontSize: 15, color: "#FFFFFF", textAlign: "center", fontWeight: "600" }}>
                    {trSector(summaryItem!.title, lang)}
                  </Text>
                </View>

                {/* Profesional — siempre visible debajo del servicio */}
                {proShortName && (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 22 }}>
                    <Feather name="user" size={13} color="rgba(255,255,255,0.50)" />
                    <Text style={{ fontSize: 13, color: "rgba(255,255,255,0.75)", fontWeight: "700" }}>
                      {t("biz_with_pro")}{proShortName}
                    </Text>
                  </View>
                )}

                {/* Píldora de fecha/hora */}
                <View style={{
                  borderRadius: 14, borderWidth: 1, borderColor: `${accentColor}45`,
                  backgroundColor: `${accentColor}10`,
                  paddingHorizontal: 22, paddingVertical: 11,
                  marginBottom: 20,
                }}>
                  <Text style={{ color: accentColor, fontWeight: "800", fontSize: 15, letterSpacing: 0.3 }}>
                    {formatDateLabel(confirmedBooking.startDatetime.slice(0, 10), t)}
                    {"  ·  "}
                    {formatTime(confirmedBooking.startDatetime)}
                  </Text>
                </View>

                {/* GO badge */}
                <View style={{
                  flexDirection: "row", alignItems: "center", gap: 7,
                  backgroundColor: "rgba(0,229,255,0.07)", borderRadius: 10,
                  paddingHorizontal: 14, paddingVertical: 8,
                  borderWidth: 1, borderColor: "rgba(0,229,255,0.18)",
                  marginBottom: 40,
                }}>
                  <Feather name="zap" size={12} color="#00e5ff" />
                  <Text style={{ fontSize: 12, fontWeight: "700", color: "rgba(255,255,255,0.60)" }}>
                    {t("biz_saved_to_go_calendar")}
                  </Text>
                </View>

                {!!slotError && <Text accessibilityRole="alert" style={{ color: "#FF8C8C", textAlign: "center", marginBottom: 12 }}>{slotError}</Text>}

                {/* Botón OK / Ver en calendario — único botón, hace todo */}
                <GoPressable
                  style={{
                    width: "100%",
                    backgroundColor: "#22c55e",
                    borderRadius: 20, paddingVertical: 18,
                    alignItems: "center",
                    shadowColor: "#22c55e", shadowOpacity: 0.45, shadowRadius: 20, elevation: 10,
                  }}
                  onPress={() => confirmedBooking ? openConfirmedBookingInCalendar(confirmedBooking) : undefined}
                >
                  <Text style={{ color: "#050505", fontWeight: "900", fontSize: 18, letterSpacing: 1 }}>
                    {t("biz_ok_view_calendar")}
                  </Text>
                </GoPressable>
              </View>
            )}

          </Animated.View>

          {/* The fade is visual only: it must not turn a slot/confirmation tap
              into Back. The existing navigation buttons and sheet swipe remain. */}
          {step!=="search"&&<View
            testID="booking-swipe-guide" pointerEvents="none"
            accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
            style={{ position: "absolute", right: 0, top: "50%", bottom: servicesFooterVisible ? servicesGuideBottom : 0, width: "25%", opacity: step === "confirmed" ? 0 : 1 }}
          >
            <LinearGradient
              colors={["transparent", "rgba(255,255,255,0.18)"]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={{ flex: 1 }}
            />
          </View>}

        </Animated.View>

        {step !== "confirmed" && !servicesFooterVisible && navigationControls}

      </View>
      </BookingScreenBoundary>
    </Modal>
  );
}

// ── Styles ─────────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  // Compact composition is scoped to hairdresser service selection.
  serviceHeader: { paddingHorizontal: 12, paddingTop: 4, paddingBottom: 10, gap: 12, alignItems: "flex-start" },
  serviceContext: { flex: 1, minWidth: 0, fontSize: 12, fontWeight: "700" },
  serviceHeading: { flexShrink: 1, textAlign: "right", letterSpacing: 1 },
  servicesList: { paddingHorizontal: 12 },
  compactServiceCard: { flexDirection: "column", alignItems: "stretch", paddingVertical: 8, paddingHorizontal: 12, gap: 0, marginBottom: 8 },
  compactServiceRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  compactServiceName: { flex: 1, minWidth: 0 },
  compactServicePrice: { flexShrink: 1, textAlign: "right", maxWidth: "50%" },
  compactServiceDetails: { flex: 1, minWidth: 0, gap: 4 },
  serviceSelectionMark: { width: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  servicesTotal: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, paddingBottom: 10 },
  servicesTotalPrice: { flexShrink: 1 },
  servicesFooter: { flexShrink: 0, flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 4, backgroundColor: "#070B12", zIndex: 1 },
  servicesSaveLane: { flexGrow: 1, flexShrink: 1, minWidth: 112, alignItems: "center", justifyContent: "center" },
  // The 136 x 64 cluster, its hit slop and drag bounds stay wholly inside this lane.
  servicesNavigationLane: { width: 160, height: 80, flexShrink: 0 },
  servicesSaveButton: { minWidth: 112, maxWidth: "100%", minHeight: 48, paddingHorizontal: 20, paddingVertical: 6, borderRadius: 16, backgroundColor: "#22c55e", alignItems: "center", justifyContent: "center" },
  servicesSaveText: { fontSize: 16, fontWeight: "800", color: "#050505", textAlign: "center", flexShrink: 1 },
  overlay: {
    flex: 1,
    backgroundColor: "#070B12",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: "#070B12",
    borderRadius: 28,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
    // Fill the safe-area-adjusted viewport so the step content and bottom controls
    // are not clipped by a fixed fraction of the full device height.
    maxHeight: "100%",
    minHeight: 0,
    overflow: "hidden",
  },
  glowBorder: {
    position: "absolute",
    top: 1, left: 1, right: 1, bottom: 1,
    borderRadius: 27,
    borderWidth: 1.5,
    shadowOpacity: 0.24,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 0 },
    elevation: 0,
    pointerEvents: "none",
  } as any,
  handleZone: {
    alignItems: "center",
    paddingTop: 10,
    paddingBottom: 4,
  },
  handlePill: {
    width: 32,
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.16)",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingTop: 8,
    paddingBottom: 14,
  },
  navBtn: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 22,
  },
  headerCenter: {
    flex: 1,
    alignItems: "center",
  },
  headerTitle: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 2.5,
  },
  dotRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    width: 44,
    justifyContent: "center",
  },
  dot: {
    height: 5,
    width: 5,
    borderRadius: 3,
  },
  stepContainer: {
  },
  stepWrap: {
    flex: 1,
  },
  // Prompt
  promptWrap: {
    paddingHorizontal: 20,
    paddingBottom: 16,
  },
  promptText: {
    color: "#ffffff",
    fontSize: 22,
    fontWeight: "800",
    letterSpacing: -0.3,
    lineHeight: 28,
  },
  stepHeading:{fontSize:22,lineHeight:28,color:"#ffffff",letterSpacing:0,textAlign:"center"},
  // Search
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginHorizontal: 20,
    marginBottom: 8,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#ffffff",
    minHeight:48,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  searchInput: {
    flex: 1,
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "600",
  },
  list: {
    flex: 1,
    paddingHorizontal: 20,
  },
  // ScrollView de resultados en el paso SEARCH: sin flex:1 para que no expanda el contenedor
  listResults: {
    paddingHorizontal: 20,
    // maxHeight se aplica dinámicamente en JSX según el número de resultados
  },
  loaderWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyWrap: {
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 32,
    paddingTop: 36,
    paddingBottom: 16,
  },
  emptyText: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 15,
    fontWeight: "600",
    textAlign: "center",
    lineHeight: 22,
  },
  // Business card
  businessCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 16,
    paddingHorizontal: 16,
    marginBottom: 8,
    backgroundColor: "rgba(255,255,255,0.04)",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.07)",
  },
  bizColorDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    flexShrink: 0,
  },
  businessName: {
    color: "#ffffff",
    fontSize: 17,
    fontWeight: "800",
    letterSpacing: 0.1,
  },
  businessMeta: {
    color: "rgba(255,255,255,0.35)",
    fontSize: 13,
    fontWeight: "500",
    marginTop: 3,
  },
  // Service card
  serviceCard: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 18,
    paddingHorizontal: 18,
    marginBottom: 10,
    backgroundColor: "rgba(255,255,255,0.04)",
    borderRadius: 18,
    borderWidth: 1,
    gap: 12,
  },
  staffAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(255,255,255,0.07)",
    alignItems: "center",
    justifyContent: "center",
  },
  serviceTitle: {
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "800",
    letterSpacing: 0.1,
  },
  serviceMetaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  metaBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  metaBadgeText: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  servicePrice: {
    fontSize: 19,
    fontWeight: "900",
    letterSpacing: 0.3,
  },
  servicePriceFree: {
    color: "rgba(255,255,255,0.25)",
    fontSize: 13,
    fontWeight: "600",
  },
  // Day selector — vertical cards
  dayScroll: {
    maxHeight: 80,
    marginBottom: 4,
  },
  dayScrollContent: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 8,
  },
  dayChip: {
    width: 52,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.08)",
    backgroundColor: "rgba(255,255,255,0.03)",
    alignItems: "center",
    gap: 4,
  },
  dayChipWeekday: {
    color: "rgba(255,255,255,0.35)",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  dayChipNum: {
    color: "rgba(255,255,255,0.55)",
    fontSize: 18,
    fontWeight: "800",
  },
  slotsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    paddingTop: 6,
    paddingBottom: 20,
  },
  // Available slot — strong, tappable, high contrast
  slotChipAvail: {
    width: (SCREEN_W - 40 - 20) / 3,
    paddingVertical: 18,
    borderRadius: 16,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  slotTimeAvail: {
    fontSize: 21,
    fontWeight: "800",
    letterSpacing: 0.5,
    fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
  },
  slotUnitsAvail: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  // Single available slot — large centred CTA
  singleSlotWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    gap: 16,
  },
  singleSlotLabel: {
    color: "rgba(255,255,255,0.45)",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 2,
    textTransform: "uppercase",
  },
  singleSlotBtn: {
    width: "100%",
    paddingVertical: 28,
    borderRadius: 24,
    borderWidth: 2,
    alignItems: "center",
    gap: 10,
  },
  singleSlotTime: {
    fontSize: 48,
    fontWeight: "900",
    letterSpacing: 1,
    fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
  },
  singleSlotUnits: {
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  singleSlotPill: {
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 20,
    marginTop: 4,
  },
  singleSlotPillTxt: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 2,
  },
  // Hold / Summary
  holdHeader: {
    paddingTop: 4,
    paddingBottom: 8,
  },
  holdNavSpacer: {
    height: 24,
  },
  holdPrompt: {
    paddingBottom: 8,
  },
  holdContent: {
    flexGrow: 1,
    // Keep either handedness clear of the existing 64pt floating navigation,
    // whose default position is 24 + 8pt above the bottom safe area.
    paddingBottom: 96,
  },
  holdDetails: {
    flexShrink: 0,
  },
  holdSpacer: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 16,
    minHeight: 16,
  },
  holdTimerWrap: {
    marginHorizontal: 20,
    marginTop: 4,
    marginBottom: 8,
  },
  summaryCard: {
    marginHorizontal: 20,
    marginTop: 4,
    marginBottom: 16,
    borderRadius: 20,
    borderWidth: 1,
    backgroundColor: "rgba(255,255,255,0.03)",
    flexDirection: "row",
    overflow: "hidden",
  },
  summaryAccentBar: {
    width: 4,
    borderRadius: 2,
  },
  summaryBody: {
    flex: 1,
    padding: 20,
    gap: 8,
  },
  summaryBizLabel: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.5,
    textTransform: "uppercase",
    marginBottom: 2,
  },
  summaryServiceName: {
    color: "#ffffff",
    fontSize: 24,
    fontWeight: "900",
    letterSpacing: 0.1,
  },
  summaryDivider: {
    height: 1,
    backgroundColor: "rgba(255,255,255,0.07)",
    marginVertical: 6,
  },
  summaryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  summaryRowText: {
    flexShrink: 1,
    color: "rgba(255,255,255,0.65)",
    fontSize: 15,
    fontWeight: "600",
  },
  holdActions: {
    flexShrink: 0,
    paddingTop: 8,
    paddingBottom: 16,
    gap: 4,
  },
  confirmBtn: {
    marginHorizontal: 20,
    paddingVertical: 18,
    borderRadius: 18,
    borderWidth: 1.5,
    alignItems: "center",
    marginBottom: 6,
  },
  confirmBtnText: {
    textAlign: "center",
    fontSize: 14,
    fontWeight: "900",
    letterSpacing: 2,
  },
  cancelBtn: {
    paddingVertical: 12,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  cancelBtnText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "600",
    letterSpacing: 0.3,
  },
  // Confirmed
  confirmedWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: 32,
    paddingBottom: 20,
  },
  confirmedRing: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  confirmedRingInner: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  confirmedTitle: {
    fontSize: 32,
    fontWeight: "900",
    letterSpacing: -0.5,
  },
  confirmedBusiness: {
    color: "rgba(255,255,255,0.40)",
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 1.5,
    textTransform: "uppercase",
    marginTop: 2,
  },
  confirmedItem: {
    color: "#ffffff",
    fontSize: 20,
    fontWeight: "700",
    textAlign: "center",
  },
  confirmedTimePill: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 30,
    borderWidth: 1,
    marginTop: 6,
  },
  confirmedTimeText: {
    fontSize: 15,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  confirmedNote: {
    color: "rgba(255,255,255,0.22)",
    fontSize: 13,
    fontWeight: "600",
    textAlign: "center",
    marginTop: 4,
  },
  // ── Pila vertical de botones flotantes (norma GO: simple arriba, doble abajo)
  fabNavStack: {
    position: "absolute",
    right: 20,
    flexDirection: "column",
    alignItems: "center",
    gap: 8,
    zIndex: 200,
  },
  // FAB close — rounded square management style (V2 norm)
  fabClose: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: "#0E0E0E",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.40)",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.40,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 10,
  },
  // ── Prompt sub ─────────────────────────────────────────────────────────
  promptSub: {
    color: "rgba(255,255,255,0.28)",
    fontSize: 13,
    fontWeight: "500",
    marginTop: 4,
  },

  // ── Category chips ──────────────────────────────────────────────────────
  chipScroll: {
    flexGrow: 0,
    flexShrink: 1,
    maxHeight: 190,
  },
  chipGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
    paddingHorizontal: 20,
    paddingBottom: 6,
    paddingTop: 2,
  },
  // ── Grid de categorías 3×3 ──────────────────────────────────────────
  categoryGrid: {
    flexDirection: "column",
    paddingHorizontal: 12,
    gap: 8,
  },
  categoryRow: {
    flexDirection: "row",
    gap: 8,
  },
  categoryChip: {
    flex: 1,
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 14,
    paddingHorizontal: 4,
    borderRadius: 18,
    borderWidth: 2,
    backgroundColor: "rgba(255,255,255,0.04)",
  },
  categoryChipEmoji: {
    fontSize: 22,
  },
  categoryChipLabel: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.1,
    textAlign: "center",
    lineHeight: 14,
  },

  // ── Results count label ─────────────────────────────────────────────────
  resultsLabel: {
    color: "rgba(255,255,255,0.22)",
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.8,
    textTransform: "uppercase",
    marginBottom: 10,
  },

  // ── Cancellation Policy card (hold step) ──────────────────────────────
  policyCard: {
    marginHorizontal: 20,
    marginBottom: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.03)",
    borderWidth: 1,
    gap: 4,
  },
  policyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  policyLabel: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 0.1,
  },
  policyNote: {
    color: "rgba(255,255,255,0.28)",
    fontSize: 11,
    fontWeight: "500",
    marginLeft: 19,
  },

  // ── GO entry badge (confirmed step) ───────────────────────────────────
  goEntryBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 20,
    backgroundColor: "rgba(0,229,255,0.08)",
    borderWidth: 1,
    borderColor: "rgba(0,229,255,0.22)",
    marginTop: 10,
    marginBottom: 4,
  },
  goEntryBadgeText: {
    color: "#00e5ff",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.5,
  },

  // ── Zona superior de resultados ─────────────────────────────────────
  // Sin flex, sin minHeight: envuelve exactamente el contenido.
  // Con column-reverse en el padre, queda pegado al actionDock sin hueco.
  resultsZone: {
    flex:1,minHeight:0,
    paddingTop: 4,
  },

  // ── Contenedor del paso SEARCH — column-reverse: actionDock anclado abajo,
  // resultados crecen hacia arriba desde él, espacio libre siempre encima.
  searchStepInner: {
    flexDirection: "column",
  },

  // ── Recientes ────────────────────────────────────────────────────────────
  recentSection: {
    gap: 8,
    marginBottom: 4,
    paddingHorizontal: 12,
  },
  recentLabel: {
    color: "rgba(255,255,255,0.50)",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 2,
  },
  recentList: {
    gap: 8,
    paddingRight: 4,
  },
  recentPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 7,
    maxWidth: 160,
  },
  recentDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  recentPillText: {
    color: "rgba(255,255,255,0.75)",
    fontSize: 13,
    fontWeight: "600",
  },

  // ── Dock de interacción inferior ─────────────────────────────────────
  actionDock: {
    paddingTop: 10,
    paddingBottom: 12,
    gap: 8,
  },

  // ── Cabecera de subcategorías ─────────────────────────────────────────
  subCatHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    gap: 10,
  },
  subCatBackBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.07)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
    alignItems: "center",
    justifyContent: "center",
  },
  subCatTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flex: 1,
  },
  subCatEmoji: {
    fontSize: 18,
  },
  subCatTitle: {
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
});
