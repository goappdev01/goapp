import { useBusinessActivityPresentation } from "@/theme/businessActivityTheme";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Dimensions,
  Keyboard,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { GestureDetector, Gesture } from "react-native-gesture-handler";
import { GoNavigationFloating } from "@/components/ui/GoNavigationFloating";
import { GoPressable } from "@/components/ui/GoPressable";
import { GoCloseButton } from "@/components/ui/GoCloseButton";
import { OwnerContextModal as Modal } from "@/components/debug/OwnerContextIndicator";
import { useLanguage } from "@/contexts/LanguageContext";
import type { TranslationKey } from "@/i18n/translations";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDecay,
  withTiming,
} from "react-native-reanimated";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GoTimeField } from "@/components/ui/GoTimePicker";
import { formatISODate, getToday, WEEKDAY_LETTERS_ES } from "@/lib/time";
import {
  FloorElement,
  FloorElementStatus,
  FloorElementType,
  FloorPlan,
  FloorReservation,
  STATUS_COLORS,
  ELEMENT_DEFAULTS,
  ELEMENT_ICONS,
  loadFloorPlan,
  saveFloorPlan,
  loadReservations,
  saveReservations,
  makeFloorId,
  makeElementId,
  makeReservationId,
} from "@/data/floorPlan";
import { useBusinessConfig } from "@/contexts/GoBusinessConfigContext";
import { getCloudConfiguration, getLiveBusinessBookings, isCloudId } from "@/data/booking";
import type { BusinessConfig } from "@/contexts/GoBusinessConfigContext";
import { PhysicalElementIcon } from "./PhysicalElementIcon";
import { type PlantillaItem } from "@/data/goSectorData";
import { getBusinessIcon } from "@/lib/businessIcons";
import { visibleBusinessDemoElements, businessDemoElementRequiresReview, businessDemoSpaceType, layoutNewFloorElements, newFloorElementSize, floorElementTextMetrics, floorViewportTransform, arrangeAutomaticFloorPlan, floorLayoutAspect, floorPlanPersistenceSignature, reconcileBusinessDemoPhysicalPlan } from "@/data/businessDemoStore";

// ── Native-only gesture helper ─────────────────────────────────────────────────
// blocksExternalGestureHandlers() is unavailable on web — guard it safely.
function blockExternal<T>(g: T): T {
  if (typeof (g as any).blocksExternalGestureHandlers === "function") {
    return (g as any).blocksExternalGestureHandlers() as T;
  }
  return g;
}

// ── Visual tokens ──────────────────────────────────────────────────────────────

const BG       = "#F7F8FA";
const CARD     = "#FFFFFF";
const BORDER   = "rgba(0,0,0,0.09)";
const TEXT     = "#111827";
const GRAY     = "#6B7280";
const DIM      = "#9CA3AF";
const ACCENT   = "#4A80BD";
const DANGER   = "#EF4444";
const GRID_COL = "rgba(74,128,189,0.10)";

const { width: SW, height: SH } = Dimensions.get("window");

const CANVAS_W  = 900;
const CANVAS_H  = 1200;
const MIN_SCALE = 0.28;
const MAX_SCALE = 2.5;
const MIN_EL_W  = 40;
const MIN_EL_H  = 40;

// ── Helpers ────────────────────────────────────────────────────────────────────

// "mesa" keeps the full circle. "silla" (profesionales) usa cápsula adaptativa.
const isCircle = (type: FloorElementType) => type === "mesa";
const isPill   = (type: FloorElementType) => type === "silla";
const isDashed = (type: FloorElementType) => type === "zona";

const elementTypeItems: Array<{ type: FloorElementType; icon: string; label: string; color: string }> = [
  { type: "mesa",       icon: "utensils", label: "Mesa",        color: "#3D9A84" },
  { type: "habitacion", icon: "home",     label: "Habitación",  color: "#4A80BD" },
  { type: "sala",       icon: "grid",     label: "Sala",        color: "#7C69BE" },
  { type: "plaza",      icon: "square",   label: "Plaza",       color: "#C4883A" },
  { type: "zona",       icon: "map",      label: "Zona",        color: "#64748B" },
  { type: "silla",      icon: "user",     label: "Silla",       color: "#C25A5A" },
  { type: "butaca", icon: "square", label: "Butaca", color: "#C25A5A" },
  { type: "custom",     icon: "star",     label: "Otro",        color: "#9CA3AF" },
];

// ── Business templates ─────────────────────────────────────────────────────────

const activityStyleBase = {};

type TemplateKind = "resource" | "human" | "hybrid";

interface BusinessTemplate {
  id: string;
  emoji: string;
  name: string;
  summary: string;
  kind: TemplateKind;
  color: string;
  elements: Omit<FloorElement, "id">[];
}

// ── Template layout note ────────────────────────────────────────────────────────
// All coordinates use 12 px gaps starting at (10,10) so that fitToElements
// zooms in tightly and elements fill ~85 % of the viewport on first load.
// Large gaps (the old 60 px style) produced tiny-element bounding boxes that
// forced a very low zoom factor — this compact layout inverts that behaviour.

const BUSINESS_TEMPLATES: BusinessTemplate[] = [
  {
    id: "restaurante", emoji: "🍽️", name: "Restaurante",
    summary: "7 mesas + barra + terraza",
    kind: "resource", color: "#E07B4F",
    elements: [
      // row 1 — 3 mesas + VIP (right)
      { type: "mesa", label: "Mesa 1", x: 10,  y: 10,  width: 80, height: 80, capacity: 4,  status: "disponible", reservable: true },
      { type: "mesa", label: "Mesa 2", x: 102, y: 10,  width: 80, height: 80, capacity: 4,  status: "disponible", reservable: true },
      { type: "mesa", label: "Mesa 3", x: 194, y: 10,  width: 80, height: 80, capacity: 4,  status: "disponible", reservable: true },
      { type: "mesa", label: "VIP",    x: 286, y: 10,  width: 120, height: 120, capacity: 8, status: "disponible", reservable: true },
      // row 2 — 3 mesas below row 1
      { type: "mesa", label: "Mesa 4", x: 10,  y: 102, width: 80, height: 80, capacity: 4,  status: "disponible", reservable: true },
      { type: "mesa", label: "Mesa 5", x: 102, y: 102, width: 80, height: 80, capacity: 4,  status: "disponible", reservable: true },
      { type: "mesa", label: "Mesa 6", x: 194, y: 102, width: 80, height: 80, capacity: 4,  status: "disponible", reservable: true },
      // ground floor strips
      { type: "zona", label: "Barra",   x: 10, y: 206, width: 396, height: 50, capacity: 8,  status: "disponible", reservable: true },
      { type: "zona", label: "Terraza", x: 10, y: 268, width: 396, height: 90, capacity: 16, status: "disponible", reservable: true },
    ],
  },
  {
    id: "peluqueria", emoji: "💈", name: "Peluquería",
    summary: "4 puestos + 2 lavabos",
    kind: "human", color: "#7C69BE",
    elements: [
      { type: "silla", label: "Puesto 1", x: 10,  y: 10,  width: 80, height: 80, capacity: 1, status: "disponible", reservable: true },
      { type: "silla", label: "Puesto 2", x: 102, y: 10,  width: 80, height: 80, capacity: 1, status: "disponible", reservable: true },
      { type: "silla", label: "Puesto 3", x: 194, y: 10,  width: 80, height: 80, capacity: 1, status: "disponible", reservable: true },
      { type: "silla", label: "Puesto 4", x: 286, y: 10,  width: 80, height: 80, capacity: 1, status: "disponible", reservable: true },
      { type: "sala",  label: "Lavado 1", x: 10,  y: 102, width: 110, height: 80, capacity: 1, status: "disponible", reservable: true },
      { type: "sala",  label: "Lavado 2", x: 132, y: 102, width: 110, height: 80, capacity: 1, status: "disponible", reservable: true },
      { type: "zona",  label: "Recepción", x: 10, y: 194, width: 356, height: 60, capacity: 0, status: "disponible", reservable: false },
    ],
  },
  {
    id: "unas", emoji: "💅", name: "Uñas / Belleza",
    summary: "3 mesas manicura + 2 camillas",
    kind: "human", color: "#E8629A",
    elements: [
      { type: "mesa", label: "Manicura 1", x: 10,  y: 10,  width: 100, height: 70, capacity: 1, status: "disponible", reservable: true },
      { type: "mesa", label: "Manicura 2", x: 122, y: 10,  width: 100, height: 70, capacity: 1, status: "disponible", reservable: true },
      { type: "mesa", label: "Manicura 3", x: 234, y: 10,  width: 100, height: 70, capacity: 1, status: "disponible", reservable: true },
      { type: "sala", label: "Camilla 1",  x: 10,  y: 92,  width: 120, height: 70, capacity: 1, status: "disponible", reservable: true },
      { type: "sala", label: "Camilla 2",  x: 142, y: 92,  width: 120, height: 70, capacity: 1, status: "disponible", reservable: true },
      { type: "zona", label: "Recepción",  x: 10,  y: 174, width: 324, height: 60, capacity: 0, status: "disponible", reservable: false },
    ],
  },
  {
    id: "spa", emoji: "💆", name: "Masajes / Spa",
    summary: "3 cabinas + 2 camillas",
    kind: "hybrid", color: "#3D9A84",
    elements: [
      { type: "habitacion", label: "Cabina 1", x: 10,  y: 10,  width: 120, height: 100, capacity: 1, status: "disponible", reservable: true },
      { type: "habitacion", label: "Cabina 2", x: 142, y: 10,  width: 120, height: 100, capacity: 1, status: "disponible", reservable: true },
      { type: "habitacion", label: "Cabina 3", x: 274, y: 10,  width: 120, height: 100, capacity: 2, status: "disponible", reservable: true },
      { type: "sala",       label: "Camilla A", x: 10,  y: 122, width: 130, height: 80,  capacity: 1, status: "disponible", reservable: true },
      { type: "sala",       label: "Camilla B", x: 152, y: 122, width: 130, height: 80,  capacity: 1, status: "disponible", reservable: true },
      { type: "zona",       label: "Recepción", x: 10,  y: 214, width: 384, height: 60,  capacity: 0, status: "disponible", reservable: false },
    ],
  },
  {
    id: "hotel", emoji: "🏨", name: "Hotel",
    summary: "5 habitaciones + 1 suite",
    kind: "resource", color: "#4A80BD",
    elements: [
      { type: "habitacion", label: "Hab. 101", x: 10,  y: 10,  width: 110, height: 90, capacity: 2, status: "disponible", reservable: true },
      { type: "habitacion", label: "Hab. 102", x: 132, y: 10,  width: 110, height: 90, capacity: 2, status: "disponible", reservable: true },
      { type: "habitacion", label: "Hab. 103", x: 254, y: 10,  width: 110, height: 90, capacity: 2, status: "disponible", reservable: true },
      { type: "habitacion", label: "Hab. 201", x: 10,  y: 112, width: 110, height: 90, capacity: 2, status: "disponible", reservable: true },
      { type: "habitacion", label: "Hab. 202", x: 132, y: 112, width: 110, height: 90, capacity: 2, status: "disponible", reservable: true },
      { type: "habitacion", label: "Suite",    x: 254, y: 112, width: 160, height: 120, capacity: 4, status: "disponible", reservable: true },
      { type: "zona",       label: "Recepción", x: 10, y: 244, width: 404, height: 60,  capacity: 0, status: "disponible", reservable: false },
    ],
  },
  {
    id: "dentista", emoji: "🦷", name: "Dentista",
    summary: "4 boxes dentales",
    kind: "human", color: "#5AAFCF",
    elements: [
      { type: "sala", label: "Box 1", x: 10,  y: 10,  width: 130, height: 100, capacity: 1, status: "disponible", reservable: true },
      { type: "sala", label: "Box 2", x: 152, y: 10,  width: 130, height: 100, capacity: 1, status: "disponible", reservable: true },
      { type: "sala", label: "Box 3", x: 10,  y: 122, width: 130, height: 100, capacity: 1, status: "disponible", reservable: true },
      { type: "sala", label: "Box 4", x: 152, y: 122, width: 130, height: 100, capacity: 1, status: "disponible", reservable: true },
      { type: "zona", label: "Recepción / Espera", x: 10, y: 234, width: 272, height: 60, capacity: 0, status: "disponible", reservable: false },
    ],
  },
  {
    id: "clinica", emoji: "🏥", name: "Clínica",
    summary: "3 consultas médicas",
    kind: "human", color: "#E05A5A",
    elements: [
      { type: "sala", label: "Consulta 1",  x: 10,  y: 10,  width: 130, height: 100, capacity: 1, status: "disponible", reservable: true },
      { type: "sala", label: "Consulta 2",  x: 152, y: 10,  width: 130, height: 100, capacity: 1, status: "disponible", reservable: true },
      { type: "sala", label: "Consulta 3",  x: 294, y: 10,  width: 130, height: 100, capacity: 1, status: "disponible", reservable: true },
      { type: "sala", label: "Sala espera", x: 10,  y: 122, width: 200, height: 100, capacity: 8, status: "disponible", reservable: false },
      { type: "zona", label: "Recepción",   x: 10,  y: 234, width: 414, height: 60,  capacity: 0, status: "disponible", reservable: false },
    ],
  },
  {
    id: "dietista", emoji: "🥗", name: "Dietista",
    summary: "2 despachos + sala de consultas",
    kind: "human", color: "#5AAF7A",
    elements: [
      { type: "sala", label: "Despacho 1",   x: 10,  y: 10,  width: 140, height: 100, capacity: 1, status: "disponible", reservable: true },
      { type: "sala", label: "Despacho 2",   x: 162, y: 10,  width: 140, height: 100, capacity: 1, status: "disponible", reservable: true },
      { type: "sala", label: "Sala consult.", x: 10,  y: 122, width: 200, height: 100, capacity: 4, status: "disponible", reservable: true },
      { type: "zona", label: "Recepción",    x: 10,  y: 234, width: 292, height: 60,  capacity: 0, status: "disponible", reservable: false },
    ],
  },
  {
    id: "gimnasio", emoji: "🏋️", name: "Gimnasio",
    summary: "2 pistas + 2 salas + entrenador",
    kind: "hybrid", color: "#C4883A",
    elements: [
      { type: "plaza", label: "Pista 1",     x: 10,  y: 10,  width: 180, height: 130, capacity: 10, status: "disponible", reservable: true },
      { type: "plaza", label: "Pista 2",     x: 202, y: 10,  width: 180, height: 130, capacity: 10, status: "disponible", reservable: true },
      { type: "sala",  label: "Sala yoga",   x: 10,  y: 152, width: 150, height: 100, capacity: 15, status: "disponible", reservable: true },
      { type: "sala",  label: "Sala cardio", x: 172, y: 152, width: 150, height: 100, capacity: 20, status: "disponible", reservable: true },
      { type: "silla", label: "Entrenador",  x: 334, y: 152, width: 80,  height: 80,  capacity: 1,  status: "disponible", reservable: true },
      { type: "zona",  label: "Recepción",   x: 10,  y: 264, width: 404, height: 60,  capacity: 0,  status: "disponible", reservable: false },
    ],
  },

  // ── Deportes ────────────────────────────────────────────────────────────────

  {
    id: "padel", emoji: "🏓", name: "Pádel",
    summary: "2 pistas de pádel + vestuarios",
    kind: "resource", color: "#4A80BD",
    elements: [
      { type: "plaza", label: "Pista 1",       x: 10,  y: 10,  width: 190, height: 150, capacity: 4,  status: "disponible", reservable: true },
      { type: "plaza", label: "Pista 2",       x: 212, y: 10,  width: 190, height: 150, capacity: 4,  status: "disponible", reservable: true },
      { type: "sala",  label: "Vestuario M",   x: 10,  y: 172, width: 120, height: 80,  capacity: 8,  status: "disponible", reservable: false },
      { type: "sala",  label: "Vestuario F",   x: 142, y: 172, width: 120, height: 80,  capacity: 8,  status: "disponible", reservable: false },
      { type: "zona",  label: "Recepción",     x: 10,  y: 264, width: 392, height: 60,  capacity: 0,  status: "disponible", reservable: false },
    ],
  },
  {
    id: "tenis", emoji: "🎾", name: "Tenis",
    summary: "2 pistas de tenis + vestuarios",
    kind: "resource", color: "#4A80BD",
    elements: [
      { type: "plaza", label: "Pista 1",       x: 10,  y: 10,  width: 200, height: 160, capacity: 4,  status: "disponible", reservable: true },
      { type: "plaza", label: "Pista 2",       x: 222, y: 10,  width: 200, height: 160, capacity: 4,  status: "disponible", reservable: true },
      { type: "sala",  label: "Vestuario M",   x: 10,  y: 182, width: 130, height: 80,  capacity: 8,  status: "disponible", reservable: false },
      { type: "sala",  label: "Vestuario F",   x: 152, y: 182, width: 130, height: 80,  capacity: 8,  status: "disponible", reservable: false },
      { type: "zona",  label: "Recepción",     x: 10,  y: 274, width: 272, height: 60,  capacity: 0,  status: "disponible", reservable: false },
    ],
  },
  {
    id: "futbol_sala", emoji: "⚽", name: "Fútbol sala",
    summary: "Cancha + banquillos + vestuarios",
    kind: "resource", color: "#16A34A",
    elements: [
      { type: "plaza", label: "Cancha",           x: 10,  y: 10,  width: 380, height: 220, capacity: 12, status: "disponible", reservable: true },
      { type: "zona",  label: "Banquillo Local",  x: 10,  y: 242, width: 120, height: 50,  capacity: 10, status: "disponible", reservable: false },
      { type: "zona",  label: "Banquillo Visit.", x: 142, y: 242, width: 120, height: 50,  capacity: 10, status: "disponible", reservable: false },
      { type: "sala",  label: "Vestuarios",       x: 274, y: 242, width: 116, height: 50,  capacity: 16, status: "disponible", reservable: false },
      { type: "zona",  label: "Recepción",        x: 10,  y: 304, width: 380, height: 55,  capacity: 0,  status: "disponible", reservable: false },
    ],
  },
  {
    id: "baloncesto", emoji: "🏀", name: "Baloncesto",
    summary: "Cancha + banquillos + recepción",
    kind: "resource", color: "#7C69BE",
    elements: [
      { type: "plaza", label: "Cancha",           x: 10,  y: 10,  width: 360, height: 200, capacity: 10, status: "disponible", reservable: true },
      { type: "zona",  label: "Banquillo A",      x: 10,  y: 222, width: 110, height: 55,  capacity: 10, status: "disponible", reservable: false },
      { type: "zona",  label: "Banquillo B",      x: 132, y: 222, width: 110, height: 55,  capacity: 10, status: "disponible", reservable: false },
      { type: "zona",  label: "Recepción",        x: 254, y: 222, width: 116, height: 55,  capacity: 0,  status: "disponible", reservable: false },
    ],
  },
  {
    id: "natacion", emoji: "🏊", name: "Natación / Piscina",
    summary: "4 carriles + zona spa + recepción",
    kind: "resource", color: "#0EA5E9",
    elements: [
      { type: "plaza", label: "Carril 1",   x: 10,  y: 10,  width: 80, height: 200, capacity: 1, status: "disponible", reservable: true },
      { type: "plaza", label: "Carril 2",   x: 102, y: 10,  width: 80, height: 200, capacity: 1, status: "disponible", reservable: true },
      { type: "plaza", label: "Carril 3",   x: 194, y: 10,  width: 80, height: 200, capacity: 1, status: "disponible", reservable: true },
      { type: "plaza", label: "Carril 4",   x: 286, y: 10,  width: 80, height: 200, capacity: 1, status: "disponible", reservable: true },
      { type: "zona",  label: "Zona spa",   x: 10,  y: 222, width: 160, height: 80,  capacity: 6, status: "disponible", reservable: true },
      { type: "zona",  label: "Recepción",  x: 182, y: 222, width: 184, height: 80,  capacity: 0, status: "disponible", reservable: false },
    ],
  },
  {
    id: "boxeo", emoji: "🥊", name: "Boxeo / Artes marciales",
    summary: "Ring + zona sacos + tatami",
    kind: "resource", color: "#0EA5E9",
    elements: [
      { type: "plaza", label: "Ring",          x: 10,  y: 10,  width: 180, height: 180, capacity: 2,  status: "disponible", reservable: true },
      { type: "zona",  label: "Zona sacos",    x: 202, y: 10,  width: 180, height: 88,  capacity: 6,  status: "disponible", reservable: true },
      { type: "plaza", label: "Tatami",        x: 202, y: 110, width: 180, height: 80,  capacity: 8,  status: "disponible", reservable: true },
      { type: "sala",  label: "Vestuarios",    x: 10,  y: 202, width: 160, height: 80,  capacity: 10, status: "disponible", reservable: false },
      { type: "zona",  label: "Recepción",     x: 182, y: 202, width: 200, height: 80,  capacity: 0,  status: "disponible", reservable: false },
    ],
  },
  {
    id: "yoga_pilates", emoji: "🧘", name: "Yoga / Pilates",
    summary: "Sala principal + sala pequeña + vestuarios",
    kind: "hybrid", color: "#F97316",
    elements: [
      { type: "sala",  label: "Sala principal", x: 10,  y: 10,  width: 240, height: 160, capacity: 20, status: "disponible", reservable: true },
      { type: "sala",  label: "Sala pequeña",   x: 262, y: 10,  width: 140, height: 160, capacity: 10, status: "disponible", reservable: true },
      { type: "sala",  label: "Vestuarios",     x: 10,  y: 182, width: 160, height: 80,  capacity: 12, status: "disponible", reservable: false },
      { type: "zona",  label: "Recepción",      x: 182, y: 182, width: 220, height: 80,  capacity: 0,  status: "disponible", reservable: false },
    ],
  },
  {
    id: "crossfit", emoji: "🔥", name: "Crossfit / Funcional",
    summary: "Zona WOD + barras + cardio + vestuarios",
    kind: "resource", color: "#F97316",
    elements: [
      { type: "plaza", label: "Zona WOD",     x: 10,  y: 10,  width: 360, height: 160, capacity: 20, status: "disponible", reservable: true },
      { type: "zona",  label: "Zona barras",  x: 10,  y: 182, width: 160, height: 100, capacity: 8,  status: "disponible", reservable: true },
      { type: "zona",  label: "Zona cardio",  x: 182, y: 182, width: 188, height: 100, capacity: 10, status: "disponible", reservable: true },
      { type: "zona",  label: "Recepción",    x: 10,  y: 294, width: 360, height: 55,  capacity: 0,  status: "disponible", reservable: false },
    ],
  },
  {
    id: "squash", emoji: "🟡", name: "Squash / Bádminton",
    summary: "3 boxes de squash + recepción",
    kind: "resource", color: "#4A80BD",
    elements: [
      { type: "plaza", label: "Box 1",     x: 10,  y: 10,  width: 120, height: 130, capacity: 2, status: "disponible", reservable: true },
      { type: "plaza", label: "Box 2",     x: 142, y: 10,  width: 120, height: 130, capacity: 2, status: "disponible", reservable: true },
      { type: "plaza", label: "Box 3",     x: 274, y: 10,  width: 120, height: 130, capacity: 2, status: "disponible", reservable: true },
      { type: "sala",  label: "Vestuario", x: 10,  y: 152, width: 160, height: 80,  capacity: 8, status: "disponible", reservable: false },
      { type: "zona",  label: "Recepción", x: 182, y: 152, width: 212, height: 80,  capacity: 0, status: "disponible", reservable: false },
    ],
  },
  {
    id: "polideportivo", emoji: "🏟️", name: "Cancha polideportiva",
    summary: "Cancha + 2 salas + recepción",
    kind: "resource", color: "#7C69BE",
    elements: [
      { type: "plaza", label: "Cancha principal", x: 10,  y: 10,  width: 380, height: 200, capacity: 20, status: "disponible", reservable: true },
      { type: "sala",  label: "Sala A",           x: 10,  y: 222, width: 160, height: 90,  capacity: 15, status: "disponible", reservable: true },
      { type: "sala",  label: "Sala B",           x: 182, y: 222, width: 160, height: 90,  capacity: 15, status: "disponible", reservable: true },
      { type: "zona",  label: "Recepción",        x: 10,  y: 324, width: 380, height: 55,  capacity: 0,  status: "disponible", reservable: false },
    ],
  },

  // ── (fin deportes) ───────────────────────────────────────────────────────────

  {
    id: "barberia", emoji: "💈", name: "Barbería",
    summary: "3 sillas de barbero + espera",
    kind: "human", color: "#8B6240",
    elements: [
      { type: "silla", label: "Barbero 1", x: 10,  y: 10,  width: 80, height: 80, capacity: 1, status: "disponible", reservable: true },
      { type: "silla", label: "Barbero 2", x: 102, y: 10,  width: 80, height: 80, capacity: 1, status: "disponible", reservable: true },
      { type: "silla", label: "Barbero 3", x: 194, y: 10,  width: 80, height: 80, capacity: 1, status: "disponible", reservable: true },
      { type: "sala",  label: "Espera",    x: 10,  y: 102, width: 160, height: 80, capacity: 6, status: "disponible", reservable: false },
      { type: "zona",  label: "Recepción", x: 10,  y: 194, width: 264, height: 60, capacity: 0, status: "disponible", reservable: false },
    ],
  },
];

