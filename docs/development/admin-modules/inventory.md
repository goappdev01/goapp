# Inventario de módulos empresariales

Revisión: 28/11/2026. Base inspeccionada: `64ef315e6d4e2a26b518e375e60d24e4214ad3d1`. Se conservan los 24 módulos y todos sus textos/submódulos/metadatos.

Ningún porcentaje se deduce de una etiqueta histórica o una tarjeta completada. Los 24 quedan **Por evaluar** hasta acordar un alcance verificable. El estado describe el desarrollo, no habilita permisos ni publicación comercial.

| Módulo | Estado revisado | Avance | Destino disponible |
|---|---|---|---|
| THE GO | En desarrollo | Por evaluar | landing |
| GO Reservas | En desarrollo | Por evaluar | reservas-demo |
| GO Marketplace | En desarrollo | Por evaluar | Ficha informativa |
| GO Ética 55 | En desarrollo | Por evaluar | ethics |
| GO Comunicación / Mensajería | En desarrollo | Por evaluar | messages |
| GO Turnos / Multi-envío | En desarrollo | Por evaluar | Ficha informativa |
| GO Humanity | En diseño | Por evaluar | humanity |
| GO Vecinos | En diseño | Por evaluar | Ficha informativa |
| GO Tengo / Quiero / Compartir | En diseño | Por evaluar | Ficha informativa |
| GO Emergencias | En desarrollo | Por evaluar | Ficha informativa |
| GO Sport / Deportes | En desarrollo | Por evaluar | sports-demo |
| GO Rutas | En desarrollo | Por evaluar | routes |
| GO Transport | En diseño | Por evaluar | Ficha informativa |
| GO Proyecciones | En desarrollo | Por evaluar | financial |
| Soporte | En desarrollo | Por evaluar | support |
| GO Industry | En diseño | Por evaluar | Ficha informativa |
| GO PRL | En desarrollo | Por evaluar | Ficha informativa |
| GO Pack Fast | Idea | Por evaluar | Ficha informativa |
| GO Taquillas Inteligentes | Idea | Por evaluar | Ficha informativa |
| GO Negocio | En desarrollo | Por evaluar | Ficha informativa |
| GO Restauración | En desarrollo | Por evaluar | Ficha informativa |
| GO Control Accesos | Idea | Por evaluar | Ficha informativa |
| GO IA | En desarrollo | Por evaluar | central-ai |
| GO Alarmas Inteligentes | Dependencia crítica | Por evaluar | Ficha informativa |

## Evidencia por módulo

### THE GO (`the_go`)

Etiqueta anterior conservada: Terminado.

Landing y navegación existentes. No hay aceptación integral que acredite un porcentaje del alcance completo.

Destino/contexto: `landing`; tipo: `production`.

- 2026-11-28 · `artifacts/go-app-mobile/app/index.tsx` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.
- 2026-11-28 · `artifacts/go-app-mobile/tests/landing-admin-direct.test.mjs` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.

### GO Reservas (`reservas`)

Etiqueta anterior conservada: Terminado / Visible en GO Empresa.

Motor y contratos reales de reservas; acceso desde ADMIN a la configuración DEMO del propietario. No acredita todos los sectores ni aceptación física.

Destino/contexto: `reservas-demo`; tipo: `demo`.

- 2026-11-28 · `artifacts/go-app-mobile/components/empresa/EmpresaPanel.tsx` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.
- 2026-11-28 · `artifacts/go-app-mobile/components/booking/GoReservasConfigScreen.tsx` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.
- 2026-11-28 · `artifacts/api-server/src/routes/bookingNegotiation.ts` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.
- 2026-11-28 · `artifacts/go-app-mobile/tests/demo-booking-circuit.test.mjs` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.

### GO Marketplace (`marketplace`)

Etiqueta anterior conservada: Terminado visual / En desarrollo funcional.

Interfaz orbital y pantalla de historial localizadas; no se acredita un destino completo y autorizado del Marketplace comercial.

Destino/contexto: `información`; tipo: `design`.

- 2026-11-28 · `artifacts/go-app-mobile/app/index.tsx` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.
- 2026-11-28 · `artifacts/go-app-mobile/components/marketplace/MarketplaceHistorialScreen.tsx` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.

### GO Ética 55 (`etica_55`)

Etiqueta anterior conservada: Terminado / No tocar lógica.

Ventanas documentales de ética y revisión 11/99 existentes. No se certifica un motor de evaluación automática ni cumplimiento integral.

Destino/contexto: `ethics`; tipo: `documentation`.

- 2026-11-28 · `artifacts/go-app-mobile/components/empresa/GoEticaScreen.tsx` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.
- 2026-11-28 · `artifacts/go-app-mobile/components/empresa/GoEthicsPillarsScreen.tsx` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.
- 2026-11-28 · `artifacts/go-app-mobile/tests/ethics-pillars.test.mjs` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.

### GO Comunicación / Mensajería (`comunicacion`)

Etiqueta anterior conservada: En desarrollo.

