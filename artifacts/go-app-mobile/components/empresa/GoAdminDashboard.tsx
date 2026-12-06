import { ADMIN_BUSINESS_MODULES, ADMIN_MODULE_REVIEW } from "@workspace/api-zod";
import { AdminBusinessModulesPanel } from "./AdminBusinessModulesPanel";
import { PrintNativeDemo } from "@/components/imprimir/PrintNativeDemo";
import { getPrintDemoOrigin } from "@/components/imprimir/printDemoApi";
import { AdminModulesFrame } from "./AdminModulesFrame";
import { GoEticaScreen } from "./GoEticaScreen";
const MODULOS_EMPRESA_ROADMAP = ADMIN_BUSINESS_MODULES.filter(module => module.key !== "espacios");
import {GoCloseButton} from "@/components/ui/GoCloseButton";
import { GoPressable } from "@/components/ui/GoPressable";
import { GoScreenHost } from "@/components/ui/GoScreenModal";
import {GoNavigationRail} from "@/components/ui/GoNavigationRail";
import {useGoNoteKeyboard} from "@/hooks/useGoNoteKeyboard";
import { OwnerContextModal as Modal } from "@/components/debug/OwnerContextIndicator";
import React, { useEffect, useRef, useState } from "react";
import * as WebBrowser from "expo-web-browser";
import {
  Alert,
  Dimensions,
  Platform,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar }        from "expo-status-bar";
import { DraggableFAB }     from "../DraggableFAB";
import { AdminScreen }      from "./AdminScreen";
import { BusinessTrialReviewPanel } from "./BusinessTrialReviewPanel";
import { CommercialQrAdminPanel } from "./CommercialQrAdminPanel";
import { PartnersScreen }   from "./PartnersScreen";
import { PublicidadScreen } from "./PublicidadScreen";
import { FacturacionScreen } from "./FacturacionScreen";
import { ZonasScreen }      from "./ZonasScreen";
import { ConsumoScreen }    from "./ConsumoScreen";
import { GoRoadmapScreen, RoadmapNode } from "./GoRoadmapScreen";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAdminAccess } from "@/contexts/GoAdminAccessContext";
import { useGoView } from "@/contexts/GoViewContext";

const { width: SW } = Dimensions.get("window");

const BG    = "#0D0E11";
const CARD  = "#1A1B1F";
const BORD  = "rgba(255,255,255,0.08)";
const TEXT  = "#FFFFFF";
const GRAY  = "rgba(255,255,255,0.50)";
const DIM   = "rgba(255,255,255,0.28)";
const DESC  = "rgba(255,255,255,0.78)";

const ESTADO_TERMINADO  = "#22c55e";
const ESTADO_DESARROLLO = "#3b82f6";
const ESTADO_DISENO     = "#a855f7";
const ESTADO_IDEA       = "#E2E8F0";
const ESTADO_CRITICO    = "#ef4444";

type AdminSection =
  | "overview"
  | "bridge"
  | "tools"
  | "partners"
  | "zones_rates"
  | "consumos"
  | "publicidad"
  | "facturacion"
  | "sistema"
  | "metricas"
  | "empresas"
  | "commercial_qr"
  | "roadmap"
  | "projections"
  | "module_ethics"
  | "modulos_empresa"
  | "siguientes_modulos"
  ;












function getEstadoColor(estado: string): string {
  const e = estado.toLowerCase();
  if (e.includes("no tocar") || e.includes("requiere") || e.includes("crítica") || e.includes("critica"))
                                        return ESTADO_CRITICO;
  if (e.startsWith("terminado"))        return ESTADO_TERMINADO;
  if (e.includes("desarrollo") || e.includes("pruebas"))
                                        return ESTADO_DESARROLLO;
  if (e.includes("diseño") || e.includes("núcleo teso"))
                                        return ESTADO_DISENO;
  if (e.includes("idea"))               return ESTADO_IDEA;
  return ESTADO_IDEA;
}

const ESTADO_LEGEND: Array<{ label: string; label_en: string; color: string }> = [
  { label: "Terminado / Visible",   label_en: "Done / Visible",            color: ESTADO_TERMINADO  },
  { label: "En desarrollo",         label_en: "In development",            color: ESTADO_DESARROLLO },
  { label: "En diseño",             label_en: "In design",                 color: ESTADO_DISENO     },
  { label: "Idea",                  label_en: "Idea",                      color: ESTADO_IDEA       },
  { label: "Dependencia crítica",   label_en: "Critical dependency",       color: ESTADO_CRITICO    },
];



type SiguienteModulo = {
  key: string;
  emoji: string;
  label: string;
  label_en?: string;
  color: string;
  shortDesc: string;
  shortDesc_en: string;
  includes: string[];
  includes_en: string[];
  objetivo: string;
  objetivo_en: string;
  info: string;
  info_en?: string;
};