// ── Mapa booking-template-id → plano-template-id ────────────────────────────
// Permite que al abrir el Plano desde una actividad concreta (ej. "masajes")
// se cargue automáticamente el plano más apropiado (ej. "spa").
const BOOKING_TO_PLANO_ID: Record<string, string> = {
  // Belleza
  peluqueria: "peluqueria",
  unas: "unas",
  masajes: "spa",
  estetica: "unas",
  barberia: "barberia",
  spa: "spa",
  maquillaje: "unas",
  // Restauración
  restaurante: "restaurante",
  cafeteria: "restaurante",
  bar: "restaurante",
  terraza: "restaurante",
  comida_rapida: "restaurante",
  confiteria: "restaurante",
  heladeria: "restaurante",
  // Salud
  clinica: "clinica",
  psicologo: "clinica",
  fisioterapia: "clinica",
  dentista: "dentista",
  medico: "clinica",
  nutricionista: "dietista",
  optometria: "clinica",
  // Hoteles & Alojamientos
  hotel: "hotel",
  apartamento: "hotel",
  casa_rural: "hotel",
  hostal: "hotel",
  // Deportes
  padel: "padel",
  tenis: "tenis",
  pickleball: "squash",
  badminton: "squash",
  squash: "squash",
  ping_pong: "squash",
  futbol_sala: "futbol_sala",
  futbol_7: "futbol_sala",
  futbol_11: "futbol_sala",
  baloncesto: "baloncesto",
  voleibol: "baloncesto",
  atletismo: "polideportivo",
  polideportivo: "polideportivo",
  gimnasio: "gimnasio",
  crossfit: "crossfit",
  yoga: "yoga_pilates",
  pilates: "yoga_pilates",
  ciclismo: "gimnasio",
  pt: "gimnasio",
  sala_fitness: "gimnasio",
  funcional: "crossfit",
  natacion: "natacion",
  surf_indoor: "natacion",
  rocodomo: "gimnasio",
  escalada: "gimnasio",
  skatepark: "polideportivo",
  patinaje: "polideportivo",
  boxeo: "boxeo",
  artes_marciales: "boxeo",
  golf: "polideportivo",
  billar: "polideportivo",
  dardos: "polideportivo",
  sala_multiuso: "polideportivo",
  // Servicios
  taller: "gimnasio",
  consultoria: "clinica",
  academia: "clinica",
  sala_reuniones: "clinica",
  fotografia: "clinica",
  coworking: "clinica",
};

// ── Adaptive floor plan: build elements from real user-configured spaces ──────
// Priority over hardcoded BUSINESS_TEMPLATES. Maps each PlantillaItem (label +
// count) to count floor elements, choosing element type from the sector.

const SECTOR_TO_FLOOR_TYPE: Record<string, FloorElementType> = {
  belleza:      "silla",
  restauracion: "mesa",
  deportes:     "plaza",
  salud:        "sala",
  hoteles:      "habitacion",
  servicios:    "sala",
  hogar:        "custom",
  actividades:  "plaza",
};

// Calcula el ancho mínimo de una cápsula para que el texto quede con margen.
// ~9 px por carácter + 28 px de padding horizontal, mínimo 72 px.
function pillWidthForLabel(label: string): number {
  return Math.max(72, label.length * 9 + 28);
}

function buildElementsFromPlantilla(
  items: PlantillaItem[],
  sectorId?: string | null,
  businessId?: string
): FloorElement[] {
  if (sectorId === "restauracion" && businessId) {
    const data = { config: { sectorId, plantillaItems: items } as BusinessConfig,
      plan: { id: "pending", businessId, elements: [] as FloorElement[], updatedAt: Date.now() } as FloorPlan | null, bookings: [], reservations: [] };
    reconcileBusinessDemoPhysicalPlan(data, true);
    return layoutNewFloorElements(data.plan!.elements);
  }
  const elType: FloorElementType =
    (sectorId && SECTOR_TO_FLOOR_TYPE[sectorId]) ? SECTOR_TO_FLOOR_TYPE[sectorId] : "custom";
  const defs        = ELEMENT_DEFAULTS[elType];
  const isPillType  = isPill(elType);
  // ── Tamaño uniforme para cápsulas ──────────────────────────────────────────
  // El nombre más largo de TODOS los elementos del plano define el ancho global.
  // Así todos los elementos quedan alineados visualmente.
  let uniformPillW = defs.width ?? 80;
  if (isPillType) {
    for (const item of items) {
      if (item.count <= 0) continue;
      for (let i = 0; i < item.count; i++) {
        const staffName = item.staffNames?.[i]?.trim();
        const slotEmoji = item.staffEmojis?.[i] ?? item.emoji;
        const label = staffName
          ? staffName
          : item.count > 1 ? `${slotEmoji} ${i + 1}` : slotEmoji;
        uniformPillW = Math.max(uniformPillW, pillWidthForLabel(label));
      }
    }
  }

  const elW   = isPillType ? uniformPillW : (defs.width  ?? 80);
  const baseH = isPillType ? 52           : (defs.height ?? 80);

  const elements: FloorElement[] = [];
  for (const item of items) {
    if (item.count <= 0) continue;
    const itemType = businessDemoSpaceType(item.label, sectorId ?? "", item.elementType);
    const itemDefs = ELEMENT_DEFAULTS[itemType];
    const itemW = item.elementType ? (itemDefs.width ?? elW) : elW;
    const itemH = item.elementType ? (itemDefs.height ?? baseH) : baseH;
    for (let i = 0; i < item.count; i++) {
      const staffName = item.staffNames?.[i]?.trim();
      const slotEmoji = item.staffEmojis?.[i] ?? item.emoji;
      const label = staffName
        ? staffName
        : item.count > 1 ? `${slotEmoji} ${i + 1}` : slotEmoji;
      const elementType = item.elementType ? itemType : elType;
      const capacity = item.capacity ?? (item.elementType ? itemDefs.capacity : defs.capacity) ?? 1;
      const size = isPillType && !item.elementType
        ? { width: itemW, height: itemH }
        : newFloorElementSize(elementType, label, itemW, itemH, capacity);

      elements.push({
        id: makeElementId(),
        layoutGroup: item.id,
        type: elementType,
        label,
        capacity,
        ...(item.zone ? { zone: item.zone } : {}),
        x: 0,
        y: 0,
        ...size,
        ...(elementType === "mesa" ? { dimensionsCustomized: false } : {}),
        status:    "disponible",
        reservable: true,
      });

    }
  }

  return layoutNewFloorElements(elements);
}

const floorStatusKey = (status: FloorElementStatus): TranslationKey => `floor_status_${status}`;
const floorElementKey = (type: FloorElementType): TranslationKey => `floor_element_${type}`;
const floorReservationKey = (status: FloorReservation["status"]): TranslationKey => `floor_reservation_${status}`;

const statusOptions: FloorElementStatus[] = [
  "disponible", "reservado", "ocupado", "bloqueado", "mantenimiento", "pendiente",
];

function countByType(elements: FloorElement[], type: FloorElementType) {
  return elements.filter(e => e.type === type).length + 1;
}

// ── Grid background — adapts to the live canvas dimensions ────────────────────

function GridBackground({ w, h }: { w: number; h: number }) {
  const {color:activityColor,foreground:activityForeground} = useBusinessActivityPresentation(activityStyleBase);

  const cols = Math.ceil(w / 60);
  const rows = Math.ceil(h / 60);
  return (
    <View style={{ position: "absolute", width: w, height: h }} pointerEvents="none">
      {Array.from({ length: cols + 1 }).map((_, i) => (
        <View key={`c${i}`} style={{ position: "absolute", left: i * 60, top: 0, width: 1, height: h, backgroundColor: activityColor(GRID_COL) }} />
      ))}
      {Array.from({ length: rows + 1 }).map((_, i) => (
        <View key={`r${i}`} style={{ position: "absolute", top: i * 60, left: 0, height: 1, width: w, backgroundColor: activityColor(GRID_COL) }} />
      ))}
    </View>
  );
}

// ── Floor element view ─────────────────────────────────────────────────────────

interface FloorElementViewProps {
  el: FloorElement;
  selected: boolean;
  isEditorMode: boolean;
  canvasScale: import("react-native-reanimated").SharedValue<number>;
  canvasMaxW: import("react-native-reanimated").SharedValue<number>;
  canvasMaxH: import("react-native-reanimated").SharedValue<number>;
  onSelect: (id: string) => void;
  onDoubleTap: (id: string) => void;
  onDragEnd: (id: string, x: number, y: number) => void;
  onResizeEnd: (id: string, w: number, h: number) => void;
  businessIcon?: string;
  immediateSelection?: boolean;
  statusColorOverride?: string;
}