Mensajería existente y contratos de conversaciones de reservas. El acceso conserva la identidad y el contexto personal ADMIN; no habilita datos de otras empresas.

Destino/contexto: `messages`; tipo: `production`.

- 2026-11-28 · `artifacts/go-app-mobile/components/MessagesScreen.tsx` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.
- 2026-11-28 · `artifacts/api-server/tests/booking-messages.test.mjs` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.

### GO Turnos / Multi-envío (`turnos_multienvio`)

Etiqueta anterior conservada: En desarrollo.

Controles de turnos y envío múltiple en Landing. No se acredita una pantalla autónoma ni aceptación de todo el alcance.

Destino/contexto: `información`; tipo: `design`.

- 2026-11-28 · `artifacts/go-app-mobile/app/index.tsx` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.

### GO Humanity (`humanity`)

Etiqueta anterior conservada: En diseño / Núcleo TESO.

Ventana Humanity existente con arquitectura documental; no acredita activación de los servicios sociales planificados.

Destino/contexto: `humanity`; tipo: `documentation`.

- 2026-11-28 · `artifacts/go-app-mobile/components/HumanityScreen.tsx` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.
- 2026-11-28 · `artifacts/go-app-mobile/components/empresa/GoRoadmapScreen.tsx` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.

### GO Vecinos (`vecinos`)

Etiqueta anterior conservada: En diseño.

Definición en arquitectura; no se localiza una interfaz funcional independiente con navegación autorizada.

Destino/contexto: `información`; tipo: `design`.

- 2026-11-28 · `artifacts/go-app-mobile/components/empresa/GoRoadmapScreen.tsx` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.

### GO Tengo / Quiero / Compartir (`tengo_quiero_compartir`)

Etiqueta anterior conservada: En diseño.

Definición del motor transversal en arquitectura. No se acredita un destino funcional específico del módulo.

Destino/contexto: `información`; tipo: `design`.

- 2026-11-28 · `artifacts/go-app-mobile/components/empresa/GoRoadmapScreen.tsx` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.

### GO Emergencias (`emergencias`)

Etiqueta anterior conservada: En desarrollo.

Contenido y alcance descritos en catálogo. No se acredita un flujo operativo completo ni se habilitan avisos reales.

Destino/contexto: `información`; tipo: `design`.

- 2026-11-28 · `lib/api-zod/src/admin-module-catalogue.ts` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.

### GO Sport / Deportes (`sport`)

Etiqueta anterior conservada: Idea / En diseño.

La entrada ADMIN monta SportsEventsDemo; la persistencia preparada está separada y no se presenta como producción.

Destino/contexto: `sports-demo`; tipo: `demo`.

- 2026-11-28 · `artifacts/go-app-mobile/components/sports/SportsEventsAdminPanel.tsx` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.
- 2026-11-28 · `artifacts/go-app-mobile/components/sports/SportsEventsDemo.tsx` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.
- 2026-11-28 · `artifacts/api-server/tests/sports-events.test.mjs` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.

### GO Rutas (`rutas`)

Etiqueta anterior conservada: En desarrollo.

Menú de movilidad existente en Landing. Los submódulos de trabajo y transporte infantil conservan su información, sin atribuirles interfaces no verificadas.

Destino/contexto: `routes`; tipo: `test`.

- 2026-11-28 · `artifacts/go-app-mobile/app/index.tsx` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.

### GO Transport (`transport`)

Etiqueta anterior conservada: En diseño.

GO Transport general está descrito en arquitectura. TAXI/Transporte público no equivalen al módulo completo de vehículos y conductores.

Destino/contexto: `información`; tipo: `design`.

- 2026-11-28 · `artifacts/go-app-mobile/components/empresa/GoRoadmapScreen.tsx` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.
- 2026-11-28 · `artifacts/go-app-mobile/data/localTransport.ts` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.

### GO Proyecciones (`go_proyecciones`)

Etiqueta anterior conservada: Calculadora GO operativa · Extensiones por tipos pendientes.

Calculadora existente con documento financiero privado; extensiones de catálogo tipado pendientes. Producción de la calculadora no implica finalización del módulo completo.

Destino/contexto: `financial`; tipo: `production`.

- 2026-11-28 · `artifacts/go-app-mobile/components/financial/FinancialPlanScreen.tsx` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.
- 2026-11-28 · `artifacts/api-server/src/routes/financial-plans.ts` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.
- 2026-11-28 · `docs/GO_PLAN_FINANCIERO_V1.md` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.

### Soporte (`soporte`)

Etiqueta anterior conservada: En desarrollo · Interfaz disponible / Conexión funcional pendiente.

Panel ADMIN y gateway existentes; se mantiene GO_SUPPORT_LIVE_ENABLED y no se activa una conexión deshabilitada por navegar.

Destino/contexto: `support`; tipo: `test`.