const SIGUIENTES_MODULOS: SiguienteModulo[] = [
  {
    key: "restaurantes",
    emoji: "🍽️",
    label: "Restaurantes",
    label_en: "Restaurants",
    color: "#E07340",
    shortDesc: "Sistema completo para restaurantes.",
    shortDesc_en: "Complete system for restaurants.",
    includes: ["Reservas", "Lectura OCR de cartas", "QR del restaurante", "Pedidos desde móvil", "Cambios de reserva", "Comunicación cliente ↔ restaurante", "Avisador camareros", "Estadísticas y gestión"],
    includes_en: ["Bookings", "OCR menu reading", "Restaurant QR", "Mobile orders", "Booking changes", "Client ↔ restaurant communication", "Waiter alert", "Statistics & management"],
    objetivo: "Hacer pedidos y reservas de forma rápida y sencilla.",
    objetivo_en: "Place orders and bookings quickly and easily.",
    info: "Restaurantes será un sistema completo para la gestión de reservas, pedidos y comunicación entre clientes y establecimientos.\n\nPermitirá organizar disponibilidad, cambios de reserva, lectura de menús mediante OCR, pedidos desde el móvil, códigos QR, avisos al camarero y estadísticas de gestión.\n\nSu objetivo es reducir esperas, simplificar la atención y conectar al restaurante con calendarios, pagos, rutas, clientes y otros módulos del ecosistema GO.",
  },
  {
    key: "prioridades",
    emoji: "⚡",
    label: "Prioridades",
    label_en: "Priorities",
    color: "#f97316",
    shortDesc: "Sistema universal de prioridades y turnos.",
    shortDesc_en: "Universal system for priorities and shifts.",
    includes: ["Asignación de tareas", "Niveles de prioridad", "Avisos automáticos", "Seguimiento", "Planificación"],
    includes_en: ["Task assignment", "Priority levels", "Automatic alerts", "Tracking", "Planning"],
    objetivo: "Organizar personas y tareas de forma eficiente.",
    objetivo_en: "Organise people and tasks efficiently.",
    info: "Prioridades será un sistema universal para organizar personas, tareas, turnos y niveles de importancia.\n\nPermitirá asignar acciones, establecer prioridades, realizar seguimiento, planificar y generar alertas automáticas cuando una situación requiera atención.\n\nSu objetivo es ayudar a decidir qué debe hacerse primero, por quién, cuándo y con qué nivel de urgencia.\n\nEn el futuro podrá relacionarse con las tablas 11–99, pero esa lógica todavía no debe implementarse.",
  },
  {
    key: "qr_accesos",
    emoji: "🔐",
    label: "QR de Accesos",
    label_en: "QR Access",
    color: "#7C69BE",
    shortDesc: "Sistema inteligente de accesos mediante QR.",
    shortDesc_en: "Smart access control system via QR.",
    includes: ["Generar QR automáticos", "Permisos por persona", "Control de zonas", "Registro de entradas/salidas", "Horarios de acceso"],
    includes_en: ["Generate automatic QR", "Permissions by person", "Zone control", "Entry/exit log", "Access schedules"],
    objetivo: "Controlar quién puede entrar, dónde y cuándo.",
    objetivo_en: "Control who can enter, where and when.",
    info: "Acceso QR será un sistema inteligente de control de entrada y salida mediante códigos QR.\n\nPermitirá generar códigos automáticos, asignar permisos por persona, controlar zonas, establecer horarios y registrar accesos.\n\nSu objetivo es saber quién puede entrar, dónde y cuándo, aumentando seguridad, trazabilidad y coordinación.\n\nPodrá aplicarse a empresas, eventos, instalaciones, taquillas inteligentes, servicios y otros módulos.",
  },
  {
    key: "tengo_quiero",
    emoji: "🤝",
    label: "Tengo / Quiero / Compartir",
    label_en: "Have / Want / Share",
    color: "#3D9A84",
    shortDesc: "Sistema para compartir recursos y necesidades.",
    shortDesc_en: "System for sharing resources and needs.",
    includes: ["Ofrecer objetos", "Pedir ayuda", "Compartir herramientas", "Intercambiar servicios", "Colaborar entre personas y empresas"],
    includes_en: ["Offer objects", "Ask for help", "Share tools", "Exchange services", "Collaborate between people and businesses"],
    objetivo: "Conectar necesidades con personas que pueden ayudar.",
    objetivo_en: "Connect needs with people who can help.",
    info: "Tengo / Quiero / Compartir será un sistema para conectar recursos disponibles con necesidades reales.\n\nPermitirá ofrecer objetos, pedir ayuda, compartir herramientas, intercambiar servicios y facilitar colaboración entre personas y empresas.\n\nSu objetivo es aprovechar mejor los recursos existentes, reducir desperdicio y conectar a quien necesita algo con quien puede ayudar.\n\nEste módulo funcionará de forma transversal entre GO Social, GO Humanity, GO Empresa y otros bloques.",
  },
  {
    key: "humanity",
    emoji: "🌍",
    label: "Humanity",
    color: "#4A80BD",
    shortDesc: "Módulo social y humano.",
    shortDesc_en: "Social and human module.",
    includes: ["Conectar personas", "Coordinar ayuda", "Detectar necesidades", "Acciones solidarias", "Colaboración entre comunidades"],
    includes_en: ["Connect people", "Coordinate help", "Detect needs", "Solidarity actions", "Community collaboration"],
    objetivo: "Utilizar GO para mejorar la vida de las personas.",
    objetivo_en: "Use GO to improve people's lives.",
    info: "Humanity será el conjunto de módulos sociales y humanos orientados a mejorar la calidad de vida, la cooperación y la ayuda entre personas y comunidades.\n\nPermitirá conectar necesidades, coordinar ayuda, organizar recursos, detectar situaciones de vulnerabilidad y facilitar respuestas útiles.\n\nSu objetivo es que la tecnología del ecosistema mantenga siempre una finalidad humana y convierta información protegida en acciones o sugerencias que puedan ayudar.\n\nHumanity no sustituye la decisión de las personas; busca ofrecer contexto, opciones y coordinación dentro de límites éticos estrictos.",
  },
];

const MOCK_METRICS = {
  ingresosHoy:  "€ 284",
  ingresosMes:  "€ 8.310",
  usosHoy:      "1.203",
  usosMes:      "34.560",
  ingresoTotal: "€ 41.820",
  partnerTop:   "Uber Eats",
};

