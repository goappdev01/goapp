import { RealisticBookingPanel } from "@/components/booking/RealisticBookingPanel";
import { useGoView } from "@/contexts/GoViewContext";
import { PickupBusinessPanel } from "./PickupBusinessPanel";
import { useBookingModulePublication } from "@/hooks/useBookingModulePublication";
import type { ScrollViewInstance, TextInputInstance, ViewInstance } from "react-native";
import { useAdminAccess } from "@/contexts/GoAdminAccessContext";
import { businessSpaceMetrics, businessControlScrollDelta, type BusinessControlRect } from "@/lib/businessSpaceLayout";
import { BusinessWorkHoursSwitch } from "@/components/ui/BusinessWorkHoursSwitch";
/**
 * EmpresaConfigScreen
 * ═══════════════════════════════════════════════════════════════════════════
 * Configuración guiada en 8 pasos — única ruta de configuración del negocio.
 *
 * Paso 1: Nombre
 * Paso 2: Ubicación (dirección del negocio)
 * Paso 3: Horarios  (cuándo abre el negocio)
 * Paso 4: Servicios (nombre, duración, precio, capacidad)
 * Paso 5: Espacios/Profesionales (pistas, mesas, cabinas… + servicios por profesional)
 * Paso 6: Reservas  (pago previo, cancelaciones)
 * Paso 7: Plano     (editor visual del local — módulo real)
 * Paso 8: Publicar  (resumen + QR + compartir)
 * ═══════════════════════════════════════════════════════════════════════════
 */
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Alert,
  Animated,
  Dimensions,
  Easing,
  Keyboard,
  KeyboardAvoidingView,
  NativeModules,
  Platform,
  PanResponder,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import * as Location from "expo-location";
import { readDeviceLocation, offerLocationSettings } from "@/lib/deviceLocation";
import type { ForegroundLocationAdapter } from "@/lib/locationAccess";
import * as Linking from "expo-linking";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { COUNTRY_CONFIGS, MARKET_STORAGE_KEY, type Market } from "@/utils/countryConfig";
import { useOwnerBusinessDemo } from "@/contexts/OwnerBusinessDemoContext";
import { adjacentDemoCompanyId } from "@/data/businessDemoCatalog";
import { businessSetupValidationMessage } from "@/data/businessSetupValidation";
import { getBusinessDemoSetupState, ensureBusinessDemoStaffIds, businessDemoSpaceType, businessDemoGroupReservationState, isPositiveResourceCapacity, reconcileBusinessDemoPhysicalPlan, arrangeAutomaticFloorPlan, floorPlanPersistenceSignature } from "@/data/businessDemoStore";
import { GoPressable } from "@/components/ui/GoPressable";
import { OwnerContextModal as Modal } from "@/components/debug/OwnerContextIndicator";
import { PhysicalElementIcon } from "@/components/booking/PhysicalElementIcon";
import { loadFloorPlan, loadReservations, type PhysicalSeatType } from "@/data/floorPlan";
import { getLiveBusinessBookings } from "@/data/booking";
import { PlanoEmpresaScreen } from "@/components/booking/PlanoEmpresaScreen";
import { Feather } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import QRCode from "react-native-qrcode-svg";
import { GoOcrImportSheet } from "@/components/empresa/GoOcrImportSheet";
import { GoAiIdentity } from "@/components/ai/GoAiIdentity";
import { useCatalogSources } from "@/hooks/useCatalogSources";
import { catalogKindForActivity } from "@workspace/api-zod";
import { mergeReviewedBusinessCatalog, catalogServiceId } from "@/data/catalogReview";
import { confirmCatalogImport } from "@/data/catalogImport";
import { catalogImportCapabilities, type CatalogImportService, type CatalogOwnerScope } from "@/data/catalogImport";
import { ProfessionalGapPolicy } from "./ProfessionalGapPolicy";
import { Step0Actividad } from "@/components/empresa/EmpresaSetupGuide";
import { captureAuthIdentity, isAuthIdentityCurrent } from "@/lib/authSession";
import { resolveCalendarExceptionBusiness, setCalendarBusinessTimezone } from "@/data/calendarExceptions";
import { businessTimezone, detectBusinessTimezone, deviceTimezone, type BusinessTimezoneDetection } from "@/data/businessTimezone";
import { CalendarExceptionsSection } from "./CalendarExceptionsSection";
import { BookingDiscountSection } from "./BookingDiscountSection";

import { GoTimeField } from "@/components/ui/GoTimePicker";
import {
  EMOJI_PALETTE,
  PEOPLE_SECTORS,
  SECTORS,
  businessActivityUsesFloorPlan,
  SUB_TO_SECTOR,
  getAddLabel,
  spaceRowLayout,
  getDefaultStaffEmoji,
  getStaffEmojiPalette,
  getSectorLabel,
  getSubName,
  type PlantillaItem,
  type Sector,
} from "@/data/goSectorData";
import { trSector } from "@/data/goSectorTranslations";
import {
  useBusinessConfig,
  type BusinessConfig,
  type SavedService,
  type DayShift,
  type DaySchedule,
  type StaffScheduleConfig,
} from "@/contexts/GoBusinessConfigContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { BookingDepositSplitRow } from "./BookingDepositSplitRow";
import { BusinessActivityThemeContext, businessActivityTheme, businessActivityPresentation, useBusinessActivityPresentation } from "@/theme/businessActivityTheme";
import { BusinessSpaceGroup } from "./BusinessSpaceGroup";
import { parsePartialBookingPercent } from "@/data/bookingServices";
import { CatalogProductsEditor, ServiceAssociatedProducts, useServiceComplementCatalog } from "./ServiceComplementManager";
import { CatalogPhotoButton } from "./CatalogPhotoButton";
import { isSharedCatalogPhotoReference } from "@/data/demoCatalogPhotos";
import { isCatalogStorageReference } from "@/data/booking";
import { useCommercialBusinessLink } from "@/data/commercialQr";
import { assignPhysicalQr, getCommercialSupplierUrl, previewPhysicalQr, shareCommercialPoster, type PhysicalQrPreview } from "@/data/commercialQr";
import { isCloudId } from "@/data/booking";
import { isStableBookingId, serializeServiceConfiguration, validateBookingResources,
  validateBusinessTimezone, validateServiceTiming, type BookingResource } from "@/data/serviceTiming";
import { readServiceWorkWait, serviceWorkWaitTotal, updateServiceWorkWait, type ServiceWorkWaitDraft } from "@/data/serviceWorkWait";
import { nailsServiceInputValues, parseNailsDurationInput, parseNailsPriceInput } from "@/data/nailsServiceInput";

function blockDemoExternal(lang: string) {
  Alert.alert(lang === "en" ? "Business" : "Empresa",
    lang === "en" ? "This action uses an external service. Enter the test data manually; no real operation will run."
      : "Esta acción utiliza un servicio externo. Introduce los datos de prueba manualmente; no se ejecutará ninguna operación real.");
}

// Local format validation does not prove number ownership or WhatsApp registration.
export type BusinessPhoneCountry = "ES" | "US" | "GB" | "FR" | "BR";
type BusinessPhoneKind = "landline" | "mobile" | "whatsapp";
type BusinessPhoneField = "phone" | "mobile" | "whatsapp";
const PHONE_PLANS = {
  ES: { prefix: "34", min: 9, max: 9, trunk: false },
  US: { prefix: "1", min: 10, max: 10, trunk: false },
  GB: { prefix: "44", min: 9, max: 10, trunk: true },
  FR: { prefix: "33", min: 9, max: 9, trunk: true },
  BR: { prefix: "55", min: 10, max: 11, trunk: false },
} as const;
const PHONE_COUNTRIES = Object.values(COUNTRY_CONFIGS).map(country => ({ ...country,
  code: country.countryCode as BusinessPhoneCountry,
  prefix: "+" + PHONE_PLANS[country.countryCode as BusinessPhoneCountry].prefix,
}));
const isPhoneCountry = (value: unknown): value is BusinessPhoneCountry => typeof value === "string" && Object.prototype.hasOwnProperty.call(PHONE_PLANS, value);
export function resolveBusinessPhoneCountry(businessCountry?: string, deviceLocale?: string): BusinessPhoneCountry {
  if (isPhoneCountry(businessCountry)) return businessCountry;
  const pieces = (deviceLocale ?? "").replace(/_/g, "-").split("-");
  const region = pieces.slice(1).find(part => /^[A-Z]{2}$/i.test(part))?.toUpperCase();
  return isPhoneCountry(region) ? region : "ES";
}
export function nationalBusinessPhone(value: string, country: BusinessPhoneCountry): string {
  const raw = (value ?? "").trim(), plan = PHONE_PLANS[country];
  let digits = raw.replace(/\D/g, "");
  if (raw.startsWith("+") && digits.startsWith(plan.prefix)) digits = digits.slice(plan.prefix.length);
  else if (raw.startsWith("00") && digits.startsWith("00" + plan.prefix)) digits = digits.slice(2 + plan.prefix.length);
  if (plan.trunk && digits.startsWith("0")) digits = digits.slice(1);
  return digits;
}
export function validateBusinessPhone(value: string, country: BusinessPhoneCountry, kind: BusinessPhoneKind = "whatsapp") {
  const raw = (value ?? "").trim(), plan = PHONE_PLANS[country], national = nationalBusinessPhone(raw, country);
  if (!raw) return { valid: true, empty: true, national: "", international: "" };
  let valid = /^[+\d\s().-]+$/.test(raw) && national.length >= plan.min && national.length <= plan.max;
  if (country === "ES") valid = valid && (kind === "landline" ? /^[89]\d{8}$/ : kind === "mobile" ? /^[67]\d{8}$/ : /^[6789]\d{8}$/).test(national);
  if (country === "US") valid = valid && /^[2-9]\d{2}[2-9]\d{6}$/.test(national);
  if (country === "FR") valid = valid && (kind === "mobile" ? /^[67]\d{8}$/ : /^[1-9]\d{8}$/).test(national);
  if (country === "GB" && kind === "mobile") valid = valid && /^7\d{9}$/.test(national);
  if (country === "BR") valid = valid && /^[1-9]\d/.test(national) && (kind !== "mobile" || /^\d{2}9\d{8}$/.test(national));
  if ((raw.startsWith("+") || raw.startsWith("00")) && national === raw.replace(/\D/g, "")) valid = false;
  return { valid, empty: false, national, international: valid ? "+" + plan.prefix + national : "" };
}
export function businessPhoneInput(value: string, country: BusinessPhoneCountry): string {
  const raw = value.trim(), digits = raw.replace(/\D/g, ""), prefix = PHONE_PLANS[country].prefix;
  const foreign = raw.startsWith("+") ? !digits.startsWith(prefix) : raw.startsWith("00") && !digits.startsWith("00" + prefix);
  return foreign || !/^[+\d\s().-]*$/.test(raw) ? value : nationalBusinessPhone(value, country);
}
export function businessPhoneError(value: string, country: BusinessPhoneCountry, kind: BusinessPhoneKind, lang: string): string {
  const en = lang === "en", raw = value.trim(), national = nationalBusinessPhone(raw, country), plan = PHONE_PLANS[country];
  if (validateBusinessPhone(value, country, kind).valid) return "";
  if (!/^[+\d\s().-]+$/.test(raw)) return en ? "Use digits, spaces and a valid calling code." : "Utiliza cifras, espacios y un prefijo válido.";
  if ((raw.startsWith("+") || raw.startsWith("00")) && national === raw.replace(/\D/g, "")) return en ? "The calling code does not match the selected country." : "El prefijo no corresponde al país seleccionado.";
  if (national.length < plan.min || national.length > plan.max) return country === "ES" ? (en ? "Spanish numbers require 9 digits, excluding +34." : "El número español necesita 9 cifras, sin contar +34.") : (en ? "Check the number length for the selected country." : "Revisa la longitud del número para el país seleccionado.");
  if (country === "ES" && kind === "landline") return en ? "Use a landline starting with 8 or 9. Put mobiles in Mobile." : "El fijo debe comenzar por 8 o 9. Introduce los móviles en Móvil.";
  if (country === "ES" && kind === "mobile") return en ? "The mobile must start with 6 or 7. Put landlines in Landline." : "El móvil debe comenzar por 6 o 7. Introduce los fijos en Teléfono fijo.";
  return en ? "The number format does not match the selected contact type." : "El formato no corresponde al tipo de teléfono seleccionado.";
}

type BusinessCoordinates = { latitude: number; longitude: number };
type DeviceLocationAdapter = ForegroundLocationAdapter & Pick<typeof Location, "reverseGeocodeAsync">;
export async function readBusinessDeviceLocation(adapter: DeviceLocationAdapter, options: {
  allowAddressLookup: boolean;
  onCoordinates: (coordinates: BusinessCoordinates) => void | Promise<void>;
}): Promise<{ status: "denied" } | { status: "coordinates" | "address"; coordinates: BusinessCoordinates; address?: string }> {
  let position;
  try { position = await readDeviceLocation(adapter, { accuracy: adapter.Accuracy.Balanced }); }
  catch (error) { if ((error as {code?:string}).code === "permission-denied") return { status: "denied" }; throw error; }
  const coordinates = { latitude: position.coords.latitude, longitude: position.coords.longitude };
  if (!Number.isFinite(coordinates.latitude) || !Number.isFinite(coordinates.longitude)
    || Math.abs(coordinates.latitude) > 90 || Math.abs(coordinates.longitude) > 180) throw new Error("Invalid device coordinates");
  await options.onCoordinates(coordinates);
  if (options.allowAddressLookup) {
    try {
      const results = await adapter.reverseGeocodeAsync(coordinates);
      // A locality/province alone cannot identify a business address reliably.
      const geo = results.find(value => value.street?.trim());
      if (geo) {
        const street = [geo.street?.trim(), geo.streetNumber?.trim()].filter(Boolean).join(" ");
        const city = [geo.postalCode?.trim(), geo.city?.trim() ?? geo.district?.trim()].filter(Boolean).join(" ");
        const address = [...new Set([street, city, geo.region?.trim(), geo.country?.trim()].filter(Boolean))].join(", ");
        if (address) return { status: "address", coordinates, address };
      }
    } catch { /* Coordinates already persist; the user can enter an address manually. */ }
  }
  return { status: "coordinates", coordinates };
}

// ─── Visual tokens ────────────────────────────────────────────────────────────

const BG     = "#F7F8FA";
const CARD   = "#FFFFFF";
const BORDER = "rgba(0,0,0,0.08)";
const TEXT   = "#111827";
const GRAY   = "#6B7280";
const DIM    = "#9CA3AF";
const BLUE   = "#4A80BD";
const GREEN  = "#3D9A84";
const GOLD   = "#C4883A";
const PURPLE = "#7C69BE";
const RED    = "#EF4444";

// ─── Step definitions ─────────────────────────────────────────────────────────

type StepKey = "nombre" | "ubicacion" | "horario" | "espacios" | "servicios" | "reservas" | "plano" | "publicar";

type StepDefCfg = {
  key:      StepKey;
  persistedStep: number;
  icon:     keyof typeof Feather.glyphMap;
  label:    string;
  title:    string;
  subtitle: string;
  color:    string;
};

function buildStepsCfg(t: (k: any) => string, color: string, includeFloorPlan: boolean): StepDefCfg[] {
  return [
    { key: "nombre",    persistedStep: 0, icon: "briefcase", label: t("biz_cfg_step_name"),      title: t("biz_cfg_name_title"),      subtitle: t("biz_cfg_name_subtitle"),      color },
    { key: "ubicacion", persistedStep: 1, icon: "map-pin",   label: t("biz_cfg_step_location"),  title: t("biz_cfg_location_title"),  subtitle: t("biz_cfg_location_subtitle"),  color },
    { key: "horario",   persistedStep: 2, icon: "clock",     label: t("biz_cfg_step_schedule"),  title: t("biz_cfg_schedule_title"),  subtitle: t("biz_cfg_schedule_subtitle"),  color },
    { key: "servicios", persistedStep: 3, icon: "list",      label: t("biz_cfg_step_services"),  title: t("biz_cfg_services_title"),  subtitle: t("biz_cfg_services_subtitle"),  color },
    { key: "espacios",  persistedStep: 4, icon: "layers",    label: t("biz_cfg_step_staff"),     title: t("biz_cfg_staff_title"),     subtitle: t("biz_cfg_staff_subtitle"),     color },
    ...(includeFloorPlan ? [{ key: "plano" as const, persistedStep: 6, icon: "map" as const, label: t("biz_cfg_step_plan"), title: t("biz_cfg_plan_title"), subtitle: t("biz_cfg_plan_subtitle"), color }] : []),
    { key: "reservas",  persistedStep: 5, icon: "shield",    label: t("biz_cfg_step_bookings"),  title: t("biz_cfg_bookings_title"),  subtitle: t("biz_cfg_bookings_subtitle"),  color },
    { key: "publicar",  persistedStep: 7, icon: "check-circle", label: t("biz_cfg_step_publish"), title: t("biz_cfg_publish_title"), subtitle: t("biz_cfg_publish_subtitle"), color },
  ];
}

/** Panel progress keeps legacy persisted IDs; map them into this activity's visible sequence. */
function wizardIndexForPersistedStep(steps: StepDefCfg[], persistedStep: number): number {
  const exact = steps.findIndex(step => step.persistedStep === persistedStep);
  if (exact >= 0) return exact;
  const next = steps.findIndex(step => step.persistedStep > persistedStep);
  return next >= 0 ? next : Math.max(0, steps.length - 1);
}

function buildPaymentOptsCfg(t: (k: any) => string) {
  return [
    { label: t("biz_free_booking"), sub: t("biz_no_prepay"),       icon: "gift"        },
    { label: t("biz_prepay"),       sub: t("biz_prepay_required"), icon: "credit-card" },
    { label: t("biz_partial_payment"), sub: t("biz_partial_payment_desc"), icon: "percent" },
  ] as const;
}

function buildCancelOptsCfg(t: (k: any) => string) {
  return [
    { label: t("biz_flexible"),        sub: t("biz_flexible_24h"),            icon: "refresh-cw" },
    { label: t("biz_strict"),          sub: t("biz_strict_48h"),              icon: "shield"      },
    { label: t("biz_no_cancellation"), sub: t("biz_no_cancellation_allowed"), icon: "x-circle"    },
  ] as const;
}

// ─── Props ────────────────────────────────────────────────────────────────────

interface EmpresaConfigScreenProps {
  onActivityCreated?: () => void;
  onBack:              () => void;
  onExit?:             () => void;
  navigationScreenKey?: string;
  navigationButtonKey?: string;
  navigationHandedness?: "left" | "right";
  onOpenVerificacion?: () => void;
  onManageCalendarConflicts?: (dateISO: string) => void;
  onFinalizarConfig?:  () => void;
  onFooterHeight?: (height: number) => void;
  floatingNavigationRef?: React.RefObject<ViewInstance | null>;
  onCompanyNavigationHeight?: (height: number) => void;
  companyAlignment?: "left" | "center" | "right";
  fontScale?: number;
  initialStep?:        number;
  onOpenCompanies?:    () => void;
  contextNavigation?:  React.ReactNode;
  keyboardManagedByParent?: boolean;
  startAtSteps?:       boolean;
}

// ─── Main component ───────────────────────────────────────────────────────────

type StepSaveRef = React.MutableRefObject<(() => Promise<void>) | null>;

/** Keep the newest edit while AsyncStorage acknowledges older queued writes. */
function useConfigArrayDraft<D, S>(saved: S[], hydrate: (saved: S[]) => D[], serialize: (draft: D[]) => S[],
  persist: (saved: S[]) => void | Promise<void>) {
  const [draft, setDraft] = useState(() => hydrate(saved));
  const latest = useRef(draft);
  const observed = useRef(JSON.stringify(saved));
  const saving = useRef(false);
  const saveSequence = useRef(0);
  const pendingSave = useRef<Promise<void>>(Promise.resolve());
  const adapters = useRef({ hydrate, serialize, persist });
  adapters.current = { hydrate, serialize, persist };
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const setValue = useCallback((value: D[] | ((previous: D[]) => D[])) => {
    const next = typeof value === "function" ? value(latest.current) : value;
    const before = JSON.stringify(adapters.current.serialize(latest.current));
    latest.current = next;
    if (mounted.current) setDraft(next);
    const payload = adapters.current.serialize(next), signature = JSON.stringify(payload);
    if (signature !== before) {
      saving.current = true;
      const sequence = ++saveSequence.current;
      try { pendingSave.current = Promise.resolve(adapters.current.persist(payload)); }
      catch (error) { pendingSave.current = Promise.reject(error); }
      // Only completion of the latest write can acknowledge the draft, even if values repeat.
      // Keep the original promise so Next/Save cannot claim success after a failed write.
      void pendingSave.current.then(
        () => { if (sequence === saveSequence.current) saving.current = false; },
        error => Alert.alert("Configuración", error instanceof Error ? error.message : String(error)),
      );
    }
    return pendingSave.current;
  }, []);
  useEffect(() => {
    const signature = JSON.stringify(saved);
    if (signature === observed.current) return;
    observed.current = signature;
    // Queued acknowledgements must not replace a newer edit. A matching saved value
    // also keeps empty draft rows and their input IDs after the write has completed.
    if (saving.current || signature === JSON.stringify(adapters.current.serialize(latest.current))) return;
    latest.current = adapters.current.hydrate(saved);
    setDraft(latest.current);
  }, [saved]);
  const flush = useCallback(() => pendingSave.current, []);
  const getDraft = useCallback(() => latest.current, []);
  return { draft, setValue, flush, getDraft };
}

/** Flush focused fields before Next and on closure, without writing during hydration. */
function useStepSave(saveRef: StepSaveRef | undefined, flush: () => Promise<void>) {
  const latest = useRef(flush);
  latest.current = flush;
  useEffect(() => {
    const save = () => latest.current();
    if (saveRef) saveRef.current = save;
    return () => {
      if (saveRef?.current === save) saveRef.current = null;
      void save().catch(() => {}); // The field writer reports persistence errors.
    };
  }, [saveRef]);
}