export function FloorElementView({
  el, selected, isEditorMode, canvasScale, canvasMaxW, canvasMaxH,
  onSelect, onDoubleTap, onDragEnd, onResizeEnd, businessIcon, immediateSelection = false, statusColorOverride,
}: FloorElementViewProps) {
  const {color:activityColor,foreground:activityForeground} = useBusinessActivityPresentation(activityStyleBase);

  const posX      = useSharedValue(el.x);
  const posY      = useSharedValue(el.y);
  const elW       = useSharedValue(el.width);
  const elH       = useSharedValue(el.height);
  const isDragging   = useSharedValue(false);
  const isResizing   = useSharedValue(false);
  const startX    = useSharedValue(el.x);
  const startY    = useSharedValue(el.y);
  const startW    = useSharedValue(el.width);
  const startH    = useSharedValue(el.height);

  // Sync from props when not actively interacting
  useEffect(() => {
    if (!isDragging.value) {
      posX.value = el.x;
      posY.value = el.y;
    }
  }, [el.x, el.y]);

  useEffect(() => {
    if (!isResizing.value) {
      elW.value = el.width;
      elH.value = el.height;
    }
  }, [el.width, el.height]);

  // Double-tap detection in JS
  const tapTimer   = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stableSelect     = useCallback((id: string) => onSelect(id), [onSelect]);
  const stableDoubleTap  = useCallback((id: string) => onDoubleTap(id), [onDoubleTap]);
  const stableDragEnd    = useCallback((id: string, x: number, y: number) => onDragEnd(id, x, y), [onDragEnd]);
  const stableResizeEnd  = useCallback((id: string, w: number, h: number) => onResizeEnd(id, w, h), [onResizeEnd]);

  const handleTap = useCallback(() => {
    if (immediateSelection) { stableSelect(el.id); return; }
    if (tapTimer.current) {
      clearTimeout(tapTimer.current);
      tapTimer.current = null;
      if (isEditorMode) stableDoubleTap(el.id);
    } else {
      tapTimer.current = setTimeout(() => {
        tapTimer.current = null;
        stableSelect(el.id);
      }, 280);
    }
  }, [isEditorMode, el.id, stableSelect, stableDoubleTap, immediateSelection]);

  // Drag gesture (long press to start in editor, immediate in client)
  const panGesture = useMemo(() =>
    blockExternal(
      Gesture.Pan()
        .enabled(isEditorMode)
        .activateAfterLongPress(280)
    )
      .onStart(() => {
        "worklet";
        isDragging.value = true;
        startX.value = posX.value;
        startY.value = posY.value;
        runOnJS(Haptics.selectionAsync)();
      })
      .onUpdate((e) => {
        "worklet";
        const s = canvasScale.value;
        // No upper-bound clamp — the canvas expands automatically when the element
        // is placed beyond the current boundary (canvasDims recomputes on drag end).
        // Only prevent dragging into negative coordinates.
        const nx = Math.max(0, startX.value + e.translationX / s);
        const ny = Math.max(0, startY.value + e.translationY / s);
        posX.value = nx;
        posY.value = ny;
      })
      .onEnd(() => {
        "worklet";
        isDragging.value = false;
        runOnJS(stableDragEnd)(el.id, posX.value, posY.value);
        runOnJS(Haptics.impactAsync)(Haptics.ImpactFeedbackStyle.Light);
      })
      .onFinalize(() => {
        "worklet";
        isDragging.value = false;
      }),
  [isEditorMode, el.id, canvasScale, canvasMaxW, canvasMaxH, stableDragEnd]);

  // Tap gesture
  const tapGesture = useMemo(() =>
    Gesture.Tap()
      .runOnJS(true)
      .onEnd((_, success) => {
        if (success) handleTap();
      }),
  [handleTap]);

  // Combined element gesture: drag wins over tap
  const elementGesture = useMemo(() =>
    Gesture.Exclusive(panGesture, tapGesture),
  [panGesture, tapGesture]);

  // Resize gesture (on corner handle, editor only)
  const resizeGesture = useMemo(() =>
    blockExternal(
      Gesture.Pan()
        .enabled(isEditorMode && selected)
    )
      .onStart(() => {
        "worklet";
        isResizing.value = true;
        startW.value = elW.value;
        startH.value = elH.value;
        runOnJS(Haptics.selectionAsync)();
      })
      .onUpdate((e) => {
        "worklet";
        const s = canvasScale.value;
        elW.value = Math.max(MIN_EL_W, startW.value + e.translationX / s);
        elH.value = Math.max(MIN_EL_H, startH.value + e.translationY / s);
      })
      .onEnd(() => {
        "worklet";
        isResizing.value = false;
        runOnJS(stableResizeEnd)(el.id, elW.value, elH.value);
      })
      .onFinalize(() => {
        "worklet";
        isResizing.value = false;
      }),
  [isEditorMode, selected, el.id, canvasScale, stableResizeEnd]);

  // Animated styles
  const containerStyle = useAnimatedStyle(() => ({
    position: "absolute",
    left: posX.value,
    top: posY.value,
    width: elW.value,
    height: elH.value,
  }));

  const statusColor = statusColorOverride ?? STATUS_COLORS[el.status];
  const circle  = isCircle(el.type);
  const pill    = isPill(el.type) && (el.demoKind === "professional" || !el.demoKind && el.height === 52);
  const dashed  = isDashed(el.type);

  // Cápsula: radio = la mitad del lado más corto → forma de pastilla
  const pillRadius = Math.min(el.width, el.height) / 2;
  const borderRad  = circle ? el.width / 2 : pill ? pillRadius : 10;

  // Iconos: los elementos cápsula (profesionales) muestran sólo el nombre
  const showIcon  = !pill;
  const physicalText = floorElementTextMetrics(el);
  const iconSz    = physicalText.iconSize;
  // Para cápsulas: texto un poco más grande y ajustado al ancho
  const labelSz   = pill
    ? Math.max(10, Math.min(el.width * 0.16, 15))
    : Math.max(7, Math.min(el.width, el.height) * 0.155);

  return (
    <GestureDetector gesture={elementGesture}>
      <Animated.View
        style={[
          containerStyle,
          {
            borderRadius:      borderRad,
            backgroundColor:   selected ? statusColor + "44" : statusColor + "28",
            borderWidth:       selected ? 2.5 : 1.5,
            borderStyle:       dashed ? "dashed" : "solid",
            borderColor:       selected ? statusColor : statusColor + "99",
            alignItems:        "center",
            justifyContent:    "center",
            shadowColor:       statusColor,
            shadowOpacity:     selected ? 0.5 : 0.22,
            shadowRadius:      selected ? 10 : 5,
            shadowOffset:      { width: 0, height: 0 },
            elevation:         selected ? 8 : 3,
          },
        ]}
      >
        {/* Status dot */}
        <View style={{
          position:    "absolute",
          top:         circle ? el.width * 0.1 : pill ? 6 : 5,
          right:       circle ? el.width * 0.1 : pill ? 8 : 5,
          width:       7, height: 7, borderRadius: 4,
          backgroundColor: statusColor,
          borderWidth: 1.5, borderColor: "#fff",
        }} />

        {/* Cápsulas de profesional: emoji de sector + nombre centrado */}
        {pill ? (
          <View style={{ alignItems: "center", gap: 1 }}>
            <Text style={{ fontSize: Math.max(14, Math.min(el.width, el.height) * 0.22) }}>{businessIcon ?? "🏢"}</Text>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.55}
              style={{
                color:             "#111827",
                fontSize:          labelSz,
                fontWeight:        "800",
                textAlign:         "center",
                paddingHorizontal: 8,
                letterSpacing:     0.1,
              }}
            >
              {el.label}
            </Text>
          </View>
        ) : (
          /* Otros elementos: icono + label */
          <View style={{ width: "100%", height: "100%", alignItems: "center", justifyContent: "center", paddingTop: 3, paddingBottom: (el.capacity ?? 0) > 0 ? 18 : 3 }}>
            {showIcon && (["mesa", "silla", "butaca"].includes(el.type) ? (
              <PhysicalElementIcon type={el.type as "mesa" | "silla" | "butaca"} size={iconSz} color={statusColor} />
            ) : (
              <Feather
                name={(ELEMENT_ICONS[el.type] ?? "star") as any}
                size={iconSz}
                color={statusColor}
              />
            ))}
            <Text
              testID={"floor-element-label-" + el.id}
              adjustsFontSizeToFit
              minimumFontScale={0.65}
              style={{
                color:             "#111827",
                fontSize:          physicalText.fontSize,
                width:             physicalText.width,
                fontWeight:        "700",
                textAlign:         "center",
                marginTop:         2,
                paddingHorizontal: 0,
                lineHeight:        physicalText.lineHeight,
              }}
            >
              {el.label}
            </Text>
          </View>
        )}

        {/* Capacity badge — sólo para elementos no-cápsula */}
        {!pill && (el.capacity ?? 0) > 0 && (
          <View style={{
            position:   "absolute",
            bottom:     circle ? el.height * 0.04 : 2,
            left:       0,
            right:      0,
            alignItems: "center",
          }}>
            <View style={{
              backgroundColor:   "rgba(255,255,255,0.92)",
              borderRadius:      7,
              paddingHorizontal: 5,
              paddingVertical:   2,
            }}>
              <Text style={{ fontSize: 9, fontWeight: "600", color: GRAY }}>
                {el.capacity}p
              </Text>
            </View>
          </View>
        )}

        {/* Selection ring */}
        {selected && (
          <View
            style={{
              position:    "absolute",
              top:   -5, left:   -5, right:   -5, bottom:   -5,
              borderRadius: circle ? (el.width / 2) + 5 : pill ? pillRadius + 5 : 14,
              borderWidth:  2,
              borderColor:  activityColor(ACCENT),
              borderStyle:  "dashed",
            }}
            pointerEvents="none"
          />
        )}

        {/* Resize handle — bottom-right corner, editor + selected only */}
        {isEditorMode && selected && (
          <GestureDetector gesture={resizeGesture}>
            <View style={{
              position:        "absolute",
              right:           -18, bottom:          -18,
              width:           44,  height:           44,
              borderRadius:    22,
              backgroundColor: activityColor(ACCENT),
              borderWidth:     3,
              borderColor:     "#fff",
              alignItems:      "center",
              justifyContent:  "center",
              elevation:       12,
              shadowColor:     activityColor(ACCENT),
              shadowOpacity:   0.5,
              shadowRadius:    8,
            }}>
              <Feather name="maximize-2" size={18} color={activityForeground} />
            </View>
          </GestureDetector>
        )}
      </Animated.View>
    </GestureDetector>
  );
}

// ── Element type selector ──────────────────────────────────────────────────────