const MOCK_EMPRESAS = [
  { nombre: "Nemesi de Molina", orbitas: 4, activa: true  },
  { nombre: "Café Berlín",       orbitas: 2, activa: true  },
  { nombre: "Hair Studio BCN",   orbitas: 3, activa: false },
  { nombre: "La Española",       orbitas: 1, activa: true  },
];

const MOCK_METRICAS = [
  { label: "CTR campañas",      label_en: "Campaign CTR",       valor: "3.8%",   icon: "trending-up" as const, color: "#4A80BD" },
  { label: "Conv. marketplace", label_en: "Marketplace conv.",  valor: "12.4%",  icon: "percent"     as const, color: "#3D9A84" },
  { label: "Coste/lead medio",  label_en: "Avg. cost/lead",     valor: "€ 0.32", icon: "tag"         as const, color: "#f97316" },
  { label: "Partners activos",  label_en: "Active partners",    valor: "18",      icon: "link"        as const, color: "#8b5cf6" },
  { label: "Impresiones/día",   label_en: "Impressions/day",    valor: "48.2K",   icon: "eye"         as const, color: "#ec4899" },
  { label: "Ingresos/órbita",   label_en: "Revenue/orbit",      valor: "€ 2.40", icon: "layers"      as const, color: "#f59e0b" },
];

const SECTIONS: Array<{
  key: AdminSection;
  label: string;
  label_en: string;
  sublabel: string;
  sublabel_en: string;
  icon: React.ComponentProps<typeof Feather>["name"];
  color: string;
}> = [
  { key: "bridge", label: "GO Puente Universal", label_en: "GO Universal Bridge", sublabel: "Fábrica y entornos privados", sublabel_en: "Private factory and environments", icon: "command", color: "#59BA83" },
  { key: "projections", label: "GO Proyecciones", label_en: "GO Projections", sublabel: "Calculadora financiera actual", sublabel_en: "Existing financial calculator", icon: "pie-chart", color: "#59BA83" },
  { key: "tools", label: "Herramientas", label_en: "Tools", sublabel: "Configuración compartida y variantes del Landing USUARIO", sublabel_en: "Shared settings and USER Landing variants", icon: "settings", color: "#4A80BD" },
  { key: "roadmap",            label: "Roadmap GO",              label_en: "GO Roadmap",        sublabel: "Tablero maestro del ecosistema",          sublabel_en: "Ecosystem master board",                 icon: "map",         color: "#f59e0b" },
  { key: "modulos_empresa",    label: "Módulos empresariales",   label_en: "Business Modules",  sublabel: "Fases y estado de módulos contratables",  sublabel_en: "Phases and status of contractable modules", icon: "layers",    color: "#7C69BE" },
  { key: "siguientes_modulos", label: "Siguientes módulos",      label_en: "Next Modules",      sublabel: "Próximos desarrollos del ecosistema",     sublabel_en: "Upcoming system developments",           icon: "clock",       color: "#8b5cf6" },
  { key: "partners",    label: "Partners",       label_en: "Partners",      sublabel: "Comisiones, leads y conversiones",  sublabel_en: "Commissions, leads and conversions", icon: "link",        color: "#ec4899" },
  { key: "zones_rates", label: "Zonas y tarifas",  label_en: "Zones & Rates", sublabel: "Zonas, reglas y multiplicadores",   sublabel_en: "Zones, rules and multipliers",       icon: "map-pin",     color: "#f97316" },
  { key: "consumos",    label: "Consumos",        label_en: "Consumption",   sublabel: "Actividad, uso real y reservas",   sublabel_en: "Activity, real usage and bookings",  icon: "bar-chart-2", color: "#3D9A84" },
  { key: "publicidad",  label: "Publicidad",      label_en: "Advertising",   sublabel: "Campañas y anuncios",              sublabel_en: "Campaigns and ads",                  icon: "speaker",     color: "#f59e0b" },
  { key: "facturacion", label: "Facturación",     label_en: "Billing",       sublabel: "Facturas e ingresos",              sublabel_en: "Invoices and revenue",               icon: "file-text",   color: "#4A80BD" },
  { key: "metricas",    label: "Métricas",        label_en: "Metrics",       sublabel: "Campañas y conversión",            sublabel_en: "Campaigns and conversion",           icon: "activity",    color: "#7C69BE" },
  { key: "empresas",    label: "Empresas",        label_en: "Companies",     sublabel: "Negocios conectados",              sublabel_en: "Connected businesses",               icon: "briefcase",   color: "#8b5cf6" },
  { key: "commercial_qr", label: "QR comerciales", label_en: "Commercial QR", sublabel: "Inventario y asignación", sublabel_en: "Inventory and assignment", icon: "grid", color: "#D8A83C" },
  { key: "sistema",     label: "Sistema",         label_en: "System",        sublabel: "Precios, límites y promos",        sublabel_en: "Prices, limits and promos",          icon: "settings",    color: "#ef4444" },
];

interface Props {
  visible:  boolean;
  onClose:  () => void;
  moduleOverlay?: React.ReactNode;
  onOpenContext?: () => void;
  onOpenTools?: () => void;
  onOpenEspacios?: () => void;
  onOpenModule?: (moduleKey: string) => Promise<boolean>;
  initialBusinessModules?: boolean;
}

