import { ADMIN_BUSINESS_MODULES } from "./admin-module-catalogue";
import { ADMIN_MODULE_CRITERIA, type AdminModuleAssessment } from "./admin-module-progress";

export const ADMIN_MODULE_REVIEW_DATE = "2026-11-28";
export const ADMIN_MODULE_REVIEW_BASE = "64ef315e6d4e2a26b518e375e60d24e4214ad3d1";
export type AdminModuleDestination = "landing" | "reservas-demo" | "messages" | "ethics" | "humanity" | "sports-demo" | "routes" | "financial" | "support" | "central-ai" | "shopping";
type Review = {
  state: AdminModuleAssessment["state"];
  finding: string;
  sources: readonly string[];
  destination?: AdminModuleDestination;
  mode: "production" | "demo" | "test" | "documentation" | "backend" | "design";
  ownerOnly?: boolean;
};
const mobile = "artifacts/go-app-mobile/", api = "artifacts/api-server/";
/** Source inspection is evidence of available pieces, not acceptance of the whole module. */
export const ADMIN_MODULE_REVIEW: Record<string, Review> = {
  espacios: { state: "development", mode: "test", ownerOnly: true, finding: "Gestión visual e incidencias existentes; contratación únicamente simulada en DEV.", sources: [mobile + "components/espacios/GoEspaciosScreen.tsx", mobile + "components/booking/RealisticBookingPanel.tsx"] },
  the_go: { state: "development", mode: "production", destination: "landing", finding: "Landing y navegación existentes. No hay aceptación integral que acredite un porcentaje del alcance completo.", sources: [mobile+"app/index.tsx", mobile+"tests/landing-admin-direct.test.mjs"] },
  reservas: { state: "development", mode: "demo", destination: "reservas-demo", ownerOnly: true, finding: "Motor y contratos reales de reservas; acceso desde ADMIN a la configuración DEMO del propietario. No acredita todos los sectores ni aceptación física.", sources: [mobile+"components/empresa/EmpresaPanel.tsx", mobile+"components/booking/GoReservasConfigScreen.tsx", api+"src/routes/bookingNegotiation.ts", mobile+"tests/demo-booking-circuit.test.mjs"] },
  marketplace: { state: "development", mode: "design", finding: "Interfaz orbital y pantalla de historial localizadas; no se acredita un destino completo y autorizado del Marketplace comercial.", sources: [mobile+"app/index.tsx", mobile+"components/marketplace/MarketplaceHistorialScreen.tsx"] },
  etica_55: { state: "development", mode: "documentation", destination: "ethics", finding: "Ventanas documentales de ética y revisión 11/99 existentes. No se certifica un motor de evaluación automática ni cumplimiento integral.", sources: [mobile+"components/empresa/GoEticaScreen.tsx", mobile+"components/empresa/GoEthicsPillarsScreen.tsx", mobile+"tests/ethics-pillars.test.mjs"] },
  comunicacion: { state: "development", mode: "production", destination: "messages", finding: "Mensajería existente y contratos de conversaciones de reservas. El acceso conserva la identidad y el contexto personal ADMIN; no habilita datos de otras empresas.", sources: [mobile+"components/MessagesScreen.tsx", api+"tests/booking-messages.test.mjs"] },
  turnos_multienvio: { state: "development", mode: "design", finding: "Controles de turnos y envío múltiple en Landing. No se acredita una pantalla autónoma ni aceptación de todo el alcance.", sources: [mobile+"app/index.tsx"] },
  compras: { state: "development", mode: "production", destination: "shopping", finding: "Interfaz de supermercados, catálogo y listas personales existente. El acceso ADMIN reutiliza GO Compras; no acredita finalización integral, precios vigentes ni habilitación comercial.", sources: [mobile+"components/notes/GoShoppingNote.tsx", mobile+"lib/shoppingExperience.ts", mobile+"app/index.tsx"] },
  humanity: { state: "design", mode: "documentation", destination: "humanity", finding: "Ventana Humanity existente con arquitectura documental; no acredita activación de los servicios sociales planificados.", sources: [mobile+"components/HumanityScreen.tsx", mobile+"components/empresa/GoRoadmapScreen.tsx"] },
  vecinos: { state: "design", mode: "design", finding: "Definición en arquitectura; no se localiza una interfaz funcional independiente con navegación autorizada.", sources: [mobile+"components/empresa/GoRoadmapScreen.tsx"] },
  tengo_quiero_compartir: { state: "design", mode: "design", finding: "Definición del motor transversal en arquitectura. No se acredita un destino funcional específico del módulo.", sources: [mobile+"components/empresa/GoRoadmapScreen.tsx"] },
  emergencias: { state: "development", mode: "design", finding: "Contenido y alcance descritos en catálogo. No se acredita un flujo operativo completo ni se habilitan avisos reales.", sources: ["lib/api-zod/src/admin-module-catalogue.ts"] },
  sport: { state: "development", mode: "demo", destination: "sports-demo", finding: "La entrada ADMIN monta SportsEventsDemo; la persistencia preparada está separada y no se presenta como producción.", sources: [mobile+"components/sports/SportsEventsAdminPanel.tsx", mobile+"components/sports/SportsEventsDemo.tsx", api+"tests/sports-events.test.mjs"] },
  rutas: { state: "development", mode: "test", destination: "routes", finding: "Menú de movilidad existente en Landing. Los submódulos de trabajo y transporte infantil conservan su información, sin atribuirles interfaces no verificadas.", sources: [mobile+"app/index.tsx"] },
  transport: { state: "design", mode: "design", finding: "GO Transport general está descrito en arquitectura. TAXI/Transporte público no equivalen al módulo completo de vehículos y conductores.", sources: [mobile+"components/empresa/GoRoadmapScreen.tsx", mobile+"data/localTransport.ts"] },
  go_proyecciones: { state: "development", mode: "production", destination: "financial", finding: "Calculadora existente con documento financiero privado; extensiones de catálogo tipado pendientes. Producción de la calculadora no implica finalización del módulo completo.", sources: [mobile+"components/financial/FinancialPlanScreen.tsx", api+"src/routes/financial-plans.ts", "docs/GO_PLAN_FINANCIERO_V1.md"] },
  soporte: { state: "development", mode: "test", destination: "support", ownerOnly: true, finding: "Panel ADMIN y gateway existentes; se mantiene GO_SUPPORT_LIVE_ENABLED y no se activa una conexión deshabilitada por navegar.", sources: [mobile+"components/landing/SupportAdminPanel.tsx", mobile+"data/supportGateway.ts", api+"src/routes/support.ts", "docs/GO_SUPPORT_CONTRACT.md"] },
  industry: { state: "design", mode: "design", finding: "Árbol de submódulos documentado; no se acredita una interfaz de operación industrial independiente.", sources: [mobile+"components/empresa/GoRoadmapScreen.tsx"] },
  prl: { state: "development", mode: "design", finding: "Alcance PRL documentado en Roadmap. La etiqueta de desarrollo no acredita una interfaz operativa ni aceptación.", sources: [mobile+"components/empresa/GoRoadmapScreen.tsx"] },
  pack_fast: { state: "idea", mode: "design", finding: "Idea y alcance de catálogo; no se acredita ruta funcional ni pruebas de aceptación.", sources: ["lib/api-zod/src/admin-module-catalogue.ts"] },
  taquillas: { state: "idea", mode: "design", finding: "Idea de taquillas inteligentes; no se acredita integración con dispositivos ni destino funcional.", sources: ["lib/api-zod/src/admin-module-catalogue.ts"] },
  negocio: { state: "development", mode: "design", finding: "Paneles financieros y comerciales parciales no equivalen a un módulo unificado de contratación y activación. No se habilitan suscripciones.", sources: [mobile+"components/empresa/FacturacionScreen.tsx", "lib/api-zod/src/admin-module-catalogue.ts"] },
  restauracion: { state: "development", mode: "backend", finding: "Existen contratos y pruebas de reservas de restaurantes; no se acredita aquí un acceso dedicado al módulo completo ni su habilitación comercial.", sources: [api+"tests/restaurant-bookings.test.mjs", mobile+"components/empresa/EmpresaConfigScreen.tsx"] },
  control_accesos: { state: "idea", mode: "design", finding: "Idea y definición en catálogo; no confundir el QR comercial con un sistema operativo de control de entrada/salida.", sources: ["lib/api-zod/src/admin-module-catalogue.ts", mobile+"components/empresa/CommercialQrAdminPanel.tsx"] },
  ia: { state: "development", mode: "production", destination: "central-ai", finding: "Conversación central existente para ADMIN con presupuesto y privacidad. Reservas por IA permanecen deshabilitadas; no se realizan inferencias al abrir el panel de progreso.", sources: [mobile+"components/booking-assistant/CentralAssistant.tsx", api+"src/routes/central-assistant.ts", "docs/central-ai-v1-resume-20261127.md"] },
  alarmas: { state: "critical", mode: "design", finding: "La definición declara dependencia de tablas 11–99. No se inventan reglas ni se equiparan recordatorios existentes al módulo inteligente completo.", sources: ["lib/api-zod/src/admin-module-catalogue.ts", mobile+"components/empresa/GoRoadmapScreen.tsx"] },
};

export function initialAdminModuleAssessment(key: string): AdminModuleAssessment {
  const review = ADMIN_MODULE_REVIEW[key];
  if (!review || !ADMIN_BUSINESS_MODULES.some(module => module.key === key)) throw Error("Módulo desconocido");
  return { state: review.state, percent: null, basis: "pending", rationale: review.finding,
    evidence: review.sources.map(source => ({ source, date: ADMIN_MODULE_REVIEW_DATE, note: "Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral." })),
    criteria: Object.fromEntries(ADMIN_MODULE_CRITERIA.map(name => [name, { status: "pending", source: "", detail: "Pendiente de evaluación formal del alcance y de evidencias de aceptación." }])) as AdminModuleAssessment["criteria"],
  };
}