function ElementTypeSelector({ visible, onSelect, onClose }: {
  visible: boolean;
  onSelect: (type: FloorElementType) => void;
  onClose: () => void;
}) {
  const {styles:sel,color:activityColor,foreground:activityForeground} = useBusinessActivityPresentation(base_sel);

  const { t } = useLanguage();
  if (!visible) return null;
  return (
    <View style={sel.overlay} pointerEvents="box-none">
      <TouchableOpacity style={sel.backdrop} activeOpacity={1} onPress={onClose} />
      <View style={sel.sheet}>
        <View style={sel.handleBar} />
        <Text style={sel.title}>{t("floor_add_element")}</Text>
        <Text style={sel.sub}>{t("floor_element_question")}</Text>
        <View style={sel.grid}>
          {elementTypeItems.map(item => (
            <TouchableOpacity
              key={item.type}
              style={[sel.typeCard, { borderColor: activityColor(item.color) + "55" }]}
              activeOpacity={0.8}
              onPress={() => { Haptics.selectionAsync().catch(() => {}); onSelect(item.type); }}
            >
              <View style={[sel.typeIcon, { backgroundColor: activityColor(item.color) + "22" }]}>
                {["mesa", "silla", "butaca"].includes(item.type) ? (
                  <PhysicalElementIcon type={item.type as "mesa" | "silla" | "butaca"} size={22} color={activityColor(item.color)} />
                ) : (
                  <Feather name={item.icon as any} size={22} color={activityColor(item.color)} />
                )}
              </View>
              <Text style={[sel.typeLabel, { color: activityColor(item.color) }, item.type === "habitacion" && { fontSize: 9.5 }]}>{t(floorElementKey(item.type))}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <TouchableOpacity style={sel.cancelBtn} onPress={onClose}>
          <Text style={sel.cancelTxt}>{t("cancel")}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ── Element editor ─────────────────────────────────────────────────────────────

function ElementEditor({ el, visible, onSave, onDelete, onDuplicate, onMassDuplicate, onClose, showZone = false }: {
  el: FloorElement | null;
  visible: boolean;
  onSave: (updated: FloorElement) => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
  onMassDuplicate: (id: string) => void;
  onClose: () => void;
  showZone?: boolean;
}) {
  const {styles:ed,color:activityColor,foreground:activityForeground} = useBusinessActivityPresentation(base_ed);

  const { t, lang } = useLanguage();
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState<FloorElement | null>(null);
  const [statusOpen, setStatusOpen] = useState(false);
  const kbOffset = useSharedValue(0);

  useEffect(() => { if (el) setDraft({ ...el }); }, [el]);

  useEffect(() => {
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const onShow = (e: any) => {
      kbOffset.value = withTiming(e.endCoordinates.height, { duration: 250 });
    };
    const onHide = () => {
      kbOffset.value = withTiming(0, { duration: 200 });
    };
    const s1 = Keyboard.addListener(showEvent, onShow);
    const s2 = Keyboard.addListener(hideEvent, onHide);
    return () => { s1.remove(); s2.remove(); };
  }, []);

  const sheetAnim = useAnimatedStyle(() => ({
    transform: [{ translateY: -kbOffset.value }],
    maxHeight: Math.max(140, SH - insets.top - kbOffset.value - 20),
  }));

  if (!visible || !draft) return null;

  const statusColor = STATUS_COLORS[draft.status];

  return (
    <View style={ed.overlay} pointerEvents="box-none">
      <TouchableOpacity style={ed.backdrop} activeOpacity={1} onPress={() => { Keyboard.dismiss(); onClose(); }} />
      <Animated.View style={[{ position: "absolute", bottom: 0, left: 0, right: 0 }, sheetAnim]}>
        <View style={[ed.sheet, { position: "relative", bottom: undefined, flexShrink: 1 }]}>
          <View style={ed.handleBar} />

          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            bounces={false}
            contentContainerStyle={{ paddingBottom: 8 }}
          >
            <View style={ed.headerRow}>
              <View style={[ed.typePill, { backgroundColor: activityColor(ACCENT) + "22" }]}>
                {["mesa", "silla", "butaca"].includes(draft.type) ? (
                  <PhysicalElementIcon type={draft.type as "mesa" | "silla" | "butaca"} size={13} color={activityColor(ACCENT)} />
                ) : (
                  <Feather name={(ELEMENT_ICONS[draft.type] ?? "star") as any} size={13} color={activityColor(ACCENT)} />
                )}
                <Text style={[ed.typePillTxt, { color: activityColor(ACCENT) }]}>{t(floorElementKey(draft.type))}</Text>
              </View>
              <Text style={ed.editorHint}>{t("floor_quick_edit")}</Text>
            </View>

            <View style={ed.fieldRow}>
              <Text style={ed.fieldLabel}>{t("floor_name")}</Text>
              <TextInput
                style={ed.input}
                value={draft.label}
                onChangeText={v => setDraft(d => d ? { ...d, label: v } : d)}
                placeholder={t("floor_name_hint")}
                placeholderTextColor={DIM}
                returnKeyType="done"
                autoFocus
              />
            </View>

            {showZone && <View style={ed.fieldRow}>
              <Text style={ed.fieldLabel}>{lang === "en" ? "Area" : "Zona"}</Text>
              <TextInput testID="floor-element-zone" accessibilityLabel={lang === "en" ? "Resource area" : "Zona del puesto"}
                style={ed.input} value={draft.zone ?? draft.label} maxLength={160} returnKeyType="done"
                onChangeText={value => setDraft(previous => previous ? { ...previous, zone: value } : previous)} />
            </View>}
            <View style={ed.fieldRow}>
              <Text style={ed.fieldLabel}>{t("floor_capacity")}</Text>
              <View style={ed.numRow}>
                <TouchableOpacity style={ed.numBtn} onPress={() => setDraft(d => d ? { ...d, capacity: Math.max(1, (d.capacity ?? 1) - 1) } : d)}>
                  <Feather name="minus" size={16} color={activityColor(ACCENT)} />
                </TouchableOpacity>
                <Text style={ed.numVal}>{draft.capacity ?? 1}</Text>
                <TouchableOpacity style={ed.numBtn} onPress={() => setDraft(d => d ? { ...d, capacity: (d.capacity ?? 1) + 1 } : d)}>
                  <Feather name="plus" size={16} color={activityColor(ACCENT)} />
                </TouchableOpacity>
              </View>
            </View>

            {/* Status */}
            <View style={ed.fieldRow}>
              <Text style={ed.fieldLabel}>{t("floor_state")}</Text>
              <TouchableOpacity
                style={[ed.statusPicker, { borderColor: statusColor + "88", backgroundColor: statusColor + "18" }]}
                onPress={() => setStatusOpen(s => !s)}
              >
                <View style={[ed.statusDot, { backgroundColor: statusColor }]} />
                <Text style={[ed.statusTxt, { color: statusColor }]}>{t(floorStatusKey(draft.status))}</Text>
                <Feather name={statusOpen ? "chevron-up" : "chevron-down"} size={14} color={statusColor} />
              </TouchableOpacity>
            </View>

            {statusOpen && (
              <View style={ed.statusDropdown}>
                {statusOptions.map(s => (
                  <TouchableOpacity
                    key={s}
                    style={[ed.statusOption, draft.status === s && { backgroundColor: STATUS_COLORS[s] + "22" }]}
                    onPress={() => { setDraft(d => d ? { ...d, status: s } : d); setStatusOpen(false); }}
                  >
                    <View style={[ed.statusDot, { backgroundColor: STATUS_COLORS[s] }]} />
                    <Text style={[ed.statusOptionTxt, { color: STATUS_COLORS[s] }]}>{t(floorStatusKey(s))}</Text>
                    {draft.status === s && <Feather name="check" size={13} color={STATUS_COLORS[s]} />}
                  </TouchableOpacity>
                ))}
              </View>
            )}

            <View style={ed.actions}>
              <TouchableOpacity style={[ed.actionBtn, { borderColor: activityColor("#F59E0B44"), backgroundColor: activityColor("#F59E0B11") }]}
                onPress={() => { onDuplicate(draft.id); onClose(); }}
              >
                <Feather name="copy" size={14} color={activityColor("#F59E0B")} />
                <Text style={[ed.actionTxt, { color: activityColor("#F59E0B") }]}>{t("floor_duplicate")}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[ed.actionBtn, { borderColor: activityColor("#8B5CF644"), backgroundColor: activityColor("#8B5CF611") }]}
                onPress={() => { onMassDuplicate(draft.id); onClose(); }}
              >
                <Feather name="layers" size={14} color={activityColor("#8B5CF6")} />
                <Text style={[ed.actionTxt, { color: activityColor("#8B5CF6") }]}>{t("floor_duplicate_many")}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[ed.actionBtn, { borderColor: DANGER + "44", backgroundColor: DANGER + "11" }]}
                onPress={() => { onDelete(draft.id); onClose(); }}
              >
                <Feather name="trash-2" size={14} color={DANGER} />
                <Text style={[ed.actionTxt, { color: DANGER }]}>{t("floor_delete")}</Text>
              </TouchableOpacity>
            </View>

            <GoPressable style={ed.saveBtn} onPress={() => {
              if (showZone && !(draft.zone ?? draft.label).trim()) { Alert.alert(lang === "en" ? "Area" : "Zona", lang === "en" ? "Enter the resource area." : "Indica la zona del puesto."); return; }
              onSave(showZone ? { ...draft, zone: (draft.zone ?? draft.label).trim() } : draft); onClose();
            }}>
              <Feather name="check" size={16} color={activityForeground} />
              <Text style={ed.saveTxt}>{t("floor_save_changes")}</Text>
            </GoPressable>
          </ScrollView>
        </View>
      </Animated.View>
    </View>
  );
}

// ── Mass duplicate modal ───────────────────────────────────────────────────────

function MassDuplicateModal({ el, visible, onConfirm, onClose }: {
  el: FloorElement | null;
  visible: boolean;
  onConfirm: (id: string, count: number) => void;
  onClose: () => void;
}) {
  const {styles:md,color:activityColor,foreground:activityForeground} = useBusinessActivityPresentation(base_md);

  const { t } = useLanguage();
  const [countStr, setCountStr] = useState("10");

  useEffect(() => { if (visible) setCountStr("10"); }, [visible]);

  if (!visible || !el) return null;

  const count = Math.max(1, Math.min(200, parseInt(countStr, 10) || 1));
  const baseName = el.label.replace(/\s*\(copia\)$/i, "").replace(/\s+\d+$/, "").trim();

  return (
    <View style={md.overlay} pointerEvents="box-none">
      <TouchableOpacity style={md.backdrop} activeOpacity={1} onPress={onClose} />
      <View style={md.sheet}>
        <View style={md.handleBar} />

        <View style={md.titleRow}>
          <View style={md.titleIcon}>
            <Feather name="layers" size={18} color={activityColor("#8B5CF6")} />
          </View>
          <View>
            <Text style={md.title}>{t("floor_mass_duplicate")}</Text>
            <Text style={md.sub}>"{el.label}"</Text>
          </View>
        </View>

        <Text style={md.fieldLabel}>{t("floor_copy_count")}</Text>
        <View style={md.countRow}>
          <TouchableOpacity
            style={md.countBtn}
            onPress={() => setCountStr(String(Math.max(1, count - 1)))}
            activeOpacity={0.7}
          >
            <Feather name="minus" size={20} color={activityColor("#8B5CF6")} />
          </TouchableOpacity>
          <TextInput
            style={md.countInput}
            value={countStr}
            onChangeText={v => setCountStr(v.replace(/[^0-9]/g, ""))}
            keyboardType="number-pad"
            maxLength={3}
            selectTextOnFocus
          />
          <TouchableOpacity
            style={md.countBtn}
            onPress={() => setCountStr(String(Math.min(200, count + 1)))}
            activeOpacity={0.7}
          >
            <Feather name="plus" size={20} color={activityColor("#8B5CF6")} />
          </TouchableOpacity>
        </View>

        <View style={md.previewBox}>
          <Text style={md.previewLabel}>{t("floor_will_create")}</Text>
          <Text style={md.previewNames} numberOfLines={2}>
            {baseName} 1, {baseName} 2
            {count > 2 ? `, … ${baseName} ${count}` : ""}
          </Text>
          <Text style={md.previewHint}>
            {t("floor_copy_hint")}
          </Text>
        </View>

        <TouchableOpacity
          style={md.confirmBtn}
          onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); onConfirm(el.id, count); onClose(); }}
          activeOpacity={0.85}
        >
          <Feather name="copy" size={16} color={activityForeground} />
          <Text style={md.confirmTxt}>{t("floor_create_copies").replace("__COUNT__", String(count))}</Text>
        </TouchableOpacity>

        <TouchableOpacity style={md.cancelBtn} onPress={onClose}>
          <Text style={md.cancelTxt}>{t("cancel")}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ── Selected element action bar ────────────────────────────────────────────────

function SelectedElementBar({ el, mode, onEdit, onBook, onDeselect }: {
  el: FloorElement | null;
  mode: "editor" | "cliente" | "split";
  onEdit: () => void;
  onBook: () => void;
  onDeselect: () => void;
}) {
  const {styles:seb,color:activityColor,foreground:activityForeground} = useBusinessActivityPresentation(base_seb);

  const { t } = useLanguage();
  const { demo } = useBusinessConfig();
  if (!el) return null;
  const statusColor = STATUS_COLORS[el.status];
  const canBook = el.status === "disponible" || (Boolean(demo) && el.status === "reservado");

  return (
    <View style={seb.bar}>
      {/* Left: name + status */}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={seb.name} numberOfLines={1}>{el.label}</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5, marginTop: 2 }}>
          <View style={[seb.dot, { backgroundColor: statusColor }]} />
          <Text style={[seb.status, { color: statusColor }]}>{t(floorStatusKey(el.status))}</Text>
          {(el.capacity ?? 0) > 0 && (
            <Text style={seb.cap}>· {el.capacity}p</Text>
          )}
        </View>
      </View>

      {/* Right: actions */}
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
        {Boolean(demo) && canBook && mode === "cliente" && (
          <TouchableOpacity style={seb.bookBtn} onPress={onBook} activeOpacity={0.85}>
            <Feather name="calendar" size={13} color="#fff" />
            <Text style={seb.bookTxt}>{t("floor_book")}</Text>
          </TouchableOpacity>
        )}
        {mode === "editor" && (
          <TouchableOpacity style={seb.editBtn} onPress={onEdit} activeOpacity={0.85}>
            <Feather name="edit-2" size={13} color={activityColor(ACCENT)} />
          </TouchableOpacity>
        )}
        <TouchableOpacity style={seb.closeBtn} onPress={onDeselect} activeOpacity={0.8}>
          <Feather name="x" size={14} color={GRAY} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ── Booking date helpers ───────────────────────────────────────────────────────

function getBookingDays(count = 14): string[] {
  const days: string[] = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(getToday().getTime() + i * 86_400_000);
    days.push(formatISODate(d));
  }
  return days;
}

function formatBookingDateLabel(isoDate: string, locale: string, t: ReturnType<typeof useLanguage>["t"]): string {
  const today    = formatISODate(getToday());
  const tomorrow = formatISODate(new Date(getToday().getTime() + 86_400_000));
  if (isoDate === today)    return t("status_today");
  if (isoDate === tomorrow) return t("status_tomorrow");
  const d = new Date(isoDate + "T00:00:00");
  return d.toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" });
}

// ── Client booking sheet ───────────────────────────────────────────────────────

function ClientBookingSheet({ el, planId, visible, onClose, onBooked, demo = false }: {
  el: FloorElement | null;
  planId: string;
  visible: boolean;
  onClose: () => void;
  onBooked: (r: FloorReservation & { dateISO?: string }) => void | Promise<void>;
  demo?: boolean;
}) {
  const {styles:cb,color:activityColor,foreground:activityForeground} = useBusinessActivityPresentation(base_cb);

  const { t, lang, locale } = useLanguage();
  const [name, setName]   = useState("");
  const [time, setTime]   = useState("");
  const [notes, setNotes] = useState("");
  const submittingRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const todayISO    = formatISODate(getToday());
  const [selectedDateISO, setSelectedDateISO] = useState(todayISO);
  const bookingDays = useMemo(() => getBookingDays(14), []);

  // ── Keyboard offset — sheet rises to stay above the keyboard ────────────
  const [kbOffset, setKbOffset] = useState(0);
  useEffect(() => {
    const showEvt = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvt = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const onShow  = Keyboard.addListener(showEvt, e => setKbOffset(e.endCoordinates.height));
    const onHide  = Keyboard.addListener(hideEvt, () => setKbOffset(0));
    return () => { onShow.remove(); onHide.remove(); };
  }, []);

  // Reset keyboard offset when sheet closes
  useEffect(() => { if (!visible) setKbOffset(0); }, [visible]);

  const insets = useSafeAreaInsets();
  if (!visible || !el) return null;

  const canBook = el.status === "disponible" || (demo && el.status === "reservado");
  const statusColor = STATUS_COLORS[el.status];

  const handleConfirm = async () => {
    if (demo && submittingRef.current) return;
    if (!name.trim()) { Alert.alert(t("floor_missing_name"), t("floor_enter_name")); return; }
    const r: FloorReservation & { dateISO?: string } = {
      ...(demo ? { dateISO: selectedDateISO } : {}),
      id: makeReservationId(),
      planId,
      elementId:    el.id,
      customerName: name.trim(),
      date:         formatBookingDateLabel(selectedDateISO, locale, t),
      time:         time.trim(),
      notes:        notes.trim() || undefined,
      status:       "pendiente",
      createdAt:    Date.now(),
    };
    if (demo) { submittingRef.current = true; setSubmitting(true); }
    try {
      await onBooked(r);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setName(""); setSelectedDateISO(todayISO); setTime(""); setNotes("");
      onClose();
    } catch (error) {
      Alert.alert(t("floor_booking_write_error"), error instanceof Error ? error.message : t("floor_retry"));
    } finally { if (demo) { submittingRef.current = false; setSubmitting(false); } }
  };

  return (
    <View style={cb.overlay} pointerEvents="box-none">
      <TouchableOpacity style={cb.backdrop} activeOpacity={1} onPress={() => { Keyboard.dismiss(); onClose(); }} />

      {/* Sheet shifts up by keyboard height — same pattern used in notes/editor panels */}
      <View style={[cb.sheet, { bottom: kbOffset, maxHeight: Math.max(140, SH - insets.top - kbOffset - 20) }]}>
        <View style={cb.handleBar} />

        {/* ScrollView keeps every field visible when keyboard is open */}
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: kbOffset > 0 ? 12 : 0 }}
          bounces={false}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 4 }}>
            <View style={[cb.statusDot, { backgroundColor: statusColor }]} />
            <Text style={cb.title}>{el.label}</Text>
            <View style={[cb.statusPill, { backgroundColor: statusColor + "22" }]}>
              <Text style={[cb.statusLbl, { color: statusColor }]}>{t(floorStatusKey(el.status))}</Text>
            </View>
          </View>
          <Text style={cb.sub}>
            {t(floorElementKey(el.type))} · {t("floor_people").replace("__COUNT__", String(el.capacity ?? 1))}
          </Text>

          {demo && <Text style={cb.sub}>{t("floor_demo_manual_duration")}</Text>}

          {!canBook && (
            <View style={[cb.banner, { backgroundColor: statusColor + "22", borderColor: statusColor + "55" }]}>
              <Feather name="alert-circle" size={14} color={statusColor} />
              <Text style={[cb.bannerTxt, { color: statusColor }]}>
                {t("floor_unavailable_status").replace("__STATUS__", t(floorStatusKey(el.status)).toLowerCase())}
              </Text>
            </View>
          )}

          {canBook && (
            <>
              <View style={cb.field}>
                <Text style={cb.label}>{t("floor_your_name")}</Text>
                <TextInput style={cb.input} value={name} onChangeText={setName}
                  placeholder={t("floor_guest_hint")} placeholderTextColor={DIM} returnKeyType="next" />
              </View>
              {/* Fecha — strip de días */}
              <View style={cb.field}>
                <Text style={cb.label}>{t("floor_date")}</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={cb.dateStripContent}
                >
                  {bookingDays.map((d) => {
                    const active  = d === selectedDateISO;
                    const dateObj = new Date(d + "T00:00:00");
                    return (
                      <TouchableOpacity
                        key={d}
                        activeOpacity={0.7}
                        onPress={() => { Haptics.selectionAsync().catch(() => {}); setSelectedDateISO(d); }}
                        style={[cb.dateChip, active && cb.dateChipActive]}
                      >
                        <Text style={[cb.dateChipWeekday, active && cb.dateChipActiveTxt]}>
                          {lang === "es" ? WEEKDAY_LETTERS_ES[dateObj.getDay()] : ["S", "M", "T", "W", "T", "F", "S"][dateObj.getDay()]}
                        </Text>
                        <Text style={[cb.dateChipNum, active && cb.dateChipActiveTxt]}>
                          {dateObj.getDate()}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>

              {/* Hora — reloj visual GO */}
              <View style={cb.field}>
                <Text style={cb.label}>{t("floor_time")}</Text>
                <GoTimeField
                  label=""
                  value={time}
                  onConfirm={setTime}
                  minuteStep={5}
                  accentColor="#22C55E"
                  fieldStyle={cb.input}
                />
              </View>
              <View style={cb.field}>
                <Text style={cb.label}>{t("floor_note")}</Text>
                <TextInput style={[cb.input, { height: 56 }]} value={notes} onChangeText={setNotes}
                  placeholder={t("floor_note_hint")} placeholderTextColor={DIM}
                  multiline returnKeyType="done" />
              </View>
              <TouchableOpacity style={cb.confirmBtn} onPress={handleConfirm} activeOpacity={0.85} disabled={demo && submitting}>
                <Feather name="check-circle" size={16} color="#fff" />
                <Text style={cb.confirmTxt}>{t("floor_confirm_booking")}</Text>
              </TouchableOpacity>
            </>
          )}

          <TouchableOpacity style={cb.closeBtn} onPress={() => { Keyboard.dismiss(); onClose(); }}>
            <Text style={cb.closeTxt}>{t("cancel")}</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>
    </View>
  );
}

// ── Reservations list ──────────────────────────────────────────────────────────

function ReservationsList({ reservations, elements, visible, onClose }: {
  reservations: FloorReservation[];
  elements: FloorElement[];
  visible: boolean;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  if (!visible) return null;
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "flex-end" }}>
        <View style={{ backgroundColor: "#fff", borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: SH * 0.75 }}>
          <View style={{ width: 38, height: 4, borderRadius: 2, backgroundColor: "#ddd", alignSelf: "center", marginTop: 10, marginBottom: 14 }} />
          <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 20, marginBottom: 10 }}>
            <Text style={{ flex: 1, fontSize: 16, fontWeight: "800", color: TEXT }}>{t("floor_plan_bookings")}</Text>
            <TouchableOpacity onPress={onClose} hitSlop={8}>
              <Feather name="x" size={20} color={GRAY} />
            </TouchableOpacity>
          </View>
          {reservations.length === 0 ? (
            <View style={{ alignItems: "center", paddingVertical: 40 }}>
              <Feather name="calendar" size={32} color={DIM} />
              <Text style={{ color: DIM, fontSize: 14, marginTop: 10 }}>{t("floor_no_bookings")}</Text>
            </View>
          ) : (
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 30 }}>
              {reservations.map(r => {
                const el = elements.find(e => e.id === r.elementId);
                return (
                  <View key={r.id} style={{ backgroundColor: CARD, borderRadius: 12, borderWidth: 1, borderColor: BORDER, padding: 14, marginBottom: 10 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 4 }}>
                      <Text style={{ flex: 1, fontWeight: "700", fontSize: 14, color: TEXT }}>{r.customerName}</Text>
                      <View style={{ backgroundColor: "#22C55E22", borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 }}>
                        <Text style={{ color: "#22C55E", fontSize: 10, fontWeight: "700" }}>{t(floorReservationKey(r.status)).toUpperCase()}</Text>
                      </View>
                    </View>
                    <Text style={{ color: GRAY, fontSize: 12 }}>{el?.label ?? "—"} · {r.date} {r.time}</Text>
                    {r.notes ? <Text style={{ color: DIM, fontSize: 11, marginTop: 3 }}>{r.notes}</Text> : null}
                  </View>
                );
              })}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

// ── Templates sheet ────────────────────────────────────────────────────────────

function TemplatesSheet({ visible, onApply, onClose }: {
  visible: boolean;
  onApply: (tpl: BusinessTemplate) => void;
  onClose: () => void;
}) {
  const {color:activityColor,foreground:activityForeground} = useBusinessActivityPresentation(activityStyleBase);

  const { t } = useLanguage();
  if (!visible) return null;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.48)", justifyContent: "flex-end" }}>
        <View style={{ backgroundColor: "#fff", borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: SH * 0.82 }}>
          <View style={{ width: 38, height: 4, borderRadius: 2, backgroundColor: "#ddd", alignSelf: "center", marginTop: 10 }} />

          {/* Header */}
          <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 20, paddingTop: 14, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: BORDER }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 17, fontWeight: "900", color: TEXT, letterSpacing: 0.3 }}>{t("floor_templates_heading")}</Text>
              <Text style={{ fontSize: 12, color: GRAY, marginTop: 2 }}>{t("floor_templates_hint")}</Text>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={10}>
              <Feather name="x" size={20} color={GRAY} />
            </TouchableOpacity>
          </View>

          {/* Template list */}
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 30, paddingTop: 14 }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
              {BUSINESS_TEMPLATES.map(tpl => (
                <TouchableOpacity
                  key={tpl.id}
                  style={{
                    width: (SW - 52) / 2,
                    backgroundColor: "#FAFBFF",
                    borderRadius: 18,
                    borderWidth: 1.5,
                    borderColor: activityColor(tpl.color) + "44",
                    paddingVertical: 20,
                    paddingHorizontal: 12,
                    gap: 10,
                    alignItems: "center",
                  }}
                  activeOpacity={0.78}
                  onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); onApply(tpl); }}
                >
                  <View style={{
                    width: 52,
                    height: 52,
                    borderRadius: 26,
                    backgroundColor: activityColor(tpl.color) + "18",
                    borderWidth: 1,
                    borderColor: activityColor(tpl.color) + "40",
                    alignItems: "center",
                    justifyContent: "center",
                  }}>
                    <Text style={{ fontSize: 26, lineHeight: 32 }}>{tpl.emoji}</Text>
                  </View>
                  <Text style={{ fontSize: 13, fontWeight: "900", color: TEXT, textAlign: "center", letterSpacing: 0.1 }}>{tpl.name}</Text>
                  <Text style={{ fontSize: 11, color: GRAY, lineHeight: 16, textAlign: "center" }}>{tpl.summary}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

// ── Main screen ────────────────────────────────────────────────────────────────

export interface PlanoEmpresaPanelProps {
  businessId: string;
  businessName?: string;
  templateId?: string;
  onClose: () => void;
  /** Return to the immediate presenter; Close keeps the container's exit route. */
  onBack?: () => void;
  navigationScreenKey?: string;
  navigationButtonKey?: string;
  navigationHandedness?: "left" | "right";
  /** Wizard: avanza al paso siguiente (Paso 7 → Paso 8) desde dentro del plano */
  onNext?: () => void;
  /** Oculta el FAB flotante interno (usar cuando el padre ya tiene el suyo propio) */
  hideFAB?: boolean;
  /** Full-screen wizard needs its own pair even when the underlying panel owns navigation. */
  showBackButton?: boolean;
  /** The booking panel already supplies the title and its own view controls. */
  embeddedInBookingPanel?: boolean;
  /** Lets the owner keep floating navigation clear of the actual footer bounds. */
  onFooterHeightChange?: (height: number) => void;
  /** Read-only representation of the same reservable IDs; never books or edits. */
  resourceSelection?: {
    selectedId?: string | null;
    onSelect: (id: string) => void;
    availability?: Record<string, "available" | "occupied" | "unavailable" | "unknown">;
  };
}