export function GoAdminDashboard({ visible, onClose, onOpenContext, onOpenTools, onOpenEspacios, onOpenModule, moduleOverlay, initialBusinessModules = false }: Props) {
  const adminAccess = useAdminAccess();
  const goView = useGoView();
  const insets  = useSafeAreaInsets();
  const { lang } = useLanguage();
  const [section, setSection]           = useState<AdminSection>(initialBusinessModules ? "modulos_empresa" : "overview");
  const [roadmapStack, setRoadmapStack] = useState<RoadmapNode[]>([]);
  const [moduleOrigin, setModuleOrigin] = useState(false);
  const businessModulesBack = useRef<(() => void) | null>(null);
  const [directProjection, setDirectProjection] = useState(false);
  const [infoPanel, setInfoPanel]       = useState<{ title: string; desc: string; scrollable?: boolean } | null>(null);
  const [bridgeOpening, setBridgeOpening] = useState(false);
  const [printOwner, setPrintOwner] = useState<string | null>(null);
  const printOrigin = (Platform.OS === "ios" || Platform.OS === "android") && goView.isAdminView
    && adminAccess.isOwner && !adminAccess.checking && !adminAccess.unavailable
    ? getPrintDemoOrigin(process.env.EXPO_PUBLIC_GO_IMPRIMIR_DEMO_ORIGIN, __DEV__) : null;
  useEffect(() => {
    if (!visible || !printOrigin || printOwner !== adminAccess.userId) setPrintOwner(null);
  }, [adminAccess.userId, printOrigin, printOwner, visible]);

  const bridgeUrl = (() => {
    try {
      const url = new URL(process.env.EXPO_PUBLIC_GO_BRIDGE_URL?.trim() ?? "");
      return url.protocol === "https:" && url.hostname.endsWith(".ts.net") && !url.port
        && !url.username && !url.password && url.pathname === "/remote/v2"
        && !url.search && !url.hash ? url.toString() : null;
    } catch { return null; }
  })();

  const openBridge = async () => {
    if (bridgeOpening || !bridgeUrl || !adminAccess.isOwner || adminAccess.checking || !goView.isAdminView) return;
    setBridgeOpening(true);
    try {
      if (!await adminAccess.refreshOwner(adminAccess.userId ?? undefined, { reportUnavailable: true })) {
        Alert.alert("Acceso denegado", "La cuenta actual no tiene acceso OWNER verificado.");
        return;
      }
      await WebBrowser.openBrowserAsync(bridgeUrl);
    } catch {
      Alert.alert("Puente no disponible", "Comprueba la conexión privada e inténtalo de nuevo.");
    } finally { setBridgeOpening(false); }
  };

  const moduleLayerBack = useRef<(() => boolean) | null>(null);
  const fabBottom = insets.bottom + 24;

  const goSection = (sec: AdminSection) => {
    if (sec === "bridge" && (!adminAccess.isOwner || adminAccess.checking || !goView.isAdminView)) return;
    if (sec === "projections") {
      if (!adminAccess.allowed || !goView.isAdminView) return;
      setDirectProjection(true);
      setRoadmapStack([{ key: "plan_financiero_y_proyecciones", emoji: "📊", label: "Plan Financiero y Proyecciones", color: "#59BA83", progress: 0, desc: "Herramienta privada de planificación" }]);
      setSection("roadmap"); return;
    }
    setDirectProjection(false);
    if (sec === "tools") {
      if (adminAccess.allowed && goView.isAdminView) onOpenTools?.();
      return;
    }
    setRoadmapStack([]);
    setSection(sec);
  };

  const handleBack = () => {
    if (section === "modulos_empresa" && businessModulesBack.current) { businessModulesBack.current(); return; }
    if(moduleOrigin){setModuleOrigin(false);setDirectProjection(false);setRoadmapStack([]);setSection("modulos_empresa");return;}
    if (directProjection) {
      setDirectProjection(false); setRoadmapStack([]); setSection("overview"); return;
    }
    if (roadmapStack.length > 0) {
      setRoadmapStack(prev => prev.slice(0, -1));
    } else if (section !== "overview") {
      setSection("overview");
    } else {
      onClose();
    }
  };

  function gradientBack() {if(financialView&&financeKeyboard.isActive())void financeKeyboard.dismiss();else handleBack();}
  const currentSec = SECTIONS.find(s => s.key === section);

  const financialView = section === "roadmap" && roadmapStack[roadmapStack.length - 1]?.key === "plan_financiero_y_proyecciones";
  const financeKeyboard=useGoNoteKeyboard(financialView&&visible);

  const headerTitle =
    financialView            ? (lang === 'en' ? "GO income projection" : "Proyección de ingresos GO") :
    roadmapStack.length > 0   ? roadmapStack[roadmapStack.length - 1].label :
    section !== "overview"    ? (lang === 'en' ? (currentSec?.label_en ?? currentSec?.label ?? "") : (currentSec?.label ?? "")) :
                                (lang === 'en' ? "GO Admin" : "Admin GO");
  const headerSub =
    roadmapStack.length > 0   ? roadmapStack.map(n => n.label).join(" › ") :
    section !== "overview"    ? (lang === 'en' ? (currentSec?.sublabel_en ?? currentSec?.sublabel ?? "") : (currentSec?.sublabel ?? "")) :
                                (lang === 'en' ? "Internal system control" : "Control interno del sistema");

  if (!adminAccess.allowed || !goView.isAdminView) return null;

  if (visible && printOrigin && printOwner && printOwner === adminAccess.userId) {
    const closePrint = () => setPrintOwner(null);
    return (
      <Modal visible animationType="slide" onRequestClose={closePrint}
        supportedOrientations={["portrait", "landscape-left", "landscape-right"]}>
        <StatusBar style="light" />
        <SafeAreaView style={s.root}>
          <PrintNativeDemo origin={printOrigin} onClose={closePrint} />
        </SafeAreaView>
      </Modal>
    );
  }

  const navigationButtons = <>
    <GoCloseButton level="panel" activeOpacity={0.8} keyboardVisible={financialView&&financeKeyboard.visible} onPress={gradientBack} hitSlop={8} accessibilityLabel={financialView&&financeKeyboard.visible?"Ocultar teclado":lang === 'en' ? "Go back one step" : "Volver al paso anterior"} style={s.fabBtn}/>
    <GoCloseButton level="container" activeOpacity={0.8} onPress={onClose} hitSlop={8} accessibilityLabel={lang === 'en' ? "Return to GO Landing" : "Volver al Landing GO"} style={s.fabBtn}/>
  </>;
  const roadmap = <GoRoadmapScreen
    navStack={roadmapStack}
    allowFinancialPlan
    setNavStack={setRoadmapStack}
    onGoLanding={onClose}
  />;

  return (
    <Modal onGradientClose={()=>{if(!moduleLayerBack.current?.())gradientBack();}} visible={visible} animationType="slide" transparent={false} onRequestClose={() => { if (!moduleLayerBack.current?.()) onClose(); }} supportedOrientations={financialView && visible ? ["portrait", "landscape-left", "landscape-right"] : ["portrait"]}>
      <StatusBar style={financialView ? "dark" : "light"} />
      <SafeAreaView pointerEvents={moduleOverlay ? "none" : "auto"} accessibilityElementsHidden={!!moduleOverlay} importantForAccessibility={moduleOverlay ? "no-hide-descendants" : "auto"} style={[s.root, financialView && { backgroundColor: "#FFFFFF" }]}>

        {/* ── Header ── */}
        <View style={[s.header, financialView && { backgroundColor: "#FFFFFF", borderBottomColor: "#E2E6EB", paddingVertical: 5, paddingLeft: 64, paddingRight: 64, minHeight: 44 }]}>
          {!financialView && <View style={[s.iconBadge, { backgroundColor: "rgba(239,68,68,0.15)" }]}>
            <Feather name="shield" size={14} color="#ef4444" />
          </View>}
          <View style={{ flex: 1 }}>
            <Text style={[s.title, financialView && { color: "#171B22", fontSize: 14, textAlign: "center" }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{headerTitle}</Text>
            {!financialView && (section !== "roadmap" || roadmapStack.length > 0) && <Text style={s.subtitle}>{headerSub}</Text>}
          </View>

        </View>

        {section === "module_ethics" && <GoEticaScreen initialModule="etica" initialLabel="Ética GO" initialColor="#6366f1"/>}
        {/* ── Overview ── */}
        {section === "overview" && (
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingTop: 8, paddingBottom: fabBottom + 152 }} showsVerticalScrollIndicator={false}>
            <Text style={[s.sectionTitle, { fontSize: 12, color: GRAY, paddingTop: 8 }]}>{lang === 'en' ? "MODULES" : "MÓDULOS"}</Text>
            <View style={s.sectGrid}>
              {SECTIONS.filter(sec => !["bridge", "commercial_qr"].includes(sec.key) || (adminAccess.isOwner && !adminAccess.checking && goView.isAdminView)).map(sec => (
                <TouchableOpacity
                  key={sec.key}
                  style={s.sectCard}
                  activeOpacity={0.78}
                  accessibilityRole="button"
                  accessibilityLabel={lang === 'en' ? sec.label_en : sec.label}
                  disabled={sec.key === "tools" && !onOpenTools}
                  onPress={() => goSection(sec.key as AdminSection)}
                >
                  <View style={[s.sectIcon, { backgroundColor: `${sec.color}20` }]}>
                    <Feather name={sec.icon} size={19} color={sec.color} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.sectLabel}>{lang === 'en' ? sec.label_en : sec.label}</Text>
                    {sec.key === "siguientes_modulos" && <Text style={s.sectSub} numberOfLines={1}>{lang === 'en' ? sec.sublabel_en : sec.sublabel}</Text>}
                  </View>
                  <Feather name="chevron-right" size={14} color={DIM} />
                </TouchableOpacity>
              ))}
            </View>

          </ScrollView>
        )}

        {/* ── Sub-sections ── */}
        {section === "roadmap" && (!financialView || visible) && (
          financialView ? <GoNavigationRail controls={navigationButtons} draggableScreenKey="financial_calculator" reservedBottom={64}>{roadmap}</GoNavigationRail> : roadmap
        )}

        {section === "modulos_empresa" && <AdminModulesFrame controls={navigationButtons}>
        <AdminBusinessModulesPanel modules={MODULOS_EMPRESA_ROADMAP} onInfo={setInfoPanel}
          leadingModule={<><GoPressable accessibilityRole="button" accessibilityLabel="Abrir GO Espacios DEMO ADMIN"
          testID="admin-go-espacios-card"
          onPress={async () => {
            const allowed = await adminAccess.refresh();
            if (allowed && goView.isAdminView) onOpenEspacios?.();
          }}
          style={{ backgroundColor: CARD, borderRadius: 16, borderWidth: 1, borderColor: "#679bd0",
            padding: 16, marginBottom: 14, flexDirection: "row", alignItems: "center", gap: 13 }}>
          <View style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: "#17304f",
            alignItems: "center", justifyContent: "center" }}>
            <Feather name="layers" size={26} color="#FFFFFF" />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ color: TEXT, fontSize: 16, fontWeight: "800" }}>GO Espacios</Text>
            <Text style={{ color: DESC, fontSize: 11 }}>Gestión interactiva de espacios, inspecciones e incidencias</Text>
            <Text style={{ color: "#8fb7e7", fontSize: 10, fontWeight: "800" }}>DEMO · ADMIN</Text>
          </View>
          <Feather name="chevron-right" size={19} color="#8fb7e7" />
        </GoPressable>
          {printOrigin && adminAccess.userId && (
            <GoPressable accessibilityRole="button" accessibilityLabel="Abrir GO Imprimir DEMO"
              testID="admin-go-imprimir-demo" onPress={() => setPrintOwner(adminAccess.userId)}
              style={[s.sectCard, { marginBottom: 14 }]}>
              <View style={[s.sectIcon, { backgroundColor: "#2B2414" }]}>
                <Feather name="printer" size={20} color="#C8A037" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.sectLabel}>GO Imprimir</Text>
                <Text style={s.sectSub}>DEMO · OWNER</Text>
              </View>
              <Feather name="chevron-right" size={14} color={DIM} />
            </GoPressable>
          )}</>}
          onBackChange={back => { businessModulesBack.current = back; }}
          canOpen={key => { const review=ADMIN_MODULE_REVIEW[key];return !!review?.destination && (!review.ownerOnly||adminAccess.isOwner) && (["financial","ethics"].includes(review.destination)||!!onOpenModule); }}
          onOpen={key => {const review=ADMIN_MODULE_REVIEW[key];if(!review?.destination||review.ownerOnly&&!adminAccess.isOwner)return;
            if(review.destination==="financial"){goSection("projections");setModuleOrigin(true);}
            else if(review.destination==="ethics"){setSection("module_ethics");setModuleOrigin(true);}
            else return onOpenModule?.(key);}}/></AdminModulesFrame>}

        {section === "siguientes_modulos" && (
          <ScrollView
            style={{ flex: 1 }}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ padding: 16, paddingBottom: fabBottom + 152 }}
          >
            <View style={{ marginBottom: 16, backgroundColor: "rgba(139,92,246,0.10)", borderRadius: 14,
              padding: 14, borderWidth: 1, borderColor: "rgba(139,92,246,0.25)", flexDirection: "row",
              alignItems: "flex-start", gap: 10 }}>
              <Feather name="info" size={13} color="#8b5cf6" style={{ marginTop: 1 }} />
              <Text style={{ fontSize: 11, color: DIM, lineHeight: 16, flex: 1 }}>
                {lang === 'en' ? (
                  <>Information only. These modules are planned but{" "}
                  <Text style={{ color: "#8b5cf6", fontWeight: "700" }}>not yet in development</Text>.
                  This section is only visible from ADMIN.</>
                ) : (
                  <>Solo informativo. Estos módulos están planificados pero{" "}
                  <Text style={{ color: "#8b5cf6", fontWeight: "700" }}>aún no están en desarrollo</Text>.
                  Esta sección es visible únicamente desde ADMIN.</>
                )}
              </Text>
            </View>

            <Text style={s.sectionTitle}>{lang === 'en' ? "NEXT MODULES — 5 IN PIPELINE" : "PRÓXIMOS MÓDULOS — 5 EN PIPELINE"}</Text>
            <View style={{ gap: 10 }}>
              {SIGUIENTES_MODULOS.map((mod) => {
                const displayShortDesc = lang === 'en' ? mod.shortDesc_en : mod.shortDesc;
                const displayIncludes  = lang === 'en' ? mod.includes_en  : mod.includes;
                const displayObjetivo  = lang === 'en' ? mod.objetivo_en  : mod.objetivo;
                return (
                  <View
                    key={mod.key}
                    style={{
                      backgroundColor: CARD,
                      borderRadius: 16,
                      padding: 16,
                      borderWidth: 1,
                      borderColor: BORD,
                      gap: 12,
                      position: "relative",
                    }}
                  >
                    <InfoButton
                      onPress={() => setInfoPanel({
                        title: lang === 'en' ? (mod.label_en ?? mod.label) : mod.label,
                        desc: lang === 'en' ? (mod.info_en ?? mod.info) : mod.info,
                      })}
                    />
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                      <View style={{ width: 44, height: 44, borderRadius: 13,
                        backgroundColor: mod.color + "18", alignItems: "center", justifyContent: "center" }}>
                        <Text style={{ fontSize: 20 }}>{mod.emoji}</Text>
                      </View>
                      <View style={{ flex: 1, paddingRight: 24 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 2 }}>
                          <Text style={{ fontSize: 14, fontFamily: "Inter_700Bold", fontWeight: "800", color: TEXT }}>{lang === 'en' ? (mod.label_en ?? mod.label) : mod.label}</Text>
                          <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 99,
                            backgroundColor: "rgba(139,92,246,0.15)", borderWidth: 1,
                            borderColor: "rgba(139,92,246,0.30)" }}>
                            <Text style={{ fontSize: 9, fontWeight: "700", color: "#8b5cf6", letterSpacing: 0.6 }}>
                              {lang === 'en' ? "UPCOMING" : "PRÓXIMO"}
                            </Text>
                          </View>
                        </View>
                        <Text style={{ fontSize: 11, color: DIM, lineHeight: 15 }}>{displayShortDesc}</Text>
                      </View>
                    </View>

                    <View style={{ gap: 5 }}>
                      <Text style={{ fontSize: 9, fontWeight: "700", color: DIM, letterSpacing: 0.8,
                        textTransform: "uppercase", marginBottom: 2 }}>{lang === 'en' ? "Includes" : "Incluye"}</Text>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                        {displayIncludes.map((item) => (
                          <View key={item} style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 99,
                            borderWidth: 1, borderColor: mod.color + "30", backgroundColor: mod.color + "0A" }}>
                            <Text style={{ fontSize: 10, fontWeight: "600", color: mod.color }}>{item}</Text>
                          </View>
                        ))}
                      </View>
                    </View>

                    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 6,
                      backgroundColor: mod.color + "0D", borderRadius: 10, padding: 10 }}>
                      <Feather name="target" size={11} color={mod.color} style={{ marginTop: 1 }} />
                      <Text style={{ fontSize: 11, color: mod.color + "CC", lineHeight: 15, flex: 1, fontWeight: "500" }}>
                        {displayObjetivo}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>
          </ScrollView>
        )}

        {section === "partners"    && <PartnersScreen dark />}
        {section === "zones_rates" && <ZonasScreen dark />}
        {section === "consumos"    && <ConsumoScreen dark />}
        {section === "publicidad"  && <PublicidadScreen />}
        {section === "facturacion" && <FacturacionScreen />}
        {section === "sistema"     && <AdminScreen />}

        {section === "bridge" && adminAccess.isOwner && !adminAccess.checking && goView.isAdminView && (
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: fabBottom + 152 }}>
            <Text style={[s.sectionTitle, { paddingHorizontal: 0 }]}>{lang === "en" ? "PRIVATE GO BRIDGE" : "PUENTE GO PRIVADO"}</Text>
            <Text style={{ color: DESC, fontSize: 14, lineHeight: 21 }}>
              {lang === "en" ? "Open the orbital command center for the factory and its two Expo environments. Trello operations still require their own approvals."
                : "Abre el centro orbital de la fábrica y sus dos entornos Expo. Las operaciones de Trello conservan sus autorizaciones propias."}
            </Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={lang === "en" ? "Open GO Universal Bridge" : "Abrir GO Puente Universal"}
              disabled={!bridgeUrl || bridgeOpening} onPress={() => { void openBridge(); }}
              style={{ minHeight: 48, borderRadius: 12, backgroundColor: bridgeUrl ? "#59BA83" : "#555", justifyContent: "center", alignItems: "center", paddingHorizontal: 16 }}>
              <Text style={{ color: "#0D0E11", fontWeight: "700", fontSize: 15 }}>
                {bridgeOpening ? (lang === "en" ? "Opening…" : "Abriendo…") : lang === "en" ? "OPEN GO BRIDGE" : "ABRIR GO PUENTE"}
              </Text>
            </TouchableOpacity>
            {!bridgeUrl && <Text style={{ color: GRAY, fontSize: 13 }}>
              {lang === "en" ? "The private bridge URL is not configured in this Expo environment." : "La dirección privada del puente no está configurada en este entorno Expo."}
            </Text>}
          </ScrollView>
        )}

        {section === "metricas" && (
          <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, gap: 8, paddingBottom: fabBottom + 152 }}>
            <View style={s.metricsGrid}>
              <MetricCard label={lang === 'en' ? "Revenue Today" : "Ingresos hoy"}  value={MOCK_METRICS.ingresosHoy}  color="#3D9A84" icon="trending-up" />
              <MetricCard label={lang === 'en' ? "Revenue / Month" : "Ingresos mes"}  value={MOCK_METRICS.ingresosMes}  color="#4A80BD" icon="dollar-sign" />
              <MetricCard label={lang === 'en' ? "Uses Today" : "Usos hoy"}      value={MOCK_METRICS.usosHoy}      color="#f97316" icon="zap"         />
              <MetricCard label={lang === 'en' ? "Uses / Month" : "Usos mes"}      value={MOCK_METRICS.usosMes}      color="#8b5cf6" icon="activity"    />
            </View>

            <View style={s.totalRow}>
              <View style={s.totalCard}>
                <Feather name="award" size={14} color="#f59e0b" />
                <Text style={s.totalLabel}>{lang === 'en' ? "Estimated total revenue" : "Ingreso total estimado"}</Text>
                <Text style={s.totalValue}>{MOCK_METRICS.ingresoTotal}</Text>
              </View>
              <View style={s.totalCard}>
                <Feather name="star" size={14} color="#ec4899" />
                <Text style={s.totalLabel}>{lang === 'en' ? "Most profitable partner" : "Partner más rentable"}</Text>
                <Text style={s.totalValue}>{MOCK_METRICS.partnerTop}</Text>
              </View>
            </View>
            {MOCK_METRICAS.map((m, i) => (
              <View key={i} style={s.metRow}>
                <View style={[s.metIcon, { backgroundColor: `${m.color}20` }]}>
                  <Feather name={m.icon} size={16} color={m.color} />
                </View>
                <Text style={s.metLabel}>{lang === 'en' ? m.label_en : m.label}</Text>
                <Text style={[s.metVal, { color: m.color }]}>{m.valor}</Text>
              </View>
            ))}
          </ScrollView>
        )}

        {section === "empresas" && (
          <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, gap: 8, paddingBottom: fabBottom + 152 }}>
            <BusinessTrialReviewPanel />
          </ScrollView>
        )}

        {section === "commercial_qr" && adminAccess.isOwner && (
          <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, paddingBottom: fabBottom + 152 }}>
            <CommercialQrAdminPanel />
          </ScrollView>
        )}

        {/* ── FABs flotantes ────────────────────────────────────────────────── */}
        {!financialView && section !== "modulos_empresa" && <DraggableFAB navigation screenKey="admin_dashboard"
          buttonKey="main"
          initialRight={20}
          initialBottom={fabBottom}
          maxH={138} buttonWidth={64}>
          {navigationButtons}
        </DraggableFAB>}

        {/* ── Info panel (module descriptions) ── */}
        <Modal
          visible={!!infoPanel}
          transparent
          animationType="fade"
          onRequestClose={() => setInfoPanel(null)}
        >
          <TouchableOpacity
            style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center", padding: 28 }}
            activeOpacity={1}
            onPress={() => setInfoPanel(null)}
          >
            <TouchableOpacity
              activeOpacity={1}
              onPress={() => {}}
              style={{ width: "100%", maxWidth: 340, backgroundColor: CARD, borderRadius: 18,
                maxHeight: infoPanel?.scrollable ? "80%" : undefined,
                borderWidth: 1, borderColor: BORD, padding: 18, gap: 10 }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Text style={{ flex: 1, fontSize: 15, fontFamily: "Inter_700Bold", fontWeight: "800", color: TEXT }}>
                  {infoPanel?.title}
                </Text>
                <TouchableOpacity
                  onPress={() => setInfoPanel(null)}
                  hitSlop={8}
                  accessibilityLabel={lang === 'en' ? "Close" : "Cerrar"}
                  style={{ width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center",
                    backgroundColor: "rgba(255,255,255,0.08)" }}
                >
                  <Feather name="x" size={14} color={DESC} />
                </TouchableOpacity>
              </View>
              {infoPanel?.scrollable ? <ScrollView style={{ flexShrink: 1 }} showsVerticalScrollIndicator
                accessibilityLabel={lang === 'en' ? "Module information" : "Información del módulo"}>
                <Text style={{ fontSize: 13, color: DESC, lineHeight: 19 }}>{infoPanel.desc}</Text>
              </ScrollView> : <Text style={{ fontSize: 13, color: DESC, lineHeight: 19 }}>
                {infoPanel?.desc}
              </Text>}
            </TouchableOpacity>
          </TouchableOpacity>
        </Modal>

      </SafeAreaView>
      {!!moduleOverlay && <View testID="admin-module-overlay" accessibilityViewIsModal style={StyleSheet.absoluteFill}>
        <GoScreenHost registerBack={handler => { moduleLayerBack.current = handler; }}>{moduleOverlay}</GoScreenHost>
      </View>}
    </Modal>
  );
}