- 2026-11-28 · `artifacts/go-app-mobile/components/landing/SupportAdminPanel.tsx` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.
- 2026-11-28 · `artifacts/go-app-mobile/data/supportGateway.ts` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.
- 2026-11-28 · `artifacts/api-server/src/routes/support.ts` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.
- 2026-11-28 · `docs/GO_SUPPORT_CONTRACT.md` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.

### GO Industry (`industry`)

Etiqueta anterior conservada: En diseño.

Árbol de submódulos documentado; no se acredita una interfaz de operación industrial independiente.

Destino/contexto: `información`; tipo: `design`.

- 2026-11-28 · `artifacts/go-app-mobile/components/empresa/GoRoadmapScreen.tsx` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.

### GO PRL (`prl`)

Etiqueta anterior conservada: En desarrollo.

Alcance PRL documentado en Roadmap. La etiqueta de desarrollo no acredita una interfaz operativa ni aceptación.

Destino/contexto: `información`; tipo: `design`.

- 2026-11-28 · `artifacts/go-app-mobile/components/empresa/GoRoadmapScreen.tsx` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.

### GO Pack Fast (`pack_fast`)

Etiqueta anterior conservada: Idea / En diseño.

Idea y alcance de catálogo; no se acredita ruta funcional ni pruebas de aceptación.

Destino/contexto: `información`; tipo: `design`.

- 2026-11-28 · `lib/api-zod/src/admin-module-catalogue.ts` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.

### GO Taquillas Inteligentes (`taquillas`)

Etiqueta anterior conservada: Idea / En diseño.

Idea de taquillas inteligentes; no se acredita integración con dispositivos ni destino funcional.

Destino/contexto: `información`; tipo: `design`.

- 2026-11-28 · `lib/api-zod/src/admin-module-catalogue.ts` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.

### GO Negocio (`negocio`)

Etiqueta anterior conservada: En desarrollo.

Paneles financieros y comerciales parciales no equivalen a un módulo unificado de contratación y activación. No se habilitan suscripciones.

Destino/contexto: `información`; tipo: `design`.

- 2026-11-28 · `artifacts/go-app-mobile/components/empresa/FacturacionScreen.tsx` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.
- 2026-11-28 · `lib/api-zod/src/admin-module-catalogue.ts` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.

### GO Restauración (`restauracion`)

Etiqueta anterior conservada: En desarrollo.

Existen contratos y pruebas de reservas de restaurantes; no se acredita aquí un acceso dedicado al módulo completo ni su habilitación comercial.

Destino/contexto: `información`; tipo: `backend`.

- 2026-11-28 · `artifacts/api-server/tests/restaurant-bookings.test.mjs` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.
- 2026-11-28 · `artifacts/go-app-mobile/components/empresa/EmpresaConfigScreen.tsx` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.

### GO Control Accesos (`control_accesos`)

Etiqueta anterior conservada: Idea.

Idea y definición en catálogo; no confundir el QR comercial con un sistema operativo de control de entrada/salida.

Destino/contexto: `información`; tipo: `design`.

- 2026-11-28 · `lib/api-zod/src/admin-module-catalogue.ts` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.
- 2026-11-28 · `artifacts/go-app-mobile/components/empresa/CommercialQrAdminPanel.tsx` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.

### GO IA (`ia`)

Etiqueta anterior conservada: En diseño.

Conversación central existente para ADMIN con presupuesto y privacidad. Reservas por IA permanecen deshabilitadas; no se realizan inferencias al abrir el panel de progreso.

Destino/contexto: `central-ai`; tipo: `production`.

- 2026-11-28 · `artifacts/go-app-mobile/components/booking-assistant/CentralAssistant.tsx` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.
- 2026-11-28 · `artifacts/api-server/src/routes/central-assistant.ts` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.
- 2026-11-28 · `docs/central-ai-v1-resume-20261127.md` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.

### GO Alarmas Inteligentes (`alarmas`)

Etiqueta anterior conservada: En diseño / Requiere tablas 11–99.

La definición declara dependencia de tablas 11–99. No se inventan reglas ni se equiparan recordatorios existentes al módulo inteligente completo.

Destino/contexto: `información`; tipo: `design`.

- 2026-11-28 · `lib/api-zod/src/admin-module-catalogue.ts` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.
- 2026-11-28 · `artifacts/go-app-mobile/components/empresa/GoRoadmapScreen.tsx` — Fuente localizada e inspeccionada; no acredita un porcentaje ni aceptación integral.

## Coordinación y fuentes complementarias

GO Espacios no figura como módulo de este MAIN. Se preservan Landing y la navegación existente con cambios acotados; no se inventa una ruta ni se reconstruye el trabajo de PC1. Su incorporación requiere integrar el código real de su responsable.

Consulta Trello autorizada, solo lectura (28/11/2026): [tarjeta actual](https://trello.com/c/MJ9Ns0Jz), [órbita ADMIN](https://trello.com/c/mmYK64xF), [GO Espacios V2](https://trello.com/c/iPTPw11L), [reconstrucción V2](https://trello.com/c/Dz4V5LpM). El estado de una tarjeta no acredita aceptación funcional. No se modificó Trello.