// ── Inline reservations panel for split mode ────────────────────────────────

const RESERVATION_STATUS_COLORS: Record<"pendiente" | "confirmada" | "cancelada", string> = {
  pendiente:  "#F59E0B",
  confirmada: "#22C55E",
  cancelada:  "#EF4444",
};

function SplitReservationsPanel({
  reservations, elements, flex,
}: { reservations: FloorReservation[]; elements: FloorElement[]; flex: number }) {
  const {styles:sp,color:activityColor,foreground:activityForeground} = useBusinessActivityPresentation(base_sp);

  const { t } = useLanguage();
  const elementLabel = (id: string) =>
    elements.find(e => e.id === id)?.label ?? t("floor_space");

  return (
    <View style={[sp.root, { flex }]}>
      <View style={sp.header}>
        <Feather name="calendar" size={14} color={activityColor(ACCENT)} />
        <Text style={sp.headerTxt}>{t("floor_active_bookings")}</Text>
        <Text style={sp.count}>{reservations.length}</Text>
      </View>
      {reservations.length === 0 ? (
        <View style={sp.empty}>
          <Feather name="check-circle" size={24} color={DIM} />
          <Text style={sp.emptyTxt}>{t("floor_no_active_bookings")}</Text>
        </View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingHorizontal: 12, paddingBottom: 8 }}>
          {reservations.map(r => (
            <View key={r.id} style={sp.row}>
              <View style={[sp.dot, { backgroundColor: RESERVATION_STATUS_COLORS[r.status] }]} />
              <View style={{ flex: 1 }}>
                <Text style={sp.name} numberOfLines={1}>{r.customerName}</Text>
                <Text style={sp.sub} numberOfLines={1}>{elementLabel(r.elementId)} · {r.date}{r.time ? ` · ${r.time}` : ""}</Text>
              </View>
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

export function PlanoEmpresaScreen({ businessId: requestedBusinessId, businessName, templateId, onClose: closeDestination, onBack: backDestination, navigationScreenKey = "plano", navigationButtonKey = "close", navigationHandedness, onNext, hideFAB = false, showBackButton = false, embeddedInBookingPanel = false, onFooterHeightChange, resourceSelection }: PlanoEmpresaPanelProps) {
  const {styles:s,color:activityColor,foreground:activityForeground} = useBusinessActivityPresentation(base_s);

  const insets = useSafeAreaInsets();
  const [navigationFooterHeight, setNavigationFooterHeight] = useState(0);
  const { t, lang } = useLanguage();
  const { config: bizConfig, demo, updateConfig, waitForConfigSave } = useBusinessConfig();
  const businessId = demo?.businessId ?? requestedBusinessId;
  const floorRepository = demo ?? {
    loadFloorPlan: async (id: string) => {
      if (!isCloudId(id)) throw new Error("Selecciona una empresa real antes de consultar su plano.");
      const cloud = await getCloudConfiguration<BusinessConfig>(id);
      if (cloud?.floorPlan) {
        if (cloud.floorPlan.businessId !== id) throw new Error("El plano guardado pertenece a otra empresa.");
        const cached = await loadFloorPlan(id);
        return cached?.id === cloud.floorPlan.id && cached.backgroundImage?.startsWith("file:")
          ? { ...cloud.floorPlan, backgroundImage: cached.backgroundImage } : cloud.floorPlan;
      }
      // Older plans remain available for an explicit save into the hosted configuration.
      return loadFloorPlan(id);
    },
    saveFloorPlan: async (next: FloorPlan) => {
      if (!isCloudId(next.businessId) || next.businessId !== businessId || !waitForConfigSave)
        throw new Error("No se puede verificar la empresa del plano.");
      const hosted = { ...next, backgroundImage: next.backgroundImage?.startsWith("file:") ? undefined : next.backgroundImage };
      const previous=(await getCloudConfiguration<BusinessConfig>(businessId))?.floorPlan;
      if((previous?.persistenceRevision??0)!==(next.persistenceRevision??0) && floorPlanPersistenceSignature(previous)!==floorPlanPersistenceSignature(hosted))
        throw Object.assign(Error("El plano se ha actualizado. Conserva tus cambios y vuelve a cargar la última versión antes de guardar."),{code:"FLOOR_PLAN_CONFLICT"});
      hosted.persistenceRevision=(previous?.persistenceRevision??0)+1;
      updateConfig({ floorPlan: hosted }, businessId);
      await waitForConfigSave(businessId);
      // Device storage is a cache only, written after the hosted save succeeds.
      const verified=(await getCloudConfiguration<BusinessConfig>(businessId))?.floorPlan;
      if(!verified || floorPlanPersistenceSignature(verified)!==floorPlanPersistenceSignature(hosted) || verified.persistenceRevision!==hosted.persistenceRevision)
        throw Error("No se pudo confirmar el plano guardado. Tus cambios siguen en el editor.");
      const saved={...next,persistenceRevision:verified.persistenceRevision};
      await saveFloorPlan(saved);return saved;
    },
    loadReservations: async (_planId: string): Promise<FloorReservation[]> => {
      if (!isCloudId(businessId)) throw new Error("Selecciona una empresa real para consultar reservas.");
      const bookings = await getLiveBusinessBookings(businessId);
      return bookings.filter(row => row.restaurantTableId && ["PENDING", "CONFIRMED"].includes(row.serverStatus ?? ""))
        .map(row => ({ id: row.id, planId: _planId, elementId: row.restaurantTableId!,
          customerName: row.receipt?.customerName || "Reserva", date: row.startDatetime.slice(0, 10),
          time: row.startDatetime.slice(11, 16), status: row.serverStatus === "CONFIRMED" ? "confirmada" as const : "pendiente" as const,
          createdAt: Date.parse(row.startInstant ?? row.startDatetime), }));
    },
    saveReservations: async () => { throw new Error("Las reservas reales solo se guardan mediante el motor de reservas."); },
  };
  const [viewportWidth, setViewportWidth] = useState(() => Dimensions.get("window").width);
  const isCompactPhone = Platform.OS === "ios" ? !Platform.isPad : viewportWidth < 600;

  useEffect(() => {
    if (typeof Dimensions.addEventListener !== "function") return;
    const subscription = Dimensions.addEventListener("change", ({ window }: { window: { width: number } }) => setViewportWidth(window.width));
    return () => subscription.remove();
  }, []);

  const [normalMode, setMode]           = useState<"editor" | "cliente" | "split">("editor");
  const mode = resourceSelection ? "cliente" : normalMode;
  const [splitRatio, setSplitRatio]     = useState(0.5);
  useEffect(() => {
    if (isCompactPhone && mode === "split") setMode("editor");
  }, [isCompactPhone, mode]);
  const [plan, setPlan]                 = useState<FloorPlan>({
    id: demo?.planId ?? makeFloorId(), businessId, elements: [], updatedAt: Date.now(),
  });
  const currentPlan = useRef(plan);currentPlan.current=plan;
  const dirtyPlan = useRef(false), editSequence = useRef(0);
  const saveFlight = useRef<Promise<boolean> | null>(null), exitFlight = useRef(false);
  const [reservations, setReservations] = useState<FloorReservation[]>([]);
  const [selectedId, setSelectedId]     = useState<string | null>(null);
  const selectionCommitted = useRef(false);
  const [showTypeSelector, setShowTypeSelector] = useState(false);
  const [showEditor, setShowEditor]     = useState(false);
  const [clientBookEl, setClientBookEl] = useState<FloorElement | null>(null);
  const [showResList, setShowResList]   = useState(false);
  const [saving, setSaving]             = useState(false);
  const [hasChanges, setHasChanges]     = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [massDupEl, setMassDupEl]       = useState<FloorElement | null>(null);

  // ── Canvas transform shared values ──────────────────────────────────────────
  const canvasScale     = useSharedValue(0.72);
  const canvasPanX      = useSharedValue(0);
  const canvasPanY      = useSharedValue(8);
  const savedScale      = useSharedValue(0.72);
  const savedPanX       = useSharedValue(0);
  const savedPanY       = useSharedValue(8);
  const canvasAreaWidth = useSharedValue(0);
  const canvasAreaHeight = useSharedValue(0); // measured via onLayout
  // Dynamic canvas size (born from elements, not fixed).
  // Initialize to 320 (empty plan default) — useEffect below keeps them in sync.
  const sharedCW = useSharedValue(320);
  const sharedCH = useSharedValue(320);
  // For focal-point zooming (saves panX/panY at pinch start)
  const savedOffsetX = useSharedValue(0);
  const savedOffsetY = useSharedValue(0);

  // ── Canvas dimensions: born from elements + padding ─────────────────────────
  const CANVAS_PAD = 56;
  const canvasDims = useMemo(() => {
    const els = plan.elements;
    if (els.length === 0) return { w: 320, h: 320 };
    let maxX = 0, maxY = 0;
    for (const el of els) {
      maxX = Math.max(maxX, el.x + el.width);
      maxY = Math.max(maxY, el.y + el.height);
    }
    return { w: maxX + CANVAS_PAD, h: maxY + CANVAS_PAD };
  }, [plan.elements]);

  // Sync canvas dims to shared values for worklet access
  useEffect(() => {
    sharedCW.value = canvasDims.w;
    sharedCH.value = canvasDims.h;
  }, [canvasDims]);


  // Fit only the viewport; personalized resource coordinates remain untouched.
  const fitToElements = useCallback((elements: FloorElement[]) => {
    const areaW = canvasAreaWidth.value > 0 ? canvasAreaWidth.value : viewportWidth;
    const areaH = canvasAreaHeight.value > 0 ? canvasAreaHeight.value : SH * 0.70;
    const { scale, panX, panY } = floorViewportTransform(elements, areaW, areaH, MAX_SCALE);
    canvasScale.value = withTiming(scale, { duration: 380 });
    canvasPanX.value = withTiming(panX, { duration: 380 });
    canvasPanY.value = withTiming(panY, { duration: 380 });
    savedScale.value = scale; savedPanX.value = panX; savedPanY.value = panY;
  }, [canvasScale, canvasPanX, canvasPanY, savedScale, savedPanX, savedPanY, canvasAreaHeight, canvasAreaWidth, viewportWidth]);

  // Timers may finish after a form change or confirmation. Fit the rendered plan,
  // never the geometry captured before that change.
  const fitCurrentPlan = useRef<() => void>(() => {});
  fitCurrentPlan.current = () => fitToElements(resourceSelection ? plan.elements.filter(e => !e.demoArchived) : mode === "cliente"
    ? plan.elements.filter(e => e.reservable && (e.status === "disponible" || Boolean(demo) && e.status === "reservado"))
    : plan.elements);

  // ── Canvas gestures ──────────────────────────────────────────────────────────
  // clampPan — worklet that computes pan bounds dynamically from current scale.
  // Rule: at least MARGIN px of the canvas must remain visible on every side.
  // Visual math (derived from the transform formula in canvasAnimStyle):
  //   canvas left  = panX            canvas right  = CANVAS_W * scale + panX
  //   canvas top   = panY            canvas bottom = CANVAS_H * scale + panY
  // So clamping is simply:
  //   panX ∈ [MARGIN - CANVAS_W * s,  SW - MARGIN]
  //   panY ∈ [MARGIN - CANVAS_H * s,  SH - MARGIN]
  const CLAMP_MARGIN = 120; // px of canvas that must stay on-screen

  const clampPan = (px: number, py: number, s: number): [number, number] => {
    "worklet";
    const minX = CLAMP_MARGIN - sharedCW.value * s;
    const maxX = SW - CLAMP_MARGIN;
    const minY = CLAMP_MARGIN - sharedCH.value * s;
    const maxY = canvasAreaHeight.value - CLAMP_MARGIN;
    return [
      Math.max(minX, Math.min(maxX, px)),
      Math.max(minY, Math.min(maxY, py)),
    ];
  };

  const pinchGesture = useMemo(() =>
    Gesture.Pinch()
      .onStart(() => {
        "worklet";
        savedScale.value   = canvasScale.value;
        // Save panX/panY at start (not TX) — correct focal-point calculation
        // uses: canvas_coord = (screen_coord - panX) / scale
        savedOffsetX.value = canvasPanX.value;
        savedOffsetY.value = canvasPanY.value;
      })
      .onUpdate((e) => {
        "worklet";
        const newScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, savedScale.value * e.scale));
        // Canvas coordinate of focal point must stay fixed
        const cx      = (e.focalX - savedOffsetX.value) / savedScale.value;
        const cy      = (e.focalY - savedOffsetY.value) / savedScale.value;
        // New panX so focal canvas point stays at same screen position
        const rawPanX = e.focalX - cx * newScale;
        const rawPanY = e.focalY - cy * newScale;
        canvasScale.value = newScale;
        const [cpx, cpy] = clampPan(rawPanX, rawPanY, newScale);
        canvasPanX.value  = cpx;
        canvasPanY.value  = cpy;
      }),
  []);

  const canvasPanGesture = useMemo(() =>
    Gesture.Pan()
      .minPointers(1)
      .maxPointers(2)
      .onStart(() => {
        "worklet";
        savedPanX.value = canvasPanX.value;
        savedPanY.value = canvasPanY.value;
      })
      .onUpdate((e) => {
        "worklet";
        const [cx, cy] = clampPan(
          savedPanX.value + e.translationX,
          savedPanY.value + e.translationY,
          canvasScale.value,
        );
        canvasPanX.value = cx;
        canvasPanY.value = cy;
      })
      .onEnd((e) => {
        "worklet";
        // Decay with reduced velocity (0.42×) and faster deceleration for a
        // premium "heavy" feel. Clamped bounds prevent overshooting the canvas edge.
        const s    = canvasScale.value;
        const minX = CLAMP_MARGIN - sharedCW.value * s;
        const maxX = SW - CLAMP_MARGIN;
        const minY = CLAMP_MARGIN - sharedCH.value * s;
        const maxY = canvasAreaHeight.value - CLAMP_MARGIN;
        canvasPanX.value = withDecay({ velocity: e.velocityX * 0.42, deceleration: 0.982, clamp: [minX, maxX] });
        canvasPanY.value = withDecay({ velocity: e.velocityY * 0.42, deceleration: 0.982, clamp: [minY, maxY] });
      }),
  []);

  const bgTapGesture = useMemo(() =>
    Gesture.Tap()
      .runOnJS(true)
      .onEnd((_, success) => {
        if (success) { setSelectedId(null); }
      }),
  []);

  const canvasComposed = useMemo(() =>
    Gesture.Simultaneous(pinchGesture, canvasPanGesture),
  [pinchGesture, canvasPanGesture]);

  // Canvas animated style
  // Transform model: scale(s) around element center, then translate(TX, TY).
  // Net effect: screen_x = px * s + panX  (canvasPanX is the pure offset).
  // TX = -(cw*(1-s))/2 + panX cancels the scale-around-center shift so that
  // the translate term in screen space equals panX exactly.
  const canvasAnimStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: -(sharedCW.value * (1 - canvasScale.value)) / 2 + canvasPanX.value },
      { translateY: -(sharedCH.value * (1 - canvasScale.value)) / 2 + canvasPanY.value },
      { scale: canvasScale.value },
    ],
  }));

  const acceptLoadedPlan = (incoming: FloorPlan, edited=false) => {
    if (dirtyPlan.current && currentPlan.current.businessId === incoming.businessId) return false;
    if (currentPlan.current.id === incoming.id && (incoming.persistenceRevision ?? 0) < (currentPlan.current.persistenceRevision ?? 0)) return false;
    currentPlan.current=incoming;dirtyPlan.current=edited;
    setPlan(incoming);setHasChanges(edited);return true;
  };

  // ── Data ──────────────────────────────────────────────────────────────────────

  const demoPlanSignature = demo ? JSON.stringify(demo.getSnapshot().plan) : null;
  const demoReservationsSignature = demo ? JSON.stringify(demo.getSnapshot().reservations) : null;
  useEffect(() => {
    let active = true;
    floorRepository.loadFloorPlan(businessId).then(async saved => {
      if (!active) return;
      if (resourceSelection) {
        // Selection is not a configuration visit: no reconciliation, fallback
        // geometry, migration, persistence revision, or writes on exit.
        if (saved && saved.businessId === businessId) acceptLoadedPlan({ ...saved, elements: saved.elements.filter(e => !e.demoArchived) });
        setTimeout(() => { if (active) fitCurrentPlan.current(); }, 0);
        return;
      }
      if (demo) { // Both professionals and configured physical spaces use the same persisted DEMO plan.
        const synced = await demo.reconcileProfessionalPlan();
        if (!active) return;
        const visible = visibleBusinessDemoElements(synced);
        acceptLoadedPlan({ ...synced, elements: visible });
        setTimeout(() => fitCurrentPlan.current(), 350);
        return;
      }
      if (saved && saved.elements.length > 0) {
        if (bizConfig.sectorId === "restauracion") {
          const data = { config: bizConfig, plan: JSON.parse(JSON.stringify(saved)) as FloorPlan | null, bookings: [], reservations: [] };
          reconcileBusinessDemoPhysicalPlan(data, true);
          if (data.plan?.layout?.mode === "automatic") data.plan = arrangeAutomaticFloorPlan(data.plan, data.plan.layout.aspect);
          acceptLoadedPlan(data.plan!, floorPlanPersistenceSignature(data.plan) !== floorPlanPersistenceSignature(saved));
          setTimeout(() => fitCurrentPlan.current(), 350); return;
        }
        // ── 1. Migrate pill widths so long names always fit ────────────────
        const migrated = saved.elements.map(el =>
          isPill(el.type) && (el.demoKind === "professional" || !el.demoKind && el.height === 52)
            ? { ...el, width: Math.max(el.width, pillWidthForLabel(el.label)) }
            : el
        );

        // ── 2. Merge any puestos from plantillaItems not yet in the plan ──
        const plantillaItems = bizConfig.plantillaItems;
        const sectorId       = bizConfig.sectorId;
        const elType: FloorElementType =
          (sectorId && SECTOR_TO_FLOOR_TYPE[sectorId]) ? SECTOR_TO_FLOOR_TYPE[sectorId] : "silla";

        if (isPill(elType) && plantillaItems && plantillaItems.length > 0) {
          const existingLabels = new Set(
            migrated.filter(e => isPill(e.type)).map(e => e.label.trim().toLowerCase())
          );
          const missing: string[] = [];
          for (const item of plantillaItems) {
            for (let i = 0; i < item.count; i++) {
              const staffName = item.staffNames?.[i]?.trim();
              const slotEmoji = item.staffEmojis?.[i] ?? item.emoji;
              const label = staffName
                ? staffName
                : item.count > 1 ? `${slotEmoji} ${i + 1}` : slotEmoji;
              if (!existingLabels.has(label.trim().toLowerCase())) missing.push(label);
            }
          }

          if (missing.length > 0) {
            const elH = 52;
            const newPillW = Math.max(90, ...missing.map(pillWidthForLabel));
            const extraEls = layoutNewFloorElements(missing.map(label => ({
              id: makeElementId(), type: "silla" as const, label, capacity: 1, x: 0, y: 0,
              width: newPillW, height: elH, status: "disponible" as const, reservable: true,
            })), migrated);

            const merged = [...migrated, ...extraEls];
            acceptLoadedPlan({ ...saved, elements: merged },true);
            setTimeout(() => fitCurrentPlan.current(), 350);
            return;
          }
        }

        acceptLoadedPlan({ ...saved, elements: demo ? migrated.filter(element => !element.demoArchived) : migrated });
        setTimeout(() => fitCurrentPlan.current(), 350);
        return;
      }

      // Plan vacío (nuevo negocio) → prioridad 1: espacios configurados por el usuario
      const plantillaItems = bizConfig.plantillaItems;
      const sectorId       = bizConfig.sectorId;
      if (plantillaItems && plantillaItems.length > 0) {
        const autoElements = buildElementsFromPlantilla(plantillaItems, sectorId, businessId);
        if (autoElements.length > 0) {
          acceptLoadedPlan(arrangeAutomaticFloorPlan({ ...currentPlan.current, elements: autoElements }),true);
          setTimeout(() => fitCurrentPlan.current(), 350);
          return;
        }
      }

      // Prioridad 2: plantilla genérica por actividad (fallback)
      if (templateId) {
        const planoId = BOOKING_TO_PLANO_ID[templateId];
        const tpl = planoId ? BUSINESS_TEMPLATES.find(t => t.id === planoId) : undefined;
        if (tpl) {
          const autoElements: FloorElement[] = tpl.elements.map(e => ({
            ...e,
            id: makeElementId(),
          }));
          acceptLoadedPlan({ ...currentPlan.current, layout: { mode: "manual" }, elements: autoElements },true);
          setTimeout(() => fitCurrentPlan.current(), 350);
          return;
        }
      }

      // Sin plantilla → plan vacío centrado
      setTimeout(() => fitCurrentPlan.current(), 350);
    }).catch(error => { if (active) Alert.alert(t("view_mode_plano"), error instanceof Error ? error.message : String(error)); });
    return () => { active = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessId, demoPlanSignature, Boolean(resourceSelection)]);

  useEffect(() => {
    if (resourceSelection) return;
    let active = true;
    floorRepository.loadReservations(plan.id).then(next => { if (active) setReservations(next); }).catch(error => { if (active) Alert.alert("Reservas", String(error)); });
    return () => { active = false; };
  }, [plan.id, demoReservationsSignature, Boolean(resourceSelection)]);

  const selectedEl = plan.elements.find(e => e.id === selectedId) ?? null;
  const legacyCandidates = demo?.getSnapshot().plan?.elements.filter(businessDemoElementRequiresReview) ?? [];
  const reviewLegacy = () => {
    const element = legacyCandidates[0];
    if (!demo || !element) return;
    Alert.alert(lang === "en" ? "Review old element" : "Revisar elemento antiguo", element.label + "\n\n" + (lang === "en"
      ? "Identify whether this is an obsolete professional or a physical post. History and positions are retained."
      : "Indica si es un profesional obsoleto o un puesto físico. Se conservan el historial y las posiciones."), [
      { text: lang === "en" ? "Cancel" : "Cancelar", style: "cancel" },
      ...(["professional", "physical"] as const).map(kind => ({ text: kind === "professional"
        ? (lang === "en" ? "Obsolete professional" : "Profesional obsoleto") : (lang === "en" ? "Physical post" : "Puesto físico"),
        onPress: () => { void demo.classifyLegacyElement(element.id, kind).catch(error => Alert.alert("Plano", String(error))); },
      })),
    ]);
  };

  const updatePlan = useCallback((updater: (p: FloorPlan) => FloorPlan) => {
    if (resourceSelection) return;
    setPlan(p => {
      const next = updater({ ...p, updatedAt: Date.now() });
      dirtyPlan.current=true;editSequence.current++;setHasChanges(true);
      const arranged=next.layout?.mode === "automatic" ? arrangeAutomaticFloorPlan(next, next.layout.aspect) : next;
      currentPlan.current=arranged;return arranged;
    });
  }, [demo, Boolean(resourceSelection)]);

  const geometrySignature = JSON.stringify(plan.elements.map(e => [e.id,e.x,e.y,e.width,e.height]));
  useEffect(() => { if (plan.layout?.mode === "automatic") fitToElements(plan.elements); }, [geometrySignature, plan.layout?.mode, fitToElements]);

  // ── Actions ──────────────────────────────────────────────────────────────────

  // A native confirmation belongs only to the same mounted plan/context.
  const organizeContext = useRef<{ plan: FloorPlan; businessId: string } | null>(null);
  useEffect(() => {
    organizeContext.current = { plan, businessId };
    return () => { organizeContext.current = null; };
  }, [plan, businessId, mode, demo]);

  const handleAutoOrganize = () => {
    const snapshot = organizeContext.current;
    if (!snapshot || mode !== "editor" || saving || snapshot.plan.elements.length < 2) return;
    let accepted = false;
    Alert.alert(t("floor_auto_organize"), t("floor_auto_organize_confirm"), [
      { text: t("cancel"), style: "cancel" },
      { text: t("floor_organize"), onPress: () => {
        if (accepted) return;
        accepted = true;
        if (organizeContext.current !== snapshot) {
          Alert.alert(t("floor_auto_organize"), t("floor_organize_changed"));
          return;
        }
        // Reuse the common packing engine, now with the EXISTING resources.
        // A balanced footprint prevents a tall phone viewport becoming a single column.
        const width = canvasAreaWidth.value || viewportWidth;
        const height = canvasAreaHeight.value || SH * 0.70;
        const aspect = floorLayoutAspect(width,height);
        const arranged = arrangeAutomaticFloorPlan(snapshot.plan, aspect);
        updatePlan(() => arranged);
        setSelectedId(null);
        fitToElements(arranged.elements);
      } },
    ]);
  };

  const handleSave = (): Promise<boolean> => {
    if (resourceSelection) return Promise.resolve(true);
    if(saveFlight.current)return saveFlight.current;
    const targetBusiness=businessId;
    const work=Promise.resolve().then(async()=>{
      setSaving(true);
      try {
        for(let attempt=0;attempt<3;attempt++){
          if(!dirtyPlan.current)return true;
          const toSave=currentPlan.current,sequence=editSequence.current;
          if(toSave.businessId!==targetBusiness)throw Error(lang==="en"?"The selected business changed.":"La empresa seleccionada ha cambiado.");
          const acknowledged=await floorRepository.saveFloorPlan(toSave);
          if(currentPlan.current.businessId!==targetBusiness)return false;
          const stored=acknowledged && typeof acknowledged==="object" ? acknowledged : toSave;
          if(sequence===editSequence.current){
            const restored={...stored,elements:visibleBusinessDemoElements(stored)};
            currentPlan.current=restored;dirtyPlan.current=false;setPlan(restored);setHasChanges(false);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(()=>{});return true;
          }
          // Keep edits made while the preceding write was pending; only advance their base revision.
          const latest={...currentPlan.current,persistenceRevision:stored.persistenceRevision};
          currentPlan.current=latest;setPlan(latest);
        }
        throw Error(lang==="en"?"More changes are pending. Save again before leaving.":"Hay cambios nuevos pendientes. Guarda de nuevo antes de salir.");
      } catch(error){
        const message=error instanceof Error?error.message:t("floor_retry");
        if(error && typeof error==="object" && "code" in error && error.code==="FLOOR_PLAN_CONFLICT"){
          Alert.alert(t("floor_plan_write_error"),message+(lang==="en"?" Loading the saved version discards only this unsaved draft.":" Cargar la versión guardada descarta solo este borrador sin guardar."),[
            {text:t("cancel"),style:"cancel"},
            {text:lang==="en"?"Load saved version":"Cargar último guardado",onPress:async()=>{
              try{const latest=await floorRepository.loadFloorPlan(targetBusiness);
                if(!latest||currentPlan.current.businessId!==targetBusiness)return;
                const restored={...latest,elements:visibleBusinessDemoElements(latest)};
                dirtyPlan.current=false;editSequence.current++;currentPlan.current=restored;setPlan(restored);setHasChanges(false);fitToElements(restored.elements);
              }catch(readError){Alert.alert(t("view_mode_plano"),readError instanceof Error?readError.message:t("floor_retry"));}
            }},
          ]);
        }else Alert.alert(t("floor_plan_write_error"),message);
        return false;
      } finally {saveFlight.current=null;setSaving(false);}
    });
    saveFlight.current=work;return work;
  };
  const leaveAfterSave=async(destination:()=>void)=>{
    if (resourceSelection) { destination(); return; }
    if(exitFlight.current)return;exitFlight.current=true;
    try{if(await handleSave())destination();}finally{exitFlight.current=false;}
  };
  const onBack=()=>leaveAfterSave(backDestination??closeDestination);
  const onClose=()=>leaveAfterSave(closeDestination);

  const handlePickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.8,
    });
    if (!result.canceled && result.assets[0]) {
      updatePlan(p => ({ ...p, layout: { mode: "manual" }, backgroundImage: result.assets[0].uri }));
    }
  };

  const handleClearBackground = () => {
    Alert.alert(t("floor_remove_image"), t("floor_remove_image_confirm"), [
      { text: t("cancel"), style: "cancel" },
      { text: t("floor_remove"), style: "destructive", onPress: () => updatePlan(p => ({ ...p, backgroundImage: undefined })) },
    ]);
  };

  const addElement = useCallback((type: FloorElementType) => {
    const defaults = ELEMENT_DEFAULTS[type];
    const n   = countByType(plan.elements, type);
    const baseWidth = defaults.width ?? 80;
    const baseHeight = defaults.height ?? 80;
    const capacity = defaults.capacity ?? 2;
    const label = `${t(floorElementKey(type))} ${n}`;
    const size = type === "mesa" ? newFloorElementSize(type, label, baseWidth, baseHeight, capacity) : { width: baseWidth, height: baseHeight };

    const el: FloorElement = {
      id: makeElementId(), type,
      label,
      ...(demo ? { demoKind: "physical" as const } : {}),
      capacity,
      x: 0, y: 0,
      ...size,
      ...(type === "mesa" ? { dimensionsCustomized: false } : {}),
      status:   "disponible",
      reservable: true,
    };
    const [placed] = layoutNewFloorElements([el], plan.elements);
    const nextElements = [...plan.elements, placed];
    updatePlan(p => ({ ...p, elements: nextElements }));
    setSelectedId(el.id);
    setShowTypeSelector(false);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    // Auto-refit so the new element is always large and centred
    setTimeout(() => fitCurrentPlan.current(), 120);
  }, [plan.elements, updatePlan, fitToElements, t]);

  const handleDragEnd = useCallback((id: string, x: number, y: number) => {
    const original = plan.elements.find(e => e.id === id);
    if (!original || Math.abs(original.x-x)<0.5 && Math.abs(original.y-y)<0.5) return;
    updatePlan(p => ({
      ...p, layout: { mode: "manual" },
      elements: p.elements.map(e => e.id === id ? { ...e, x, y } : e),
    }));
  }, [plan.elements, updatePlan]);

  const handleResizeEnd = useCallback((id: string, width: number, height: number) => {
    const original = plan.elements.find(e => e.id === id);
    if (!original || Math.abs(original.width-width)<0.5 && Math.abs(original.height-height)<0.5) return;
    updatePlan(p => ({
      ...p, layout: { mode: "manual" },
      elements: p.elements.map(e => e.id === id ? { ...e, width, height, ...(e.type === "mesa" ? { dimensionsCustomized: true } : {}) } : e),
    }));
    Haptics.selectionAsync().catch(() => {});
  }, [plan.elements, updatePlan]);

  // Single tap → select
  const handleSelect = useCallback((id: string) => {
    if (resourceSelection) {
      if (selectionCommitted.current || !plan.elements.some(element => element.id === id && !element.demoArchived)) return;
      selectionCommitted.current = true;
      setSelectedId(id);
      try { resourceSelection.onSelect(id); closeDestination(); }
      catch (error) { selectionCommitted.current = false; Alert.alert(t("view_mode_plano"), error instanceof Error ? error.message : String(error)); }
      return;
    }
    setSelectedId(prev => {
      if (prev === id) return null;
      return id;
    });
  }, [resourceSelection, closeDestination, plan.elements, t]);

  // Double tap → open editor (editor mode only)
  const handleDoubleTap = useCallback((id: string) => {
    setSelectedId(id);
    setShowEditor(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }, []);

  const handleSaveElement = useCallback((updated: FloorElement) => {
    updatePlan(p => {
      const original = p.elements.find(e => e.id === updated.id);
      if (!original) return p;
      const positionChanged = original.x !== updated.x || original.y !== updated.y;
      const manuallyResized = original.width !== updated.width || original.height !== updated.height;
      const capacityChanged = original.type === "mesa" && original.capacity !== updated.capacity;
      const resizeForCapacity = capacityChanged && p.layout?.mode === "automatic" && original.dimensionsCustomized !== true;
      const capacitySize = resizeForCapacity
        ? newFloorElementSize("mesa", updated.label, original.width, original.height, updated.capacity)
        : {};
      const nextElement = {
        ...updated,
        ...capacitySize,
        ...(original.type === "mesa" ? { dimensionsCustomized: manuallyResized ? true : resizeForCapacity ? false : original.dimensionsCustomized } : {}),
      };
      return {
        ...p,
        layout: positionChanged || manuallyResized ? { mode: "manual" } : p.layout,
        elements: p.elements.map(e => e.id === updated.id ? nextElement : e),
      };
    });
    setSelectedId(null);
  }, [updatePlan]);

  const handleDeleteElement = useCallback((id: string) => {
    const nextElements = plan.elements.filter(e => e.id !== id);
    updatePlan(p => ({ ...p, elements: nextElements }));
    setSelectedId(null);
    // Refit so remaining elements fill the screen after a deletion
    setTimeout(() => fitCurrentPlan.current(), 120);
  }, [plan.elements, updatePlan, fitToElements]);

  const handleDuplicateElement = useCallback((id: string) => {
    const src = plan.elements.find(e => e.id === id);
    if (!src) return;
    const dup: FloorElement = { ...src, id: makeElementId(), label: `${src.label} (copia)`, x: src.x + 20, y: src.y + 20 };
    const next = [...plan.elements, dup];
    updatePlan(p => ({ ...p, elements: next }));
    Haptics.selectionAsync().catch(() => {});
    setTimeout(() => fitCurrentPlan.current(), 120);
  }, [plan.elements, updatePlan, fitToElements]);

  const handleMassDuplicateElement = useCallback((id: string, count: number) => {
    const src = plan.elements.find(e => e.id === id);
    if (!src || count < 1) return;

    // Strip trailing number or "(copia)" to get the clean base name
    const baseName = src.label
      .replace(/\s*\(copia\)$/i, "")
      .replace(/\s+\d+$/, "")
      .trim();

    // Grid geometry: square-ish layout
    const cols  = Math.ceil(Math.sqrt(count));
    const GAP   = 14;
    const stepX = src.width  + GAP;
    const stepY = src.height + GAP;

    // Start row: just below the lowest existing element
    let maxY = 0;
    for (const el of plan.elements) maxY = Math.max(maxY, el.y + el.height);
    const startX = 30;
    const startY = maxY + GAP * 3;

    const newElements: FloorElement[] = [];
    for (let i = 0; i < count; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      newElements.push({
        ...src,
        id:     makeElementId(),
        label:  `${baseName} ${i + 1}`,
        x:      Math.max(10, Math.min(CANVAS_W - src.width  - 10, startX + col * stepX)),
        y:      Math.max(10, startY + row * stepY),
      });
    }

    const nextElements = [...plan.elements, ...newElements];
    updatePlan(p => ({ ...p, elements: nextElements }));
    setSelectedId(null);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setTimeout(() => fitCurrentPlan.current(), 150);
  }, [plan.elements, updatePlan, fitToElements]);

  const handleApplyTemplate = useCallback((tpl: BusinessTemplate) => {
    const doApply = () => {
      const newElements: FloorElement[] = tpl.elements.map(e => ({
        ...e,
        id: makeElementId(),
      }));
      updatePlan(p => ({ ...p, layout: { mode: "manual" }, elements: newElements }));
      setSelectedId(null);
      setShowTemplates(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      // Auto-fit canvas to the new template elements
      setTimeout(() => fitCurrentPlan.current(), 80);
    };
    if (plan.elements.length > 0) {
      Alert.alert(
        t("floor_apply_template"),
        t("floor_replace_template").replace("__COUNT__", String(plan.elements.length)).replace("__NAME__", tpl.name),
        [
          { text: t("cancel"), style: "cancel" },
          { text: t("floor_apply"), style: "destructive", onPress: doApply },
        ]
      );
    } else {
      doApply();
    }
  }, [plan.elements, updatePlan, t]);

  const handleBooked = useCallback(async (r: FloorReservation & { dateISO?: string }) => {
    if (!demo) throw new Error("Las reservas reales se crean desde el catálogo y se verifican en Supabase.");
    const next = [r, ...reservations];
    const savedPlan = await demo.saveFloorPlan(plan);
    await demo.saveReservations(plan.id, next);
    setReservations(next);
    updatePlan(p => ({
      ...p,
      persistenceRevision: savedPlan.persistenceRevision,
      elements: p.elements.map(e =>
        e.id === r.elementId ? { ...e, status: "reservado" as FloorElementStatus } : e
      ),
    }));
  }, [reservations, plan, demo, updatePlan]);

  const handleBook = useCallback(() => {
    if (!demo) return;
    if (selectedEl) setClientBookEl(selectedEl);
  }, [demo, selectedEl]);

  const visibleStatusLegend: FloorElementStatus[] = mode === "cliente"
    ? ["disponible"] : ["disponible", "reservado", "ocupado", "bloqueado"];
  const inlineLegend = isCompactPhone && embeddedInBookingPanel;
  const visibleElements = resourceSelection ? plan.elements.filter(element => !element.demoArchived)
    : mode === "cliente" ? plan.elements.filter(element => (element.status === "disponible" || (Boolean(demo) && element.status === "reservado")) && element.reservable)
    : plan.elements.filter(element => element.reservable !== false);
  const resourceAvailabilityColors = { available: "#22C55E", occupied: "#EF4444", unavailable: "#6B7280", unknown: "#F59E0B" };

  // ── Render ────────────────────────────────────────────────────────────────────

  return (
    <View style={[s.root, { paddingTop: embeddedInBookingPanel || (hideFAB && !showBackButton) ? 0 : insets.top }]}>

      {/* ── Title strip (minimal, top) ── */}
      {!embeddedInBookingPanel && <View style={s.titleStrip} pointerEvents="box-none">
        <Text style={s.titleTxt}>{t("view_mode_plano")}</Text>
        <Text style={s.subtitleTxt}>{businessName ?? t("floor_my_business")}</Text>
      </View>}

      {mode === "editor" && <View testID="floor-layout-controls" style={s.layoutControls}>
        <Text testID="floor-layout-mode" style={s.layoutMode} accessibilityLiveRegion="polite">
          {t(plan.layout?.mode === "automatic" ? "floor_mode_automatic" : plan.layout?.mode === "manual" ? "floor_mode_manual" : "floor_mode_legacy")}
        </Text>
        <GoPressable testID="floor-auto-organize" style={[s.tplBtn, s.organizeBtn]}
          onPress={handleAutoOrganize} busy={saving} disabled={saving || plan.elements.length < 2}
          accessibilityRole="button" accessibilityLabel={t("floor_auto_organize")}
          accessibilityState={{ disabled: saving || plan.elements.length < 2 }}>
          <Feather name="grid" size={16} color={activityColor(ACCENT)} />
          <Text style={s.organizeTxt}>{t("floor_auto_organize")}</Text>
        </GoPressable>
      </View>}

      {!demo && bizConfig.subId === "restaurante" && mode === "editor" && <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 5 }}>
        <Text style={{ color: TEXT, fontWeight: "700" }}>{lang === "en" ? "Maximum occupancy" : "Aforo máximo"}</Text>
        <TextInput testID="restaurant-occupancy-limit" accessibilityLabel={lang === "en" ? "Maximum occupancy" : "Aforo máximo"}
          keyboardType="number-pad" maxLength={4} placeholder={lang === "en" ? "Tables total" : "Suma de mesas"}
          value={plan.occupancyLimit == null ? "" : String(plan.occupancyLimit)}
          onChangeText={value => { if (value && (!/^\d{1,4}$/.test(value) || Number(value)<1)) return;
            updatePlan(previous => ({ ...previous, occupancyLimit: value ? Number(value) : undefined })); }}
          style={{ minWidth: 112, minHeight: 44, borderWidth: 1, borderColor: BORDER, borderRadius: 8, paddingHorizontal: 10, color: TEXT }} />
      </View>}

      {!resourceSelection && legacyCandidates.length > 0 && <TouchableOpacity onPress={reviewLegacy} accessibilityRole="button"
        style={{ paddingHorizontal: 14, paddingVertical: 8 }}>
        <Text style={{ color: activityColor(ACCENT), fontSize: 13 }}>{lang === "en" ? "Review old elements" : "Revisar elementos antiguos"}: {legacyCandidates.length}</Text>
      </TouchableOpacity>}
      {/* ── Canvas area (+ inline reservations panel en modo dividido) ── */}
      <View style={{ flex: 1 }}>
      <GestureDetector gesture={canvasComposed}>
        <View
          testID="floor-canvas-viewport"
          style={[
            { overflow: "hidden", backgroundColor: BG },
            mode === "split" ? { flex: Math.round(splitRatio * 10) } : { flex: 1 },
          ]}
          onLayout={(e) => { const { width, height } = e.nativeEvent.layout; const changed = Math.abs(canvasAreaWidth.value - width) > 1 || Math.abs(canvasAreaHeight.value - height) > 1; canvasAreaWidth.value = width; canvasAreaHeight.value = height; if (changed && width > 0 && height > 0) { const aspect=floorLayoutAspect(width,height); if(!resourceSelection && plan.layout?.mode === "automatic" && plan.layout.aspect !== aspect) updatePlan(p=>({...p,layout:{...p.layout!,aspect}})); fitToElements(resourceSelection ? visibleElements : mode === "cliente" ? plan.elements.filter(element => element.reservable && ["disponible", "reservado"].includes(element.status)) : plan.elements); } }}
        >
          {/* Canvas surface — sized to the element bounding-box + padding */}
          <Animated.View
            style={[
              {
                position:        "absolute",
                width:           canvasDims.w,
                height:          canvasDims.h,
                backgroundColor: "#FAFBFF",
                borderRadius:    12,
                borderWidth:     1,
                borderColor:     BORDER,
                overflow:        "hidden",
              },
              canvasAnimStyle,
            ]}
          >
            {/* Background */}
            {plan.backgroundImage ? (
              <Image
                source={{ uri: plan.backgroundImage }}
                style={{ position: "absolute", width: canvasDims.w, height: canvasDims.h }}
                contentFit="contain"
              />
            ) : (
              <GridBackground w={canvasDims.w} h={canvasDims.h} />
            )}

            {/* Tap empty canvas → deselect */}
            <GestureDetector gesture={bgTapGesture}>
              <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} />
            </GestureDetector>

            {/* Elements */}
            {visibleElements.map(el => (
              <FloorElementView
                key={el.id}
                el={el}
                selected={(resourceSelection ? resourceSelection.selectedId : selectedId) === el.id}
                isEditorMode={mode === "editor"}
                immediateSelection={Boolean(resourceSelection)}
                statusColorOverride={resourceSelection ? resourceAvailabilityColors[resourceSelection.availability?.[el.id] ?? "unknown"] : undefined}
                canvasScale={canvasScale}
                canvasMaxW={sharedCW}
                canvasMaxH={sharedCH}
                onSelect={handleSelect}
                onDoubleTap={handleDoubleTap}
                onDragEnd={handleDragEnd}
                onResizeEnd={handleResizeEnd}
                businessIcon={getBusinessIcon(templateId)}
              />
            ))}

            {/* Empty state */}
            {visibleElements.length === 0 && (
              <View style={s.emptyCanvas}>
                <Feather name={mode === "cliente" ? "check-circle" : "map"} size={36} color={DIM} />
                <Text style={s.emptyTxt}>
                  {mode === "cliente" ? t("floor_no_availability") : t("floor_empty")}
                </Text>
                <Text style={s.emptySub}>
                  {mode === "cliente"
                    ? t("floor_no_availability_hint")
                    : t("floor_empty_hint")
                  }
                </Text>
              </View>
            )}
          </Animated.View>
        </View>
      </GestureDetector>
      {mode === "split" && (
        <SplitReservationsPanel
          reservations={reservations}
          elements={plan.elements}
          flex={Math.round((1 - splitRatio) * 10)}
        />
      )}
      </View>

      <View testID="floor-workspace-footer" onLayout={event => {
        const height = event.nativeEvent.layout.height;
        setNavigationFooterHeight(current => current === height ? current : height);
        onFooterHeightChange?.(height);
      }}>
      {resourceSelection ? <View testID="floor-resource-selection-legend" style={[s.legend, { flexWrap: "wrap" }]}>
        {(["available", "occupied", "unavailable", "unknown"] as const).map(state => <View key={state} style={s.legendItem}>
          <View style={[s.legendDot, { backgroundColor: resourceAvailabilityColors[state] }]} />
          <Text style={s.legendTxt}>{({ available: "Disponible", occupied: "Ocupado", unavailable: "No reservable", unknown: "Sin comprobar" })[state]}</Text>
        </View>)}
      </View> : <>
      {/* ── Status legend ── */}
      {!inlineLegend && <ScrollView horizontal={isCompactPhone} showsHorizontalScrollIndicator={false} style={s.toolbarViewport}
        contentContainerStyle={[s.legend, isCompactPhone && s.legendCompact]}>
        {visibleStatusLegend.map(st => (
          <View key={st} style={s.legendItem}>
            <View style={[s.legendDot, { backgroundColor: STATUS_COLORS[st] }]} />
            <Text style={s.legendTxt}>{mode === "cliente" && st === "disponible" ? t("floor_available_spaces") : t(floorStatusKey(st))}</Text>
          </View>
        ))}
      </ScrollView>}

      {/* ── Selected element bar ── */}
      <SelectedElementBar
        el={selectedEl}
        mode={mode}
        onEdit={() => setShowEditor(true)}
        onBook={handleBook}
        onDeselect={() => setSelectedId(null)}
      />

      {/* ── Bottom toolbar ── */}
      <View style={[s.bottomBar, isCompactPhone && s.bottomBarCompact, { paddingLeft: insets.left + (isCompactPhone ? 8 : 14), paddingRight: insets.right + (isCompactPhone ? 8 : 14), paddingBottom: insets.bottom + (isCompactPhone ? 2 : 8) }]}>
        <ScrollView testID="floor-tools-scroll" horizontal={isCompactPhone} scrollEnabled={isCompactPhone}
          showsHorizontalScrollIndicator={false} style={s.toolbarViewport}
          contentContainerStyle={isCompactPhone ? s.compactToolbarContent : undefined}>
        {/* Phones show Empresa and Cliente; larger layouts retain Dividido. */}
        <View style={[s.modeRow, isCompactPhone && s.modeRowCompact]}>
          <View style={[s.modeBtnGroup, isCompactPhone && s.modeBtnGroupCompact]}>
            {(isCompactPhone ? (["editor", "cliente"] as const) : (["editor", "cliente", "split"] as const)).map(m => (
              <TouchableOpacity
                key={m}
                style={[s.modeBtn, isCompactPhone && s.modeBtnCompact, mode === m && s.modeBtnActive]}
                accessibilityRole="button"
                accessibilityLabel={m === "editor" ? t("floor_business") : m === "cliente" ? t("floor_client") : t("view_mode_dividido")}
                accessibilityState={{ selected: mode === m }}
                onPress={() => {
                  setMode(m);
                  setSelectedId(null);
                  setShowEditor(false);
                  const els = m === "cliente"
                    ? plan.elements.filter(e => (e.status === "disponible" || (Boolean(demo) && e.status === "reservado")) && e.reservable)
                    : plan.elements.filter(e => e.reservable !== false);
                  setTimeout(() => fitCurrentPlan.current(), 80);
                }}
                activeOpacity={0.8}
              >
                <Feather
                  name={m === "editor" ? "briefcase" : m === "cliente" ? "eye" : "columns"}
                  size={13}
                  color={mode === m ? activityForeground : GRAY}
                />
                <Text numberOfLines={isCompactPhone ? 1 : undefined} style={[s.modeTxt, mode === m && s.modeTxtActive]}>
                  {m === "editor" ? t("floor_business") : m === "cliente" ? t("floor_client") : t("view_mode_dividido")}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Reservations count badge (client mode) */}
          {mode === "cliente" && (
            <TouchableOpacity style={[s.resListBtn, isCompactPhone && s.resListBtnCompact]} onPress={() => setShowResList(true)}
              accessibilityRole="button" accessibilityLabel={t("floor_active_bookings")}>
              <Feather name="list" size={14} color={activityColor(ACCENT)} />
              <Text style={s.resListTxt}>{reservations.length}</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Larger layouts retain the full-width add action. */}
        {mode === "editor" && !isCompactPhone && (
          <TouchableOpacity
            style={s.addBtnFull}
            onPress={() => { setShowTypeSelector(true); setSelectedId(null); setShowEditor(false); }}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={t("floor_add_element")}
          >
            <Feather name="plus" size={18} color={activityForeground} />
            <Text style={s.addTxtFull}>{t("floor_add_button")}</Text>
          </TouchableOpacity>
        )}

        {/* On phones, add, templates and save share one accessible tools row. */}
        {mode === "editor" && (
          <View style={[s.toolsRow, isCompactPhone && s.toolsRowCompact]}>
            {/* Image background */}
            <TouchableOpacity style={[s.toolBtn, isCompactPhone && s.toolBtnCompact]} onPress={handlePickImage} activeOpacity={0.8}
              accessibilityRole="button" accessibilityLabel={lang === "en" ? "Choose background image" : "Elegir imagen de fondo"}>
              <Feather name="image" size={15} color={activityColor(ACCENT)} />
            </TouchableOpacity>
            {plan.backgroundImage && (
              <TouchableOpacity style={[s.toolBtn, isCompactPhone && s.toolBtnCompact]} onPress={handleClearBackground} activeOpacity={0.8}
                accessibilityRole="button" accessibilityLabel={t("floor_remove_image")}>
                <Feather name="x-circle" size={15} color={DANGER} />
              </TouchableOpacity>
            )}

            {isCompactPhone && (
              <TouchableOpacity
                style={[s.addBtnCompact, s.compactEditorAction]}
                onPress={() => { setShowTypeSelector(true); setSelectedId(null); setShowEditor(false); }}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel={t("floor_add_element")}
              >
                <Text style={s.addTxtCompact} numberOfLines={1}>{t("floor_add_button")}</Text>
              </TouchableOpacity>
            )}

            {/* Templates */}
            {(() => {
              // Si hay actividad seleccionada, buscamos su plano específico
              const planoId = templateId ? BOOKING_TO_PLANO_ID[templateId] : undefined;
              const contextTpl = planoId ? BUSINESS_TEMPLATES.find(t => t.id === planoId) : undefined;
              if (contextTpl) {
                // Actividad conocida → botón singular que aplica directo
                return (
                  <TouchableOpacity
                    style={[s.tplBtn, isCompactPhone && s.compactEditorAction]}
                    onPress={() => {
                      setSelectedId(null);
                      setShowEditor(false);
                      handleApplyTemplate(contextTpl);
                    }}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityLabel={t("floor_template")}
                  >
                    <Text style={{ fontSize: 14, lineHeight: 18 }}>{contextTpl.emoji}</Text>
                    <Text style={s.tplTxt} numberOfLines={1}>{t("floor_template")}</Text>
                  </TouchableOpacity>
                );
              }
              // Sin actividad → listado general
              return (
                <TouchableOpacity
                  style={[s.tplBtn, isCompactPhone && s.compactEditorAction]}
                  onPress={() => { setShowTemplates(true); setSelectedId(null); setShowEditor(false); }}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel={t("floor_templates")}
                >
                  <Feather name="layers" size={14} color={activityColor("#7C69BE")} />
                  <Text style={s.tplTxt} numberOfLines={1}>{t("floor_templates")}</Text>
                </TouchableOpacity>
              );
            })()}

            {!isCompactPhone && <View style={{ flex: 1 }} />}

            {/* Save */}
            <GoPressable
              style={[s.saveBtn, isCompactPhone && s.compactEditorAction, !hasChanges && { opacity: 0.45 }]}
              onPress={handleSave}
              disabled={saving || !hasChanges}
              busy={saving}
              accessibilityRole="button"
              accessibilityLabel={t("floor_save")}
              accessibilityState={{ disabled: saving || !hasChanges, busy: saving }}
            >
              <Feather name={saving ? "loader" : "save"} size={15} color={hasChanges ? "#fff" : GRAY} />
              <Text style={[s.saveTxt, isCompactPhone && s.saveTxtCompact, !hasChanges && { color: GRAY }]} numberOfLines={1}>
                {saving ? "…" : t("floor_save")}
              </Text>
            </GoPressable>
          </View>
        )}

        {/* The client hint also stays in the scrolling strip on phones. */}
        {mode === "cliente" && plan.elements.some(e => e.status === "disponible" || (Boolean(demo) && e.status === "reservado")) && (
          <View style={[s.clientHint, isCompactPhone && s.clientHintCompact]}>
            <Feather name="map-pin" size={12} color={activityColor(ACCENT)} />
            <Text style={s.clientHintTxt}>{t("floor_client_hint")}</Text>
          </View>
        )}
        {inlineLegend && <View testID="floor-inline-status-legend" style={s.legendInline}>
          {visibleStatusLegend.map(st => (
            <View key={st} style={s.legendItem}>
              <View style={[s.legendDot, { backgroundColor: STATUS_COLORS[st] }]} />
              <Text style={s.legendTxt}>{mode === "cliente" && st === "disponible" ? t("floor_available_spaces") : t(floorStatusKey(st))}</Text>
            </View>
          ))}
        </View>}
        </ScrollView>

        {/* SIGUIENTE — solo visible en el asistente de configuración (Paso 7 → Paso 8) */}
        {onNext && (
          <GoPressable
            style={s.nextStepBtn}
            onPress={async () => { if (await handleSave()) onNext(); }}
            busy={saving}
          >
            <Text style={s.nextStepTxt}>{t("biz_next")}</Text>
            <Feather name="arrow-right" size={17} color={activityForeground} />
          </GoPressable>
        )}
      </View>
      </>}
      </View>

      {/* Same drag preferences as the presenter; footer safety never writes a new position. */}
      {!embeddedInBookingPanel && (showBackButton || !hideFAB) && (
        <GoNavigationFloating screenKey={navigationScreenKey} buttonKey={navigationButtonKey}
          handedness={navigationHandedness} width={64} height={136} vertical keyboardResponsive
          initialRight={20} protectedBottom={Math.max(0, navigationFooterHeight - insets.bottom)}>
          <GoCloseButton testID="floor-navigation-back" level="panel" appearance="light"
            accessibilityLabel={t("floor_close")} onPress={onBack ?? onClose} />
          <GoCloseButton testID="floor-navigation-close" level="container" appearance="light"
            accessibilityLabel={t("biz_panel_close")} onPress={onClose} />
        </GoNavigationFloating>
      )}

      {/* ── Overlays ── */}
      {!resourceSelection && <>
      <ElementTypeSelector
        visible={showTypeSelector}
        onSelect={addElement}
        onClose={() => setShowTypeSelector(false)}
      />

      <ElementEditor
        el={selectedEl}
        showZone={bizConfig.sectorId === "restauracion"}
        visible={showEditor}
        onSave={handleSaveElement}
        onDelete={handleDeleteElement}
        onDuplicate={handleDuplicateElement}
        onMassDuplicate={(id) => {
          const el = plan.elements.find(e => e.id === id);
          if (el) { setMassDupEl(el); setShowEditor(false); }
        }}
        onClose={() => { setShowEditor(false); }}
      />

      <MassDuplicateModal
        el={massDupEl}
        visible={massDupEl !== null}
        onConfirm={handleMassDuplicateElement}
        onClose={() => setMassDupEl(null)}
      />

      {demo && <ClientBookingSheet
        el={clientBookEl}
        planId={plan.id}
        visible={clientBookEl !== null}
        onClose={() => setClientBookEl(null)}
        onBooked={handleBooked}
        demo={Boolean(demo)}
      />}

      <ReservationsList
        reservations={reservations}
        elements={plan.elements}
        visible={showResList}
        onClose={() => setShowResList(false)}
      />

      <TemplatesSheet
        visible={showTemplates}
        onApply={handleApplyTemplate}
        onClose={() => setShowTemplates(false)}
      />
      </>}
    </View>
  );
}

// ── Styles ─────────────────────────────────────────────────────────────────────

const base_s = StyleSheet.create({
  root:        { flex: 1, backgroundColor: BG },

  // Title strip
  titleStrip:  { alignItems: "center", paddingTop: 8, paddingBottom: 6, paddingHorizontal: 68 },
  titleTxt:    { fontSize: 11, fontWeight: "900", color: TEXT, letterSpacing: 2, opacity: 0.55 },
  subtitleTxt: { fontSize: 10, color: GRAY, marginTop: 1, opacity: 0.7 },

  // GO close FAB — posicionado por DraggableFAB, solo estilo visual
  goFab:       {
    width: 44, height: 44, borderRadius: 13,
    backgroundColor: "#0F0F0F",
    borderWidth: 1, borderColor: "rgba(255,255,255,0.18)",
    alignItems: "center", justifyContent: "center",
    shadowColor: "#000", shadowOpacity: 0.40, shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 }, elevation: 10,
  },

  // Canvas
  emptyCanvas: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 60 },
  emptyTxt:    { fontSize: 16, fontWeight: "800", color: DIM, marginTop: 12 },
  emptySub:    { fontSize: 12, color: DIM, textAlign: "center", marginTop: 6, lineHeight: 18 },

  // Status legend
  legend:      { flexDirection: "row", backgroundColor: CARD, borderTopWidth: 1, borderTopColor: BORDER, paddingHorizontal: 16, paddingVertical: 7, gap: 14, flexWrap: "wrap" },
  legendCompact: { flexWrap: "nowrap", paddingHorizontal: 8, paddingVertical: 3, gap: 10 },
  legendInline: { flexDirection: "row", alignItems: "center", flexShrink: 0, minHeight: 44, paddingHorizontal: 8, gap: 10,
    borderLeftWidth: 1, borderLeftColor: BORDER },
  legendItem:  { flexDirection: "row", alignItems: "center", gap: 5 },
  legendDot:   { width: 8, height: 8, borderRadius: 4 },
  legendTxt:   { fontSize: 10, color: GRAY, fontWeight: "600" },

  // Bottom toolbar
  bottomBar:   { backgroundColor: CARD, borderTopWidth: 1, borderTopColor: BORDER, paddingTop: 10, paddingHorizontal: 14 },
  bottomBarCompact: { paddingTop: 2 },
  toolbarViewport: { flexGrow: 0, flexShrink: 0 },
  compactToolbarContent: { flexDirection: "row", alignItems: "center", gap: 6 },
  modeRow:       { flexDirection: "row", gap: 8, alignItems: "center", marginBottom: 8 },
  modeRowCompact: { marginBottom: 0, flexShrink: 0 },
  modeBtnGroup:  { flex: 1, flexDirection: "row", gap: 6 },
  modeBtnGroupCompact: { flex: 0, flexDirection: "row", gap: 4 },
  modeBtn:       { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingHorizontal: 6, paddingVertical: 8, borderRadius: 11, borderWidth: 1, borderColor: BORDER },
  modeBtnCompact: { flex: 0, flexShrink: 0, minWidth: 92, minHeight: 44, paddingHorizontal: 10 },
  modeBtnActive: { backgroundColor: ACCENT, borderColor: ACCENT },
  modeTxt:       { fontSize: 11, fontWeight: "700", color: GRAY, letterSpacing: 0.2, flexShrink: 1, textAlign: "center" },
  modeTxtActive: { color: "#fff" },
  resListBtn:    { flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 11, backgroundColor: ACCENT + "18", borderWidth: 1, borderColor: ACCENT + "44" },
  resListBtnCompact: { minHeight: 44 },
  resListTxt:    { fontSize: 12, fontWeight: "700", color: ACCENT },

  // Editor: primary row — full-width "+ ELEMENTO"
  addBtnFull:  { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: ACCENT, borderRadius: 14, paddingVertical: 13, marginBottom: 8 },
  addTxtFull:  { color: "#fff", fontWeight: "900", fontSize: 15, letterSpacing: 0.8 },
  // Editor tools
  toolsRow:    { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 4 },
  toolsRowCompact: { flexWrap: "nowrap", gap: 6, marginBottom: 0, flexShrink: 0 },
  toolBtn:     { width: 38, height: 38, borderRadius: 10, backgroundColor: "#F3F4F6", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: BORDER },
  toolBtnCompact: { width: 44, height: 44, borderRadius: 11 },
  compactEditorAction: { flexShrink: 0, minWidth: 88, minHeight: 44, paddingHorizontal: 10, justifyContent: "center" },
  addBtnCompact: { alignItems: "center", backgroundColor: ACCENT, borderRadius: 11 },
  addTxtCompact: { color: "#fff", fontWeight: "900", fontSize: 11, letterSpacing: 0.2, textAlign: "center" },
  tplBtn:      { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 9, borderRadius: 11, borderWidth: 1.5, borderColor: "#7C69BE44", backgroundColor: "#7C69BE11" },
  tplTxt:      { color: "#7C69BE", fontWeight: "800", fontSize: 11, letterSpacing: 0.4, flexShrink: 1 },
  layoutControls: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 5, borderBottomWidth: 1, borderBottomColor: BORDER },
  layoutMode: { color: TEXT, fontSize: 12, fontWeight: "700", flexGrow: 1, flexShrink: 1, flexBasis: 105 },
  organizeBtn: { flexGrow: 1, flexShrink: 0, flexBasis: 194, minHeight: 44, borderColor: ACCENT + "44", backgroundColor: ACCENT + "11" },
  organizeTxt: { flex: 1, color: ACCENT, fontWeight: "800", fontSize: 13, lineHeight: 17 },
  saveBtn:     { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 16, paddingVertical: 9, backgroundColor: "#22C55E", borderRadius: 11 },
  saveTxt:     { color: "#fff", fontWeight: "900", fontSize: 13, letterSpacing: 0.6 },
  saveTxtCompact: { fontSize: 11, letterSpacing: 0.2, flexShrink: 1 },
  clientHint:  { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 6, paddingHorizontal: 4, marginBottom: 4 },
  clientHintCompact: { width: 240, flexShrink: 0, marginBottom: 0 },
  clientHintTxt: { color: ACCENT, fontSize: 12, fontWeight: "600", flex: 1 },

  nextStepBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: ACCENT, borderRadius: 14, paddingVertical: 13, marginTop: 8, marginBottom: 2 },
  nextStepTxt: { color: "#fff", fontWeight: "900", fontSize: 15, letterSpacing: 0.8 },
});