function InfoButton({ onPress, size = 20 }: { onPress: () => void; size?: number }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      hitSlop={8}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel="Info"
      style={{
        position: "absolute",
        top: -8,
        right: -8,
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: 1,
        borderColor: "#FFFFFF",
        backgroundColor: "rgba(0,0,0,0.35)",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 5,
      }}
    >
      <Text style={{ color: "#FFFFFF", fontSize: size * 0.6, fontWeight: "700", fontStyle: "italic", lineHeight: size * 0.7 }}>i</Text>
    </TouchableOpacity>
  );
}

function MetricCard({ label, value, color, icon }: {
  label: string; value: string; color: string;
  icon: React.ComponentProps<typeof Feather>["name"];
}) {
  return (
    <View style={[s.metCard, { borderColor: `${color}28` }]}>
      <Feather name={icon} size={13} color={color} />
      <Text style={s.metCardVal}>{value}</Text>
      <Text style={s.metCardLabel}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  root:           { flex: 1, backgroundColor: BG },
  header:         { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 14, backgroundColor: CARD, borderBottomWidth: 1, borderBottomColor: BORD },
  iconBadge:      { width: 32, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  title:          { fontSize: 16, fontFamily: "Inter_700Bold", fontWeight: "800", color: TEXT, letterSpacing: 0.1 },
  subtitle:       { fontSize: 11, color: DIM, fontWeight: "500", marginTop: 1 },
  metricsGrid:    { flexDirection: "row", flexWrap: "wrap", gap: 10, padding: 16, paddingBottom: 0 },
  metCard:        { flex: 1, minWidth: (SW - 52) / 2, backgroundColor: CARD, borderRadius: 14, padding: 14, alignItems: "flex-start", gap: 6, borderWidth: 1 },
  metCardVal:     { fontSize: 20, fontFamily: "Inter_900Black", fontWeight: "900", color: TEXT },
  metCardLabel:   { fontSize: 10, color: DIM, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.4 },
  totalRow:       { flexDirection: "row", gap: 10, paddingHorizontal: 16, paddingTop: 10 },
  totalCard:      { flex: 1, backgroundColor: CARD, borderRadius: 14, padding: 14, gap: 4, borderWidth: 1, borderColor: BORD, flexDirection: "row", alignItems: "center", flexWrap: "wrap" },
  totalLabel:     { fontSize: 10, color: DIM, fontWeight: "600", flex: 1, textTransform: "uppercase", letterSpacing: 0.3 },
  totalValue:     { fontSize: 14, fontFamily: "Inter_700Bold", fontWeight: "800", color: TEXT, width: "100%" },
  sectionTitle:   { fontSize: 10, fontWeight: "700", color: DIM, letterSpacing: 0.8, paddingHorizontal: 16, paddingTop: 20, paddingBottom: 8 },
  sectGrid:       { paddingHorizontal: 16, gap: 10 },
  sectCard:       { backgroundColor: CARD, borderRadius: 16, minHeight: 72, padding: 16, flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderColor: BORD },
  sectIcon:       { width: 40, height: 40, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  sectLabel:      { fontSize: 16, fontWeight: "700", color: TEXT, marginBottom: 2 },
  sectSub:        { fontSize: 11, color: DIM, fontWeight: "500" },
  metRow:         { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: CARD, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: BORD },
  metIcon:        { width: 36, height: 36, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  metLabel:       { flex: 1, fontSize: 13, fontWeight: "600", color: TEXT },
  metVal:         { fontSize: 16, fontFamily: "Inter_900Black", fontWeight: "900" },
  empresaRow:     { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: CARD, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: BORD },
  empresaDot:     { width: 10, height: 10, borderRadius: 5 },
  empresaNombre:  { fontSize: 14, fontWeight: "700", color: TEXT },
  empresaSub:     { fontSize: 11, color: DIM, marginTop: 2 },
  empresaStatus:  { borderWidth: 1, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 4 },
  empresaStatusTxt: { fontSize: 10, fontWeight: "700" },
  fabBtn:         {
    width:           44,
    height:          44,
    borderRadius:    13,
    backgroundColor: "#0F0F0F",
    borderWidth:     1,
    borderColor:     "rgba(255,255,255,0.18)",
    alignItems:      "center",
    justifyContent:  "center",
    shadowColor:     "#000",
    shadowOpacity:   0.40,
    shadowRadius:    6,
    shadowOffset:    { width: 0, height: 3 },
    elevation:       6,
  },
});