export function EmpresaConfigScreen({ onBack, onExit, navigationScreenKey = "empresa", navigationButtonKey = "main", navigationHandedness, onOpenVerificacion, onManageCalendarConflicts, onFinalizarConfig, onFooterHeight, floatingNavigationRef, onCompanyNavigationHeight, companyAlignment = "right", fontScale = 1, initialStep = 0, goPrevRef, onOpenCompanies, contextNavigation, keyboardManagedByParent = false, startAtSteps = false, onActivityCreated }: EmpresaConfigScreenProps & { goPrevRef?: React.MutableRefObject<(() => void) | null> }) {
  const insets = useSafeAreaInsets();
  const { t, lang } = useLanguage();
  const { config, loaded, loadError, reloadConfig, updateConfig, resetToSubActivity, demo, waitForConfigSave } = useBusinessConfig();
  const STEPS = buildStepsCfg(t, SECTORS.find(s=>s.id===config.sectorId)?.color ?? businessActivityTheme(config.sectorId).accent,
    businessActivityUsesFloorPlan(config.sectorId)).map(step => config.sectorId === "alimentacion" && step.persistedStep === 4 ? {...step,label:"Recogida",title:"Preparación y recogida",subtitle:"Franjas y capacidad del establecimiento"} : step);
  const theme = businessActivityTheme(config.sectorId, SECTORS.find(s=>s.id===config.sectorId)?.color);
  const {styles:c, color:activityColor, foreground:activityForeground} = businessActivityPresentation(baseConfigStyles,theme);
  const { catalog, locationReturn, consumeLocationReturn } = useOwnerBusinessDemo();
  // Only a return from this owner's native GPS prompt skips the normal activity selector.
  const resumeLocation = useRef(demo && locationReturn?.userId === demo.getSnapshot().ownerUserId ? locationReturn : undefined).current;

  // ── Fase previa de selección de actividad ────────────────────────────────────
  // Creating explicitly selects an activity. Editing resumes the selected company's saved identity.
  const [phase, setPhase] = useState<"activity" | "steps">(() => resumeLocation?.phase ?? (startAtSteps && config.sectorId && config.subId ? "steps" : "activity"));
  useEffect(()=>{
    if(startAtSteps && loaded!==false && config.sectorId && config.subId) setPhase("steps");
  },[startAtSteps,loaded,config.businessId]);
  const [localSector, setLocalSector] = useState<Sector | null>(null);
  const [localSubId, setLocalSubId] = useState(config.subId ?? null);
  const activityCreation = useRef(false);
  const createActivity = async (sectorId: string, subId: string) => {
    if (!demo || !catalog || activityCreation.current) return;
    activityCreation.current = true;
    try {
      await demo.load();
      await catalog.createForActivity(sectorId, subId);
      setCurrentStep(0); setPhase("steps"); onActivityCreated?.();
    } catch (error) { Alert.alert("GO Empresa", error instanceof Error ? error.message : "No se pudo crear el negocio."); }
    finally { activityCreation.current = false; }
  };
  const stepSaveRef = useRef<(() => Promise<void>) | null>(null);

  const [currentStep,    setCurrentStep]    = useState(() => wizardIndexForPersistedStep(STEPS, resumeLocation?.step ?? initialStep));
  // Visual handoff after the eight saved steps. No banking value is collected or persisted here.
  const [paymentPreview, setPaymentPreview] = useState<"methods" | "bank" | null>(null);
  const previewFinishBusy = useRef(false);
  useLayoutEffect(() => {
    if (phase === "steps" && (currentStep === 0 || currentStep === 1)) Keyboard.dismiss();
  }, [phase, currentStep]);
  const [planoEditorOpen, setPlanoEditorOpen] = useState(false);
  const compactFooter = Boolean(demo) && Platform.OS === "ios" && (currentStep === 0 || currentStep === 1);
  useEffect(() => { if (resumeLocation) consumeLocationReturn(resumeLocation.token); }, [resumeLocation, consumeLocationReturn]);
  // Paso Ubicación — protección: el botón Siguiente solo se activa cuando
  // el usuario ha visto la sección CONTACTO o ha rellenado al menos un campo.
  const [contactSectionSeen, setContactSectionSeen] = useState(false);
  const scrollRef   = useRef<ScrollViewInstance>(null);
  const scrollContentRef = useRef<ViewInstance>(null);
  const slideAnim   = useRef(new Animated.Value(0)).current;
  const [keyboardVisible, setKeyboardVisible] = useState(() => Keyboard.isVisible());
  const activeNewInput = useRef<TextInputInstance | null>(null);
  const scrollOffset=useRef(0),revealSequence=useRef(0);
  const activeReveal=useRef<((input:TextInputInstance)=>void)|null>(null);
  const [spaceNavigationHeight, setSpaceNavigationHeight] = useState(136);
  const floatingScrollStep = ["horario", "espacios", "publicar"].includes(STEPS[currentStep]?.key ?? "");
  const [wizardActionHeight, setWizardActionHeight] = useState(0);
  const [spaceContentTop, setSpaceContentTop] = useState(0);
  const spaceTopRequest = useRef<{ input: TextInputInstance; y: number } | null>(null);
  const revealSpaceField = useCallback((input: TextInputInstance) => {
    activeNewInput.current = input; activeReveal.current = revealSpaceField;
    const sequence = ++revealSequence.current;
    scrollRef.current?.measureInWindow((x,y,width,height) => input.measureInWindow((ix,iy,iw,ih) => {
      const apply = (floating?: BusinessControlRect) => {
        if (sequence !== revealSequence.current || activeNewInput.current !== input || !input.isFocused()) return;
        const viewport = { x,y,width,height: Math.max(0,height - (wizardActionHeight || 72 + insets.bottom)) };
        const delta = businessControlScrollDelta(viewport,{x:ix,y:iy,width:iw,height:ih},floating);
        const missingTop = -(scrollOffset.current + delta);
        if (missingTop > 1) {
          if (spaceTopRequest.current?.input === input && Math.abs(spaceTopRequest.current.y - iy) < 1) return;
          spaceTopRequest.current = { input, y: iy }; setSpaceContentTop(previous => previous + missingTop); return;
        }
        spaceTopRequest.current = null;
        if (Math.abs(delta) > 1) scrollRef.current?.scrollTo({ y: Math.max(0,scrollOffset.current + delta), animated: false });
      };
      const navigation = floatingNavigationRef?.current;
      if (navigation) navigation.measureInWindow((fx,fy,fw,fh) => {
        if (fh > 0) setSpaceNavigationHeight(previous => Math.abs(previous - fh) > 1 ? fh : previous);
        apply({x:fx,y:fy,width:fw,height:fh});
      }); else apply();
    }));
  }, [floatingNavigationRef, wizardActionHeight, insets.bottom]);
  const revealNameField = useCallback((input: TextInputInstance) => {
    activeNewInput.current = input;activeReveal.current=revealNameField;
    const sequence=++revealSequence.current;
    scrollRef.current?.measureInWindow((_x,top,_w,height)=>{
      input.measureInWindow((_ix,y,_iw,inputHeight)=>{
        if(sequence!==revealSequence.current||activeNewInput.current!==input||!input.isFocused())return;
        const delta=y<top+12?y-top-12:y+inputHeight>top+height-12?y+inputHeight-(top+height-12):0;
        if(Math.abs(delta)>1)scrollRef.current?.scrollTo({y:Math.max(0,scrollOffset.current+delta),animated:false});
      });
    });
  }, []);
  const revealProfessional = useCallback((input: TextInputInstance) => {
    activeNewInput.current = input;activeReveal.current=revealProfessional;
    const content = scrollContentRef.current;
    if (content) input.measureLayout(content, (_x, y) => {
      scrollRef.current?.scrollTo({ y: Math.max(0, y - 24), animated: true });
    }, () => {});
  }, []);
  useEffect(() => { activeNewInput.current = null; setSpaceContentTop(0); spaceTopRequest.current = null; }, [currentStep]);
  const companyTransitionBusy = useRef(false);
  const [openingCompanies, setOpeningCompanies] = useState(false);
  const openCompanies = async () => {
    if (!onOpenCompanies || companyTransitionBusy.current) return;
    companyTransitionBusy.current = true; setOpeningCompanies(true);
    try {
      await stepSaveRef.current?.(); // Commit a focused name/service before unmounting.
      await demo?.load(); // Drain the current company's queued scalar edits as well.
      Keyboard.dismiss(); onOpenCompanies();
    } catch (error) {
      Alert.alert(lang === "en" ? "Could not save" : "No se pudo guardar", error instanceof Error ? error.message : String(error));
    } finally { companyTransitionBusy.current = false; setOpeningCompanies(false); }
  };
  const registeredCompanies = catalog?.getCompanies().filter(company => !company.archived && !company.placeholder) ?? [];
  const selectedPosition = registeredCompanies.findIndex(company => company.id === catalog?.getSelectedId());
  const switchCompanyFromHeader = async (direction: -1 | 1) => {
    if (!demo || !catalog || companyTransitionBusy.current) return;
    const target = adjacentDemoCompanyId(catalog.getCompanies(), catalog.getSelectedId(), direction);
    if (!target) return;
    companyTransitionBusy.current = true; setOpeningCompanies(true);
    try {
      await stepSaveRef.current?.();
      await demo.load();
      Keyboard.dismiss();
      await catalog.select(target); // EmpresaPanel's existing company key hydrates/remounts the selected wizard.
    } catch (error) {
      Alert.alert(lang === "en" ? "Could not change business" : "No se pudo cambiar de negocio", error instanceof Error ? error.message : String(error));
    } finally { companyTransitionBusy.current = false; setOpeningCompanies(false); }
  };
  const companyGesture = useRef({ canSwipe: false, switchCompany: switchCompanyFromHeader });
  companyGesture.current = { canSwipe: !!demo && registeredCompanies.length > 1 && !openingCompanies, switchCompany: switchCompanyFromHeader };
  const companyHeaderPan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) => companyGesture.current.canSwipe && Math.abs(gesture.dx) > 8 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5,
    onPanResponderRelease: (_, gesture) => {
      if (Math.abs(gesture.dx) >= 48 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5)
        void companyGesture.current.switchCompany(gesture.dx < 0 ? 1 : -1);
    },
    onPanResponderTerminationRequest: () => true,
  })).current;
  const companyPosition = selectedPosition >= 0 ? <Text testID="config-company-position" style={c.headerSub}>
    {selectedPosition + 1} / {registeredCompanies.length}{registeredCompanies.length > 1 ? (lang === "en" ? " · swipe to change" : " · desliza para cambiar") : ""}
  </Text> : null;
  const companyButton = onOpenCompanies ? <TouchableOpacity testID="config-company-list" accessibilityRole="button"
    accessibilityLabel={lang === "en" ? "My businesses" : "Mis negocios"}
    accessibilityHint={lang === "en" ? "Opens the business selector" : "Abre el selector de negocios"}
    accessibilityState={{ disabled: openingCompanies, busy: openingCompanies }}
    disabled={openingCompanies} onPress={() => void openCompanies()} style={c.companyButton}>
    <Text style={c.companyButtonText}>{lang === "en" ? "My businesses" : "Mis negocios"} ▾</Text>
  </TouchableOpacity> : null;
  // Normal flow keeps the selector clear of the title and lets large text grow.
  // EmpresaPanel owns the top safe-area inset; do not add it a second time here.
  const companyNavigation = companyButton ? <View testID="config-company-navigation"
    onLayout={event => onCompanyNavigationHeight?.(event.nativeEvent.layout.height)}
    style={[c.companyNavigation, { paddingLeft: insets.left + 12, paddingRight: insets.right + 12,
      alignItems: companyAlignment === "center" ? "center" : companyAlignment === "left" ? "flex-start" : "flex-end" }]}>
    {companyButton}
  </View> : null;

  const currentSector = SECTORS.find(s => s.id === config.sectorId) ?? null;
  const currentSub    = currentSector?.subs.find(s => s.id === config.subId) ?? null;
  const step   = STEPS[currentStep];
  const isLast = step.key === "publicar";

  const animateToStep = (next: number) => {
    if (next === 0 || next === 1) Keyboard.dismiss();
    Haptics.selectionAsync().catch(() => {});
    // Al cambiar de paso, reiniciar la guardia de sección contacto
    if (next !== 1) setContactSectionSeen(false);
    Animated.sequence([
      Animated.timing(slideAnim, { toValue: 1, duration: 160, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      Animated.timing(slideAnim, { toValue: 0, duration: 0, useNativeDriver: true }),
    ]).start(() => {
      setCurrentStep(next);
      setTimeout(() => scrollRef.current?.scrollTo({ y: 0, animated: false }), 40);
    });
  };

  const navigationBusy = useRef(false);
  const [navigating, setNavigating] = useState(false);
  const commitBeforeNavigation = async () => {
    await stepSaveRef.current?.();
    if (demo) await demo.flushConfig();
    else if (config.businessId) await waitForConfigSave?.(config.businessId);
  };
  const navigateToStep = async (next: number) => {
    if (navigationBusy.current || advanceBusy.current) return;
    navigationBusy.current=true;setNavigating(true);
    try { await commitBeforeNavigation();animateToStep(next); }
    catch (error) { Alert.alert(t("view_mode_plano"),error instanceof Error ? error.message : String(error)); }
    finally { navigationBusy.current=false;setNavigating(false); }
  };
  const openFloorEditor = async () => {
    if (navigationBusy.current || advanceBusy.current) return;
    navigationBusy.current=true;setNavigating(true);
    try { await commitBeforeNavigation();setPlanoEditorOpen(true); }
    catch (error) { Alert.alert(t("view_mode_plano"),error instanceof Error ? error.message : String(error)); }
    finally { navigationBusy.current=false;setNavigating(false); }
  };

  // Paso Ubicación (1) — el botón Siguiente se activa cuando:
  //   a) el usuario tiene al menos un campo de contacto relleno, o
  //   b) ha desplazado la pantalla lo suficiente para ver CONTACTO (~80 px)
  const hasContact = !!(config.phone?.trim() || config.mobile?.trim() || config.whatsapp?.trim());
  const canProceed = currentStep !== 1 || hasContact || contactSectionSeen;

  const advanceBusy = useRef(false);
  const [isAdvancing, setIsAdvancing] = useState(false);
  const advanceStep = async (allowUnnamed = false) => {
    if (advanceBusy.current || navigationBusy.current) return;
    advanceBusy.current = true; setIsAdvancing(true);
    try {
      await stepSaveRef.current?.();
      if (demo) await demo.flushConfig();
      const savedConfig = demo?.getSnapshot().config ?? config;
      const persistedStep = step.persistedStep;
      if (isLast && savedConfig.subId === "peluqueria" && savedConfig.hairCatalogReviewRequired)
        throw new Error(lang === "en" ? "Review and confirm the hair salon catalogue before publishing."
          : "Revisa y confirma el catálogo de peluquería antes de publicar.");
      if (currentStep === 4 && !allowUnnamed && PEOPLE_SECTORS.has(SUB_TO_SECTOR[savedConfig.subId ?? ""] ?? "")) {
        const totalSlots = savedConfig.plantillaItems.reduce((sum, item) => sum + item.count, 0);
        const namedSlots = savedConfig.plantillaItems.reduce((sum, item) => sum + (item.staffNames?.filter(name => name.trim()).length ?? 0), 0);
        if (namedSlots < totalSlots) {
          Alert.alert(t("biz_unnamed_slots_title"), t("biz_unnamed_slots_msg"), [
            { text: t("biz_add_names"), style: "cancel" },
            { text: t("biz_continue_anyway"), onPress: () => advanceStep(true) },
          ]);
          return;
        }
      }
      if (currentStep === 1) {
        const country = resolveBusinessPhoneCountry(savedConfig.countryCode);
        const invalidContacts = [
          { field: "phone", value: savedConfig.phone, kind: "landline" as const },
          { field: "mobile", value: savedConfig.mobile, kind: "mobile" as const },
          { field: "whatsapp", value: savedConfig.whatsapp, kind: "whatsapp" as const },
        ].filter(contact => !validateBusinessPhone(contact.value ?? "", country, contact.kind).valid).map(contact => contact.field);
        if (invalidContacts.length) throw new Error(businessSetupValidationMessage([
          ...(demo ? getBusinessDemoSetupState(savedConfig, demo.getSnapshot().plan).missingFields[1] : []), ...invalidContacts,
        ], lang));
      }
      if (demo) {
        // Serialized after pending field edits: never announce completion before the data reaches disk.
        const complete = (current: BusinessConfig) => {
          const done = new Set(Array.isArray(current.completedSteps) ? current.completedSteps : []);
          done.add(persistedStep);
          const next = { ...current, completedSteps: [...done].sort((a, b) => a - b) };
          const progress = getBusinessDemoSetupState(next, demo.getSnapshot().plan);
          if (!progress.steps[persistedStep] || (isLast && !progress.ready)) {
            const missing = isLast ? progress.nextStep : persistedStep;
            throw new Error(businessSetupValidationMessage(progress.missingFields[missing], lang));
          }
          return next;
        };
        if (savedConfig.completedSteps?.includes(persistedStep)) complete(savedConfig);
        else await demo.transformConfig(complete);
      } else {
        const alreadyDone = Array.isArray(config.completedSteps) ? config.completedSteps : [];
        if (!alreadyDone.includes(persistedStep)) updateConfig({ completedSteps: [...alreadyDone, persistedStep].sort((a, b) => a - b) });
        if (config.businessId) await waitForConfigSave?.(config.businessId);
      }
      if (isLast) { setPaymentPreview("methods"); } else { animateToStep(currentStep + 1); }
    } catch (error) {
      Alert.alert(lang === "en" ? "Configuration incomplete" : "Configuración incompleta",
        error instanceof Error ? error.message : (lang === "en" ? "Could not save the configuration." : "No se pudo guardar la configuración."));
    } finally { advanceBusy.current = false; setIsAdvancing(false); }
  };

  const goNext = () => advanceStep();

  // ── goPrev unificado — gestiona todos los niveles de la ruta real ─────────
  // Activity / sector vista       → onBack() (suite home)
  // Activity / subsector vista    → volver a sectores
  // Steps / paso 0                → volver a activity (selección de actividad)
  // Steps / paso N>0              → paso N-1
  const goPrev = async () => {
    if (paymentPreview === "bank") { setPaymentPreview("methods"); return; }
    if (paymentPreview === "methods") { setPaymentPreview(null); return; }
    if (phase === "activity") {
      if (localSector !== null) {
        setLocalSector(null);
        setLocalSubId(config.subId ?? null);
      } else {
        onBack();
      }
    } else {
      if (navigationBusy.current || advanceBusy.current) return;
      navigationBusy.current = true; setNavigating(true);
      try {
        await commitBeforeNavigation();
        if (currentStep === 0) { if(startAtSteps) onBack(); else setPhase("activity"); }
        else animateToStep(currentStep - 1);
      } catch (error) {
        Alert.alert(lang === "en" ? "Could not save changes" : "No se pudieron guardar los cambios",
          error instanceof Error ? error.message : (lang === "en" ? "Try again." : "Inténtalo de nuevo."));
      } finally { navigationBusy.current = false; setNavigating(false); }
    }
  };

  // Registrar goPrev en el ref externo (EmpresaPanel FAB) — se mantiene al día
  const goPrevLatest = useRef(goPrev);
  goPrevLatest.current = goPrev;
  useEffect(() => {
    if (goPrevRef) {
      goPrevRef.current = () => goPrevLatest.current();
      return () => { if (goPrevRef) goPrevRef.current = null; };
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Cabecera adaptativa — colapsa al abrir teclado ───────────────────────────
  useEffect(() => {
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const onShow = Keyboard.addListener(showEvent, () => {
      setKeyboardVisible(true);
    });
    const onDidShow = Keyboard.addListener("keyboardDidShow", () => {
      if (activeNewInput.current?.isFocused()) activeReveal.current?.(activeNewInput.current);
    });
    const onHide = Keyboard.addListener(hideEvent, () => {
      setKeyboardVisible(false);
    });
    return () => { onShow.remove(); onHide.remove(); onDidShow.remove(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (loaded === false) return (<BusinessActivityThemeContext.Provider value={theme}>{<View style={c.root} testID="business-config-loading">
    <Text accessibilityRole={loadError ? "alert" : "progressbar"} style={{ color: TEXT, padding: 20 }}>
      {loadError || (lang === "en" ? "Loading your business…" : "Consultando tu empresa…")}
    </Text>
    {!!loadError && <TouchableOpacity testID="business-config-retry" accessibilityRole="button" onPress={reloadConfig} style={{ minHeight: 48, padding: 20 }}>
      <Text style={{ color: activityColor(BLUE) }}>{lang === "en" ? "Retry" : "Reintentar"}</Text>
    </TouchableOpacity>}
  </View>}</BusinessActivityThemeContext.Provider>);

  // Future backend integration boundary: the preview has no payment provider, API or financial fields.
  // Completing or closing it never changes the saved eight-step configuration.
  if (paymentPreview) {
    const english = lang === "en";
    const methods = paymentPreview === "methods";
    const finishPreview = () => {
      if (previewFinishBusy.current) return;
      previewFinishBusy.current = true;
      (onFinalizarConfig ?? onBack)();
    };
    return (<BusinessActivityThemeContext.Provider value={theme}>{<View style={c.root} testID={methods ? "business-payment-preview-methods" : "business-payment-preview-bank"}>
      {companyNavigation}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 18, paddingBottom: 106 + insets.bottom }} showsVerticalScrollIndicator={false}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text accessibilityRole="header" style={{ color: TEXT, fontSize: 23, fontWeight: "800" }}>
              {methods ? (english ? "Payment methods" : "Métodos de pago") : (english ? "Banking setup" : "Configuración bancaria")}
            </Text>
            <Text style={{ color: GRAY, fontSize: 13, marginTop: 5, lineHeight: 19 }}>
              {english ? "Payment setup pending" : "Configuración de pagos pendiente"}
            </Text>
          </View>
          <TouchableOpacity testID="payment-preview-close" accessibilityRole="button" accessibilityLabel={english ? "Close payment preview" : "Cerrar vista de pagos"} onPress={onBack}
            style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: CARD, borderWidth: 1, borderColor: BORDER, alignItems: "center", justifyContent: "center" }}>
            <Feather name="x" size={21} color={TEXT} />
          </TouchableOpacity>
        </View>
        {methods ? <View style={{ marginTop: 24, gap: 12 }}>
          {([
            { icon: "credit-card", title: english ? "Card / gateway" : "Tarjeta / pasarela", detail: english ? "Future integration" : "Integración futura" },
            { icon: "repeat", title: english ? "Bank transfer" : "Transferencia bancaria", detail: english ? "Future integration" : "Integración futura" },
          ] as const).map(option => <View key={option.icon} style={{ backgroundColor: CARD, borderWidth: 1, borderColor: BORDER, borderRadius: 16, padding: 16, minHeight: 82, flexDirection: "row", alignItems: "center", gap: 14 }}>
            <View style={{ width: 46, height: 46, borderRadius: 13, backgroundColor: theme.accent + "12", alignItems: "center", justifyContent: "center" }}><Feather name={option.icon} size={22} color={activityColor(GREEN)} /></View>
            <View style={{ flex: 1, minWidth: 0 }}><Text style={{ color: TEXT, fontSize: 16, fontWeight: "700" }}>{option.title}</Text><Text style={{ color: GRAY, fontSize: 12, marginTop: 3 }}>{option.detail}</Text></View>
          </View>)}
        </View> : <View style={{ marginTop: 24, backgroundColor: CARD, borderWidth: 1, borderColor: BORDER, borderRadius: 16, padding: 18 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 16 }}><Feather name="briefcase" size={22} color={activityColor(GREEN)} /><Text style={{ color: TEXT, fontSize: 16, fontWeight: "700", flexShrink: 1 }}>{english ? "Business account" : "Cuenta del negocio"}</Text></View>
          <Text style={{ color: GRAY, fontSize: 13 }}>{english ? "Account holder" : "Titular"}</Text><Text style={{ color: TEXT, fontSize: 16, marginBottom: 16 }}>—</Text>
          <Text style={{ color: GRAY, fontSize: 13 }}>{english ? "Bank account" : "Cuenta bancaria"}</Text><Text style={{ color: TEXT, fontSize: 16, marginBottom: 16 }}>—</Text>
          <Text style={{ color: GOLD, fontSize: 14, fontWeight: "700" }}>{english ? "Pending activation" : "Pendiente de activación"}</Text>
        </View>}
      </ScrollView>
      <View testID="business-payment-preview-footer" onLayout={event => onFooterHeight?.(event.nativeEvent.layout.height)} style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: insets.bottom + 12, backgroundColor: CARD, borderTopWidth: 1, borderTopColor: BORDER, flexDirection: "row", gap: 12 }}>
        <TouchableOpacity testID="payment-preview-back" accessibilityRole="button" onPress={goPrev} style={{ minHeight: 48, flex: 1, borderRadius: 12, borderWidth: 1, borderColor: BORDER, alignItems: "center", justifyContent: "center" }}><Text style={{ color: TEXT, fontWeight: "700" }}>{english ? "Back" : "Atrás"}</Text></TouchableOpacity>
        <TouchableOpacity testID={methods ? "payment-preview-next" : "payment-preview-finish"} accessibilityRole="button" onPress={methods ? () => setPaymentPreview("bank") : finishPreview} style={{ minHeight: 48, flex: 1, borderRadius: 12, backgroundColor: methods ? theme.accent : GREEN, alignItems: "center", justifyContent: "center" }}><Text style={{ color: methods ? theme.foreground : "#fff", fontWeight: "800" }}>{methods ? (english ? "Next" : "Adelante") : (english ? "Finish" : "Finalizar")}</Text></TouchableOpacity>
      </View>
    </View>}</BusinessActivityThemeContext.Provider>);
  }

  // ── Fase previa: selección de sector y actividad ────────────────────────────
  if (phase === "activity") {
    const canContinue = !!(config.sectorId && config.subId);
    const activeSector = localSector;
    const activeSub = activeSector?.subs.find(s => s.id === config.subId) ?? null;

    return (<BusinessActivityThemeContext.Provider value={theme}>{(
      <View style={c.root}>
        {companyNavigation}
        {/* Header — sin flecha top-left; navegación via FAB flotante */}
        <View testID="config-company-swipe-header" style={c.header} {...companyHeaderPan.panHandlers}>
          <View style={{ width: 36 }} />
          <View style={c.headerCenter}>
            <Text testID="config-business-name" style={c.headerTitle}>{demo && catalog ? (lang === "en" ? "Create business by activity" : "Crear negocio por actividad") : config.businessName?.trim() || t("biz_my_business")}</Text>
            {!(demo && catalog) && companyPosition}
            {activeSector && (
              <Text style={[c.headerSub, { color: activeSector.color }]}>
                {activeSector.emoji} {activeSector.label}{activeSub ? ` · ${activeSub.name}` : ""}
              </Text>
            )}
          </View>
          <View style={{ width: 36 }} />
        </View>

        {/* Pantalla original de selección de sector/actividad — sin cambios */}
        <ScrollView
          style={{ flex: 1, backgroundColor: BG }}
          contentContainerStyle={{ paddingBottom: 16 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <Step0Actividad
            onSelectActivity={demo && catalog ? (sectorId, subId) => { void createActivity(sectorId, subId); } : undefined}
            sector={localSector}
            setSector={setLocalSector}
            subId={localSubId}
            setSubId={(id) => {
              // Sector browsing/back is a visual draft; only a confirmed activity writes configuration.
              setLocalSubId(id);
              if (id && localSector) resetToSubActivity(localSector.id, id);
            }}
            onSubConfirmed={() => {
              const activitySteps = buildStepsCfg(t, localSector?.color ?? theme.accent, businessActivityUsesFloorPlan(localSector?.id ?? config.sectorId));
              setCurrentStep(wizardIndexForPersistedStep(activitySteps, initialStep));
              setPhase("steps");
            }}
          />
          {contextNavigation && <View testID="config-context-management">{contextNavigation}</View>}
        </ScrollView>

        {/* Footer — solo Cancelar; Continuar es automático al tocar la actividad */}
        <View style={[c.footer, { paddingBottom: insets.bottom + 12, justifyContent: "flex-start" }]}>
          <TouchableOpacity activeOpacity={0.7} onPress={onBack} style={c.backFooterBtn}>
            <Text style={c.backFooterTxt}>{t("biz_cancel")}</Text>
          </TouchableOpacity>
        </View>
      </View>
    )}</BusinessActivityThemeContext.Provider>);
  }

  return (<BusinessActivityThemeContext.Provider value={theme}>{(
    <KeyboardAvoidingView
      style={c.root}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={insets.top}
      enabled={!keyboardManagedByParent}
    >
      {companyNavigation}

      {/* ── Animated step area — header + steps bar scroll with content ── */}
      <Animated.View style={[c.contentWrap, {
        opacity:   slideAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
        transform: [{ translateX: slideAnim.interpolate({ inputRange: [0, 1], outputRange: [0, 24] }) }],
      }]}>
        <ScrollView
          ref={scrollRef}
          onLayout={compactFooter || floatingScrollStep ? () => {
            if (floatingScrollStep) floatingNavigationRef?.current?.measureInWindow((_x,_y,_w,height) => { if (height > 0) setSpaceNavigationHeight(previous => Math.abs(previous-height)>1 ? height : previous); });
            if (activeNewInput.current?.isFocused()) activeReveal.current?.(activeNewInput.current);
          } : undefined}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingTop: currentStep === 4 ? spaceContentTop : 0, paddingBottom: 84 + (keyboardVisible ? 0 : insets.bottom) + (floatingScrollStep && !keyboardVisible ? spaceNavigationHeight + 8 : 0) }}
          onContentSizeChange={currentStep === 4 ? () => { if (activeNewInput.current?.isFocused()) activeReveal.current?.(activeNewInput.current); } : undefined}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          scrollEventThrottle={60}
          onScroll={(e) => {
            scrollOffset.current=e.nativeEvent.contentOffset.y;
            if (currentStep === 1 && !contactSectionSeen) {
              if (e.nativeEvent.contentOffset.y >= 80) {
                setContactSectionSeen(true);
              }
            }
          }}
        >
          <View ref={scrollContentRef} collapsable={false} testID="config-scroll-content">
          {/* Natural height avoids clipping large text; hide identity while typing. */}
          {!keyboardVisible && <View>
            <View testID="config-company-swipe-header" style={c.header} {...companyHeaderPan.panHandlers}>
              <View style={{ width: 36 }} />
              <View style={c.headerCenter}>
                <Text testID="config-business-name" style={c.headerTitle}>{config.businessName?.trim() || t("biz_my_business")}</Text>
            {companyPosition}
                {currentSector && (
                  <Text style={[c.headerSub, { color: currentSector.color }]}>
                    {currentSector.emoji} {getSectorLabel(currentSector, lang)}{currentSub ? ` · ${getSubName(currentSub, lang)}` : ""}
                  </Text>
                )}
              </View>
              <View style={{ width: 36 }} />
            </View>
          </View>}

          {/* Step progress pills — desplazables */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={c.stepsBar}>
            {STEPS.map((s, i) => {
              const isDone   = demo ? getBusinessDemoSetupState(config, demo.getSnapshot().plan).steps[s.persistedStep] : (config.completedSteps ?? []).includes(s.persistedStep);
              const isActive = i === currentStep;
              const dotColor = s.color;
              return (
                <GoPressable
                  key={s.key}
                  testID={"config-step-" + s.key}
                  busy={navigating || isAdvancing}
                  onPress={() => navigateToStep(i)}
                  style={[c.stepPill, { width: (s.key === "espacios" ? 138 : 92) * Math.max(1, fontScale) }]}
                >
                  <View style={[c.stepDot, { backgroundColor: dotColor }]}>
                    {isDone
                      ? <Feather name="check" size={9} color={theme.foreground} />
                      : <Text style={[c.stepDotNum,{color:theme.foreground}]}>{i + 1}</Text>
                    }
                  </View>
                  <Text
                    style={[c.stepPillLabel, { color: s.color }]}
                  >
                    {s.label}
                  </Text>
                </GoPressable>
              );
            })}
          </ScrollView>

          {/* Step header card — desplazable */}
          <View testID="config-step-heading" style={[c.stepHeader, currentStep === 1 && c.locationHeader, { borderLeftColor: step.color }]}>
            <View style={[c.stepIconCircle, currentStep === 1 && c.locationIcon, { backgroundColor: step.color + "18" }]}>
              <Feather name={step.icon} size={currentStep === 1 ? 18 : 24} color={step.color} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text accessibilityRole="header" style={[c.stepTitle, currentStep === 1 && { marginBottom: 0 }]}>{step.title}</Text>
            </View>
          </View>

          {/* Step content */}
          <View style={[c.content, currentStep === 1 && { paddingTop: 6 }]}>
            {currentStep === 0 && <StepNombre onFocusField={compactFooter ? revealNameField : undefined} />}
            {currentStep === 1 && <StepUbicacion onFocusField={compactFooter ? revealProfessional : undefined} />}
            {currentStep === 2 && <StepHorario key={config.businessId ?? "draft"} currentSector={currentSector} onManageConflicts={onManageCalendarConflicts} />}
            {currentStep === 3 && <StepServicios currentSector={currentSector} saveRef={stepSaveRef} />}
            {currentStep === 4 && (config.sectorId === "alimentacion" ? <StepPickup color={theme.accent} /> : <StepEspacios currentSector={currentSector} saveRef={stepSaveRef} onRevealProfessional={revealProfessional} onRevealField={revealSpaceField} />)}
            {step.key === "reservas" && <StepReservas saveRef={stepSaveRef} />}
            {step.key === "plano" && <StepPlano currentSector={currentSector} onOpenEditor={openFloorEditor} />}
            {step.key === "publicar" && (
              <StepPublicar
                onOpenVerificacion={onOpenVerificacion}
                onGoToStep={key => {
                  const target = STEPS.findIndex(item => item.key === key);
                  return target >= 0 ? navigateToStep(target) : undefined;
                }}
                onGoToActivity={async () => {
                  try { await commitBeforeNavigation(); setPhase("activity"); }
                  catch (error) { Alert.alert(t("biz_cfg_publish_title"), error instanceof Error ? error.message : String(error)); }
                }}
              />
            )}
          </View>
          </View>
        </ScrollView>
      </Animated.View>

      {/* ── Footer navigation — solo avance; retroceso via FAB flotante ── */}
      <View testID="business-wizard-footer" onLayout={event => { setWizardActionHeight(event.nativeEvent.layout.height); onFooterHeight?.(event.nativeEvent.layout.height); }}
        pointerEvents="box-none" style={{position:"absolute",left:0,right:0,bottom:0,height:72+(keyboardVisible?0:insets.bottom),paddingBottom:8+(keyboardVisible?0:insets.bottom),paddingHorizontal:20,flexDirection:"row",alignItems:"flex-end",justifyContent:companyAlignment==="left"?"flex-start":"flex-end"}}>
        <GoPressable
          testID="business-wizard-next"
          onPress={canProceed ? goNext : undefined}
          busy={isAdvancing || navigating}
          disabled={!canProceed}
          style={[c.nextBtn, { minHeight:56,paddingVertical:14,paddingHorizontal:28,
            backgroundColor: canProceed ? theme.accent : "rgba(0,0,0,0.10)",
            borderWidth: canProceed ? 0 : 1,
            borderColor: "rgba(0,0,0,0.10)",
          }]}
        >
          <Text style={[c.nextBtnTxt, {fontSize:18, color: canProceed ? theme.foreground : "rgba(0,0,0,0.30)" }]}>
            {isLast ? t("biz_finish_config") : t("biz_next")}
          </Text>
          <Feather
            name="arrow-right"
            size={17}
            color={canProceed ? theme.foreground : "rgba(0,0,0,0.25)"}
          />
        </GoPressable>
      </View>

      {/* ── PlanoEmpresaScreen — modal overlay for the applicable plan step ── */}
      <Modal
        visible={planoEditorOpen}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => setPlanoEditorOpen(false)}
      >
        <PlanoEmpresaScreen
          businessId={demo?.businessId ?? config.businessId ?? ""}
          hideFAB={Boolean(demo)}
          showBackButton={true}
          businessName={config.businessName?.trim() || t("biz_my_business")}
          templateId={config.subId ?? undefined}
          navigationScreenKey={navigationScreenKey}
          navigationButtonKey={navigationButtonKey}
          navigationHandedness={navigationHandedness}
          onBack={() => setPlanoEditorOpen(false)}
          onClose={() => { setPlanoEditorOpen(false); (onExit ?? onBack)(); }}
          onNext={() => { setPlanoEditorOpen(false); setTimeout(() => advanceStep(), 120); }}
        />
      </Modal>

    </KeyboardAvoidingView>
  )}</BusinessActivityThemeContext.Provider>);
}

// ═══════════════════════════════════════════════════════════════════════════════
// PASO 1 — NOMBRE
// ═══════════════════════════════════════════════════════════════════════════════

function StepNombre({ onFocusField }: { onFocusField?: (input: TextInputInstance) => void }) {
  const {styles:c, color:activityColor, foreground:activityForeground} = useBusinessActivityPresentation(baseConfigStyles);
  const nameInput = useRef<TextInputInstance>(null);
  const { t } = useLanguage();
  const { config, updateConfig } = useBusinessConfig();
  const [name,setName]=useState(config.businessName ?? "");
  const pendingName=useRef<string|null>(null);
  useEffect(()=>{
    const stored=config.businessName ?? "";
    // Queued DEMO commits may acknowledge earlier keystrokes. Never feed them
    // back into the native editor while a newer local value awaits its commit.
    if(pendingName.current===null||stored===pendingName.current){pendingName.current=null;setName(stored);}
  },[config.businessName]);
  return (
    <View>
      <View style={c.sectionCard}>
        <Text style={c.sectionLabel}>{t("biz_visible_name_go")}</Text>
        <TextInput
          ref={nameInput}
          onFocus={() => { if (nameInput.current) onFocusField?.(nameInput.current); }}
          style={c.nameInput}
          autoCorrect={false}
          spellCheck={false}
          value={name}
          onChangeText={v => {pendingName.current=v;setName(v);updateConfig({ businessName: v });}}
          placeholder={t("biz_name_placeholder")}
          placeholderTextColor={DIM}
          returnKeyType="done"
          maxLength={60}
        />
        {name.length > 0 && (
          <Text style={c.charCount}>{name.length}/60</Text>
        )}
      </View>
    </View>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// PASO 2 — UBICACIÓN
// ═══════════════════════════════════════════════════════════════════════════════

function StepUbicacion({ onFocusField }: { onFocusField?: (input: TextInputInstance) => void }) {
  const {styles:c, color:activityColor, foreground:activityForeground} = useBusinessActivityPresentation(baseConfigStyles);
  const addressInput = useRef<TextInputInstance>(null);
  const contactInputs = useRef<Partial<Record<"phone" | "mobile" | "whatsapp", TextInputInstance | null>>>({});
  const { t, lang } = useLanguage();
  const { fontScale } = useWindowDimensions();
  const contactInputWidth = Math.ceil(128 * Math.max(1, fontScale));
  const { saveDeviceCoordinates, beginLocationReturn, consumeLocationReturn, finishLocationReturn } = useOwnerBusinessDemo();
  const { config, updateConfig, demo } = useBusinessConfig();
  const [gpsBusy, setGpsBusy] = useState(false);
  const gpsInFlight = useRef(false);
  const stepMounted = useRef(true);
  useEffect(() => { stepMounted.current = true; return () => { stepMounted.current = false; }; }, []);
  const [fallbackCountry, setFallbackCountry] = useState<BusinessPhoneCountry>(() => {
    const deviceLocale = NativeModules.SettingsManager?.settings?.AppleLocale
      ?? NativeModules.I18nManager?.localeIdentifier ?? Intl.DateTimeFormat().resolvedOptions().locale;
    return resolveBusinessPhoneCountry(config.countryCode, deviceLocale);
  });
  const country = isPhoneCountry(config.countryCode) ? config.countryCode : fallbackCountry;
  const selectedCountry = PHONE_COUNTRIES.find(item => item.code === country)!;
  const [phoneDrafts, setPhoneDrafts] = useState<Record<BusinessPhoneField, string>>(() => ({
    phone: businessPhoneInput(config.phone ?? "", country),
    mobile: businessPhoneInput(config.mobile ?? "", country),
    whatsapp: businessPhoneInput(config.whatsapp ?? "", country),
  }));
  const [phoneTouched, setPhoneTouched] = useState<Partial<Record<BusinessPhoneField, boolean>>>({});
  const editingPhoneFields = useRef(new Set<BusinessPhoneField>());
  useEffect(() => {
    const saved: Record<BusinessPhoneField, string> = {
      phone: businessPhoneInput(config.phone ?? "", country),
      mobile: businessPhoneInput(config.mobile ?? "", country),
      whatsapp: businessPhoneInput(config.whatsapp ?? "", country),
    };
    setPhoneDrafts(previous => {
      let changed = false;
      const next = { ...previous };
      for (const field of ["phone", "mobile", "whatsapp"] as const) {
        if (editingPhoneFields.current.has(field) || next[field] === saved[field]) continue;
        next[field] = saved[field]; changed = true;
      }
      return changed ? next : previous;
    });
  }, [country, config.phone, config.mobile, config.whatsapp]);
  useEffect(() => {
    if (config.countryCode) return;
    let active = true;
    AsyncStorage.getItem(MARKET_STORAGE_KEY).then(market => {
      if (!active || !market || !Object.prototype.hasOwnProperty.call(COUNTRY_CONFIGS, market)) return;
      const regionalCountry = COUNTRY_CONFIGS[market as Market].countryCode;
      if (isPhoneCountry(regionalCountry)) setFallbackCountry(regionalCountry);
    }).catch(() => {});
    return () => { active = false; };
  }, [config.countryCode]);
  const persist = async (patch: Partial<typeof config>) => {
    if (demo) await demo.updateConfig(patch);
    else updateConfig(patch);
  };
  const handleGPS = async () => {
    if (gpsInFlight.current) return;
    gpsInFlight.current = true; setGpsBusy(true);
    let returnToken: number | undefined;
    const addressBeforeLookup = demo?.getSnapshot().config.address ?? config.address;
    try {
      if (demo) returnToken = beginLocationReturn(demo.getSnapshot().ownerUserId);
      const result = await readBusinessDeviceLocation(Location, {
        // Use Expo's native reverse geocoder in DEMO too; no new API or business write.
        allowAddressLookup: true,
        onCoordinates: coordinates => demo
          ? saveDeviceCoordinates(coordinates, demo.getSnapshot().ownerUserId, country, returnToken)
          : persist({ coordinates, countryCode: country }),
      });
      if (!demo && !stepMounted.current) return;
      if (result.status === "address") {
        // The permission prompt may have remounted this step. Save to the captured,
        // owner-guarded DEMO company even then, without overwriting a manual edit.
        const currentAddress = demo?.getSnapshot().config.address ?? config.address;
        if (currentAddress === addressBeforeLookup) await persist({ address: result.address });
      }
      if (!stepMounted.current) return;
      if (result.status === "denied") {
        Alert.alert(lang === "en" ? "Location permission denied" : "Permiso de ubicación denegado",
          lang === "en" ? "You can enter the business address manually." : "Puedes introducir la dirección del negocio manualmente.");
      } else if (result.status === "coordinates") {
        Alert.alert(lang === "en" ? "Coordinates saved" : "Coordenadas guardadas",
          lang === "en" ? "Address lookup is unavailable here. Enter the address manually; the coordinates remain saved."
            : "No se ha encontrado una dirección precisa. Introduce o confirma la dirección manualmente; las coordenadas quedan guardadas.");
      }
    } catch (error) {
      if (!stepMounted.current) return;
      if (offerLocationSettings(error, lang)) return;
      Alert.alert(lang === "en" ? "Location unavailable" : "Ubicación no disponible",
        lang === "en" ? "Could not obtain or save the device location. Enter the address manually."
          : "No se pudo obtener o guardar la ubicación del dispositivo. Introduce la dirección manualmente.");
    } finally {
      if (returnToken !== undefined) {
        if (stepMounted.current) consumeLocationReturn(returnToken);
        finishLocationReturn(returnToken);
      }
      gpsInFlight.current = false;
      if (stepMounted.current) setGpsBusy(false);
    }
  };
  const selectCountry = () => Alert.alert(lang === "en" ? "Country and calling code" : "País y prefijo telefónico", undefined,
    [...PHONE_COUNTRIES.map(item => ({ text: item.flag + " " + item.countryName + " " + item.prefix, onPress: () => {
      setFallbackCountry(item.code);
      updateConfig({ countryCode: item.code,
        phoneE164: validateBusinessPhone(phoneDrafts.phone, item.code, "landline").international,
        mobileE164: validateBusinessPhone(phoneDrafts.mobile, item.code, "mobile").international,
        whatsappE164: validateBusinessPhone(phoneDrafts.whatsapp, item.code).international });
    } })), { text: t("biz_cancel"), style: "cancel" as const }]);
  const contacts: Array<{ field: "phone" | "mobile" | "whatsapp"; normalized: "phoneE164" | "mobileE164" | "whatsappE164"; kind: BusinessPhoneKind; label: string; icon: "phone" | "smartphone" | "message-circle"; color: string }> = [
    { field: "phone", normalized: "phoneE164", kind: "landline", label: t("biz_landline"), icon: "phone", color: activityColor(BLUE) },
    { field: "mobile", normalized: "mobileE164", kind: "mobile", label: lang === "en" ? "Mobile" : "Móvil", icon: "smartphone", color: activityColor(BLUE) },
    { field: "whatsapp", normalized: "whatsappE164", kind: "whatsapp", label: t("biz_whatsapp_business"), icon: "message-circle", color: activityColor(BLUE) },
  ];
  return (
    <View>
      <View style={c.sectionCard}>
        <TextInput ref={addressInput} onFocus={() => { if (addressInput.current) onFocusField?.(addressInput.current); }}
          style={c.nameInput} value={config.address ?? ""} onChangeText={address => updateConfig({ address })}
          placeholder={t("biz_address_placeholder")} placeholderTextColor={DIM} returnKeyType="done" maxLength={120} />
        {config.coordinates && <Text style={{ color: GRAY, fontSize: 12, marginTop: 8 }}>
          {config.coordinates.latitude.toFixed(5)}, {config.coordinates.longitude.toFixed(5)}
        </Text>}
        {config.coordinates && !config.address?.trim() && <Text style={{ color: GRAY, fontSize: 12, marginTop: 8 }}>
          {lang === "en" ? "Enter or confirm the business address manually." : "Introduce o confirma la dirección del negocio manualmente."}
        </Text>}
      </View>
      <TouchableOpacity activeOpacity={0.85} disabled={gpsBusy} onPress={handleGPS} style={[c.gpsBtn, gpsBusy && { opacity: 0.5 }]}>
        <Feather name="navigation" size={15} color={activityColor(GREEN)} /><Text style={c.gpsBtnTxt}>{t("biz_use_current_location")}</Text>
      </TouchableOpacity>
      {contacts.map(contact => {
        const value = phoneDrafts[contact.field] ?? "";
        const checked = validateBusinessPhone(value, country, contact.kind);
        const shortLabel = contact.field === "whatsapp" ? "WhatsApp" : contact.label;
        return (
          <View key={contact.field} style={[c.sectionCard, c.contactCard]}>
            <View testID={`config-contact-${contact.field}`} style={c.contactRow}>
              <View style={c.contactType}>
                <Text style={c.contactLabel}>{shortLabel}</Text>
                <TouchableOpacity accessibilityRole="button"
                  accessibilityLabel={`${lang === "en" ? "Choose phone country and calling code" : "Elegir país y prefijo telefónico"}: ${contact.label}, ${selectedCountry.countryName}, ${selectedCountry.prefix}`}
                  onPress={selectCountry} style={c.contactPrefix}>
                  <Feather name={contact.icon} size={15} color={contact.color} accessible={false} />
                  <Text style={c.contactPrefixText}>{selectedCountry.flag} {selectedCountry.prefix} ▾</Text>
                </TouchableOpacity>
              </View>
              <TextInput ref={input => { contactInputs.current[contact.field] = input; }}
                onFocus={() => {
                  editingPhoneFields.current.add(contact.field);
                  setPhoneTouched(previous => previous[contact.field] ? { ...previous, [contact.field]: false } : previous);
                  const input = contactInputs.current[contact.field]; if (input) onFocusField?.(input);
                }}
                style={[c.nameInput, c.contactInput, { flexBasis: contactInputWidth }]} value={value}
                accessibilityLabel={contact.label} placeholder={lang === "en" ? "Number" : "Número"} placeholderTextColor={DIM}
                keyboardType="phone-pad" textContentType="telephoneNumber" autoComplete="tel" returnKeyType="done" maxLength={64}
                onChangeText={input => {
                  const result = validateBusinessPhone(input, country, contact.kind);
                  setPhoneDrafts(previous => previous[contact.field] === input ? previous : { ...previous, [contact.field]: input });
                  setPhoneTouched(previous => previous[contact.field] ? { ...previous, [contact.field]: false } : previous);
                  updateConfig({ [contact.field]: input, [contact.normalized]: result.international, countryCode: country });
                }}
                onEndEditing={event => {
                  const input = event.nativeEvent.text ?? phoneDrafts[contact.field] ?? "";
                  const result = validateBusinessPhone(input, country, contact.kind);
                  // Keep invalid/partial text intact for correction. Empty optional fields
                  // are valid and explicitly persist both the empty value and empty E.164.
                  const saved = result.valid ? result.national : input;
                  editingPhoneFields.current.delete(contact.field);
                  setPhoneDrafts(previous => previous[contact.field] === saved ? previous : { ...previous, [contact.field]: saved });
                  setPhoneTouched(previous => previous[contact.field] ? previous : { ...previous, [contact.field]: true });
                  updateConfig({ [contact.field]: saved, [contact.normalized]: result.international, countryCode: country });
                }} />
            </View>
            {phoneTouched[contact.field] && !checked.valid && <Text accessibilityRole="alert" style={{ color: RED, fontSize: 12, marginTop: 5 }}>
              {businessPhoneError(value, country, contact.kind, lang)}
            </Text>}
          </View>
        );
      })}
    </View>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// PASO 3 — HORARIOS (day-by-day, copy to other days)
// ═══════════════════════════════════════════════════════════════════════════════

const SCHED_DAYS_SHORT = ["L", "M", "X", "J", "V", "S", "D"];
const SCHED_DAYS_FULL  = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];

function buildDaysShortT(t: (k: any) => string): string[] {
  return [t("biz_day_mon_short"), t("biz_day_tue_short"), t("biz_day_wed_short"), t("biz_day_thu_short"), t("biz_day_fri_short"), t("biz_day_sat_short"), t("biz_day_sun_short")];
}

function buildDefaultSchedules(openFrom: string, openTo: string): Record<number, DaySchedule> {
  const result: Record<number, DaySchedule> = {};
  for (let i = 0; i < 7; i++) {
    result[i] = {
      shift1: { from: openFrom, to: openTo, active: true },
      shift2: { from: "16:00", to: "20:00", active: false },
    };
  }
  return result;
}

function buildDefaultStaffSchedules(cfg: { daySchedules: Record<string, DaySchedule>; openFrom: string; openTo: string }): Record<string, DaySchedule> {
  const result: Record<string, DaySchedule> = {};
  for (let i = 0; i < 7; i++) {
    const raw = (cfg.daySchedules as any)?.[String(i)];
    if (raw && "shift1" in raw) { result[String(i)] = raw as DaySchedule; continue; }
    result[String(i)] = {
      shift1: { from: cfg.openFrom ?? "09:00", to: cfg.openTo ?? "20:00", active: true },
      shift2: { from: "16:00", to: "20:00", active: false },
    };
  }
  return result;
}

function StepHorario({ currentSector, onManageConflicts }: { currentSector: Sector | null; onManageConflicts?: (dateISO: string) => void }) {
  const {styles:c, color:activityColor, foreground:activityForeground} = useBusinessActivityPresentation(baseConfigStyles);
  const { t, lang } = useLanguage();
  const SCHED_DAYS_FULL_T  = [t("biz_day_mon_full"), t("biz_day_tue_full"), t("biz_day_wed_full"), t("biz_day_thu_full"), t("biz_day_fri_full"), t("biz_day_sat_full"), t("biz_day_sun_full")];
  const SCHED_DAYS_SHORT_T = buildDaysShortT(t);
  const { config, updateConfig, demo, calendarWorkHours } = useBusinessConfig();
  const color = currentSector?.color ?? activityColor(PURPLE);
  const [selectedDay, setSelectedDay] = useState(0);
  const [exceptionsOpen, setExceptionsOpen] = useState(false);
  const [discountsOpen, setDiscountsOpen] = useState(false);
  const [timezone, setTimezone] = useState(config.timezone ?? "");
  const [timezoneError, setTimezoneError] = useState("");
  const [timezonePickerOpen, setTimezonePickerOpen] = useState(false);
  const [timezoneSaving, setTimezoneSaving] = useState(false);
  const [timezoneLoading, setTimezoneLoading] = useState(false);
  const [timezoneAttempt, setTimezoneAttempt] = useState(0);
  const timezoneBusy = useRef(false), timezoneMounted = useRef(true);
  const timezoneEditVersion = useRef(0);
  const timezoneScope = `${demo?.ownerUserId ?? ""}|${config.businessId ?? "draft"}|${config.coordinates?.latitude ?? ""}|${config.coordinates?.longitude ?? ""}|${config.address ?? ""}`;
  const timezoneContext = useRef({ scope: timezoneScope, saved: config.timezone });
  timezoneContext.current = { scope: timezoneScope, saved: config.timezone };
  const [timezoneDetection, setTimezoneDetection] = useState<{ scope: string; result: BusinessTimezoneDetection }>();
  const detected = timezoneDetection?.scope === timezoneScope ? timezoneDetection.result : undefined;
  const locationTimezone = detected?.status === "resolved" ? detected.timezone : undefined;
  const provisionalTimezone = deviceTimezone();
  // Display and checked state share this value; a visual fallback never writes configuration.
  const displayedTimezone = businessTimezone(timezone) ?? locationTimezone ?? provisionalTimezone;
  const timezoneName = (zone: string) => zone === "Europe/Madrid" ? (lang === "en" ? "Mainland Spain" : "España peninsular")
    : zone === "Atlantic/Canary" ? (lang === "en" ? "Canary Islands" : "Islas Canarias")
    : zone === "UTC" ? (lang === "en" ? "Universal time" : "Tiempo universal")
    : zone.split("/").slice(1).join(" · ").replace(/_/g, " ") || zone;
  const autoTimezoneAttempt = useRef("");
  useEffect(() => { timezoneMounted.current = true; return () => { timezoneMounted.current = false; }; }, []);
  const timezoneOptions = [...new Set(["Europe/Madrid", "Atlantic/Canary", timezone, locationTimezone, provisionalTimezone]
    .map(zone => businessTimezone(zone)).filter((zone): zone is string => !!zone))]
    .map(value => ({ value, label: timezoneName(value) }));
  const selectTimezone = async (wanted: string, automatic = false) => {
    if (timezoneBusy.current || timezoneContext.current.scope !== timezoneScope) return;
    if (automatic && (timezoneContext.current.saved?.trim() || demo?.getSnapshot().config.timezone?.trim())) return;
    timezoneEditVersion.current++;
    const source = config.businessId, target = demo;
    timezoneBusy.current = true; setTimezoneSaving(true); setTimezoneError("");
    try {
      let saved: string;
      if (target) {
        // An owner's preview business is deliberately local: never submit its
        // source ID to the production synchronization RPC.
        if (target.businessId !== source) throw new Error("La empresa seleccionada ha cambiado.");
        await target.updateConfig({ timezone: wanted });
        saved = wanted;
      } else if (!source) {
        // New, unlinked draft: persist the choice; registration happens later.
        updateConfig({ timezone: wanted });
        saved = wanted;
      } else {
        const who = await captureAuthIdentity();
        if (!who) throw new Error(lang === "en" ? "Sign in to save your business." : "Inicia sesión para guardar la empresa.");
        saved = await setCalendarBusinessTimezone(source, wanted, who.userId);
        if (!await isAuthIdentityCurrent(who)) throw new Error(lang === "en" ? "The account changed." : "La cuenta ha cambiado.");
        updateConfig({ timezone: saved }, source);
      }
      if (timezoneMounted.current && timezoneContext.current.scope === timezoneScope) { setTimezone(saved); setTimezonePickerOpen(false); }
    } catch (error) {
      const message = error instanceof Error ? error.message : "No se pudo guardar la zona horaria.";
      if (timezoneContext.current.scope === timezoneScope) {
        if (timezoneMounted.current) setTimezoneError(message);
        else if (!automatic) Alert.alert(lang === "en" ? "Time zone" : "Zona horaria", message);
      }
    } finally { timezoneBusy.current = false; if (timezoneMounted.current) setTimezoneSaving(false); }
  };
  useEffect(() => { setTimezone(config.timezone ?? ""); }, [config.timezone]);
  useEffect(() => {
    let active = true;
    setTimezoneDetection(undefined);
    void detectBusinessTimezone(Location, { coordinates: config.coordinates, address: config.address }).then(result => {
      if (active && timezoneContext.current.scope === timezoneScope) setTimezoneDetection({ scope: timezoneScope, result });
    });
    return () => { active = false; };
  }, [timezoneScope, timezoneAttempt]);
  useEffect(() => {
    // Registered companies recover their authoritative saved zone below. Never overwrite it on opening.
    // Older local appointments also require explicit confirmation, not a new interpretation of their times.
    if (!locationTimezone || config.timezone?.trim() || config.businessId && !demo
      || demo && (demo.getSnapshot().bookings.length || demo.getSnapshot().reservations.length)) return;
    const attempt = timezoneScope + "|" + locationTimezone + "|" + timezoneAttempt;
    if (autoTimezoneAttempt.current === attempt) return;
    autoTimezoneAttempt.current = attempt;
    const editVersion = timezoneEditVersion.current;
    let active = true;
    void (async () => {
      const who = await captureAuthIdentity();
      if (!who || !await isAuthIdentityCurrent(who) || !active || timezoneContext.current.scope !== timezoneScope
        || timezoneEditVersion.current !== editVersion || timezoneContext.current.saved?.trim()
        || demo && who.userId !== demo.ownerUserId) return;
      await selectTimezone(locationTimezone, true);
    })().catch(error => { if (active) setTimezoneError(error instanceof Error ? error.message : "No se pudo guardar la zona horaria."); });
    return () => { active = false; };
  }, [locationTimezone, timezoneScope, config.timezone, timezoneAttempt]);
  useEffect(() => {
    let active = true;
    const source = config.businessId, target = demo;
    const editVersion = timezoneEditVersion.current;
    // Preview records have no server link; querying the RPC here caused HTTP 501.
    if (!source || target || config.timezone) { setTimezoneLoading(false); return; }
    setTimezoneLoading(true); setTimezoneError("");
    void (async () => {
      try {
        const who = await captureAuthIdentity(); if (!who) return;
        const saved = await resolveCalendarExceptionBusiness(source, who.userId);
        if (!active || timezoneBusy.current || timezoneEditVersion.current !== editVersion || saved.sourceId !== source || !await isAuthIdentityCurrent(who)) return;
        const restored = validateBusinessTimezone(saved.timezone);
        updateConfig({ timezone: restored }, source);
        if (active) setTimezone(restored);
      } catch (error) {
        if (active && !(error && typeof error === "object" && "code" in error && error.code === "BOOKING_CALENDAR_BUSINESS_NOT_LINKED"))
          setTimezoneError(error instanceof Error ? error.message : "No se pudo recuperar la zona horaria guardada.");
      } finally { if (active) setTimezoneLoading(false); }
    })();
    return () => { active = false; };
  }, [config.businessId, config.timezone, demo, timezoneAttempt]);

  const [daySchedules, setDaySchedules] = useState<Record<number, DaySchedule>>(() => {
    const stored  = config.daySchedules ?? {};
    const defaults = buildDefaultSchedules(config.openFrom, config.openTo);
    const result: Record<number, DaySchedule> = {};
    for (let i = 0; i < 7; i++) {
      const raw = (stored as Record<string, any>)[String(i)];
      if (!raw) { result[i] = defaults[i]; continue; }
      if ("shift1" in raw) { result[i] = raw as DaySchedule; continue; }
      result[i] = {
        shift1: { from: raw.from ?? config.openFrom, to: raw.to ?? config.openTo, active: true },
        shift2: { from: "16:00", to: "20:00", active: false },
      };
    }
    return result;
  });

  const isActive = (day: number) => config.activeDays.includes(day);

  const saveDaySchedules = (ds: Record<number, DaySchedule>, activeDays: number[]) => {
    const rec: Record<string, DaySchedule> = {};
    let minFrom = "23:59";
    let maxTo   = "00:00";
    for (const day of activeDays) {
      const s = ds[day];
      if (!s) continue;
      if (s.shift1.active) {
        if (s.shift1.from < minFrom) minFrom = s.shift1.from;
        if (s.shift1.to   > maxTo)   maxTo   = s.shift1.to;
      }
      if (s.shift2.active) {
        if (s.shift2.from < minFrom) minFrom = s.shift2.from;
        if (s.shift2.to   > maxTo)   maxTo   = s.shift2.to;
      }
    }
    if (minFrom === "23:59") minFrom = "09:00";
    if (maxTo   === "00:00") maxTo   = "20:00";
    for (let i = 0; i < 7; i++) rec[String(i)] = ds[i];
    updateConfig({ daySchedules: rec, openFrom: minFrom, openTo: maxTo });
  };

  const toggleDay = (day: number) => {
    Haptics.selectionAsync().catch(() => {});
    const next = isActive(day)
      ? config.activeDays.filter(d => d !== day)
      : [...config.activeDays, day];
    updateConfig({ activeDays: next });
    saveDaySchedules(daySchedules, next);
  };

  const patchShift = (day: number, shift: "shift1" | "shift2", patch: Partial<DayShift>) => {
    const s = daySchedules[day];
    const upd = { ...daySchedules, [day]: { ...s, [shift]: { ...s[shift], ...patch } } };
    setDaySchedules(upd);
    saveDaySchedules(upd, config.activeDays);
  };

  const copyTo = (days: number[]) => {
    const src = daySchedules[selectedDay];
    if (!src) return;
    const upd = { ...daySchedules };
    for (const d of days) { if (d !== selectedDay) upd[d] = { ...src }; }
    setDaySchedules(upd);
    const newActive = [...new Set([...config.activeDays, ...days])];
    updateConfig({ activeDays: newActive });
    saveDaySchedules(upd, newActive);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  };

  const handleCopy = () => {
    if (!isActive(selectedDay)) return;
    const src = daySchedules[selectedDay];
    const t1s = `${src.shift1.from}–${src.shift1.to}`;
    const t2s = src.shift2.active ? ` · ${src.shift2.from}–${src.shift2.to}` : "";
    Alert.alert(
      t("biz_copy_schedule"),
      `${t("biz_copy_prefix")} ${SCHED_DAYS_FULL_T[selectedDay]} (${t1s}${t2s}) ${t("biz_copy_to_suffix")}`,
      [
        { text: t("biz_weekdays_mon_fri"), onPress: () => copyTo([0, 1, 2, 3, 4]) },
        { text: t("biz_all_days"),         onPress: () => copyTo([0, 1, 2, 3, 4, 5, 6]) },
        { text: t("biz_cancel"), style: "cancel" },
      ]
    );
  };

  const sel       = daySchedules[selectedDay];
  const selActive = isActive(selectedDay);

  return (
    <View>
      <View style={c.sectionCard}>
        <Text accessibilityRole="header" style={{ fontSize: 16, fontWeight: "700", color: TEXT, marginBottom: 12 }}>{lang === "en" ? "REGULAR WEEKLY HOURS" : "HORARIO HABITUAL"}</Text>
        <View testID="business-timezone-row" style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 4 }}>
          <Text testID="business-timezone-summary" numberOfLines={1} ellipsizeMode="tail"
            accessibilityLabel={displayedTimezone ? timezoneName(displayedTimezone) : (lang === "en" ? "Not set" : "Sin definir")}
            style={{ flex: 1, minWidth: 0, color: TEXT, fontSize: 14, fontWeight: "600" }}>
            {displayedTimezone ? timezoneName(displayedTimezone) : (lang === "en" ? "Not set" : "Sin definir")}
          </Text>
        <TouchableOpacity testID="business-timezone-selector" accessibilityRole="button" accessibilityLabel={lang === "en" ? "Business time zone" : "Zona horaria del negocio"}
          accessibilityState={{ expanded: timezonePickerOpen, disabled: timezoneSaving }} disabled={timezoneSaving} activeOpacity={0.75}
          onPress={() => setTimezonePickerOpen(open => !open)} style={{ flexShrink: 0, minHeight: 44, padding: 8, flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text style={{ fontSize: 13, color: TEXT, fontWeight: "600" }}>{timezoneSaving ? (lang === "en" ? "Saving…" : "Guardando…") : (lang === "en" ? "Adjust" : "Ajustar")}</Text>
          <Feather name={timezonePickerOpen ? "chevron-up" : "chevron-down"} size={18} color={TEXT} />
        </TouchableOpacity>
        </View>
        {locationTimezone && locationTimezone !== businessTimezone(timezone) && (timezone || timezonePickerOpen) && <Text testID="business-timezone-detected" style={{ color: TEXT, fontSize: 12, marginBottom: 8 }}>
          {timezone ? `${lang === "en" ? "Location indicates" : "La ubicación indica"} ${timezoneName(locationTimezone)}.`
            : (lang === "en" ? "Confirm the zone in Adjust." : "Confirma la zona en Ajustar.")}
        </Text>}
        {!timezone && detected && detected.status !== "resolved" && detected.status !== "missing" && <Text style={{ color: TEXT, fontSize: 12, marginBottom: 8 }}>
          {detected.status === "ambiguous" ? (lang === "en" ? "Ambiguous location. Adjust the zone." : "Ubicación ambigua. Ajusta la zona.")
            : (lang === "en" ? "Could not detect the zone. Use Adjust." : "No se pudo detectar la zona. Usa Ajustar.")}
        </Text>}
        {timezonePickerOpen && <View testID="business-timezone-options" accessibilityRole="radiogroup" style={{ marginBottom: 12, gap: 8 }}>
          {timezoneOptions.map(option => <TouchableOpacity key={option.value} testID={`business-timezone-option-${option.value}`} accessibilityRole="radio"
            accessibilityState={{ checked: displayedTimezone === option.value, disabled: timezoneSaving }} disabled={timezoneSaving} onPress={() => { void selectTimezone(option.value); }} activeOpacity={0.75}
            style={{ minHeight: 48, padding: 12, flexDirection: "row", alignItems: "center", gap: 10, borderWidth: displayedTimezone === option.value ? 2 : 1, borderColor: displayedTimezone === option.value ? color : BORDER, borderRadius: 12, backgroundColor: CARD }}>
            <Feather name={displayedTimezone === option.value ? "check-circle" : "circle"} size={18} color={displayedTimezone === option.value ? color : TEXT} />
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text style={{ color: TEXT, fontSize: 14, fontWeight: displayedTimezone === option.value ? "700" : "500" }}>{option.label}</Text>
              <Text style={{ color: TEXT, fontSize: 12 }}>{option.value}</Text>
            </View>
          </TouchableOpacity>)}
        </View>}
        {timezoneLoading && <Text accessibilityRole="progressbar" style={{ color: TEXT }}>{lang === "en" ? "Loading saved time zone…" : "Consultando la zona horaria guardada…"}</Text>}
        {!!timezoneError && <><Text accessibilityRole="alert" style={{ color: RED, marginBottom: 10 }}>{timezoneError}</Text>
          <TouchableOpacity testID="business-timezone-retry" accessibilityRole="button" onPress={() => setTimezoneAttempt(value => value + 1)} style={{ minHeight: 48, padding: 12 }}>
            <Text style={{ color: activityColor(BLUE) }}>{lang === "en" ? "Retry" : "Reintentar"}</Text>
          </TouchableOpacity></>}
        {/* Day pills */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }}>
          <View style={{ flexDirection: "row", gap: 6 }}>
            {SCHED_DAYS_SHORT.map((d, idx) => {
              const active = isActive(idx);
              const isSel  = selectedDay === idx;
              return (
                <TouchableOpacity
                  key={d}
                  activeOpacity={0.75}
                  onPress={() => { Haptics.selectionAsync().catch(() => {}); setSelectedDay(idx); }}
                  style={[c.dayPill2, isSel && { backgroundColor: color, borderColor: color }]}
                >
                  <Text style={[c.dayPillTxt2, isSel && { color: activityForeground, fontWeight: "700" }]}>{d}</Text>
                  <View style={[c.dayDot, active ? c.dayDotOn : c.dayDotOff]} />
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>

        {/* Selected day title */}
        <Text style={{ fontSize: 18, fontWeight: "700", color: TEXT, marginBottom: 14 }}>
          {SCHED_DAYS_FULL_T[selectedDay]}
        </Text>

        {/* Open / closed toggle */}
        <View style={{ flexDirection: "row", alignItems: "center", paddingVertical: 12, borderTopWidth: 1, borderTopColor: BORDER, gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 15, fontWeight: "600", color: TEXT }}>
              {selActive ? t("biz_open") : t("biz_closed")}
            </Text>
            <Text style={{ fontSize: 12, color: DIM, marginTop: 2 }}>
              {selActive ? t("biz_day_accepts_bookings") : t("biz_day_no_bookings")}
            </Text>
          </View>
          <Switch
            value={selActive}
            onValueChange={() => toggleDay(selectedDay)}
            trackColor={{ false: "#E5E7EB", true: color }}
            thumbColor={Platform.OS === "android" ? (selActive ? "#fff" : "#f4f3f4") : undefined}
            ios_backgroundColor="#E5E7EB"
          />
        </View>

        {/* Shift pickers */}
        {selActive && sel && (
          <>
            {/* Turno 1 */}
            <View style={{ marginTop: 4 }}>
              <Text style={c.shiftLabel}>{t("biz_shift_1")}</Text>
              <View style={[c.timeRow, { paddingTop: 6 }]}>
                <View style={{ flex: 1 }}>
                  <GoTimeField
                    label={t("biz_opening")}
                    value={sel.shift1.from}
                    onConfirm={v => patchShift(selectedDay, "shift1", { from: v })}
                    minuteStep={1}
                    accentColor={color}
                  />
                </View>
                <View style={{ alignItems: "center", paddingTop: 20 }}>
                  <Feather name="arrow-right" size={18} color={DIM} />
                </View>
                <View style={{ flex: 1 }}>
                  <GoTimeField
                    label={t("biz_closing")}
                    value={sel.shift1.to}
                    onConfirm={v => patchShift(selectedDay, "shift1", { to: v })}
                    minuteStep={1}
                    accentColor={color}
                  />
                </View>
              </View>
            </View>

            {/* Turno 2 */}
            {sel.shift2.active ? (
              <View style={{ marginTop: 12 }}>
                <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 6 }}>
                  <Text style={[c.shiftLabel, { flex: 1 }]}>{t("biz_shift_2")}</Text>
                  <TouchableOpacity
                    onPress={() => patchShift(selectedDay, "shift2", { active: false })}
                    hitSlop={8}
                    activeOpacity={0.7}
                  >
                    <Text style={{ fontSize: 12, color: RED, fontWeight: "600" }}>{t("biz_remove")}</Text>
                  </TouchableOpacity>
                </View>
                <View style={c.timeRow}>
                  <View style={{ flex: 1 }}>
                    <GoTimeField
                      label={t("biz_opening")}
                      value={sel.shift2.from}
                      onConfirm={v => patchShift(selectedDay, "shift2", { from: v })}
                      minuteStep={1}
                      accentColor={color}
                    />
                  </View>
                  <View style={{ alignItems: "center", paddingTop: 20 }}>
                    <Feather name="arrow-right" size={18} color={DIM} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <GoTimeField
                      label={t("biz_closing")}
                      value={sel.shift2.to}
                      onConfirm={v => patchShift(selectedDay, "shift2", { to: v })}
                      minuteStep={1}
                      accentColor={color}
                    />
                  </View>
                </View>
              </View>
            ) : (
              <TouchableOpacity
                onPress={() => patchShift(selectedDay, "shift2", { active: true })}
                activeOpacity={0.75}
                style={c.addShiftBtn}
              >
                <Feather name="plus-circle" size={14} color={color} />
                <Text style={[c.addShiftTxt, { color }]}>{t("biz_add_second_shift")}</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity onPress={handleCopy} activeOpacity={0.75} style={c.copyBtn}>
              <Feather name="copy" size={14} color={color} />
              <Text style={[c.copyBtnTxt, { color }]}>{t("biz_copy_schedule_to_others")}</Text>
            </TouchableOpacity>
          </>
        )}

        {/* Weekly summary */}
        <View style={{ marginTop: 18, paddingTop: 14, borderTopWidth: 1, borderTopColor: BORDER, gap: 8 }}>
          {SCHED_DAYS_SHORT.map((d, idx) => {
            const open  = isActive(idx);
            const times = daySchedules[idx];
            let summary = t("biz_closed");
            if (open && times) {
              const parts: string[] = [];
              if (times.shift1.active) parts.push(`${times.shift1.from}–${times.shift1.to}`);
              if (times.shift2.active) parts.push(`${times.shift2.from}–${times.shift2.to}`);
              summary = parts.join(" · ") || t("biz_open");
            }
            return (
              <View key={d} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={{ fontSize: 13, fontWeight: "600", color: open ? TEXT : DIM, width: 30 }}>{d}</Text>
                <Text style={{ fontSize: 13, color: open ? GRAY : "#FCA5A5" }}>{summary}</Text>
              </View>
            );
          })}
        </View>
        {calendarWorkHours && <BusinessWorkHoursSwitch preference={calendarWorkHours} lang={lang} color={TEXT} />}
        <TouchableOpacity
          testID="calendar-exceptions-access"
          accessibilityRole="button"
          accessibilityLabel={lang === "en" ? "Calendar exceptions" : "Excepciones del calendario"}
          accessibilityState={{ expanded: exceptionsOpen }}
          activeOpacity={0.75}
          onPress={() => { Haptics.selectionAsync().catch(() => {}); setExceptionsOpen(open => !open); }}
          style={[c.copyBtn, { minHeight: 48, borderWidth: 1, borderColor: color }]}
        >
          <Feather name="calendar" size={18} color={color} />
          <Text style={[c.copyBtnTxt, { color: TEXT, fontSize: 14, flex: 1, textAlign: "left" }]}>{lang === "en" ? "Calendar exceptions" : "Excepciones del calendario"}</Text>
          <Feather name={exceptionsOpen ? "chevron-up" : "chevron-down"} size={18} color={color} />
        </TouchableOpacity>
      </View>
      {config.subId === "peluqueria" && !demo && !!config.businessId && <>
        <TouchableOpacity testID="booking-discounts-access" accessibilityRole="button"
          accessibilityState={{ expanded: discountsOpen }} onPress={() => setDiscountsOpen(open => !open)}
          style={[c.copyBtn, { minHeight: 48, borderWidth: 1, borderColor: color }]}>
          <Feather name="percent" size={18} color={color} />
          <Text style={[c.copyBtnTxt, { color: TEXT, flex: 1 }]}>
            {lang === "en" ? "Discounts by date and time" : "Descuentos por fecha y horario"}
          </Text>
          <Feather name={discountsOpen ? "chevron-up" : "chevron-down"} size={18} color={color} />
        </TouchableOpacity>
        {discountsOpen && <BookingDiscountSection key={config.businessId} sourceId={config.businessId} color={color} />}
      </>}
      {exceptionsOpen && <CalendarExceptionsSection key={config.businessId ?? "unlinked"} businessId={config.businessId} timezone={config.timezone} color={color} onManageConflicts={onManageConflicts} onBusinessResolved={value => {
        // Recover only a missing zone from this exact owner-authorized registered business.
        // Never replace an existing setting or an unfinished edit of the weekly form.
        if (value.sourceId === config.businessId && !config.timezone && !timezone.trim()) {
          setTimezone(value.timezone); updateConfig({ timezone: value.timezone });
        }
      }} />}
    </View>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// PASO 4 — ESPACIOS / PROFESIONALES (helpers)
// ═══════════════════════════════════════════════════════════════════════════════

function ProfessionalScheduleSection({
  staffName,
  staffId,
  businessId,
  color,
}: {
  staffName: string;
  staffId?: string;
  businessId: string;
  color: string;
}) {
  const {styles:c, color:activityColor, foreground:activityForeground} = useBusinessActivityPresentation(baseConfigStyles);
  const { t, lang } = useLanguage();
  const SCHED_DAYS_FULL_T  = [t("biz_day_mon_full"), t("biz_day_tue_full"), t("biz_day_wed_full"), t("biz_day_thu_full"), t("biz_day_fri_full"), t("biz_day_sat_full"), t("biz_day_sun_full")];
  const SCHED_DAYS_SHORT_T = buildDaysShortT(t);
  const { config, updateConfig } = useBusinessConfig();
  const [expanded,    setExpanded]    = useState(false);
  const [selectedDay, setSelectedDay] = useState(0);

  const stableId = staffId ?? `${businessId}_staff_${staffName.toLowerCase().replace(/\s+/g, "_").replace(/[^a-z0-9_]/g, "")}`;

  const schedCfg: StaffScheduleConfig = (config.staffSchedules ?? {})[stableId] ?? {
    useCompanySchedule: true,
    daySchedules: {},
  };

  const isCompany = schedCfg.useCompanySchedule;

  // ── Estado local para los turnos — mismo patrón que StepHorario ──────────────
  // Leer el switch directamente del contexto causaba lag visible porque React
  // batching retrasaba el re-render. Estado local hace la UI inmediatamente reactiva.
  const [localDs, setLocalDs] = useState<Record<string, DaySchedule>>(() => {
    // Inicializar con datos guardados del profesional si existen
    const savedCfg = (config.staffSchedules ?? {})[stableId];
    if (savedCfg && !savedCfg.useCompanySchedule && Object.keys(savedCfg.daySchedules ?? {}).length > 0) {
      const result: Record<string, DaySchedule> = {};
      for (let i = 0; i < 7; i++) {
        const saved = (savedCfg.daySchedules as any)?.[String(i)];
        if (saved && "shift1" in saved) { result[String(i)] = saved; continue; }
        const company = (config.daySchedules as any)?.[String(i)];
        result[String(i)] = (company && "shift1" in company) ? company : {
          shift1: { from: config.openFrom ?? "09:00", to: config.openTo ?? "20:00", active: true },
          shift2: { from: "16:00", to: "20:00", active: false },
        };
      }
      return result;
    }
    return buildDefaultStaffSchedules(config as any);
  });

  const getDs = (day: number): DaySchedule =>
    localDs[String(day)] ?? {
      shift1: { from: config.openFrom ?? "09:00", to: config.openTo ?? "20:00", active: true },
      shift2: { from: "16:00", to: "20:00", active: false },
    };

  const saveDs = (ds: Record<string, DaySchedule>) => {
    const next: StaffScheduleConfig = { ...schedCfg, useCompanySchedule: false, daySchedules: ds };
    updateConfig({ staffSchedules: { ...(config.staffSchedules ?? {}), [stableId]: next } });
  };

  const setMode = (useCompany: boolean) => {
    Haptics.selectionAsync().catch(() => {});
    if (!useCompany) {
      const built = buildDefaultStaffSchedules(config as any);
      setLocalDs(built);
      const next: StaffScheduleConfig = { ...schedCfg, useCompanySchedule: false, daySchedules: built };
      updateConfig({ staffSchedules: { ...(config.staffSchedules ?? {}), [stableId]: next } });
    } else {
      const next: StaffScheduleConfig = { ...schedCfg, useCompanySchedule: true, daySchedules: {} };
      updateConfig({ staffSchedules: { ...(config.staffSchedules ?? {}), [stableId]: next } });
    }
  };

  const isDayActive = (day: number) => {
    const ds = getDs(day);
    return ds.shift1.active || ds.shift2.active;
  };

  const toggleDayActive = (day: number) => {
    Haptics.selectionAsync().catch(() => {});
    const ds     = getDs(day);
    const active = ds.shift1.active || ds.shift2.active;
    const nextDs: DaySchedule = active
      ? { shift1: { ...ds.shift1, active: false }, shift2: { ...ds.shift2, active: false } }
      : { shift1: { ...ds.shift1, active: true  }, shift2: ds.shift2 };
    const next = { ...localDs, [String(day)]: nextDs };
    setLocalDs(next);
    saveDs(next);
  };

  const patchDayShift = (day: number, shift: "shift1" | "shift2", patch: Partial<DayShift>) => {
    const ds = getDs(day);
    const nextDs: DaySchedule = { ...ds, [shift]: { ...ds[shift], ...patch } };
    const next = { ...localDs, [String(day)]: nextDs };
    setLocalDs(next);
    saveDs(next);
  };

  const copyToStaffDays = (days: number[]) => {
    const src = getDs(selectedDay);
    const next = { ...localDs };
    for (const d of days) { if (d !== selectedDay) next[String(d)] = { ...src }; }
    setLocalDs(next);
    saveDs(next);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  };

  const handleCopyStaff = () => {
    if (!isDayActive(selectedDay)) return;
    const src = getDs(selectedDay);
    const t1 = `${src.shift1.from}–${src.shift1.to}`;
    const t2 = src.shift2.active ? ` · ${src.shift2.from}–${src.shift2.to}` : "";
    Alert.alert(
      t("biz_copy_schedule"),
      `${t("biz_copy_prefix")} ${SCHED_DAYS_FULL_T[selectedDay]} (${t1}${t2}) ${t("biz_copy_to_suffix")}`,
      [
        { text: t("biz_weekdays_mon_fri"), onPress: () => copyToStaffDays([0, 1, 2, 3, 4]) },
        { text: t("biz_all_days"),         onPress: () => copyToStaffDays([0, 1, 2, 3, 4, 5, 6]) },
        { text: t("biz_cancel"), style: "cancel" },
      ]
    );
  };

  const sel = getDs(selectedDay);

  return (
    <View style={{ gap: 8 }}>
    <View testID="professional-schedule-section" style={[c.proSchedWrapper, { borderColor: color + "25" }]}>
      <TouchableOpacity
        testID="professional-schedule-toggle"
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded(e => !e)}
        activeOpacity={0.8}
        style={c.proSchedHeader}
      >
        <Feather name="clock" size={12} color={color} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[c.proSchedHeaderTxt, { color: TEXT, flex: 0 }]}>{lang === "en" ? "PROFESSIONAL SCHEDULE" : "HORARIO DEL PROFESIONAL"}</Text>
          <Text style={{ color: "#374151", fontSize: 12 }}>{isCompany ? t("biz_company_schedule") : t("biz_custom_schedule")}</Text>
        </View>
        <Feather name={expanded ? "chevron-up" : "chevron-down"} size={12} color={color} />
      </TouchableOpacity>

      {expanded && (
        <View style={{ paddingHorizontal: 4, paddingBottom: 12, gap: 8 }}>
          {/* Mode toggle */}
          <View style={{ flexDirection: "row", gap: 6, marginTop: 4 }}>
            {([t("biz_company_schedule"), t("biz_custom_schedule")] as const).map((label, idx) => {
              const sel2 = idx === 0 ? isCompany : !isCompany;
              return (
                <TouchableOpacity
                  key={label}
                  onPress={() => setMode(idx === 0)}
                  activeOpacity={0.8}
                  style={[c.proSchedModeChip, sel2 && { borderColor: color, backgroundColor: color + "12" }]}
                >
                  <Text style={[c.proSchedModeChipTxt, sel2 && { color, fontWeight: "700" }]}>{label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {!isCompany && (
            <>
              {/* Day pills */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={{ flexDirection: "row", gap: 5 }}>
                  {SCHED_DAYS_SHORT.map((d, idx) => {
                    const active = isDayActive(idx);
                    const isSel  = selectedDay === idx;
                    return (
                      <TouchableOpacity
                        key={d}
                        activeOpacity={0.75}
                        onPress={() => setSelectedDay(idx)}
                        style={[
                          c.proSchedDayPill,
                          isSel && { backgroundColor: color, borderColor: color },
                          !active && !isSel && { opacity: 0.35 },
                        ]}
                      >
                        <Text style={[c.proSchedDayTxt, isSel && { color: "#fff", fontWeight: "700" }]}>{d}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </ScrollView>

              {/* Day active toggle */}
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <Text style={{ flex: 1, fontSize: 12, fontWeight: "600", color: TEXT }}>
                  {SCHED_DAYS_FULL_T[selectedDay]}: {isDayActive(selectedDay) ? t("biz_active") : t("biz_free")}
                </Text>
                <Switch
                  value={isDayActive(selectedDay)}
                  onValueChange={() => toggleDayActive(selectedDay)}
                  trackColor={{ false: "#E5E7EB", true: color }}
                  thumbColor={Platform.OS === "android" ? "#fff" : undefined}
                  ios_backgroundColor="#E5E7EB"
                  style={{ transform: [{ scale: 0.8 }] }}
                />
              </View>

              {/* Shift pickers */}
              {isDayActive(selectedDay) && (
                <>
                  <View style={[c.timeRow, { paddingTop: 0 }]}>
                    <View style={{ flex: 1 }}>
                      <GoTimeField label={t("biz_shift_1_start")} value={sel.shift1.from}
                        onConfirm={v => patchDayShift(selectedDay, "shift1", { from: v })} minuteStep={1} accentColor={color} />
                    </View>
                    <View style={{ alignItems: "center", paddingTop: 20 }}>
                      <Feather name="arrow-right" size={14} color={DIM} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <GoTimeField label={t("biz_shift_1_end")} value={sel.shift1.to}
                        onConfirm={v => patchDayShift(selectedDay, "shift1", { to: v })} minuteStep={1} accentColor={color} />
                    </View>
                  </View>

                  {sel.shift2.active ? (
                    <View>
                      <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 4 }}>
                        <Text style={[c.shiftLabel, { flex: 1, fontSize: 11 }]}>{t("biz_shift_2")}</Text>
                        <TouchableOpacity onPress={() => patchDayShift(selectedDay, "shift2", { active: false })} hitSlop={8}>
                          <Text style={{ fontSize: 11, color: RED, fontWeight: "600" }}>{t("biz_remove")}</Text>
                        </TouchableOpacity>
                      </View>
                      <View style={c.timeRow}>
                        <View style={{ flex: 1 }}>
                          <GoTimeField label={t("biz_shift_2_start")} value={sel.shift2.from}
                            onConfirm={v => patchDayShift(selectedDay, "shift2", { from: v })} minuteStep={1} accentColor={color} />
                        </View>
                        <View style={{ alignItems: "center", paddingTop: 20 }}>
                          <Feather name="arrow-right" size={14} color={DIM} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <GoTimeField label={t("biz_shift_2_end")} value={sel.shift2.to}
                            onConfirm={v => patchDayShift(selectedDay, "shift2", { to: v })} minuteStep={1} accentColor={color} />
                        </View>
                      </View>
                    </View>
                  ) : (
                    <TouchableOpacity
                      onPress={() => patchDayShift(selectedDay, "shift2", { active: true })}
                      activeOpacity={0.75}
                      style={c.addShiftBtn}
                    >
                      <Feather name="plus-circle" size={11} color={color} />
                      <Text style={[c.addShiftTxt, { color, fontSize: 11 }]}>{t("biz_add_2nd_shift")}</Text>
                    </TouchableOpacity>
                  )}

                  {/* Copiar horario a otros días */}
                  <TouchableOpacity
                    onPress={handleCopyStaff}
                    activeOpacity={0.75}
                    style={c.copyBtn}
                  >
                    <Feather name="copy" size={14} color={color} />
                    <Text style={[c.copyBtnTxt, { color }]}>{t("biz_copy_schedule_to_others")}</Text>
                  </TouchableOpacity>
                </>
              )}
            </>
          )}
        </View>
      )}
    </View>
    <ProfessionalGapPolicy key={stableId} color={color} value={schedCfg.gapPolicy} onChange={gapPolicy=>updateConfig({staffSchedules:{...(config.staffSchedules??{}),[stableId]:{...schedCfg,gapPolicy}}})}/>
    </View>
  );
}

function StepEspacios({ currentSector, saveRef, onRevealProfessional, onRevealField }: {
  currentSector: Sector | null; saveRef?: StepSaveRef; onRevealProfessional?: (input: TextInputInstance) => void; onRevealField?: (input: TextInputInstance) => void;
}) {
  const {styles:c, color:activityColor, foreground:activityForeground} = useBusinessActivityPresentation(baseConfigStyles);
  const { t, lang } = useLanguage();
  const { config, updateConfig, demo, waitForConfigSave } = useBusinessConfig();
  const [addingNew,    setAddingNew]    = useState(false);
  const [newLabel,     setNewLabel]     = useState("");
  const [newEmoji,     setNewEmoji]     = useState(config.sectorId === "restauracion" ? "🍽️" : "🪑");
  const [newSpaceError, setNewSpaceError] = useState("");
  const restaurantResources = config.sectorId === "restauracion";
  const [newCount, setNewCount] = useState("1"), [newCapacity, setNewCapacity] = useState("4"), [newZone, setNewZone] = useState("");
  const addingSpace = useRef(false), [spaceBusy, setSpaceBusy] = useState(false);
  const capacityDrafts = useRef<Record<string,string>>({}), zoneDrafts = useRef<Record<string,string>>({});
  const [, renderResourceDraft] = useState(0);
  const spaceContext = useRef(demo ?? config.businessId);
  spaceContext.current = demo ?? config.businessId;
  const spaceMounted = useRef(true);
  useEffect(() => { spaceMounted.current = true; return () => { spaceMounted.current = false; }; }, []);
  const [newElementType, setNewElementType] = useState<PhysicalSeatType | undefined>(config.sectorId === "restauracion" ? "mesa" : ["teatro", "cine", "concierto"].includes(config.subId ?? "") ? "butaca" : undefined);

  // Sustitución inline: qué slot se está sustituyendo y nombre temporal
  const [substituting, setSubstituting] = useState<{
    itemId: string;
    slotIdx: number;
    tempName: string;
  } | null>(null);

  // Picker de emoji por slot individual
  const [staffEmojiPicker, setStaffEmojiPicker] = useState<{
    itemId: string;
    slotIdx: number;
  } | null>(null);

  // Draft names: while the user is typing, we only update this local map.
  // The real patchStaffName is only called on blur / submit to avoid creating
  // partial-name professionals on every keystroke.
  const staffDraftKey = (item: PlantillaItem, index: number) => item.staffIds?.[index] ?? item.id + "_" + index;
  const [draftNames, setDraftNamesLocal] = useState<Record<string, string>>({});
  const draftNamesRef = useRef(draftNames);
  const professionalInputs = useRef(new Map<string, TextInputInstance>());
  const revealResource = (key: string) => { const input = professionalInputs.current.get(key); if (input) onRevealField?.(input); };
  const pendingReveal = useRef<string | null>(null);
  const lastCreatedProfessional = useRef<string | null>(null);
  const addingProfessionalRef = useRef(false);
  const [addingProfessional, setAddingProfessional] = useState(false);
  const focusProfessional = (key: string) => {
    const input = professionalInputs.current.get(key);
    if (!input) return false;
    input.focus(); onRevealProfessional?.(input); return true;
  };
  const setDraftNames = useCallback((value: Record<string, string> | ((previous: Record<string, string>) => Record<string, string>)) => {
    draftNamesRef.current = typeof value === "function" ? value(draftNamesRef.current) : value;
    setDraftNamesLocal(draftNamesRef.current);
  }, []);

  const saveItems = useCallback((plantillaItems: PlantillaItem[]) => demo
    ? demo.transformConfig(current => {
      for (const item of current.plantillaItems) if (!plantillaItems.some(next => next.id === item.id)) {
        const linked = businessDemoGroupReservationState(demo.getSnapshot(), item.id);
        if (linked.active || linked.uncertain) throw new Error(lang === "en" ? "This group has linked or unverified reservations. Manage them before removing it." : "Este grupo tiene reservas vinculadas o sin verificar. Gestiónalas antes de eliminarlo.");
      }
      return { ...current, plantillaItems };
    }) : (async () => {
      if (restaurantResources && config.floorPlan) {
        const data = { config: { ...config, plantillaItems }, plan: JSON.parse(JSON.stringify(config.floorPlan)) as NonNullable<typeof config.floorPlan> | null, bookings: [], reservations: [] };
        reconcileBusinessDemoPhysicalPlan(data, true);
        if (data.plan?.layout?.mode === "automatic") data.plan = arrangeAutomaticFloorPlan(data.plan, data.plan.layout.aspect);
        if (data.plan && floorPlanPersistenceSignature(data.plan) !== floorPlanPersistenceSignature(config.floorPlan))
          data.plan.persistenceRevision = (config.floorPlan.persistenceRevision ?? 0) + 1;
        updateConfig({ plantillaItems, floorPlan: data.plan ?? undefined });
        if (config.businessId && waitForConfigSave) await waitForConfigSave(config.businessId);
      } else updateConfig({ plantillaItems });
    })(), [demo, updateConfig, lang, restaurantResources, config, waitForConfigSave]);
  const withIds = useCallback((value: PlantillaItem[]) => demo ? ensureBusinessDemoStaffIds(value, demo.businessId) : value, [demo]);
  const { draft: items, setValue: setDraftItems, flush: flushItems, getDraft: getItems } = useConfigArrayDraft(
    config.plantillaItems, withIds, value => value, saveItems);
  const setItems = useCallback((value: PlantillaItem[] | ((previous: PlantillaItem[]) => PlantillaItem[])) =>
    setDraftItems(previous => withIds(typeof value === "function" ? value(previous) : value)), [setDraftItems, withIds]);
  const flushNames = useCallback(() => {
    if (restaurantResources) {
      const current = getItems(), capacities = { ...capacityDrafts.current }, zones = { ...zoneDrafts.current };
      if (!Object.keys(capacities).length && !Object.keys(zones).length) return flushItems();
      const next = current.map(item => {
        const capacity = capacities[item.id], zone = zones[item.id];
        if (capacity !== undefined && (!/^[1-9]\d*$/.test(capacity) || !isPositiveResourceCapacity(Number(capacity))))
          throw new Error(lang === "en" ? "Enter a positive whole-number capacity per unit." : "Indica una capacidad por puesto entera y mayor que cero.");
        if (zone !== undefined && !zone.trim()) throw new Error(lang === "en" ? "Enter the group area." : "Indica la zona del grupo.");
        return { ...item, ...(capacity === undefined ? {} : { capacity: Number(capacity) }), ...(zone === undefined ? {} : { zone: zone.trim() }) };
      });
      return setItems(next).then(() => { for (const [id,value] of Object.entries(capacities)) if (capacityDrafts.current[id] === value) delete capacityDrafts.current[id];
        for (const [id,value] of Object.entries(zones)) if (zoneDrafts.current[id] === value) delete zoneDrafts.current[id];
        if (spaceMounted.current) { setNewSpaceError(""); renderResourceDraft(value => value + 1); } });
    }
    const drafts = draftNamesRef.current;
    if (!Object.keys(drafts).length) return flushItems();
    return setItems(getItems().map(item => {
      const names = [...(item.staffNames ?? Array.from({ length: item.count }, () => ""))];
      for (let index = 0; index < item.count; index++) {
        const name = drafts[staffDraftKey(item, index)];
        if (name !== undefined) names[index] = name.trim().length >= 3 ? name.trim() : "";
      }
      return { ...item, staffNames: names };
    }));
  }, [flushItems, getItems, setItems, restaurantResources, lang]);
  useStepSave(saveRef, flushNames);

  const { width: spaceScreenWidth, fontScale: spaceFontScale } = useWindowDimensions();
  const [spaceRowWidth, setSpaceRowWidth] = useState(0);
  const rowLayout = spaceRowLayout(items, spaceRowWidth || Math.max(160, spaceScreenWidth - 88), spaceFontScale);
  const resourceLayout = businessSpaceMetrics(spaceFontScale);
  const resourceInput = { minHeight: resourceLayout.fieldHeight, height: resourceLayout.fieldHeight, paddingHorizontal: 8, paddingVertical: 4, borderWidth: 1, borderColor: BORDER, borderRadius: 10, backgroundColor: "#FFFFFF", color: "#000000" };
  const resourceTitle = { color: "#000000", fontSize: 12, lineHeight: 14, minHeight: resourceLayout.labelHeight };
  const color    = currentSector?.color ?? activityColor(BLUE);
  const addLabel = getAddLabel(config.subId);
  const sectorId = SUB_TO_SECTOR[config.subId ?? ""] ?? "";
  const isPeople = PEOPLE_SECTORS.has(sectorId);

  const newSpaceKind = newEmoji === "🌿" ? "terraza" : ["🍺", "☕"].includes(newEmoji) ? "barra" : newElementType ?? "espacio";
  const nameFields = {
    mesa: ["Nombre del grupo de mesas", "Table group name", "Mesas de la sala", "Dining room tables"],
    silla: ["Nombre del grupo de sillas", "Chair group name", "Sillas de la primera fila", "Front row chairs"],
    butaca: ["Nombre del grupo de butacas", "Armchair group name", "Butacas del patio", "Stalls seats"],
    terraza: ["Nombre de la terraza", "Terrace name", "Terraza del jardín", "Garden terrace"],
    barra: ["Nombre de la barra", "Bar name", "Barra principal", "Main bar"],
    espacio: ["Nombre del espacio", "Space name", "Zona principal", "Main area"],
  };
  const nameField = nameFields[newSpaceKind], newSpaceNameRequired = !newLabel.trim();
  const nameTitle = nameField[lang === "en" ? 1 : 0], nameExample = nameField[lang === "en" ? 3 : 2];

  // Services defined in the previous step
  const availableServices = (config.services ?? []).filter(s => s.name.trim());

  const getItemType = (item: PlantillaItem) => {
    const prefix = config.businessId + "_space_" + encodeURIComponent(item.id) + "_";
    const placed = (demo?.getSnapshot().plan ?? config.floorPlan)?.elements.filter(element => element.demoSpaceId?.startsWith(prefix) || element.layoutGroup === item.id) ?? [];
    const types = [...new Set(placed.map(element => element.type))];
    // Existing placed types take precedence: this is presentation, never conversion.
    return types.length === 1 ? types[0] : businessDemoSpaceType(item.label, sectorId, item.elementType);
  };
  const groupCapacity = (item: PlantillaItem) => {
    if (item.capacity !== undefined) return String(item.capacity);
    const prefix = config.businessId + "_space_" + encodeURIComponent(item.id) + "_";
    const values = [...new Set((demo?.getSnapshot().plan ?? config.floorPlan)?.elements
      .filter(element => !element.demoArchived && (element.demoSpaceId?.startsWith(prefix) || element.layoutGroup === item.id))
      .map(element => element.capacity).filter(value => isPositiveResourceCapacity(value)) ?? [])];
    return values.length === 1 ? String(values[0]) : "";
  };
  const commitResourceFields = () => Promise.resolve().then(flushNames).catch(error => setNewSpaceError(error instanceof Error ? error.message : String(error)));
  const removeItem = async (id: string) => {
    const item = getItems().find(value => value.id === id); if (!item) return;
    try {
      const context = spaceContext.current, who = await captureAuthIdentity();
      const currentContext = async () => spaceMounted.current && spaceContext.current === context && !!who && await isAuthIdentityCurrent(who);
      if (!await currentContext()) return;
      const inspect = async () => {
        const data = demo ? await demo.load() : {
          config, plan: config.businessId ? await loadFloorPlan(config.businessId) : null,
          bookings: isCloudId(config.businessId) ? await getLiveBusinessBookings(config.businessId!, who!.userId) : [], reservations: [],
        };
        if (!demo && data.plan) data.reservations = await loadReservations(data.plan.id, config.businessId) as typeof data.reservations;
        return businessDemoGroupReservationState(data, id);
      };
      const linked = await inspect();
      if (!await currentContext()) return;

      if (linked.active || linked.uncertain) {
        Alert.alert(lang === "en" ? "Group protected" : "Grupo protegido", lang === "en"
          ? "This group has active or unverified reservations. Manage them before removing it. Nothing has been removed."
          : "Este grupo tiene reservas activas o que no se han podido vincular con seguridad. Gestiónalas antes de eliminarlo. No se ha eliminado nada.");
        return;
      }
      const type = getItemType(item);
      const group = isPeople ? (lang === "en" ? "this group of professionals" : "este grupo de profesionales")
        : type === "mesa" ? (lang === "en" ? "this group of tables" : "este grupo de mesas")
        : type === "silla" ? (lang === "en" ? "this group of chairs" : "este grupo de sillas")
        : type === "butaca" ? (lang === "en" ? "this group of armchairs" : "este grupo de butacas")
        : (lang === "en" ? "this group of spaces" : "este grupo de espacios");
      Alert.alert(lang === "en" ? "Remove group" : "Eliminar grupo",
        (lang === "en" ? "Are you sure you want to remove " : "¿Seguro que quieres eliminar ") + group + " «" + item.label + "»" + (lang === "en" ? "?" : "?")
          + (linked.history ? (lang === "en" ? "\nIts reservation history will be preserved." : "\nSe conservará el historial de sus reservas.") : ""), [
          { text: lang === "en" ? "Cancel" : "Cancelar", style: "cancel" },
          { text: lang === "en" ? "Remove" : "Eliminar", style: "destructive", onPress: async () => {
            try {
              if (!await currentContext()) return;
              const latest = await inspect();
              if (!await currentContext()) return;
              if (latest.active || latest.uncertain) throw new Error(lang === "en" ? "A linked reservation prevents removing this group." : "Una reserva vinculada impide eliminar este grupo.");
              await setItems(prev => prev.filter(value => value.id !== id));
            } catch (error) { Alert.alert(lang === "en" ? "Group protected" : "Grupo protegido", error instanceof Error ? error.message : String(error)); }
          } },
        ]);
    } catch (error) {
      Alert.alert(lang === "en" ? "Could not check the group" : "No se pudo comprobar el grupo", error instanceof Error ? error.message : String(error));
    }
  };

  // Elimina un slot individual (una persona) dentro de un ítem
  const removeSlot = (itemId: string, slotIdx: number) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    setItems(prev => prev.flatMap(it => {
      if (it.id !== itemId) return [it];
      const newCount      = it.count - 1;
      if (newCount <= 0) {
        // For people sectors, keep the container so "Add professional" stays visible.
        if (isPeople) return [{ ...it, count: 0, staffNames: [], staffServices: [], staffEmojis: [], ...(demo ? { staffIds: [] } : {}) }];
        return [];
      }
      const staffNames    = [...(it.staffNames ?? [])];
      staffNames.splice(slotIdx, 1);
      const staffServices = [...(it.staffServices ?? [])];
      staffServices.splice(slotIdx, 1);
      const staffEmojis   = [...(it.staffEmojis ?? [])];
      staffEmojis.splice(slotIdx, 1);
      const staffIds = it.staffIds ? [...it.staffIds] : undefined;
      staffIds?.splice(slotIdx, 1);
      return [{ ...it, count: newCount, staffNames, staffServices, staffEmojis, ...(staffIds ? { staffIds } : {}) }];
    }));
  };

  // One insertion at a time. A second tap on an unfinished new card reveals it instead.
  const addSlot = async (itemId?: string) => {
    if (addingProfessionalRef.current) return;
    if (lastCreatedProfessional.current) {
      const key = lastCreatedProfessional.current;
      const item = getItems().find(value => Array.from({ length: value.count }, (_, i) => staffDraftKey(value, i)).includes(key));
      const index = item ? Array.from({ length: item.count }, (_, i) => staffDraftKey(item, i)).indexOf(key) : -1;
      const name = draftNamesRef.current[key] ?? item?.staffNames?.[index] ?? "";
      if (item && name.trim().length < 3) { focusProfessional(key); return; }
    }
    addingProfessionalRef.current = true; setAddingProfessional(true);
    Haptics.selectionAsync().catch(() => {});
    const defaultEmoji = getDefaultStaffEmoji(config.subId);
    try {
      const write = setItems(prev => itemId ? prev.map(it => it.id !== itemId ? it : {
        ...it, count: it.count + 1,
        staffNames: [...(it.staffNames ?? []), ""],
        staffServices: [...(it.staffServices ?? []), []],
        staffEmojis: [...(it.staffEmojis ?? []), defaultEmoji],
      }) : [...prev, {
        id: "pi_" + Date.now(), emoji: defaultEmoji, label: "", count: 1,
        staffNames: [""], staffServices: [[]], staffEmojis: [defaultEmoji],
      }]);
      const item = itemId ? getItems().find(value => value.id === itemId) : getItems().at(-1);
      if (item) pendingReveal.current = lastCreatedProfessional.current = staffDraftKey(item, item.count - 1);
      await write;
    } catch { /* The existing draft writer reports the failure and keeps the editable card. */ }
    finally { addingProfessionalRef.current = false; setAddingProfessional(false); }
  };

  // Actualiza el emoji individual de un slot
  const patchStaffEmoji = (itemId: string, slotIdx: number, emoji: string) => {
    setItems(prev => prev.map(it => {
      if (it.id !== itemId) return it;
      const staffEmojis = [...(it.staffEmojis ?? Array.from({ length: it.count }, () => getDefaultStaffEmoji(config.subId)))];
      staffEmojis[slotIdx] = emoji;
      return { ...it, staffEmojis };
    }));
  };

  // Confirma la sustitución: solo cambia el nombre, todo lo demás se mantiene
  const commitSubstitution = () => {
    if (!substituting) return;
    const { itemId, slotIdx, tempName } = substituting;
    // Aplicar mismo guard que patchStaffName: no persistir si < 3 chars
    const committed = tempName.trim().length >= 3 ? tempName.trim() : "";
    setItems(prev => prev.map(it => {
      if (it.id !== itemId) return it;
      const names = [...(it.staffNames ?? Array.from({ length: it.count }, () => ""))];
      names[slotIdx] = committed;
      return { ...it, staffNames: names };
    }));
    setSubstituting(null);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  };

  const patchCount = (id: string, delta: number) => {
    Haptics.selectionAsync().catch(() => {});
    setItems(prev => prev.map(it => {
      if (it.id !== id) return it;
      const newCount   = Math.max(1, it.count + delta);
      const staffNames = delta > 0
        ? [...(it.staffNames ?? []), ...Array.from({ length: newCount - (it.staffNames?.length ?? 0) }, () => "")]
        : (it.staffNames ?? []).slice(0, newCount);
      const staffServices = delta > 0
        ? [...(it.staffServices ?? []), ...Array.from({ length: newCount - (it.staffServices?.length ?? 0) }, () => [] as string[])]
        : (it.staffServices ?? []).slice(0, newCount);
      return { ...it, count: newCount, staffNames, staffServices, ...(it.staffIds ? { staffIds: it.staffIds.slice(0, newCount) } : {}) };
    }));
  };

  const patchLabel = (id: string, label: string) =>
    setItems(prev => prev.map(it => it.id === id ? { ...it, label } : it));

  const patchStaffName = (id: string, index: number, name: string, staffId?: string) => {
    // Solo persistir el nombre si tiene >= 3 chars tras trim.
    // Si el usuario borra todo o deja <= 2 chars, se guarda cadena vacía
    // (slot vacío, se puede re-editar). Esto evita que parciales de tipado
    // como "I" o "Is" se almacenen como profesionales reales.
    const committed = name.trim().length >= 3 ? name.trim() : "";
    setItems(prev => prev.map(it => {
      if (it.id !== id) return it;
      const targetIndex = staffId && it.staffIds ? it.staffIds.indexOf(staffId) : index;
      if (targetIndex < 0) return it;
      const names = [...(it.staffNames ?? Array.from({ length: it.count }, () => ""))];
      names[targetIndex] = committed;
      return { ...it, staffNames: names };
    }));
  };

  const toggleStaffService = (id: string, slotIdx: number, serviceName: string) => {
    Haptics.selectionAsync().catch(() => {});
    setItems(prev => prev.map(it => {
      if (it.id !== id) return it;
      const allSlots: string[][] = it.staffServices
        ? it.staffServices.map(s => [...s])
        : Array.from({ length: it.count }, () => []);
      while (allSlots.length < it.count) allSlots.push([]);
      const slot = allSlots[slotIdx] ?? [];
      allSlots[slotIdx] = slot.includes(serviceName)
        ? slot.filter(s => s !== serviceName)
        : [...slot, serviceName];
      return { ...it, staffServices: allSlots };
    }));
  };

  const cycleEmoji = (id: string) => {
    Haptics.selectionAsync().catch(() => {});
    setItems(prev => prev.map(it => {
      if (it.id !== id) return it;
      const idx = EMOJI_PALETTE.indexOf(it.emoji);
      return { ...it, emoji: EMOJI_PALETTE[(idx + 1) % EMOJI_PALETTE.length] };
    }));
  };

  const commitNew = async () => {
    if (addingSpace.current) return;
    const label = newLabel.trim();
    if (!label) {
      setNewSpaceError(lang === "en" ? "Enter the space or zone name before adding it." : "Escribe el nombre del espacio o zona antes de añadirlo.");
      return;
    }
    if (restaurantResources && (!/^[1-9]\d*$/.test(newCount) || !Number.isSafeInteger(Number(newCount))
      || !/^[1-9]\d*$/.test(newCapacity) || !isPositiveResourceCapacity(Number(newCapacity)))) {
      setNewSpaceError(lang === "en" ? "Quantity and capacity must be positive whole numbers." : "La cantidad y los comensales por puesto deben ser enteros mayores que cero."); return;
    }
    Haptics.selectionAsync().catch(() => {});
    addingSpace.current = true; setSpaceBusy(true);
    try {
      await flushNames();
      await setItems(prev => [...prev, {
        id: "pi_" + Date.now() + "_" + Math.random().toString(36).slice(2,8), emoji: newEmoji, label,
        count: restaurantResources ? Number(newCount) : 1,
        ...(newElementType ? { elementType: restaurantResources && ["terraza","barra"].includes(newSpaceKind) ? "zona" as const : newElementType } : {}),
        ...(restaurantResources ? { capacity: Number(newCapacity), zone: newZone.trim() || label } : {}),
        staffNames: [""], staffServices: [[]],
      }]);
      setNewSpaceError(""); setNewLabel(""); setNewEmoji(restaurantResources && newElementType === "mesa" ? "🍽️" : "🪑"); setNewCount("1"); setNewCapacity("4"); setNewZone(""); setAddingNew(false);
    } catch (error) { setNewSpaceError(error instanceof Error ? error.message : String(error)); }
    finally { addingSpace.current = false; if (spaceMounted.current) setSpaceBusy(false); }
  };

  return (
    <View>
      {currentSector && (
        <View style={[c.sectionCard, { borderLeftWidth: 3, borderLeftColor: color }]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text style={{ fontSize: 20 }}>{currentSector.emoji}</Text>
            <View style={{ flex: 1 }}>
              <Text style={[c.sectionLabel, { color }]}>
                {(() => { const sub = currentSector.subs.find(s => s.id === config.subId); return sub ? getSubName(sub, lang) : getSectorLabel(currentSector, lang); })()}
              </Text>
            </View>
          </View>
        </View>
      )}

      <View style={c.sectionCard}>
        <Text style={c.sectionLabel}>{isPeople ? t("biz_professionals") : t("biz_spaces_zones")}</Text>
        {!addingNew && !!newSpaceError && <Text accessibilityRole="alert" style={{ color: RED, fontSize: 13 }}>{newSpaceError}</Text>}

        {items.length === 0 && !addingNew && (
          <View style={c.emptyRow}>
            <Feather name="inbox" size={18} color={DIM} />
            <Text style={c.emptyTxt}>
              {isPeople
                ? t("biz_no_professionals_hint")
                : t("biz_no_spaces_hint")}
            </Text>
          </View>
        )}

        {items.map(item => (
          <BusinessSpaceGroup key={item.id} testID={"space-group-block-" + item.id} color={color}>
            {/* ── Item header row ── */}
            <View testID={"space-group-" + item.id} onLayout={event => { if (!isPeople) { const width = Math.max(0, event.nativeEvent.layout.width - 12); setSpaceRowWidth(previous => Math.abs(previous - width) > 1 ? width : previous); } }} style={[c.itemRow, { borderWidth: 0, backgroundColor: "transparent", paddingHorizontal: 6, paddingVertical: 2, marginBottom: 2 }, !isPeople && { columnGap: 8, rowGap: 8, flexWrap: rowLayout.stacked ? "wrap" : "nowrap" }]}>
              <View style={isPeople ? { flexDirection: "row", alignItems: "center", flex: 1, gap: 10 } : { flexDirection: "row", alignItems: "center", gap: 6, flexGrow: 1, flexShrink: 1, flexBasis: rowLayout.stacked ? "100%" : 0 }}>
              <TouchableOpacity onPress={() => cycleEmoji(item.id)} disabled={!isPeople && ["mesa", "silla", "butaca"].includes(getItemType(item))} hitSlop={8} activeOpacity={0.6}>
                {!isPeople && ["mesa", "silla", "butaca"].includes(getItemType(item)) ? <PhysicalElementIcon type={getItemType(item) as PhysicalSeatType} size={24} color={color} /> : <Text style={{ fontSize: 20, minWidth: 28, textAlign: "center" }}>{item.emoji}</Text>}
              </TouchableOpacity>
              <TextInput
                style={[c.itemInput, { flex: 1 }]}
                ref={input => { const key = "space-name:" + item.id; if (input) professionalInputs.current.set(key,input); else professionalInputs.current.delete(key); }}
                onFocus={!isPeople ? () => revealResource("space-name:" + item.id) : undefined}
                value={item.label}
                onChangeText={v => patchLabel(item.id, v)}
                placeholder={t("biz_space_name_placeholder")}
                placeholderTextColor={DIM}
                returnKeyType="done"
                multiline
              />
              </View>
              {/* Sectores de espacios: contador con + y -. Personas: solo la ❌ del ítem. */}
              {!isPeople && (
                <View testID={"space-counter-" + item.id} style={[c.counter, { width: rowLayout.counterWidth, justifyContent: "center", ...(rowLayout.stacked ? { marginLeft: "auto" as const } : {}) }]}>
                  <TouchableOpacity
                    onPress={() => patchCount(item.id, -1)}
                    hitSlop={8}
                    activeOpacity={0.7}
                    style={[c.counterBtn, item.count <= 1 && { opacity: 0.3 }]}
                    disabled={item.count <= 1}
                  >
                    <Feather name="minus" size={12} color={activityColor(BLUE)} />
                  </TouchableOpacity>
                  <Text style={[c.counterNum, { minWidth: rowLayout.numberWidth }]}>{item.count}</Text>
                  <TouchableOpacity onPress={() => patchCount(item.id, 1)} hitSlop={8} activeOpacity={0.7} style={c.counterBtn}>
                    <Feather name="plus" size={12} color={activityColor(BLUE)} />
                  </TouchableOpacity>
                </View>
              )}
              <View style={isPeople ? undefined : { width: rowLayout.deleteWidth, marginLeft: rowLayout.safeGap - 8, alignItems: "flex-end" }}>
              <TouchableOpacity testID={"space-remove-" + item.id} accessibilityLabel={(lang === "en" ? "Remove group " : "Eliminar grupo ") + item.label} onPress={() => void removeItem(item.id)} activeOpacity={0.7} style={[c.deleteBtn, { width: 44, height: 44 }]}>
                <Feather name="x" size={15} color={DIM} />
              </TouchableOpacity>
              </View>
            </View>

            {restaurantResources && <View testID={"space-resources-" + item.id} style={{ flexDirection: "row", alignItems: "flex-end", flexWrap: "wrap", gap: resourceLayout.gap, paddingHorizontal: 4, paddingBottom: 4 }}>
              <View style={{ width: resourceLayout.numberWidth, flexGrow: 0, flexShrink: 0 }}>
                <Text style={resourceTitle}>{lang === "en" ? "Guests per element" : "Comensales por elemento"}</Text>
                <TextInput testID={"space-capacity-" + item.id} accessibilityLabel={(lang === "en" ? "Guests per element of " : "Comensales por elemento de ") + item.label}
                  ref={input => { const key = "space-capacity:" + item.id; if (input) professionalInputs.current.set(key,input); else professionalInputs.current.delete(key); }}
                  onFocus={() => revealResource("space-capacity:" + item.id)} hitSlop={{top:3,bottom:3,left:0,right:0}}
                  value={capacityDrafts.current[item.id] ?? groupCapacity(item)} keyboardType="number-pad" returnKeyType="done"
                  placeholder={lang === "en" ? "From floor plan" : "Según plano"} placeholderTextColor={DIM}
                  onChangeText={value => { capacityDrafts.current[item.id] = value; setNewSpaceError(""); renderResourceDraft(n => n + 1); }}
                  onBlur={() => void commitResourceFields()} onSubmitEditing={() => void commitResourceFields()}
                  style={[c.itemInput, resourceInput, { textAlign: "center" }]} />
              </View>
              <View style={{ minWidth: 124, flexGrow: 1, flexShrink: 1, flexBasis: 0 }}>
                <Text style={[resourceTitle, { textAlign: "center" }]}>{lang === "en" ? "Area" : "Zona"}</Text>
                <TextInput testID={"space-zone-" + item.id} accessibilityLabel={(lang === "en" ? "Area of " : "Zona de ") + item.label}
                  ref={input => { const key = "space-zone:" + item.id; if (input) professionalInputs.current.set(key,input); else professionalInputs.current.delete(key); }}
                  onFocus={() => revealResource("space-zone:" + item.id)} hitSlop={{top:3,bottom:3,left:0,right:0}}
                  value={zoneDrafts.current[item.id] ?? item.zone ?? item.label} returnKeyType="done" maxLength={160}
                  onChangeText={value => { zoneDrafts.current[item.id] = value; setNewSpaceError(""); renderResourceDraft(n => n + 1); }}
                  onBlur={() => void commitResourceFields()} onSubmitEditing={() => void commitResourceFields()}
                  style={[c.itemInput, resourceInput]} />
              </View>
            </View>}

            {/* ── Slots individuales de profesionales (isPeople only) ── */}
            {isPeople && Array.from({ length: item.count }, (_, i) => {
              const nameVal      = item.staffNames?.[i] ?? "";
              const isEmpty      = !nameVal.trim();
              const slotServices = item.staffServices?.[i] ?? [];
              const isSub        = substituting?.itemId === item.id && substituting.slotIdx === i;

              const askRemoveOrSubstitute = () => {
                const displayName = nameVal.trim() || (lang === "en" ? `Professional ${i + 1}` : `Profesional ${i + 1}`);
                Haptics.selectionAsync().catch(() => {});
                Alert.alert(
                  lang === "en" ? `What to do with "${displayName}"?` : `¿Qué hacer con "${displayName}"?`,
                  t("biz_slot_action_title"),
                  [
                    { text: t("biz_cancel"), style: "cancel" },
                    {
                      text: t("biz_replace_person"),
                      onPress: () => setSubstituting({ itemId: item.id, slotIdx: i, tempName: "" }),
                    },
                    {
                      text: t("biz_delete_slot"),
                      style: "destructive",
                      onPress: () => {
                        Alert.alert(
                          lang === "en" ? `Delete "${displayName}"` : `Eliminar "${displayName}"`,
                          t("biz_delete_slot_confirm"),
                          [
                            { text: t("biz_cancel"), style: "cancel" },
                            { text: t("biz_delete_slot"), style: "destructive", onPress: () => removeSlot(item.id, i) },
                          ]
                        );
                      },
                    },
                  ]
                );
              };

              return (
                <View
                  key={item.staffIds?.[i] ?? `${item.id}_slot_${i}`}
                  style={[
                    c.staffSlot,
                    isSub
                      ? { borderColor: activityColor(BLUE) + "70", backgroundColor: activityColor(BLUE) + "05" }
                      : isEmpty
                        ? { borderColor: GOLD + "70", backgroundColor: GOLD + "06" }
                        : { borderColor: color + "30", backgroundColor: color + "04" },
                  ]}
                >
                  {/* ── Modo sustitución: reemplazar nombre manteniendo todo lo demás ── */}
                  {isSub ? (
                    <View style={{ gap: 10 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <Text style={{ fontSize: 20 }}>{item.emoji}</Text>
                        <View style={{ flex: 1 }}>
                          <Text style={[c.staffNameLabel, { color: activityColor(BLUE) }]}>
                            {lang === "en" ? `Substitute ${nameVal.trim() || `Professional ${i + 1}`}` : `Sustituir a ${nameVal.trim() || `Profesional ${i + 1}`}`}
                          </Text>
                          <TextInput
                            style={[c.staffNameInput, { borderColor: activityColor(BLUE) + "60", backgroundColor: activityColor(BLUE) + "06" }]}
                            value={substituting!.tempName}
                            onChangeText={v => setSubstituting(s => s ? { ...s, tempName: v } : s)}
                            placeholder={t("biz_new_professional_ph")}
                            placeholderTextColor={activityColor(BLUE) + "88"}
                            returnKeyType="done"
                            onSubmitEditing={commitSubstitution}
                            autoFocus
                            autoCorrect={false}
                          />
                        </View>
                      </View>
                      <Text style={{ fontSize: 11, color: DIM, paddingLeft: 30 }}>
                        {t("biz_keep_specialties_hint")}
                      </Text>
                      <View style={{ flexDirection: "row", gap: 10, paddingLeft: 30 }}>
                        <TouchableOpacity
                          activeOpacity={0.85}
                          onPress={commitSubstitution}
                          style={[c.subConfirmBtn, { backgroundColor: activityColor(BLUE) }]}
                        >
                          <Feather name="check" size={13} color="#fff" />
                          <Text style={c.subConfirmTxt}>{t("biz_confirm_substitution")}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          activeOpacity={0.7}
                          onPress={() => setSubstituting(null)}
                          style={c.subCancelBtn}
                        >
                          <Text style={c.subCancelTxt}>{t("biz_cancel")}</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ) : (
                    <>
                      {/* ── Nombre del profesional + ❌ ── */}
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                        <TouchableOpacity
                          activeOpacity={0.7}
                          onPress={() => {
                            Haptics.selectionAsync().catch(() => {});
                            setStaffEmojiPicker({ itemId: item.id, slotIdx: i });
                          }}
                          style={{
                            width: 36, height: 36, borderRadius: 10,
                            borderWidth: 1.5, borderColor: color + "40",
                            backgroundColor: color + "08",
                            alignItems: "center", justifyContent: "center",
                          }}
                        >
                          <Text style={{ fontSize: 20 }}>
                            {(item.staffEmojis?.[i]) || getDefaultStaffEmoji(config.subId)}
                          </Text>
                        </TouchableOpacity>
                        <TextInput
                          ref={input => {
                            const key = staffDraftKey(item, i);
                            if (input) professionalInputs.current.set(key, input); else professionalInputs.current.delete(key);
                          }}
                          testID={"professional-name-" + staffDraftKey(item, i)}
                          accessibilityLabel={t("biz_professional_name_ph")}
                          onLayout={() => {
                            const key = staffDraftKey(item, i);
                            if (pendingReveal.current === key && focusProfessional(key)) pendingReveal.current = null;
                          }}
                          style={[
                            c.staffNameBig,
                            isEmpty
                              ? { borderColor: GOLD + "60", backgroundColor: GOLD + "08", color: GOLD }
                              : { borderColor: "transparent", backgroundColor: "transparent" },
                          ]}
                          value={draftNames[staffDraftKey(item, i)] ?? nameVal}
                          onChangeText={v => setDraftNames(prev => ({ ...prev, [staffDraftKey(item, i)]: v }))}
                          onBlur={() => {
                            const draft = draftNamesRef.current[staffDraftKey(item, i)];
                            if (draft !== undefined) {
                              patchStaffName(item.id, i, draft, item.staffIds?.[i]);
                              setDraftNames(prev => { const n = { ...prev }; delete n[staffDraftKey(item, i)]; return n; });
                            }
                          }}
                          onSubmitEditing={() => {
                            const draft = draftNamesRef.current[staffDraftKey(item, i)];
                            if (draft !== undefined) {
                              patchStaffName(item.id, i, draft, item.staffIds?.[i]);
                              setDraftNames(prev => { const n = { ...prev }; delete n[staffDraftKey(item, i)]; return n; });
                            }
                          }}
                          placeholder={t("biz_professional_name_ph")}
                          placeholderTextColor={DIM}
                          returnKeyType="done"
                          autoCorrect={false}
                        />
                        <TouchableOpacity
                          onPress={askRemoveOrSubstitute}
                          hitSlop={10}
                          activeOpacity={0.7}
                          style={c.slotDeleteBtn}
                        >
                          <Feather name="x" size={14} color={DIM} />
                        </TouchableOpacity>
                      </View>

                      {/* ── Especialidades ── */}
                      {availableServices.length > 0 && (
                        <View style={{ paddingLeft: 32 }}>
                          <Text style={c.staffSvcLabel}>{t("biz_specialties")}</Text>
                          <View style={c.staffSvcList}>
                            {availableServices.map(svc => {
                              const checked = slotServices.includes(svc.name);
                              return (
                                <TouchableOpacity
                                  key={svc.name}
                                  activeOpacity={0.75}
                                  onPress={() => toggleStaffService(item.id, i, svc.name)}
                                  style={[c.staffSvcChip, checked && { borderColor: color, backgroundColor: color + "10" }]}
                                >
                                  <View style={[c.staffSvcCheck, checked && { backgroundColor: color, borderColor: color }]}>
                                    {checked && <Feather name="check" size={9} color="#fff" />}
                                  </View>
                                  <Text style={[c.staffSvcName, checked && { color, fontWeight: "700" }]} numberOfLines={1}>
                                    {trSector(svc.name, lang)}
                                  </Text>
                                </TouchableOpacity>
                              );
                            })}
                          </View>
                        </View>
                      )}

                      {/* ── Horario personalizado del profesional ── */}
                      {!isEmpty && config.businessId && (
                        <View style={{ marginTop: 8 }}>
                          <ProfessionalScheduleSection
                            staffName={nameVal.trim()}
                            staffId={demo ? item.staffIds?.[i] : undefined}
                            businessId={config.businessId}
                            color={color}
                          />
                        </View>
                      )}
                    </>
                  )}
                </View>
              );
            })}
          </BusinessSpaceGroup>
        ))}

        {isPeople && !addingNew && (
          <TouchableOpacity testID="add-professional" accessibilityRole="button"
            activeOpacity={0.8} disabled={addingProfessional}
            onPress={() => void addSlot(items.at(-1)?.id)}
            style={[c.addSlotBtn, { borderColor: color + "40", marginTop: 8, opacity: addingProfessional ? 0.5 : 1 }]}>
            <Feather name="user-plus" size={13} color={color} />
            <Text style={[c.addSlotTxt, { color }]}>{t("biz_add_professional")}</Text>
          </TouchableOpacity>
        )}

        {/* Para sectores de espacios: formulario para añadir un nuevo tipo de espacio */}
        {!isPeople && (addingNew ? (
          <BusinessSpaceGroup testID="new-space-group" color={color} style={{ gap: restaurantResources ? 6 : 10, paddingHorizontal: 8, paddingVertical: 6 }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={{ flexDirection: "row", gap: 6 }}>
                {(["mesa", "silla", "butaca"] as const).map(type => <TouchableOpacity key={type} testID={"space-type-" + type}
                  accessibilityRole="radio" accessibilityState={{ selected: newElementType === type }} disabled={spaceBusy}
                  accessibilityLabel={type === "mesa" ? (lang === "en" ? "Table" : "Mesa") : type === "silla" ? (lang === "en" ? "Chair" : "Silla") : (lang === "en" ? "Armchair" : "Butaca")}
                  onPress={() => { setNewElementType(type); setNewEmoji(type === "mesa" ? "🍽️" : type === "silla" ? "🪑" : "💺"); }}
                  style={[c.emojiChip, { width: 64, height: 58 }, newElementType === type && { borderColor: activityColor(BLUE), backgroundColor: activityColor(BLUE) + "12" }]}>
                  <PhysicalElementIcon type={type} size={24} color={activityColor(BLUE)} />
                  <Text style={{ fontSize: 11, color: TEXT }}>{type === "mesa" ? (lang === "en" ? "Table" : "Mesa") : type === "silla" ? (lang === "en" ? "Chair" : "Silla") : (lang === "en" ? "Armchair" : "Butaca")}</Text>
                </TouchableOpacity>)}
                {EMOJI_PALETTE.map(em => (
                  <TouchableOpacity
                    key={em}
                    disabled={spaceBusy}
                    activeOpacity={0.7}
                    onPress={() => setNewEmoji(em)}
                    style={[c.emojiChip, newEmoji === em && { borderColor: activityColor(BLUE), backgroundColor: activityColor(BLUE) + "12" }]}
                  >
                    <Text style={{ fontSize: 18 }}>{em}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>
            <Text testID="new-space-name-title" style={{ fontSize: 13, fontWeight: "700", color: TEXT }}>
              {nameTitle} · {lang === "en" ? "Required" : "Obligatorio"}
            </Text>
            <TextInput
              testID="new-space-name"
              accessibilityLabel={nameTitle + (lang === "en" ? ". Required" : ". Obligatorio")}
              accessibilityHint={lang === "en" ? "Enter a name before pressing Add." : "Escribe un nombre antes de pulsar Añadir."}
              style={[c.itemInput, { minHeight: 44, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1.5, borderRadius: 10,
                backgroundColor: newSpaceNameRequired ? "#FFF4BF" : "#FFFFFF", borderColor: newSpaceNameRequired ? "#A67C00" : BORDER,
                color: newSpaceNameRequired ? "#000000" : TEXT }, restaurantResources && { minHeight: resourceLayout.fieldHeight, height: resourceLayout.fieldHeight, paddingHorizontal: 8, paddingVertical: 4, color: "#000000" }]}
              value={newLabel}
              ref={input => { if (input) professionalInputs.current.set("new-space-name",input); else professionalInputs.current.delete("new-space-name"); }}
              onFocus={() => revealResource("new-space-name")}
              hitSlop={{top:3,bottom:3,left:0,right:0}}
              editable={!spaceBusy}
              onChangeText={value => { setNewLabel(value); setNewSpaceError(""); }}
              placeholder={(lang === "en" ? "Example: " : "Ejemplo: ") + nameExample}
              placeholderTextColor={newSpaceNameRequired ? "#000000" : DIM}
              autoFocus
              returnKeyType="done"
              onSubmitEditing={() => void commitNew()}
            />
            {newSpaceNameRequired && <Text testID="new-space-name-required" style={{ fontSize: 12, color: TEXT }}>
              {lang === "en" ? "Enter a name before pressing Add." : "Escribe un nombre antes de pulsar Añadir."}
            </Text>}
            {restaurantResources && <>
              <View style={{ flexDirection: "row", alignItems: "center", gap: resourceLayout.gap }}>
                  <Text style={{ fontSize: 12, color: "#000000" }}>{lang === "en" ? "Quantity" : "Cantidad"}</Text>
                  <TextInput testID="new-space-count" accessibilityLabel={lang === "en" ? "Number of identical units" : "Cantidad de puestos iguales"}
                    ref={input => { if (input) professionalInputs.current.set("new-space-count",input); else professionalInputs.current.delete("new-space-count"); }} onFocus={() => revealResource("new-space-count")}
                    hitSlop={{top:3,bottom:3,left:0,right:0}} value={newCount} editable={!spaceBusy} onChangeText={setNewCount} keyboardType="number-pad" style={[c.itemInput, resourceInput, { width: resourceLayout.numberWidth, textAlign: "center" }]} />
              </View>
              <View style={{ flexDirection: "row", alignItems: "flex-end", flexWrap: "wrap", gap: resourceLayout.gap }}>
                <View style={{ width: resourceLayout.numberWidth, flexGrow: 0, flexShrink: 0 }}>
                  <Text style={resourceTitle}>{lang === "en" ? "Guests per element" : "Comensales por elemento"}</Text>
                  <TextInput testID="new-space-capacity" accessibilityLabel={lang === "en" ? "Guests per element" : "Comensales por elemento"}
                    ref={input => { if (input) professionalInputs.current.set("new-space-capacity",input); else professionalInputs.current.delete("new-space-capacity"); }} onFocus={() => revealResource("new-space-capacity")}
                    hitSlop={{top:3,bottom:3,left:0,right:0}} value={newCapacity} editable={!spaceBusy} onChangeText={setNewCapacity} keyboardType="number-pad" style={[c.itemInput, resourceInput, { textAlign: "center" }]} />
                </View>
                <View style={{ minWidth: 124, flexGrow: 1, flexShrink: 1, flexBasis: 0 }}>
                  <Text style={[resourceTitle, { textAlign: "center" }]}>{lang === "en" ? "Area" : "Zona"}</Text>
                  <TextInput testID="new-space-zone" accessibilityLabel={lang === "en" ? "Area" : "Zona"} editable={!spaceBusy} value={newZone} onChangeText={setNewZone} maxLength={160}
                    accessibilityHint={lang === "en" ? "Defaults to the group name." : "Si no indicas otra, se usa el nombre del grupo."}
                    ref={input => { if (input) professionalInputs.current.set("new-space-zone",input); else professionalInputs.current.delete("new-space-zone"); }} onFocus={() => revealResource("new-space-zone")}
                    hitSlop={{top:3,bottom:3,left:0,right:0}} placeholder={lang === "en" ? "Dining room, terrace, bar…" : "Sala, terraza, barra…"} placeholderTextColor={DIM}
                    style={[c.itemInput, resourceInput]} />
                </View>
              </View>
            </>}
            {!!newSpaceError && <Text testID="new-space-error" accessibilityRole="alert" style={{ color: RED, fontSize: 13 }}>{newSpaceError}</Text>}
            <View style={{ flexDirection: "row", gap: 10 }}>
              <GoPressable testID="add-space-confirm" busy={spaceBusy} onPress={commitNew} style={c.addBtn}>
                <Feather name="check" size={14} color={activityColor(BLUE)} />
                <Text style={c.addBtnTxt}>{t("biz_add")}</Text>
              </GoPressable>
              <TouchableOpacity
                activeOpacity={0.7}
                disabled={spaceBusy}
                onPress={() => { setAddingNew(false); setNewLabel(""); setNewEmoji("🪑"); setNewSpaceError(""); }}
                style={{ paddingHorizontal: 10, paddingVertical: 8, justifyContent: "center" }}
              >
                <Text style={{ fontSize: 13, color: DIM, fontWeight: "600" }}>{t("biz_cancel")}</Text>
              </TouchableOpacity>
            </View>
          </BusinessSpaceGroup>
        ) : (
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => { Haptics.selectionAsync().catch(() => {}); setAddingNew(true); }}
            style={c.addBtn}
          >
            <Feather name="plus" size={14} color={activityColor(BLUE)} />
            <Text style={c.addBtnTxt}>{addLabel}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* ── Picker de emoji por profesional ── */}
      <Modal
        visible={!!staffEmojiPicker}
        transparent
        animationType="slide"
        onRequestClose={() => setStaffEmojiPicker(null)}
      >
        <TouchableOpacity
          style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.35)" }}
          activeOpacity={1}
          onPress={() => setStaffEmojiPicker(null)}
        />
        <View style={{
          backgroundColor: "#fff",
          borderTopLeftRadius: 20, borderTopRightRadius: 20,
          paddingTop: 14, paddingBottom: 32, paddingHorizontal: 16,
        }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <Text style={{ fontSize: 13, fontWeight: "700", color: "#111", letterSpacing: 0.3 }}>
              {t("biz_staff_icon")}
            </Text>
            <TouchableOpacity onPress={() => setStaffEmojiPicker(null)} hitSlop={10}>
              <Feather name="x" size={18} color="#6B7280" />
            </TouchableOpacity>
          </View>
          <Text style={{ fontSize: 11, color: "#9CA3AF", marginBottom: 10 }}>
            {t("biz_staff_icon_hint")}
          </Text>
          <ScrollView horizontal={false} showsVerticalScrollIndicator={false} style={{ maxHeight: 220 }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {getStaffEmojiPalette(config.subId).map(em => {
                const isSelected = staffEmojiPicker
                  ? (items.find(it => it.id === staffEmojiPicker.itemId)?.staffEmojis?.[staffEmojiPicker.slotIdx] ?? getDefaultStaffEmoji(config.subId)) === em
                  : false;
                return (
                  <TouchableOpacity
                    key={em}
                    activeOpacity={0.7}
                    onPress={() => {
                      if (!staffEmojiPicker) return;
                      Haptics.selectionAsync().catch(() => {});
                      patchStaffEmoji(staffEmojiPicker.itemId, staffEmojiPicker.slotIdx, em);
                      setStaffEmojiPicker(null);
                    }}
                    style={[
                      c.emojiChip,
                      { width: 44, height: 44, borderRadius: 12 },
                      isSelected && { borderColor: color, backgroundColor: color + "15" },
                    ]}
                  >
                    <Text style={{ fontSize: 22 }}>{em}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </ScrollView>
        </View>
      </Modal>

    </View>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// PASO 4 — SERVICIOS
// ═══════════════════════════════════════════════════════════════════════════════

// Configuration identities are stable UUIDs; they are never an availability claim.
function newTimingId() {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, character => {
    const random = Math.floor(Math.random() * 16);
    return (character === "x" ? random : (random & 3) | 8).toString(16);
  });
}

function ServiceTimingEditor({ service, resources, expanded, onExpandedChange, onApply, onValidityChange }: {
  service: SavedService; resources: BookingResource[]; expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  onApply: (patch: Pick<SavedService, "duration" | "timing">) => void;
  onValidityChange: (error: string) => void;
}) {
  const { lang } = useLanguage();
  const label = (es: string, en: string) => lang === "en" ? en : es;
  const [values, setValues] = useState<ServiceWorkWaitDraft>(() => readServiceWorkWait(service).values);
  const [error, setError] = useState("");
  const latest = useRef(values), template = useRef(service), submitted = useRef("");
  const source = JSON.stringify({ duration: service.duration, timing: service.timing });
  const observed = useRef(source);
  const validity = useRef(onValidityChange);
  validity.current = onValidityChange;
  useEffect(() => {
    if (source === observed.current) return;
    observed.current = source;
    if (source === submitted.current) return;
    template.current = service;
    latest.current = readServiceWorkWait(service).values;
    setValues(latest.current); setError(""); validity.current("");
  }, [source]);
  useEffect(() => () => validity.current(""), []);
  const edit = (index: number, text: string) => {
    const next = [...latest.current] as ServiceWorkWaitDraft;
    next[index] = text; latest.current = next; setValues(next); onExpandedChange(true);
    try {
      const patch = updateServiceWorkWait(template.current, next, resources, newTimingId);
      template.current = { ...template.current, ...patch };
      submitted.current = JSON.stringify(patch);
      setError(""); onValidityChange(""); onApply(patch);
    } catch (failure) {
      const message = (failure as Error).message;
      setError(message); onValidityChange(message);
    }
  };
  const editable = readServiceWorkWait(service).editable;
  const total = serviceWorkWaitTotal(values);
  const labels = [label("TRABAJO INICIAL", "INITIAL WORK"), label("ESPERA DEL CLIENTE", "CLIENT WAIT"), label("TRABAJO FINAL", "FINAL WORK")];
  return <View testID="service-work-wait" style={{ width: "100%", marginTop: 6, gap: 8 }}>
    <TouchableOpacity testID="service-work-wait-toggle" accessibilityRole="button" accessibilityState={{ expanded }}
      onPress={() => onExpandedChange(!expanded)} style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6 }}>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}
        style={{ flex: 1, minWidth: 0, color: TEXT, fontWeight: "700", fontSize: 12 }}>{label("TRABAJO CON ESPERA DEL CLIENTE", "WORK WITH CLIENT WAIT")}</Text>
      <Feather name={expanded ? "chevron-up" : "chevron-down"} size={24} color={TEXT} />
    </TouchableOpacity>
    {expanded && (editable ? <>
      <View testID="service-work-wait-fields" style={{ flexDirection: "row", alignItems: "stretch", gap: 6 }}>
        {labels.map((title, index) => <View key={index} style={{ flex: 1, minWidth: 0, gap: 4, justifyContent: "space-between" }}>
          <Text style={{ minHeight: 28, color: TEXT, fontSize: 11, lineHeight: 14, fontWeight: "700", textAlign: "center" }}>{title}</Text>
          <View style={{ minHeight: 44, flexDirection: "row", alignItems: "center", paddingHorizontal: 6, gap: 2, borderWidth: 1, borderColor: "#9CA3AF", borderRadius: 8, backgroundColor: "#FFFFFF" }}>
            <TextInput testID={"service-work-wait-" + index} accessibilityLabel={title + label(" en minutos", " in minutes")}
              style={{ flex: 1, minWidth: 0, minHeight: 44, paddingHorizontal: 2, paddingVertical: 8, color: TEXT, fontSize: 16, textAlign: "center" }}
              value={values[index]} onChangeText={text => edit(index, text)} keyboardType="number-pad" selectTextOnFocus
              placeholder="0" placeholderTextColor="#4B5563" returnKeyType="done" />
            <Text style={{ color: TEXT, fontSize: 12 }}>min</Text>
          </View>
        </View>)}
      </View>
      <Text testID="service-work-wait-total" style={{ color: TEXT, fontWeight: "700", fontSize: 13 }}>{label("TOTAL DEL SERVICIO", "TOTAL SERVICE TIME")}: {total === null ? "—" : total} min</Text>
      {service.timing?.configurationStatus === "pending" && <Text accessibilityLiveRegion="polite" style={{ color: GRAY, fontSize: 12 }}>{label("Pendiente de habilitar reservas.", "Pending booking activation.")}</Text>}
      {!!error && <Text accessibilityRole="alert" style={{ color: RED, fontSize: 12 }}>{error}</Text>}
    </> : <Text accessibilityRole="alert" style={{ color: RED, fontSize: 12 }}>{label("La configuración guardada se conserva; no puede reducirse a estos tres tiempos.", "The saved configuration is preserved; it cannot be reduced to these three times.")}</Text>)}
  </View>;
}

function BookingResourcesEditor({ resources, services, onSave }: { resources: BookingResource[]; services: SavedService[]; onSave: (resources: BookingResource[]) => void }) {
  const {styles:c, color:activityColor, foreground:activityForeground} = useBusinessActivityPresentation(baseConfigStyles);
  const { lang } = useLanguage();
  const label = (es: string, en: string) => lang === "en" ? en : es;
  const [open, setOpen] = useState(false), [draft, setDraft] = useState(resources), [error, setError] = useState("");
  const save = () => {
    try {
      const checked = validateBookingResources(draft);
      for (const service of services) if (service.timing) validateServiceTiming(service.timing, { resources: checked, purpose: "configuration" });
      onSave(checked); setError(""); setOpen(false);
    } catch (failure) { setError((failure as Error).message); }
  };
  return <View style={c.sectionCard}>
    <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: open }} style={{ minHeight: 40, justifyContent: "center" }} onPress={() => { if (!open) setDraft(resources); setOpen(!open); }}>
      <Text style={c.sectionLabel}>{label("Recursos para las fases (opcional)", "Phase resources (optional)")}</Text>
    </TouchableOpacity>
    {open && <View style={{ gap: 10 }}>
      <Text style={{ color: GRAY, fontSize: 12 }}>{label("Añade solo recursos reales del negocio y su cantidad disponible. La capacidad del servicio sigue indicando personas por reserva.", "Add real business resources and their available quantity. Service capacity still means people per reservation.")}</Text>
      {draft.map((resource, index) => <View key={resource.id} style={{ gap: 6 }}>
        <TextInput accessibilityLabel={label("Nombre del recurso", "Resource name")} placeholder={label("Nombre del recurso", "Resource name")} style={c.svcNameInput} value={resource.name}
          onChangeText={name => setDraft(previous => previous.map((item, i) => i === index ? { ...item, name } : item))} />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={{ color: GRAY }}>{label("Cantidad disponible", "Available quantity")}</Text>
          <TextInput accessibilityLabel={label("Cantidad disponible del recurso", "Available resource quantity")} style={[c.numInput, { minHeight: 40 }]} keyboardType="number-pad" value={resource.capacity ? String(resource.capacity) : ""}
            onChangeText={value => setDraft(previous => previous.map((item, i) => i === index ? { ...item, capacity: /^\d+$/.test(value) ? Number(value) : 0 } : item))} />
          <TouchableOpacity accessibilityRole="button" onPress={() => setDraft(previous => previous.filter((_, i) => i !== index))} style={{ padding: 8 }}><Text style={{ color: RED }}>{label("Eliminar", "Delete")}</Text></TouchableOpacity>
        </View>
      </View>)}
      <TouchableOpacity accessibilityRole="button" onPress={() => setDraft(previous => [...previous, { id: newTimingId(), name: "", capacity: 1, active: true }])} style={c.addBtn}><Text style={c.addBtnTxt}>{label("Añadir recurso", "Add resource")}</Text></TouchableOpacity>
      {!!error && <Text accessibilityRole="alert" style={{ color: RED }}>{error}</Text>}
      <TouchableOpacity accessibilityRole="button" onPress={save} style={c.addBtn}><Text style={c.addBtnTxt}>{label("Guardar recursos", "Save resources")}</Text></TouchableOpacity>
    </View>}
  </View>;
}

function StepServicios({ currentSector, saveRef }: { currentSector: Sector | null; saveRef?: StepSaveRef }) {
  const {styles:c, color:activityColor, foreground:activityForeground} = useBusinessActivityPresentation(baseConfigStyles);
  const { config, updateConfig, demo, waitForConfigSave, reloadConfig } = useBusinessConfig();
  const { t, lang } = useLanguage();
  const color = currentSector?.color ?? activityColor(BLUE);
  const photoBusinessId = demo?.businessId ?? config.businessId;
  const ownerScope: CatalogOwnerScope | undefined = demo ? {document:demo.documentKey,ownerUserId:demo.ownerUserId} : undefined;

  type LocalSvc = SavedService & { id:string; durationInput?:string; priceInput?:string };
  const manualNails=config.subId==="unas";
  const manualErrors=useRef(new Map<string,"duration"|"price">());
  const manualDraft=useRef<LocalSvc[]|null>(null);
  const inputScope=[photoBusinessId,config.subId].join(":");
  const manualScope=useRef(inputScope);
  if(manualScope.current!==inputScope){manualScope.current=inputScope;manualErrors.current.clear();manualDraft.current=null;}
  const [manualInputError,setManualInputError]=useState("");
  const serializeServices = (svcs:LocalSvc[]) => {
    if(manualNails){
      manualDraft.current=svcs;manualErrors.current.clear();
      for(const service of svcs.filter(service=>service.name.trim())){
        const values=nailsServiceInputValues(service);if(values.invalid)manualErrors.current.set(service.id,values.invalid);
      }
    }
    return svcs.filter(service=>service.name.trim()).map(service=>{
      const {name,description,duration,price,capacity,category,timing,photoUri,photoUris,catalogId}=service;
      const values=manualNails?nailsServiceInputValues(service):undefined;
      return {name,duration:values?.duration??duration,price:values?.price??price,capacity,catalogId,photoUris,
        ...(category!==undefined?{category}:{}),...(description?{description}:{}),...(timing?{timing}:{}),
        ...((demo||isSharedCatalogPhotoReference(photoUri)||isCatalogStorageReference(photoUri)||photoUri==="none")&&photoUri?{photoUri}:{})};
    });
  };
  const saveServices = useCallback((services: SavedService[]) => {
    if(manualNails&&manualErrors.current.size)return;
    const configuredServices = services.filter(service => service.name.trim());
    const checked = serializeServiceConfiguration(configuredServices, { resources: config.bookingResources ?? [] });
    const withPhotos = checked.map((service, index) => ({ ...service,
      catalogId: configuredServices[index]?.catalogId, photoUris: configuredServices[index]?.photoUris,
      ...(configuredServices[index]?.category !== undefined ? { category: configuredServices[index].category } : {}),
      ...(configuredServices[index]?.photoUri ? { photoUri: configuredServices[index].photoUri } : {}) }));
    return demo ? demo.updateConfig({ services: withPhotos }) : updateConfig({ services: withPhotos });
  }, [demo, updateConfig, config.bookingResources, manualNails]);
  const newService=(id:string):LocalSvc=>({id,name:"",duration:manualNails?0:30,price:0,capacity:1,...(manualNails?{durationInput:"",priceInput:""}:{})});
  const { draft: localSvcs, setValue: setLocalSvcs, flush, getDraft } = useConfigArrayDraft<LocalSvc,SavedService>(
    config.services,services=>{
      // An older acknowledgement cannot replace a newer incomplete manual edit.
      if(manualNails&&manualErrors.current.size&&manualDraft.current)return manualDraft.current;
      return services.length?services.map((service,index)=>({...service,id:`svc_${index}_${service.name}`,
        catalogId:demo?catalogServiceId(demo.businessId,service):service.catalogId,capacity:service.capacity??1})):[newService("svc_0")];
    },serializeServices,saveServices);
  const [timingOpen, setTimingOpen] = useState<Record<string, boolean>>({});
  const invalidTiming = useRef(new Map<string, string>());
  const isTimingOpen = (service: LocalSvc) => timingOpen[service.id] ?? false;
  const flushServices = useCallback(async () => {
    const payload=manualNails?serializeServices(getDraft()):undefined;
    const invalid=manualErrors.current.entries().next().value as [string,"duration"|"price"]|undefined;
    if(manualNails&&invalid){
      const name=getDraft().find(service=>service.id===invalid[0])?.name||"";
      const message=invalid[1]==="duration"
        ?(lang==="en"?"Enter a positive whole-minute duration for ":"Escribe una duración en minutos enteros mayor que cero para ")+name+"."
        :(lang==="en"?"Enter the price for ":"Escribe el precio de ")+name+(lang==="en"?"; enter 0 for a free service.":"; escribe 0 si es gratuito.");
      setManualInputError(message);throw new Error(message);
    }
    const error=invalidTiming.current.values().next().value;if(error)throw new Error(error);
    setManualInputError("");await flush();
    if(payload){
      const current=demo?demo.getSnapshot().config.services:config.services;
      // Entering explicit 0 can leave the numeric signature unchanged after a blocked incomplete draft.
      const comparable=payload.map((service,index)=>current[index]?.catalogId===undefined?{...service,catalogId:undefined}:service);
      const signature=(value:unknown)=>JSON.stringify(value,(_key,entry)=>entry&&typeof entry==="object"&&!Array.isArray(entry)?Object.fromEntries(Object.entries(entry).sort(([a],[b])=>a.localeCompare(b))):entry);
      if(signature(comparable)!==signature(current))await saveServices(payload);
    }
  },[flush,getDraft,manualNails,lang,demo,config.services,saveServices]);
  const associatedCatalog = useServiceComplementCatalog(photoBusinessId, !!demo, true);
  useStepSave(saveRef, flushServices);
  useEffect(() => {
    for (const id of invalidTiming.current.keys()) if (!localSvcs.some(service => service.id === id)) invalidTiming.current.delete(id);
  }, [localSvcs]);

  // ── OCR import state ────────────────────────────────────────────────────────
  const menuImport = catalogKindForActivity(config.sectorId,config.subId)==="product";
  const [menuSelectionId,setMenuSelectionId] = useState<string>();
  const [ocrVisible,   setOcrVisible]   = useState(false);
  const [ocrIsUrl,     setOcrIsUrl]     = useState(false);
  const [ocrIsAi, setOcrIsAi] = useState(false);
  const [goAiAvailable, setGoAiAvailable] = useState(false);
  const [goAiReason,setGoAiReason]=useState<string>();
  const [goAiChecking,setGoAiChecking]=useState(false);
  const aiCapabilityGeneration = useRef(0);
  const [ocrFile, setOcrFile] = useState<{ source: "image" | "pdf"; mime: string; content_base64: string } | null>(null);

  const patchSvc = (id: string, patch: Partial<LocalSvc>) =>
    setLocalSvcs(prev => prev.map(s => s.id === id ? { ...s, ...patch } : s));

  const removeSvc = (id: string) => {
    invalidTiming.current.delete(id);
    Haptics.selectionAsync().catch(() => {});
    setLocalSvcs(prev => prev.filter(s => s.id !== id));
  };
  const addSvc = () => {
    Haptics.selectionAsync().catch(() => {});
    setLocalSvcs(prev => [...prev, newService(`svc_${Date.now()}`)]);
  };

  const sources = useCatalogSources([photoBusinessId,ownerScope?.ownerUserId,ownerScope?.document].join(":"), {
    check: async (source, forAi) => {
      if (forAi) return;
      const capability = await catalogImportCapabilities(photoBusinessId ?? "", ownerScope);
      if (!capability[source]) throw new Error(source === "image"
        ? "La lectura de fotografías no está disponible en este momento." : "La lectura de PDF no está disponible en este momento.");
    },
    onFile: (file, forAi) => {
      setOcrFile(file);
      if(forAi) setMenuSelectionId("xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,c=>{const n=Math.floor(Math.random()*16);return(c==="x"?n:n&3|8).toString(16);}));
      if (!forAi) { setOcrIsAi(false); setOcrIsUrl(false); setOcrVisible(true); }
    },
    onCameraOpen: forAi => { if(!forAi)setOcrFile(null); setOcrIsAi(forAi); setOcrIsUrl(false); setOcrVisible(true); },
    onCameraCancel: forAi => { if (!forAi) setOcrVisible(false); },
  });
  const openImage = (camera: boolean, forAi = false) => sources.image(camera, forAi);
  const handlePdfImport = (forAi = false) => sources.pdf(forAi);

  const handleGoAiImport = async (keepSelectedFile = false) => {
    const generation = ++aiCapabilityGeneration.current;
    if(!keepSelectedFile) {setOcrFile(null);setMenuSelectionId(undefined);}
    setGoAiAvailable(false);
    setGoAiChecking(true);setGoAiReason(undefined);
    setOcrIsUrl(false);
    setOcrIsAi(true);
    setOcrVisible(true);
    try {
      const capability = await catalogImportCapabilities(photoBusinessId ?? "",ownerScope,true);
      if (generation === aiCapabilityGeneration.current) {setGoAiAvailable(capability.goAi === true);setGoAiReason(capability.goAiReason);}
    } catch { if(generation===aiCapabilityGeneration.current)setGoAiReason("unavailable"); }
    finally {if(generation===aiCapabilityGeneration.current)setGoAiChecking(false);}
  };

  // ── OCR: import confirmed services ──────────────────────────────────────────
  const handleOcrImport = async (newServices: CatalogImportService[]) => {
    // Product import is independent of unfinished booking-service duration/resource drafts.
    // Their editor and pending validation stay intact; importing a dish never saves a reservation service.
    const includesServices = newServices.some(row=>row.kind!=="product");
    if(demo) {
      if(includesServices) await flushServices();
      await demo.transformConfig(current=>mergeReviewedBusinessCatalog(current,newServices,demo.businessId));
      setOcrVisible(false);setOcrFile(null);return;
    }
    if (!config.businessId || !waitForConfigSave || !reloadConfig) throw new Error("Selecciona una empresa real antes de importar.");
    if(includesServices) await flushServices();
    await waitForConfigSave(config.businessId);
    const result = await confirmCatalogImport(config.businessId, newServices.map(service => ({
      name: service.name, description: service.description ?? "", price: service.price,
      duration: service.duration, capacity: 1, kind: service.kind, category: service.category, variant: service.variant, updateName:service.updateName,
      menuSectionOrder:service.menuSectionOrder, menuItemOrder:service.menuItemOrder, menuSourceOrder:service.menuSourceOrder,
      categoryConfirmed:service.categoryConfirmed,
    })));
    reloadConfig();
    setOcrIsUrl(false);
    setOcrIsAi(false);
    setOcrFile(null);
    setOcrVisible(false);
    if (result.imported === 0 && !result.updated) Alert.alert("Sin cambios", "Los servicios seleccionados ya están en el catálogo de esta empresa.");
  };

  return (
    <View>
      {config.sectorId !== "alimentacion" && <>
      <View style={c.sectionCard}>
        <Text style={c.sectionLabel}>{t("biz_services_offered")}</Text>
        {!!associatedCatalog.error &&
          <Text accessibilityRole="alert" style={{ color: "#B91C1C", fontSize: 12 }}>{associatedCatalog.error}</Text>}

        {manualNails&&!!manualInputError&&<Text testID="nails-service-input-error" accessibilityRole="alert" style={{color:RED,fontSize:12}}>{manualInputError}</Text>}
        {localSvcs.map((svc, idx) => (
          <View key={svc.id} testID={"service-card-" + idx} style={[c.svcRow, { borderColor: color }]}>
            <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}><TextInput
              testID={"service-name-" + idx}
              style={[c.svcNameInput, { textAlign: "center", flex: 1, minWidth: 0 }]}
              value={trSector(svc.name, lang)}
              onChangeText={v => patchSvc(svc.id, { name: v })}
              onBlur={() => { void (manualNails?flushServices():flush()).catch(() => {}); }}
              placeholder={idx === 0 ? t("biz_service_placeholder_first") : t("biz_service_placeholder")}
              placeholderTextColor={DIM}
              returnKeyType="done"
            />
            {!!photoBusinessId && <CatalogPhotoButton id={svc.id} businessId={photoBusinessId} title={svc.name} type={config.subId ?? ""} photoUri={svc.photoUri} demo={!!demo} ownerScope={ownerScope} photoUris={svc.photoUris} onChange={async(value,photos) => {patchSvc(svc.id, { photoUri: value, photoUris:photos });await flushServices();}} />}</View>
            {config.subId === "peluqueria" && <TextInput style={[c.svcNameInput, { fontSize: 13 }]} value={svc.category ?? ""}
              onChangeText={category => patchSvc(svc.id, { category })} onBlur={() => { void (manualNails?flushServices():flush()).catch(() => {}); }}
              accessibilityLabel={lang === "en" ? "Service category" : "Categoría del servicio"}
              placeholder={lang === "en" ? "Category" : "Categoría"} placeholderTextColor={DIM} />}
            {(config.subId !== "peluqueria" || svc.description !== undefined) && <TextInput style={[c.svcNameInput, { fontSize: 13 }]} value={svc.description ?? ""} onChangeText={description => patchSvc(svc.id, { description })}
              accessibilityLabel={config.subId === "peluqueria" ? (lang === "en" ? "Service description (optional)" : "Descripción del servicio (opcional)") : (lang === "en" ? "Complementary service (optional)" : "Servicio complementario (opcional)")}
              onBlur={() => { void (manualNails?flushServices():flush()).catch(() => {}); }} placeholder={config.subId === "peluqueria" ? (lang === "en" ? "Service description (optional)" : "Descripción del servicio (opcional)") : (lang === "en" ? "Complementary service (optional)" : "Servicio complementario (opcional)")} placeholderTextColor={DIM} />}
            <View style={c.svcMeta}>
              {!isTimingOpen(svc) && <View style={c.numBox}>
                <TextInput
                  style={[c.numInput, { minWidth: 0 }]}
                  testID={"service-duration-"+idx}
                  accessibilityLabel={(lang==="en"?"Duration in minutes: ":"Duración en minutos: ")+svc.name}
                  placeholder={manualNails?(lang==="en"?"Duration":"Duración"):undefined}
                  value={manualNails?svc.durationInput??String(svc.duration):String(svc.duration)}
                  editable={svc.timing?.mode !== "phases"}
                  onChangeText={v => patchSvc(svc.id, manualNails?{durationInput:v,duration:parseNailsDurationInput(v)??svc.duration}:{duration:/^\d+$/.test(v.trim())?Number(v):0})}
                  onBlur={() => { void (manualNails?flushServices():flush()).catch(() => {}); }}
                  selectTextOnFocus
                  keyboardType="numeric"
                  returnKeyType="done"
                />
                <Text style={c.numUnit}>min</Text>
              </View>}
              <View style={c.numBox}>
                <TextInput
                  style={[c.numInput, { minWidth: 0 }]}
                  testID={"service-price-"+idx}
                  accessibilityLabel={(lang==="en"?"Service price: ":"Precio del servicio: ")+svc.name}
                  value={manualNails?svc.priceInput??String(svc.price):svc.price?String(svc.price):""}
                  onChangeText={v => patchSvc(svc.id,manualNails?{priceInput:v,price:parseNailsPriceInput(v)??svc.price}:{price:parseFloat(v)||0})}
                  onBlur={() => { void (manualNails?flushServices():flush()).catch(() => {}); }}
                  selectTextOnFocus
                  keyboardType="numeric"
                  returnKeyType="done"
                  placeholder={manualNails?(lang==="en"?"Price":"Precio"):"0"}
                  placeholderTextColor={DIM}
                />
                <Text style={c.numUnit}>€</Text>
              </View>
              <View style={c.numBox}>
                <TextInput
                  style={[c.numInput, { minWidth: 0 }]}
                  value={String(svc.capacity ?? 1)}
                  onChangeText={v => patchSvc(svc.id, { capacity: parseInt(v) || 1 })}
                  onBlur={() => { void (manualNails?flushServices():flush()).catch(() => {}); }}
                  selectTextOnFocus
                  keyboardType="numeric"
                  returnKeyType="done"
                />
                <Text style={c.numUnit}>cap</Text>
              </View>
              {localSvcs.length > 1 && (
                <TouchableOpacity onPress={() => removeSvc(svc.id)} hitSlop={8} activeOpacity={0.7}>
                  <Feather name="x" size={16} color={DIM} />
                </TouchableOpacity>
              )}
            </View>
            {!!svc.name.trim() &&
              <ServiceAssociatedProducts serviceName={svc.name} catalog={associatedCatalog} beforeSave={flushServices} />}
            <ServiceTimingEditor service={svc} resources={config.bookingResources ?? []} expanded={isTimingOpen(svc)}
              onExpandedChange={expanded => setTimingOpen(previous => ({ ...previous, [svc.id]: expanded }))}
              onApply={patch => patchSvc(svc.id,manualNails?{...patch,durationInput:String(patch.duration)}:patch)}
              onValidityChange={message => { if (message) invalidTiming.current.set(svc.id, message); else invalidTiming.current.delete(svc.id); }} />
          </View>
        ))}

        <TouchableOpacity onPress={addSvc} activeOpacity={0.8} style={c.addBtn}>
          <Feather name="plus" size={14} color={activityColor(BLUE)} />
          <Text style={c.addBtnTxt}>{t("biz_add_service_btn")}</Text>
        </TouchableOpacity>
        {config.subId === "peluqueria" && config.hairCatalogReviewRequired && <TouchableOpacity testID="hair-catalog-confirm"
          accessibilityRole="button" onPress={() => { void (async () => {
            const rows = localSvcs.filter(service => service.name.trim());
            const names = rows.map(service => service.name.trim().toLocaleLowerCase());
            if (!rows.length || new Set(names).size !== names.length || rows.some(service =>
              !Number.isInteger(service.duration) || service.duration < 1 || !Number.isFinite(service.price) || service.price < 0
              || !Number.isInteger(service.capacity ?? 1) || (service.capacity ?? 1) < 1))
              throw new Error(lang === "en" ? "Check names, prices, durations and capacity."
                : "Revisa nombres, precios, duraciones y capacidad.");
            await flushServices();
            updateConfig({ hairCatalogReviewRequired: false });
          })().catch(error => Alert.alert(lang === "en" ? "Catalogue not confirmed" : "Catálogo sin confirmar",
            error instanceof Error ? error.message : String(error))); }}
          style={[c.addBtn, { minHeight: 48, borderColor: GREEN }]}>
          <Feather name="check-circle" size={16} color={GREEN} />
          <Text style={[c.addBtnTxt, { color: GREEN }]}>{lang === "en" ? "Confirm reviewed catalogue" : "Confirmar catálogo revisado"}</Text>
        </TouchableOpacity>}
        {config.subId === "peluqueria" && config.hairCatalogReviewRequired && <Text style={{ color: GRAY, fontSize: 12, marginTop: 5 }}>
          {lang === "en" ? "Check provisional prices: 0 € means a free service when published."
            : "Revisa los precios provisionales: 0 € significa servicio gratuito al publicar."}
        </Text>}
      </View>

      {!demo && <BookingResourcesEditor resources={config.bookingResources ?? []} services={localSvcs}
        onSave={bookingResources => updateConfig({ bookingResources })} />}

      </>}
      {config.sectorId === "alimentacion" && <Text style={{color:TEXT}}>Catálogo opcional. También puedes admitir encargos escritos por el cliente.</Text>}

      {/* ── OCR Import section ───────────────────────────────────────────────── */}
      <View style={c.importCard}>
        {/* Divider */}
        <View style={c.importDividerRow}>
          <View style={c.importDividerLine} />
          <Text style={c.importDividerTxt}>{menuImport ? (lang==="en"?"Read your menu":"Leer tu carta") : t("biz_import_from_price_list")}</Text>
          <View style={c.importDividerLine} />
        </View>

        <GoPressable testID="service-import-go-ai" disabled={sources.busy} accessibilityRole="button"
          onPress={()=>handleGoAiImport()}
          accessibilityLabel={lang==="en"?"GO IA · import catalogue":"GO IA · incorporar catálogo"}
          style={{alignSelf:"center",width:76,height:76,borderRadius:38,marginTop:8,alignItems:"center",justifyContent:"center"}}>
          <GoAiIdentity size={76}/>
        </GoPressable>

      </View>

      <CatalogProductsEditor catalog={associatedCatalog} beforeSave={flushServices} />
      {!!sources.error && !ocrVisible && <Text accessibilityRole="alert" style={{color: "#B91C1C"}}>{sources.error}</Text>}
      {/* OCR Review Sheet */}
      {<GoOcrImportSheet
        visible={ocrVisible}
        sourceFile={ocrFile}
        isUrl={ocrIsUrl}
        isAi={ocrIsAi}
        automaticMenu
        selectionId={menuSelectionId}
        aiAvailable={goAiAvailable}
        availabilityReason={goAiReason}
        availabilityBusy={goAiChecking}
        catalogContext={config.businessName}
        onRefreshAvailability={()=>handleGoAiImport(true)}
        onTryAi={()=>handleGoAiImport(true)}
        cameraMode={sources.camera}
        sourceBusy={sources.preparing}
        inputBusy={sources.busy}
        sourceError={sources.error}
        onCameraCaptured={sources.capture}
        onCameraClose={sources.closeCamera}
        onChooseAiCamera={() => openImage(true, true)}
        onChooseAiImage={() => openImage(false, true)}
        onChooseAiPdf={() => handlePdfImport(true)}
        onRemoveAiFile={() => setOcrFile(null)}
        defaultKind={catalogKindForActivity(config.sectorId, config.subId)}
        businessId={photoBusinessId ?? ""}
        ownerScope={ownerScope}
        existingServices={[...config.services,...associatedCatalog.items.filter(item=>item.catalogKind==="product").map(item=>({
          name:item.title,price:item.price,duration:0,catalogId:item.id,category:String(item.catalogMetadata?.category??""),
          menuSectionOrder:typeof item.catalogMetadata?.menuSectionOrder==="number"?item.catalogMetadata.menuSectionOrder:undefined,
          menuItemOrder:typeof item.catalogMetadata?.menuItemOrder==="number"?item.catalogMetadata.menuItemOrder:undefined,
          menuSourceOrder:typeof item.catalogMetadata?.menuSourceOrder==="number"?item.catalogMetadata.menuSourceOrder:undefined,
          categoryConfirmed:item.catalogMetadata?.categoryConfirmed===true,
        }))]}
        onClose={() => { sources.cancel(); setMenuSelectionId(undefined); aiCapabilityGeneration.current++; setOcrVisible(false); setOcrIsUrl(false); setOcrIsAi(false); setOcrFile(null); }}
        onImport={handleOcrImport}
      />}
    </View>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// PASO 5 — RESERVAS
// ═══════════════════════════════════════════════════════════════════════════════

/** Loaded only for food; ordinary wizard steps retain their original hooks and timing. */
function StepPickup({color}:{color:string}) {
  const {config}=useBusinessConfig();
  const {remoteInternalAccess}=useBookingModulePublication(true);
  return remoteInternalAccess && config.businessId
    ? <PickupBusinessPanel key={config.businessId} businessId={config.businessId} color={color}/>
    : <Text>La recogida está pendiente de habilitación interna.</Text>;
}

function StepReservas({ saveRef }: { saveRef: StepSaveRef }) {
  const {styles:c, color:activityColor, foreground:activityForeground} = useBusinessActivityPresentation(baseConfigStyles);
  const { t, lang } = useLanguage();
  const { config, updateConfig } = useBusinessConfig();
  const admin = useAdminAccess();
  const restaurant = config.subId === "restaurante" && admin.allowed && !admin.checking;
  const [tableDuration,setTableDuration] = useState(String(config.restaurantBooking?.durationMinutes ?? ""));
  const [tableBuffer,setTableBuffer] = useState(String(config.restaurantBooking?.bufferMinutes ?? 0));
  const [policyDraft, setPolicyDraft] = useState(config.paymentPolicy);
  const [percentDraft, setPercentDraft] = useState(String(config.bookingDepositPercent ?? ""));
  useEffect(() => { setPolicyDraft(config.paymentPolicy); setPercentDraft(String(config.bookingDepositPercent ?? ""));
    setTableDuration(String(config.restaurantBooking?.durationMinutes ?? ""));setTableBuffer(String(config.restaurantBooking?.bufferMinutes ?? 0)); }, [config.businessId]);
  useEffect(() => {
    saveRef.current = async () => {
      if (restaurant && tableDuration.trim()) {
        const duration=Number(tableDuration),buffer=Number(tableBuffer);
        if(!/^\d+$/.test(tableDuration)||!Number.isInteger(duration)||duration<1||duration>1440
          ||!/^\d+$/.test(tableBuffer)||!Number.isInteger(buffer)||buffer<0||buffer>240)
          throw new Error(lang==="en"?"Check booking duration and the gap between tables.":"Revisa la duración de la reserva y el margen entre turnos.");
        updateConfig({restaurantBooking:{...config.restaurantBooking,version:1,durationMinutes:duration,bufferMinutes:buffer}});
      }
      if (policyDraft === 2) updateConfig({ paymentPolicy: 2, bookingDepositPercent: parsePartialBookingPercent(percentDraft) });
    };
    return () => { saveRef.current = null; };
  }, [saveRef, policyDraft, percentDraft, updateConfig, restaurant,tableDuration,tableBuffer,config.restaurantBooking,lang]);
  const PAYMENT_OPTS = buildPaymentOptsCfg(t);
  const CANCEL_OPTS  = buildCancelOptsCfg(t);
  const sinPago = policyDraft === 0;

  return (
    <View>
      {restaurant&&<View style={[c.sectionCard,{gap:8}]}>
        <Text style={c.policyLabel}>{lang==="en"?"Table reservations · duration (minutes)":"Reservas por mesa · duración (minutos)"}</Text>
        <TextInput testID="restaurant-booking-duration" accessibilityLabel={lang==="en"?"Booking duration in minutes":"Duración de la reserva en minutos"}
          value={tableDuration} onChangeText={setTableDuration} keyboardType="number-pad" style={{backgroundColor:"#fff",color:"#000",padding:10,borderWidth:1,borderRadius:8}}/>
        <Text style={c.policyLabel}>{lang==="en"?"Gap between reservations (minutes)":"Margen entre reservas (minutos)"}</Text>
        <TextInput testID="restaurant-booking-buffer" accessibilityLabel={lang==="en"?"Gap between reservations":"Margen entre reservas"}
          value={tableBuffer} onChangeText={setTableBuffer} keyboardType="number-pad" style={{backgroundColor:"#fff",color:"#000",padding:10,borderWidth:1,borderRadius:8}}/>
      </View>}
      {restaurant&&config.businessId&&<PickupBusinessPanel key={config.businessId} businessId={config.businessId} color={activityColor(GOLD)} activity="restaurant"/>}
      <PolicySection
        title={t("biz_booking_type")}
        opts={PAYMENT_OPTS}
        value={policyDraft}
        onChange={v => { setPolicyDraft(v); if (v !== 2) updateConfig({ paymentPolicy: v }); }}
        color={activityColor(GOLD)}
      />

      {policyDraft === 2 && <View style={[c.sectionCard, { paddingVertical: 10 }]}>
        <BookingDepositSplitRow lang={lang} value={percentDraft} onChangeText={value => {
            setPercentDraft(value);
            let percent: number;
            try { percent = parsePartialBookingPercent(value); } catch { return; }
            updateConfig({ paymentPolicy: 2, bookingDepositPercent: percent });
          }} />
      </View>}

      {sinPago ? (
        <View style={[c.sectionCard, { flexDirection: "row", alignItems: "center", gap: 12 }]}>
          <View style={[c.policyIcon, { backgroundColor: GREEN + "15" }]}>
            <Feather name="check-circle" size={18} color={GREEN} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[c.policyLabel, { color: GREEN }]}>{t("biz_free_cancellation")}</Text>
            <Text style={c.policySub}>{t("biz_no_prepay_no_refund")}</Text>
          </View>
        </View>
      ) : (
        <PolicySection
          title={t("biz_cancellations")}
          opts={CANCEL_OPTS}
          value={config.cancelPolicy}
          onChange={v => updateConfig({ cancelPolicy: v })}
          color={activityColor(GREEN)}
        />
      )}

    </View>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// PASO 7 — PLANO (abre módulo real PlanoEmpresaScreen)
// ═══════════════════════════════════════════════════════════════════════════════

function StepPlano({
  currentSector,
  onOpenEditor,
}: {
  currentSector: Sector | null;
  onOpenEditor:  () => void | Promise<void>;
}) {
  const {styles:c, color:activityColor, foreground:activityForeground} = useBusinessActivityPresentation(baseConfigStyles);
  const { t } = useLanguage();
  const admin = useAdminAccess(), goView = useGoView();
  const [realistic, setRealistic] = useState(false);
  const color = currentSector?.color ?? activityColor(PURPLE);

  return (
    <View style={{ paddingTop: 4 }}>
      <GoPressable
        testID="business-open-floor-editor"
        onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); return onOpenEditor(); }}
        style={[c.bigBtn, { backgroundColor: color }]}
      >
        <Feather name="map" size={20} color={activityForeground} />
        <Text style={[c.bigBtnTxt,{color:activityForeground}]}>{t("biz_layout_btn")}</Text>
      </GoPressable>
      {__DEV__ && admin.allowed && admin.isOwner && !admin.checking && goView.isBusinessPreview && <GoPressable testID="business-open-realistic-3d" onPress={() => setRealistic(true)} style={[c.bigBtn, { backgroundColor: color }]}>
        <Feather name="box" size={20} color={activityForeground} /><Text style={[c.bigBtnTxt,{color:activityForeground}]}>Modo realista 3D</Text>
      </GoPressable>}
      {realistic && <RealisticBookingPanel onClose={() => setRealistic(false)} />}
    </View>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// PASO 7 — PUBLICAR
// ═══════════════════════════════════════════════════════════════════════════════

function StepPublicar({
  onOpenVerificacion,
  onGoToStep,
  onGoToActivity,
}: {
  onOpenVerificacion?: () => void;
  onGoToStep?:         (step: StepKey) => void | Promise<unknown>;
  onGoToActivity?:     () => void | Promise<unknown>;
}) {
  const {styles:c, color:activityColor, foreground:activityForeground} = useBusinessActivityPresentation(baseConfigStyles);
  const { config, demo } = useBusinessConfig();
  const { t, lang } = useLanguage();
  const [copied, setCopied] = useState(false);
  const commercialQr = useCommercialBusinessLink(config.businessId, !!demo);
  const [physicalReference, setPhysicalReference] = useState("");
  const [physicalPreview, setPhysicalPreview] = useState<PhysicalQrPreview | null>(null);
  const [physicalBusy, setPhysicalBusy] = useState(false);
  const [supplierUrl, setSupplierUrl] = useState<string | null>(null);
  const physicalBusinessRef = useRef(config.businessId);
  const physicalCodeRef = useRef(physicalReference);
  physicalBusinessRef.current = config.businessId;
  physicalCodeRef.current = physicalReference;
  useEffect(() => { setPhysicalReference(""); setPhysicalPreview(null); }, [config.businessId]);
  useEffect(() => {
    if (demo || !commercialQr.url) { setSupplierUrl(null); return; }
    let current = true;
    void getCommercialSupplierUrl().then(url => { if (current) setSupplierUrl(url); });
    return () => { current = false; };
  }, [demo, commercialQr.url]);

  const previewPhysical = async () => {
    if (!config.businessId || !isCloudId(config.businessId) || physicalBusy) return;
    setPhysicalBusy(true); setPhysicalPreview(null);
    try {
      const who = await captureAuthIdentity();
      if (!who) throw Error("auth");
      const preview = await previewPhysicalQr(config.businessId, physicalReference.trim(), who.userId);
      if (!await isAuthIdentityCurrent(who)) throw Error("auth");
      if (physicalBusinessRef.current !== config.businessId || physicalCodeRef.current !== physicalReference) return;
      setPhysicalPreview(preview);
    } catch { Alert.alert(lang === "en" ? "Physical QR" : "QR físico", lang === "en" ? "The code could not be checked." : "No se ha podido comprobar el código."); }
    finally { setPhysicalBusy(false); }
  };
  const confirmPhysical = () => {
    if (!config.businessId || !physicalPreview?.canAssign || physicalBusy) return;
    const targetBusinessId = config.businessId;
    const targetReference = physicalReference.trim();
    Alert.alert(lang === "en" ? "Assign physical QR" : "Asignar QR físico", `${physicalPreview.inventoryId} · ${config.businessName}`, [
      { text: lang === "en" ? "Cancel" : "Cancelar", style: "cancel" },
      { text: lang === "en" ? "Assign" : "Asignar", onPress: () => { void (async () => {
        if (physicalBusinessRef.current !== targetBusinessId || physicalCodeRef.current.trim() !== targetReference) return;
        setPhysicalBusy(true);
        try {
          const who = await captureAuthIdentity();
          if (!who) throw Error("auth");
          await assignPhysicalQr(targetBusinessId, targetReference, who.userId);
          if (!await isAuthIdentityCurrent(who)) throw Error("auth");
          setPhysicalPreview({ ...physicalPreview, state: "assigned", canAssign: false, assignedHere: true });
        } catch { Alert.alert(lang === "en" ? "Physical QR" : "QR físico", lang === "en" ? "Assignment was not confirmed." : "No se ha confirmado la asignación."); }
        finally { setPhysicalBusy(false); }
      })(); } },
    ]);
  };

  const currentSector = SECTORS.find(s => s.id === config.sectorId);
  const currentSub    = currentSector?.subs.find(s => s.id === config.subId);

  const handleShare = async () => {
    if (demo) { blockDemoExternal(lang); return; }
    if (!commercialQr.url) return;
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      await Share.share({ message: `Reserva en mi negocio a través de GO:\n${commercialQr.url}`, url: commercialQr.url, title: "Reservar en GO" });
    } catch {}
  };
  const handleCopy = async () => {
    if (demo) { blockDemoExternal(lang); return; }
    if (!commercialQr.url) return;
    try {
      await Clipboard.setStringAsync(commercialQr.url);
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {}
  };
  const handlePoster = async () => {
    if (!commercialQr.url || !config.businessId) return;
    try {
      const who = await captureAuthIdentity();
      if (!who) throw Error("auth");
      await shareCommercialPoster("business", config.businessId, who.userId);
    } catch {
      Alert.alert(lang === "en" ? "Poster unavailable" : "Cartel no disponible", lang === "en" ? "The A6 poster could not be shared." : "No se ha podido compartir el cartel A6.");
    }
  };

  const includesFloorPlan = businessActivityUsesFloorPlan(config.sectorId);
  // step: key del paso operativo al que navega; la actividad se edita en su selector.
  const summaryItems: {
    icon:    keyof typeof Feather.glyphMap;
    label:   string;
    value:   string;
    ok:      boolean;
    step:    StepKey | "activity" | null;
  }[] = [
    {
      icon:  "briefcase",
      label: t("biz_cfg_step_name"),
      value: config.businessName?.trim() || t("no_name"),
      ok:    !!(config.businessName?.trim()),
      step:  "nombre",
    },
    {
      icon:  "tag",
      label: t("biz_step_actividad_label"),
      value: currentSector
        ? `${currentSector.emoji} ${getSectorLabel(currentSector, lang)}${currentSub ? ` · ${getSubName(currentSub, lang)}` : ""}`
        : t("biz_no_sector"),
      ok:    !!config.sectorId,
      step:  "activity",
    },
    {
      icon:  "map-pin",
      label: t("biz_cfg_step_location"),
      value: config.address?.trim() || (lang === "en" ? "No location" : "Sin ubicación"),
      ok:    !!config.address?.trim() || !!config.coordinates,
      step:  "ubicacion",
    },
    {
      icon:  "clock",
      label: t("biz_cfg_step_schedule"),
      value: `${config.activeDays.length} ${config.activeDays.length !== 1 ? t("biz_days") : t("biz_day")} · ${config.openFrom}–${config.openTo}`,
      ok:    config.activeDays.length > 0,
      step:  "horario",
    },
    {
      icon:  "list",
      label: t("biz_cfg_step_services"),
      value: config.services.length > 0
        ? config.services.slice(0, 3).map(s => trSector(s.name, lang)).join(", ") + (config.services.length > 3 ? ` +${config.services.length - 3}` : "")
        : t("biz_no_services"),
      ok:    config.services.length > 0,
      step:  "servicios",
    },
    {
      icon:  "layers",
      label: t("biz_cfg_step_staff"),
      value: (() => {
        const n = config.plantillaItems.reduce((s, it) => s + it.count, 0);
        return config.plantillaItems.length > 0
          ? `${n} ${n !== 1 ? t("biz_stations") : t("biz_station")}`
          : t("biz_no_spaces");
      })(),
      ok:    config.plantillaItems.length > 0,
      step:  "espacios",
    },
    ...(PEOPLE_SECTORS.has(SUB_TO_SECTOR[config.subId ?? ""] ?? "") ? [{
      icon:  "users" as const,
      label: t("biz_staff_label"),
      value: (() => {
        const names = config.plantillaItems.flatMap(it => it.staffNames?.filter(n => n.trim()) ?? []);
        if (names.length > 0) {
          return names.length <= 3
            ? names.join(", ")
            : `${names.slice(0, 3).join(", ")} +${names.length - 3}`;
        }
        const total = config.plantillaItems.reduce((s, it) => s + it.count, 0);
        return total > 0 ? `${total} ${total !== 1 ? t("biz_professionals_pl") : t("biz_professional")}` : t("biz_no_professionals");
      })(),
      ok:    config.plantillaItems.flatMap(it => it.staffNames?.filter(n => n.trim()) ?? []).length > 0,
      step:  "espacios" as StepKey,
    }] : []),
    ...(includesFloorPlan ? [{
      icon:  "map" as const,
      label: t("biz_cfg_step_plan"),
      value: t("biz_view_edit_layout"),
      ok:    demo ? !!demo.getSnapshot().plan?.elements.length : (config.completedSteps ?? []).includes(6),
      step:  "plano" as StepKey,
    }] : []),
    {
      icon:  "shield",
      label: t("biz_cfg_step_bookings"),
      value: ([t("biz_free_booking"), t("biz_prepay"), t("biz_partial_payment")] as const)[config.paymentPolicy ?? 0] ?? t("biz_not_configured"),
      ok:    (config.completedSteps ?? []).includes(5),
      step:  "reservas",
    },
  ];

  const handleSummaryTap = (step: StepKey | "activity" | null) => {
    Haptics.selectionAsync().catch(() => {});
    if (step === "activity") return onGoToActivity?.();
    if (step) return onGoToStep?.(step);
  };

  return (
    <View>
      {/* Summary — cada fila es navegable */}
      <View style={c.sectionCard}>
        <Text style={c.sectionLabel}>{t("biz_summary_review_title")}</Text>
        <Text style={{ fontSize: 11, color: DIM, marginBottom: 12 }}>
          {t("biz_summary_review_hint")}
        </Text>
        {summaryItems.map(item => (
          <GoPressable
            key={item.label}
            testID={`config-summary-${item.step ?? "status"}`}
            accessibilityRole={item.step !== null ? "button" : undefined}
            disabled={item.step === null}
            onPress={() => handleSummaryTap(item.step)}
            style={[
              c.summaryRow,
              { borderColor: item.ok ? activityColor(BLUE) + "55" : RED + "25", backgroundColor: item.ok ? activityColor(BLUE) + "04" : RED + "04" },
            ]}
          >
            <View style={[c.policyIcon, { backgroundColor: (item.ok ? activityColor(BLUE) : RED) + "14", width: 36, height: 36, borderRadius: 10 }]}>
              <Feather name={item.icon} size={15} color={item.ok ? activityColor(BLUE) : RED} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[c.sectionLabel, { color: GRAY, marginBottom: 1 }]}>{item.label}</Text>
              <Text style={[c.policyLabel, { fontSize: 13 }]} numberOfLines={1}>{item.value}</Text>
            </View>
            {item.step !== null
              ? <Feather name="chevron-right" size={16} color={item.ok ? activityColor(BLUE) + "99" : RED + "99"} />
              : <Feather name={item.ok ? "check-circle" : "alert-circle"} size={18} color={item.ok ? GREEN : RED} />
            }
          </GoPressable>
        ))}
      </View>

      {/* QR GO */}
      <View style={[c.sectionCard, { alignItems: "center", paddingVertical: 24 }]}>
        {commercialQr.url ? <View style={c.qrWrapper}>
          <QRCode value={commercialQr.url} size={150} backgroundColor="#FFFFFF" color="#111827" />
        </View> : null}
        <Text style={c.qrLink}>{commercialQr.url ?? (lang === "en" ? "Public booking link unavailable" : "Enlace público de reservas no disponible")}</Text>
      </View>

      <TouchableOpacity activeOpacity={0.85} disabled={!commercialQr.url} onPress={handleShare} style={[c.bigBtn, { backgroundColor: activityColor(GOLD), opacity: commercialQr.url ? 1 : 0.5 }]}>
        <Feather name="share-2" size={18} color={activityForeground} />
        <Text style={[c.bigBtnTxt,{color:activityForeground}]}>{t("biz_share_whatsapp")}</Text>
      </TouchableOpacity>

      <TouchableOpacity
        activeOpacity={0.85}
        disabled={!commercialQr.url}
        onPress={handleCopy}
        style={[c.bigBtn, { backgroundColor: copied ? GREEN : CARD, borderWidth: 1, borderColor: copied ? GREEN : BORDER, opacity: commercialQr.url ? 1 : 0.5 }]}
      >
        <Feather name={copied ? "check" : "copy"} size={18} color={copied ? "#fff" : activityColor(BLUE)} />
        <Text style={[c.bigBtnTxt, { color: copied ? "#fff" : activityColor(BLUE) }]}>
          {copied ? t("biz_link_copied") : t("biz_copy_link")}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity accessibilityRole="button" activeOpacity={0.85} disabled={!commercialQr.url}
        onPress={() => { void handlePoster(); }}
        style={[c.bigBtn, { backgroundColor: CARD, borderWidth: 1, borderColor: BORDER, opacity: commercialQr.url ? 1 : 0.5 }]}>
        <Feather name="file-text" size={18} color={activityColor(BLUE)} />
        <Text style={[c.bigBtnTxt, { color: activityColor(BLUE) }]}>{lang === "en" ? "Share A6 poster PDF" : "Compartir cartel PDF A6"}</Text>
      </TouchableOpacity>

      {!demo && isCloudId(config.businessId) && <View style={c.sectionCard}>
        <Text style={c.sectionLabel}>{lang === "en" ? "Assign physical QR" : "Asignar QR físico"}</Text>
        <Text style={{ color: GRAY, marginBottom: 8 }}>{lang === "en" ? "Enter the inventory ID printed on your support after ADMIN authorizes this company." : "Introduce el identificador del soporte después de que ADMIN autorice a esta empresa."}</Text>
        <TextInput accessibilityLabel={lang === "en" ? "Physical QR inventory ID" : "Identificador del QR físico"}
          value={physicalReference} onChangeText={value => { setPhysicalReference(value); setPhysicalPreview(null); }}
          placeholder="GO-00000001" autoCapitalize="characters" editable={!physicalBusy}
          style={{ borderWidth: 1, borderColor: BORDER, borderRadius: 10, minHeight: 44, paddingHorizontal: 12, color: TEXT }} />
        <TouchableOpacity accessibilityRole="button" disabled={physicalBusy || !physicalReference.trim()} onPress={() => { void previewPhysical(); }} style={[c.bigBtn, { backgroundColor: activityColor(BLUE), marginTop: 10, opacity: physicalBusy || !physicalReference.trim() ? 0.5 : 1 }]}>
          <Text style={[c.bigBtnTxt,{color:activityForeground}]}>{lang === "en" ? "Check code" : "Comprobar código"}</Text>
        </TouchableOpacity>
        {physicalPreview && <Text style={{ color: GRAY, marginTop: 8 }}>{physicalPreview.inventoryId} · {physicalPreview.assignedHere ? (lang === "en" ? "Assigned to this company" : "Asignado a esta empresa") : physicalPreview.canAssign ? (lang === "en" ? "Ready to assign" : "Listo para asignar") : (lang === "en" ? "Not authorized for this company" : "No autorizado para esta empresa")}</Text>}
        {physicalPreview?.canAssign && <TouchableOpacity accessibilityRole="button" disabled={physicalBusy} onPress={confirmPhysical} style={[c.bigBtn, { backgroundColor: GREEN, marginTop: 10 }]}><Text style={c.bigBtnTxt}>{lang === "en" ? "Confirm assignment" : "Confirmar asignación"}</Text></TouchableOpacity>}
      </View>}

      {!demo && supplierUrl && <TouchableOpacity accessibilityRole="link" accessibilityLabel={lang === "en" ? "Open A6 support supplier" : "Abrir proveedor de soporte A6"}
        onPress={() => { void Linking.openURL(supplierUrl).catch(() => Alert.alert(lang === "en" ? "Supplier unavailable" : "Proveedor no disponible")); }}
        style={[c.bigBtn, { backgroundColor: CARD, borderWidth: 1, borderColor: BORDER }]}>
        <Feather name="external-link" size={18} color={activityColor(BLUE)} />
        <Text style={[c.bigBtnTxt, { color: activityColor(BLUE) }]}>{lang === "en" ? "Buy A6 support externally" : "Comprar soporte A6 en proveedor externo"}</Text>
      </TouchableOpacity>}

      {!demo && onOpenVerificacion && (
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => { Haptics.selectionAsync().catch(() => {}); onOpenVerificacion(); }}
          style={[c.sectionCard, { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 4 }]}
        >
          <View style={[c.policyIcon, { backgroundColor: GOLD + "18" }]}>
            <Feather name="alert-circle" size={18} color={GOLD} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[c.policyLabel, { color: GOLD }]}>{t("biz_verify_business_btn")}</Text>
            <Text style={c.policySub}>{t("biz_verify_business_hint")}</Text>
          </View>
          <Feather name="chevron-right" size={16} color={GOLD + "99"} />
        </TouchableOpacity>
      )}
    </View>
  );
}

// ─── Shared: PolicySection ────────────────────────────────────────────────────

function PolicySection({
  title, opts, value, onChange, color,
}: {
  title:  string;
  opts:   readonly { label: string; sub: string; icon: keyof typeof Feather.glyphMap }[];
  value:  number;
  onChange: (i: number) => void;
  color:  string;
}) {
  const {styles:c, color:activityColor, foreground:activityForeground} = useBusinessActivityPresentation(baseConfigStyles);
  return (
    <View style={c.sectionCard}>
      <Text style={c.sectionLabel}>{title}</Text>
      <View style={{ gap: 8 }}>
        {opts.map((o, i) => {
          const active = value === i;
          return (
            <TouchableOpacity
              key={o.label}
              activeOpacity={0.8}
              onPress={() => { Haptics.selectionAsync().catch(() => {}); onChange(i); }}
              style={[c.policyCard, active && { borderColor: color, backgroundColor: color + "08" }]}
            >
              <View style={[c.policyIcon, { backgroundColor: color + (active ? "20" : "10") }]}>
                <Feather name={o.icon} size={18} color={color} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[c.policyLabel, active && { color, fontWeight: "700" }]}>{o.label}</Text>
                <Text style={c.policySub}>{o.sub}</Text>
              </View>
              {active && <Feather name="check-circle" size={18} color={color} />}
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const { width: SW } = Dimensions.get("window");

const baseConfigStyles = StyleSheet.create({
  root:         { flex: 1, backgroundColor: BG },
  companyNavigation: { backgroundColor: CARD },
  companyButton: { minHeight: 44, maxWidth: "100%", paddingHorizontal: 6, paddingVertical: 6, justifyContent: "center" },
  companyButtonText: { color: BLUE, fontWeight: "700", flexShrink: 1 },

  header:       {
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: 12, paddingVertical: 4,
    borderBottomWidth: 1, borderBottomColor: BORDER,
    backgroundColor: CARD,
  },
  backBtn:      { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  headerCenter: { flex: 1, minWidth: 0, alignItems: "center" },
  headerTitle:  { fontSize: 15, fontFamily: "Inter_700Bold", fontWeight: "800", color: TEXT, textAlign: "center" },
  headerSub:    { fontSize: 11, fontWeight: "600", marginTop: 1, textAlign: "center" },

  stepsBar:     {
    flexDirection: "row",
    backgroundColor: CARD,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  stepPill:     { width: 92, minHeight: 48, alignItems: "center", gap: 4, paddingHorizontal: 4 },
  stepDot:      { width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  stepDotNum:   { fontSize: 10, fontFamily: "Inter_700Bold", fontWeight: "800", color: "#fff" },
  stepPillLabel:{ fontSize: 10, lineHeight: 13, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.2, textAlign: "center" },

  contentWrap:  { flex: 1 },
  stepHeader:   {
    flexDirection: "row", alignItems: "center", gap: 12,
    marginHorizontal: 16, marginTop: 12, marginBottom: 4,
    padding: 14,
    backgroundColor: CARD, borderRadius: 16, borderWidth: 1, borderColor: BLUE + "55", borderLeftWidth: 4,
    shadowColor: "#000", shadowOpacity: 0.04, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2,
  },
  stepIconCircle:{ width: 48, height: 48, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  locationHeader: { gap: 8, marginTop: 6, marginBottom: 0, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 12 },
  locationIcon: { width: 30, height: 30, borderRadius: 9 },
  stepTitle:    { fontSize: 15, fontFamily: "Inter_700Bold", fontWeight: "800", color: TEXT, marginBottom: 2 },
  stepSubtitle: { fontSize: 12, color: GRAY, lineHeight: 16 },

  content:      { paddingHorizontal: 16, paddingTop: 12 },

  sectionCard:  {
    backgroundColor: CARD, borderRadius: 16, borderWidth: 1, borderColor: BLUE + "55",
    padding: 14, marginBottom: 12,
    shadowColor: "#000", shadowOpacity: 0.04, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2,
  },
  sectionLabel: { fontSize: 11, fontFamily: "Inter_700Bold", fontWeight: "800", color: GRAY, letterSpacing: 0.8, textTransform: "uppercase", marginBottom: 4 },
  sectionSub:   { fontSize: 12, color: DIM, lineHeight: 16, marginBottom: 8 },

  nameInput:    {
    backgroundColor: "#F3F4F6", borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 13,
    fontSize: 16, color: TEXT, fontWeight: "500",
    marginTop: 4,
  },
  contactCard: { paddingHorizontal: 8, paddingVertical: 4, marginBottom: 6 },
  contactRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 6, rowGap: 4 },
  contactType: { alignItems: "flex-start", maxWidth: "100%" },
  contactLabel: { color: TEXT, fontSize: 12, fontWeight: "700" },
  contactPrefix: {
    minHeight: 44, minWidth: 44, maxWidth: "100%", flexDirection: "row", alignItems: "center", gap: 5,
  },
  contactPrefixText: { fontSize: 13, color: TEXT, flexShrink: 1 },
  contactInput: {
    flexShrink: 1, minWidth: 104, maxWidth: "100%", minHeight: 44,
    paddingHorizontal: 8, paddingVertical: 8, marginTop: 0, marginLeft: "auto",
  },
  charCount:    { fontSize: 11, color: DIM, textAlign: "right", marginTop: 4 },

  // GPS button (Ubicación)
  gpsBtn:       {
    flexDirection: "row", alignItems: "center", gap: 8,
    paddingVertical: 11, paddingHorizontal: 16, borderRadius: 12,
    borderWidth: 1, borderColor: BLUE + "40",
    backgroundColor: BLUE + "0A", marginBottom: 12,
  },
  gpsBtnTxt:    { fontSize: 14, fontWeight: "600", color: BLUE },

  // Day picker pills (Horario)
  dayPill2:     {
    alignItems: "center", paddingHorizontal: 12, paddingVertical: 8,
    borderRadius: 12, backgroundColor: "#F3F4F6",
    borderWidth: 1, borderColor: BORDER, gap: 4,
  },
  dayPillTxt2:  { color: GRAY, fontSize: 13, fontWeight: "500" },
  dayDot:       { width: 6, height: 6, borderRadius: 3 },
  dayDotOn:     { backgroundColor: BLUE },
  dayDotOff:    { backgroundColor: "#D1D5DB" },

  // Copy schedule button
  copyBtn:      {
    flexDirection: "row", alignItems: "center", gap: 7,
    marginTop: 14, alignSelf: "flex-start",
    paddingVertical: 8, paddingHorizontal: 14,
    borderRadius: 10, borderWidth: 1,
    borderColor: PURPLE + "40", backgroundColor: PURPLE + "08",
  },
  copyBtnTxt:   { fontSize: 13, fontWeight: "500" },

  // Shift labels and add-shift button
  shiftLabel:   { fontSize: 12, fontWeight: "700", color: DIM, marginBottom: 2, letterSpacing: 0.5, textTransform: "uppercase" },
  addShiftBtn:  {
    flexDirection: "row", alignItems: "center", gap: 6,
    marginTop: 10, alignSelf: "flex-start",
    paddingVertical: 7, paddingHorizontal: 12,
    borderRadius: 9, borderWidth: 1,
    borderColor: PURPLE + "35", backgroundColor: PURPLE + "07",
  },
  addShiftTxt:  { fontSize: 13, fontWeight: "500" },

  // Professional per-staff schedule section
  proSchedWrapper:    {
    borderWidth: 1, borderRadius: 10,
    overflow: "hidden",
  },
  proSchedHeader:     {
    flexDirection: "row", alignItems: "center", gap: 6,
    paddingVertical: 7, paddingHorizontal: 10,
    backgroundColor: "transparent",
  },
  proSchedHeaderTxt:  { fontSize: 12, fontWeight: "600", flex: 1 },
  proSchedModeChip:   {
    flex: 1,
    paddingVertical: 5, paddingHorizontal: 8,
    borderRadius: 8, borderWidth: 1.5, borderColor: BORDER,
    backgroundColor: CARD,
    alignItems: "center",
  },
  proSchedModeChipTxt: { fontSize: 12, color: GRAY },
  proSchedDayPill:    {
    width: 28, height: 28, borderRadius: 8, borderWidth: 1.5,
    borderColor: BORDER, backgroundColor: CARD,
    alignItems: "center", justifyContent: "center",
  },
  proSchedDayTxt:     { fontSize: 12, fontWeight: "600", color: GRAY },

  chipRow:      { flexDirection: "row", gap: 8, flexWrap: "wrap", marginTop: 4 },
  timeRow:      { flexDirection: "row", gap: 6, marginTop: 4 },

  itemRow:      {
    flexDirection: "row", alignItems: "center", gap: 10,
    borderRadius: 12, borderWidth: 1,
    paddingVertical: 10, paddingHorizontal: 12, marginBottom: 8,
  },
  itemInput:    { fontSize: 14, color: TEXT, fontWeight: "500", paddingVertical: 2 },
  counter:      { flexDirection: "row", alignItems: "center", gap: 4 },
  counterBtn:   { width: 26, height: 26, borderRadius: 8, backgroundColor: BLUE + "12", alignItems: "center", justifyContent: "center" },
  counterNum:   { fontSize: 13, fontWeight: "700", color: TEXT, minWidth: 18, textAlign: "center" },
  deleteBtn:    { width: 28, height: 28, alignItems: "center", justifyContent: "center" },
  emojiChip:    { width: 36, height: 36, borderRadius: 10, borderWidth: 1.5, borderColor: BORDER, alignItems: "center", justifyContent: "center" },

  addBtn:       { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 10, paddingHorizontal: 4, alignSelf: "flex-start" },
  addBtnTxt:    { fontSize: 13, fontWeight: "700", color: BLUE },
  emptyRow:     { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 12 },
  emptyTxt:     { fontSize: 13, color: DIM, flex: 1 },

  countBadge:   {
    width: 32, height: 32, borderRadius: 10,
    alignItems: "center", justifyContent: "center",
  },
  countBadgeTxt:{ fontSize: 14, fontFamily: "Inter_700Bold", fontWeight: "800" },

  staffSlot:    {
    marginTop: 6, marginBottom: 4,
    borderRadius: 14, borderWidth: 1.5,
    padding: 12, gap: 10,
  },

  slotDeleteBtn:{ width: 28, height: 28, borderRadius: 8, backgroundColor: "#F3F4F6", alignItems: "center", justifyContent: "center" },

  subConfirmBtn:{ flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 9, paddingHorizontal: 14, borderRadius: 10 },
  subConfirmTxt:{ fontSize: 13, fontWeight: "700", color: "#fff" },
  subCancelBtn: { paddingVertical: 9, paddingHorizontal: 12, justifyContent: "center" },
  subCancelTxt: { fontSize: 13, fontWeight: "600", color: DIM },

  addSlotBtn:   {
    flexDirection: "row", alignItems: "center", gap: 7,
    marginTop: 6, marginBottom: 10,
    paddingVertical: 9, paddingHorizontal: 14,
    borderRadius: 10, borderWidth: 1.5,
    alignSelf: "flex-start",
  },
  addSlotTxt:   { fontSize: 13, fontWeight: "700" },
  staffNameBig: {
    flex: 1, fontSize: 13, fontWeight: "700", color: "#111",
    paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8, borderWidth: 1,
  },
  staffNameLabel: {
    fontSize: 10, fontFamily: "Inter_700Bold", fontWeight: "800", color: GRAY,
    letterSpacing: 0.7, textTransform: "uppercase", marginBottom: 4,
  },
  staffNameInput: {
    borderWidth: 1.5, borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: 10,
    fontSize: 15, fontWeight: "600", color: TEXT,
  },
  staffSvcLabel: {
    fontSize: 10, fontFamily: "Inter_700Bold", fontWeight: "800", color: DIM,
    letterSpacing: 0.7, textTransform: "uppercase",
    marginBottom: 6, marginTop: 2,
  },
  staffSvcList: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  staffSvcChip: {
    flexDirection: "row", alignItems: "center", gap: 5,
    paddingVertical: 5, paddingHorizontal: 9,
    borderRadius: 20, borderWidth: 1.5, borderColor: BORDER,
    backgroundColor: "#F3F4F6",
  },
  staffSvcCheck:{
    width: 16, height: 16, borderRadius: 4, borderWidth: 1.5, borderColor: DIM,
    alignItems: "center", justifyContent: "center", backgroundColor: "transparent",
  },
  staffSvcName: { fontSize: 12, fontWeight: "600", color: GRAY, maxWidth: 120 },

  svcRow:       { marginBottom: 10, padding: 10, borderWidth: 1.5, borderRadius: 14, backgroundColor: CARD },
  svcNameInput: {
    backgroundColor: "#F3F4F6", borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: 9,
    fontSize: 14, color: TEXT, fontWeight: "500", marginBottom: 6,
  },
  svcMeta:      { flexDirection: "row", alignItems: "center", gap: 6 },
  numBox:       {
    flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 4,
    backgroundColor: "#F3F4F6", borderRadius: 10,
    paddingHorizontal: 8, paddingVertical: 8,
  },
  numInput:     { flex: 1, fontSize: 13, fontWeight: "600", color: TEXT, textAlign: "center" },
  numUnit:      { fontSize: 11, color: DIM, fontWeight: "600" },

  policyCard:   { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 14, borderWidth: 1.5, borderColor: BORDER, padding: 12 },
  policyIcon:   { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  policyLabel:  { fontSize: 14, fontWeight: "600", color: TEXT },
  policySub:    { fontSize: 12, color: DIM, marginTop: 1 },

  summaryRow:   {
    flexDirection: "row", alignItems: "center", gap: 10,
    borderRadius: 12, borderWidth: 1,
    paddingVertical: 10, paddingHorizontal: 12, marginBottom: 8,
  },

  qrWrapper:    { padding: 16, backgroundColor: "#fff", borderRadius: 16, marginBottom: 12, shadowColor: "#000", shadowOpacity: 0.06, shadowRadius: 8, elevation: 3 },
  qrLink:       { fontSize: 12, color: DIM, fontWeight: "500", textAlign: "center", marginBottom: 8 },

  bigBtn:       { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, paddingVertical: 15, paddingHorizontal: 24, borderRadius: 16, marginBottom: 10 },
  bigBtnTxt:    { fontSize: 15, fontFamily: "Inter_700Bold", fontWeight: "800", color: "#fff" },

  infoRow:      { flexDirection: "row", alignItems: "flex-start", gap: 6, paddingHorizontal: 4, marginBottom: 12 },
  infoTxt:      { fontSize: 11, color: DIM, flex: 1, lineHeight: 16 },

  // ── OCR Import card (Paso 5) ──────────────────────────────────────────────
  importCard: {
    backgroundColor: CARD,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BLUE + "55",
    paddingHorizontal: 14,
    paddingTop: 16,
    paddingBottom: 14,
    marginBottom: 12,
    shadowColor: "#000",
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  importDividerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 14,
  },
  importDividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: BORDER,
  },
  importDividerTxt: {
    fontSize: 11,
    color: TEXT,
    fontWeight: "600",
    letterSpacing: 0.2,
  },
  importBtnsRow: {
    flexDirection: "row",
    gap: 10,
    marginHorizontal: 2,
    marginBottom: 12,
  },
  importBtn: {
    flex: 1,
    minWidth: 0,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: GRAY,
    alignItems: "center",
    paddingVertical: 14,
    paddingHorizontal: 8,
    gap: 6,
    backgroundColor: "#FAFAFA",
  },
  importBtnSep: {
    width: 1,
    backgroundColor: BORDER,
  },
  importBtnIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 2,
  },
  importBtnLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: TEXT,
    textAlign: "center",
  },
  importBtnSub: {
    fontSize: 11,
    color: DIM,
    textAlign: "center",
    lineHeight: 15,
  },
  importUrlBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: GRAY,
    backgroundColor: GREEN + "06",
    marginHorizontal: 2,
  },
  importHelperRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 5,
  },
  importHelperTxt: {
    fontSize: 11,
    color: DIM,
    flex: 1,
    lineHeight: 16,
  },

  footer:       {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 20, paddingTop: 6,
    backgroundColor: CARD, borderTopWidth: 1, borderTopColor: BORDER,
  },
  backFooterBtn:{ flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 10 },
  backFooterTxt:{ fontSize: 14, fontWeight: "600", color: GRAY },
  nextBtn:      { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, paddingVertical: 10, paddingHorizontal: 24, borderRadius: 14 },
  nextBtnTxt:   { fontSize: 15, fontFamily: "Inter_700Bold", fontWeight: "800", color: "#fff" },
});