// Element type selector styles
const base_sel = StyleSheet.create({
  overlay:   { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 200 },
  backdrop:  { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.38)" },
  sheet:     { position: "absolute", bottom: 0, left: 0, right: 0, backgroundColor: "#fff", borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 16, paddingBottom: 28 },
  handleBar: { width: 38, height: 4, borderRadius: 2, backgroundColor: "#ddd", alignSelf: "center", marginTop: 10, marginBottom: 14 },
  title:     { fontSize: 15, fontWeight: "900", color: TEXT, textAlign: "center", letterSpacing: 0.8, marginBottom: 2 },
  sub:       { fontSize: 12, color: GRAY, textAlign: "center", marginBottom: 16 },
  grid:      { flexDirection: "row", flexWrap: "wrap", gap: 10, justifyContent: "center" },
  typeCard:  { width: (SW - 64) / 3, alignItems: "center", padding: 14, borderRadius: 14, borderWidth: 1.5, backgroundColor: "#FAFBFF" },
  typeIcon:  { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center", marginBottom: 6 },
  typeLabel: { fontSize: 12, fontWeight: "700", textAlign: "center" },
  cancelBtn: { marginTop: 16, alignItems: "center", padding: 12 },
  cancelTxt: { fontSize: 14, color: GRAY, fontWeight: "600" },
});

// Element editor styles
const base_ed = StyleSheet.create({
  overlay:     { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 200 },
  backdrop:    { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.25)" },
  sheet:       { position: "absolute", bottom: 0, left: 0, right: 0, backgroundColor: "#fff", borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 16, paddingBottom: 28 },
  handleBar:   { width: 38, height: 4, borderRadius: 2, backgroundColor: "#ddd", alignSelf: "center", marginTop: 10, marginBottom: 12 },
  headerRow:   { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 14 },
  editorHint:  { fontSize: 11, color: DIM, fontWeight: "600" },
  typePill:    { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10 },
  typePillTxt: { fontSize: 12, fontWeight: "700" },
  fieldRow:    { marginBottom: 12 },
  fieldLabel:  { fontSize: 11, fontWeight: "700", color: GRAY, marginBottom: 5, letterSpacing: 0.4 },
  input:       { borderWidth: 1.5, borderColor: BORDER, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: TEXT, backgroundColor: "#FAFBFF" },
  numRow:      { flexDirection: "row", alignItems: "center", gap: 12 },
  numBtn:      { width: 38, height: 38, borderRadius: 10, borderWidth: 1.5, borderColor: ACCENT + "55", backgroundColor: ACCENT + "12", alignItems: "center", justifyContent: "center" },
  numVal:      { fontSize: 16, fontWeight: "800", color: TEXT, minWidth: 32, textAlign: "center" },
  statusPicker:{ flexDirection: "row", alignItems: "center", gap: 8, padding: 10, borderRadius: 10, borderWidth: 1.5 },
  statusDot:   { width: 10, height: 10, borderRadius: 5 },
  statusTxt:   { flex: 1, fontSize: 13, fontWeight: "700" },
  statusDropdown: { borderWidth: 1, borderColor: BORDER, borderRadius: 12, overflow: "hidden", marginBottom: 12 },
  statusOption:   { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: BORDER },
  statusOptionTxt: { flex: 1, fontSize: 13, fontWeight: "600" },
  actions:     { flexDirection: "row", gap: 10, marginBottom: 12 },
  actionBtn:   { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 11, borderRadius: 10, borderWidth: 1.5 },
  actionTxt:   { fontSize: 12, fontWeight: "700" },
  saveBtn:     { backgroundColor: ACCENT, borderRadius: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 14 },
  saveTxt:     { color: "#fff", fontWeight: "900", fontSize: 14, letterSpacing: 0.8 },
});

// Selected element bar styles
const base_seb = StyleSheet.create({
  bar:     { flexDirection: "row", alignItems: "center", backgroundColor: CARD, borderTopWidth: 1, borderTopColor: BORDER, paddingHorizontal: 16, paddingVertical: 10, gap: 10 },
  name:    { fontSize: 14, fontWeight: "800", color: TEXT },
  dot:     { width: 8, height: 8, borderRadius: 4 },
  status:  { fontSize: 11, fontWeight: "700" },
  cap:     { fontSize: 11, color: DIM, fontWeight: "600" },
  bookBtn: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: "#22C55E", borderRadius: 10 },
  bookTxt: { color: "#fff", fontWeight: "800", fontSize: 12 },
  editBtn: { width: 34, height: 34, borderRadius: 10, backgroundColor: ACCENT + "18", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: ACCENT + "33" },
  closeBtn:{ width: 30, height: 30, borderRadius: 10, backgroundColor: "#F3F4F6", alignItems: "center", justifyContent: "center" },
});

// Mass duplicate modal styles
const base_md = StyleSheet.create({
  overlay:      { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 300 },
  backdrop:     { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.40)" },
  sheet:        { position: "absolute", bottom: 0, left: 0, right: 0, backgroundColor: "#fff", borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20, paddingBottom: 32 },
  handleBar:    { width: 38, height: 4, borderRadius: 2, backgroundColor: "#ddd", alignSelf: "center", marginTop: 10, marginBottom: 18 },
  titleRow:     { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 20 },
  titleIcon:    { width: 42, height: 42, borderRadius: 13, backgroundColor: "#8B5CF611", borderWidth: 1.5, borderColor: "#8B5CF644", alignItems: "center", justifyContent: "center" },
  title:        { fontSize: 14, fontWeight: "900", color: TEXT, letterSpacing: 0.8 },
  sub:          { fontSize: 13, color: GRAY, fontWeight: "600", marginTop: 1 },
  fieldLabel:   { fontSize: 10, fontWeight: "900", color: GRAY, letterSpacing: 1.5, marginBottom: 10 },
  countRow:     { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 16, marginBottom: 20 },
  countBtn:     { width: 50, height: 50, borderRadius: 14, borderWidth: 1.5, borderColor: "#8B5CF644", backgroundColor: "#8B5CF611", alignItems: "center", justifyContent: "center" },
  countInput:   { fontSize: 42, fontWeight: "900", color: TEXT, minWidth: 90, textAlign: "center", borderBottomWidth: 2.5, borderBottomColor: "#8B5CF6", paddingBottom: 2 },
  previewBox:   { backgroundColor: "#F3F4F6", borderRadius: 14, padding: 14, marginBottom: 20, gap: 4 },
  previewLabel: { fontSize: 10, fontWeight: "800", color: GRAY, letterSpacing: 1.2 },
  previewNames: { fontSize: 14, fontWeight: "700", color: TEXT },
  previewHint:  { fontSize: 11, color: DIM, fontWeight: "500", marginTop: 2 },
  confirmBtn:   { backgroundColor: "#8B5CF6", borderRadius: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 15, marginBottom: 8 },
  confirmTxt:   { color: "#fff", fontWeight: "900", fontSize: 14, letterSpacing: 0.8 },
  cancelBtn:    { alignItems: "center", paddingVertical: 10 },
  cancelTxt:    { color: GRAY, fontSize: 13, fontWeight: "600" },
});

// Split reservations panel styles
const base_sp = StyleSheet.create({
  root:      { backgroundColor: CARD, borderTopWidth: 1, borderTopColor: BORDER },
  header:    { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: BORDER },
  headerTxt: { flex: 1, fontSize: 11, fontWeight: "900", color: TEXT, letterSpacing: 1.2 },
  count:     { fontSize: 12, fontWeight: "800", color: ACCENT, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: ACCENT + "18", borderRadius: 8 },
  empty:     { flex: 1, alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 16 },
  emptyTxt:  { fontSize: 12, color: DIM, fontWeight: "600" },
  row:       { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#FAFBFF", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: BORDER },
  dot:       { width: 8, height: 8, borderRadius: 4, flexShrink: 0 },
  name:      { fontSize: 13, fontWeight: "700", color: TEXT },
  sub:       { fontSize: 11, color: GRAY, fontWeight: "500", marginTop: 1 },
});

// Client booking sheet styles
const base_cb = StyleSheet.create({
  overlay:    { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 200 },
  backdrop:   { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.38)" },
  sheet:      { position: "absolute", bottom: 0, left: 0, right: 0, backgroundColor: "#fff", borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 16, paddingBottom: 32 },
  handleBar:  { width: 38, height: 4, borderRadius: 2, backgroundColor: "#ddd", alignSelf: "center", marginTop: 10, marginBottom: 14 },
  title:      { fontSize: 17, fontWeight: "900", color: TEXT },
  sub:        { fontSize: 12, color: GRAY, marginBottom: 14 },
  statusDot:  { width: 10, height: 10, borderRadius: 5 },
  statusPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  statusLbl:  { fontSize: 10, fontWeight: "700" },
  banner:     { flexDirection: "row", alignItems: "center", gap: 8, padding: 12, borderRadius: 10, borderWidth: 1, marginBottom: 16 },
  bannerTxt:  { fontSize: 13, fontWeight: "600", flex: 1 },
  field:      { marginBottom: 10 },
  label:      { fontSize: 11, fontWeight: "700", color: GRAY, marginBottom: 4 },
  input:      { borderWidth: 1.5, borderColor: BORDER, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14, color: TEXT },
  confirmBtn:        { backgroundColor: "#22C55E", borderRadius: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 14, marginTop: 6 },
  confirmTxt:        { color: "#fff", fontWeight: "900", fontSize: 14, letterSpacing: 0.8 },
  closeBtn:          { alignItems: "center", paddingVertical: 12 },
  closeTxt:          { fontSize: 13, color: GRAY, fontWeight: "600" },
  dateStripContent:  { gap: 8, paddingVertical: 4, paddingHorizontal: 2 },
  dateChip:          { width: 46, alignItems: "center", paddingVertical: 10, borderRadius: 12, borderWidth: 1.5, borderColor: BORDER, backgroundColor: "#F9F9F9" },
  dateChipActive:    { borderColor: "#22C55E", backgroundColor: "#22C55E18" },
  dateChipWeekday:   { fontSize: 10, fontWeight: "600", color: GRAY, marginBottom: 4 },
  dateChipNum:       { fontSize: 16, fontWeight: "800", color: TEXT },
  dateChipActiveTxt: { color: "#22C55E" },
});
