# Cierre transversal por degradado · PC1 · 06/12/2026

## Alcance y entorno

Rama codex/pc1-universal-close-20261206, desde origin/desarrollo 8ad5edb3 y conservando los avances de PR #115 y #117 (0c30c614). PR a desarrollo, sin integración automática. No hay cambios de API, SQL, esquema, usuarios, datos, modelos, vídeos, incidencias ni dependencias. Se conserva la configuración pública DEV ya autorizada, por variables de entorno. No se realizan despliegues, operaciones económicas, comunicaciones ni llamadas de IA.

## Diagnóstico reproducible

El componente compartido anterior mantenía un cerrojo de cierre para siempre si la acción solo cerraba el teclado o mantenía abierta la confirmación. Además, la medición del degradado podía preceder a la finalización de la presentación nativa. Dos regresiones ejecutan el código anterior 0c30c614 y reproducen ambos problemas; el nuevo componente permite un contacto posterior y remide en onShow. Esto es evidencia técnica; no sustituye una traza del iPhone.

Existían reconocedores independientes con zonas, distancias y criterios de velocidad incompatibles en QR, hojas inferiores, Perfil, Empresa, herramientas, diagnósticos y otros paneles. Se retiran esos reconocedores de cierre y se utiliza createScreenCloseGesture, que delega en el reconocedor original de Calendario, conservado sin cambios.

## Arquitectura única

- GoScreenModal presenta las ventanas actuales y las capas hijas con GoScreenHost. Incorpora automáticamente GoScreenCloseSurface y el degradado original CalendarCloseGuide.
- OwnerContextModal delega las ventanas ordinarias; exclusivamente Calendario conserva su presentador nativo y su bloque JSX íntegro. Solo se comparte la titularidad de la ventana superior.
- Las páginas completas utilizan GoScreenCloseSurface; las herramientas, GoToolPanel. Una superficie hija desactiva el reconocedor de su ancestro. Las ventanas nativas comparten titularidad de primer plano.
- Cada gesto usa la misma acción contextual que la flecha. Perfil, Empresa, ADMIN, conversación de Mensajes y búsqueda de reservas conservan su retroceso contextual; no se llama a un cierre global de todas las capas.
- Se conserva touchHistory, el control del scroll, los eventos de cancelación, la distancia original y la independencia de velocidad. No se cambian botones X/flechas, tamaños orbitales ni motores de negocio.
- Las escrituras/capturas críticas existentes deshabilitan el gesto; OCR, autenticación, confirmación de reserva y herramientas respetan su actividad. Las confirmaciones y borradores siguen en su flujo existente.

## Referencia de Calendario preservada

scripts/go-calendar-close-reference.json fija SHA-256 normalizados de lib/calendarCloseResponder.ts, lib/screenCloseGesture.ts, components/ui/CalendarCloseGuide.tsx y el bloque completo del Modal de Calendario de app/index.tsx. Las pruebas comparan además con Git 0c30c614. Cualquier alteración dispara el verificador.

El umbral aprobado es el 25 % de la altura de la ventana, mínimo 180 y máximo 260 puntos, sin exigir velocidad. Se reconoce el inicio en toda la extensión medida del degradado. Límite físico: para completar el recorrido desde una posición muy baja debe quedar espacio suficiente hasta el borde; no se ha rebajado el umbral ni inventado desplazamiento fuera de pantalla para afirmar una validación física.

## Inventario individual

Hay 129 puntos de declaración/presentación, no 129 pantallas independientes. Cada fila se ha comprobado estáticamente: presentador común, callback, protección declarada y ausencia de reconocedor alternativo. Los callbacks y condiciones completos están en GO_WINDOW_CLOSE_INVENTORY_20261206.json. Las pruebas dinámicas cubren el motor y familias representativas; la interacción física individual continúa pendiente en todos los puntos.

| ID | Fuente y línea | Contenedor | Resultado técnico | Física |
|---|---|---|---|---|
| W001 | app/index.tsx:15064 | GoScreenCloseSurface | Cableado común verificado | Pendiente |
| W002 | app/index.tsx:16408 | GoScreenCloseSurface | Cableado común verificado | Pendiente |
| W003 | app/index.tsx:19618 | BottomSheet | Cableado común verificado | Pendiente |
| W004 | app/index.tsx:20323 | BottomSheet | Cableado común verificado | Pendiente |
| W005 | app/index.tsx:20383 | BottomSheet | Cableado común verificado | Pendiente |
| W006 | app/index.tsx:20474 | BottomSheet | Cableado común verificado | Pendiente |
| W007 | app/index.tsx:20705 | Modal | Cableado común verificado | Pendiente |
| W008 | app/index.tsx:20768 | BottomSheet | Cableado común verificado | Pendiente |
| W009 | app/index.tsx:20817 | Modal | Cableado común verificado | Pendiente |
| W010 | app/index.tsx:20843 | GoScreenHost | Cableado común verificado | Pendiente |
| W011 | app/index.tsx:21959 | Modal | Cableado común verificado | Pendiente |
| W012 | app/index.tsx:22049 | BottomSheet | Cableado común verificado | Pendiente |
| W013 | app/index.tsx:22053 | BottomSheet | Cableado común verificado | Pendiente |
| W014 | app/index.tsx:22054 | GoScreenHost | Cableado común verificado | Pendiente |
| W015 | app/index.tsx:22059 | BottomSheet | Cableado común verificado | Pendiente |
| W016 | app/index.tsx:22062 | GoScreenHost | Cableado común verificado | Pendiente |
| W017 | app/index.tsx:22109 | BottomSheet | Cableado común verificado | Pendiente |
| W018 | app/index.tsx:22114 | GoScreenHost | Cableado común verificado | Pendiente |
| W019 | app/index.tsx:23067 | BottomSheet | Cableado común verificado | Pendiente |
| W020 | app/index.tsx:23144 | BottomSheet | Cableado común verificado | Pendiente |
| W021 | app/index.tsx:23708 | Modal | Cableado común verificado | Pendiente |
| W022 | app/index.tsx:23866 | Modal | Cableado común verificado | Pendiente |
| W023 | app/index.tsx:23952 | Modal | Cableado común verificado | Pendiente |
| W024 | app/index.tsx:24016 | Modal | Cableado común verificado | Pendiente |
| W025 | app/index.tsx:24191 | Modal | Cableado común verificado | Pendiente |
| W026 | app/index.tsx:24234 | Modal | Cableado común verificado | Pendiente |
| W027 | app/index.tsx:24344 | Modal | Cableado común verificado | Pendiente |
| W028 | app/index.tsx:24393 | Modal | Cableado común verificado | Pendiente |
| W029 | app/index.tsx:25614 | Modal | Cableado común verificado | Pendiente |
| W030 | app/index.tsx:25823 | Modal | Cableado común verificado | Pendiente |
| W031 | components/AgendaOperativa.tsx:3483 | Modal | Cableado común verificado | Pendiente |
| W032 | components/CalendarSearchSheet.tsx:41 | GoScreenModal | Cableado común verificado | Pendiente |
| W033 | components/ErrorFallback.tsx:103 | Modal | Excepción documentada | Pendiente |
| W034 | components/GOChatLegacyScreen.tsx:131 | Modal | Cableado común verificado | Pendiente |
| W035 | components/GoEntryDetails.tsx:335 | Modal | Cableado común verificado | Pendiente |
| W036 | components/GoEntryDetails.tsx:337 | GoScreenCloseSurface | Cableado común verificado | Pendiente |
| W037 | components/HumanityScreen.tsx:89 | Modal | Cableado común verificado | Pendiente |
| W038 | components/LocalTransportPanel.tsx:60 | GoScreenModal | Cableado común verificado | Pendiente |
| W039 | components/MessagesScreen.tsx:629 | Modal | Cableado común verificado | Pendiente |
| W040 | components/MessagesScreen.tsx:630 | GoScreenCloseSurface | Cableado común verificado | Pendiente |
| W041 | components/MessagesScreen.tsx:848 | GoToolPanel | Cableado común verificado | Pendiente |
| W042 | components/OrderTrackingScreen.tsx:206 | Modal | Cableado común verificado | Pendiente |
| W043 | components/ResiduosPanel.tsx:280 | Modal | Cableado común verificado | Pendiente |
| W044 | components/auth/LoginRegisterPanel.tsx:466 | Modal | Cableado común verificado | Pendiente |
| W045 | components/auth/VerificacionEmpresaPanel.tsx:195 | Modal | Cableado común verificado | Pendiente |
| W046 | components/boards/GoBoardsPanel.tsx:193 | Modal | Cableado común verificado | Pendiente |
| W047 | components/booking/BookingDesignPhotos.tsx:15 | Modal | Cableado común verificado | Pendiente |
| W048 | components/booking/BookingSearchOverlay.tsx:1352 | Modal | Cableado común verificado | Pendiente |
| W049 | components/booking/BookingSearchOverlay.tsx:1363 | Modal | Cableado común verificado | Pendiente |
| W050 | components/booking/BookingSearchOverlay.tsx:1369 | Modal | Cableado común verificado | Pendiente |
| W051 | components/booking/CatalogPhotoView.tsx:96 | Modal | Cableado común verificado | Pendiente |
| W052 | components/booking/GoBookingScreen.tsx:1194 | Modal | Cableado común verificado | Pendiente |
| W053 | components/booking/GoProveedorReservaSheet.tsx:1377 | Modal | Cableado común verificado | Pendiente |
| W054 | components/booking/GoReservasConfigScreen.tsx:863 | Modal | Cableado común verificado | Pendiente |
| W055 | components/booking/GoReservasConfigScreen.tsx:882 | Modal | Cableado común verificado | Pendiente |
| W056 | components/booking/PlanoEmpresaScreen.tsx:1479 | Modal | Cableado común verificado | Pendiente |
| W057 | components/booking/PlanoEmpresaScreen.tsx:1532 | Modal | Cableado común verificado | Pendiente |
| W058 | components/booking/RealisticBookingPanel.tsx:161 | GoScreenModal | Cableado común verificado | Pendiente |
| W059 | components/booking/RealisticBookingPanel.tsx:162 | GoScreenModal | Cableado común verificado | Pendiente |
| W060 | components/booking/RealisticBookingPanel.tsx:209 | GoScreenModal | Cableado común verificado | Pendiente |
| W061 | components/booking/RealisticBookingPanel.tsx:210 | GoScreenModal | Cableado común verificado | Pendiente |
| W062 | components/booking/ReservationVerificationPanel.tsx:53 | Presenter | Cableado común verificado | Pendiente |
| W063 | components/booking-assistant/BookingAssistantScreen.tsx:375 | ScreenSurface | Cableado común verificado | Pendiente |
| W064 | components/booking-assistant/BookingAssistantScreen.tsx:392 | GoScreenCloseSurface | Cableado común verificado | Pendiente |
| W065 | components/booking-assistant/BookingAssistantScreen.tsx:753 | GoToolPanel | Cableado común verificado | Pendiente |
| W066 | components/booking-assistant/BookingAssistantScreen.tsx:771 | GoToolPanel | Cableado común verificado | Pendiente |
| W067 | components/catalog/CatalogueGenerationScreen.tsx:38 | GoScreenCloseSurface | Cableado común verificado | Pendiente |
| W068 | components/catalog/CatalogueGenerationScreen.tsx:126 | GoScreenCloseSurface | Cableado común verificado | Pendiente |
| W069 | components/catalog/GoVisualPlayground.tsx:81 | GoScreenCloseSurface | Cableado común verificado | Pendiente |
| W070 | components/debug/OwnerContextIndicator.tsx:53 | NativeModal | Excepción documentada | Pendiente |
| W071 | components/debug/OwnerContextIndicator.tsx:55 | GoScreenModal | Excepción documentada | Pendiente |
| W072 | components/dev/GoBookingDiagPanel.tsx:98 | Modal | Cableado común verificado | Pendiente |
| W073 | components/dev/GoDevPanel.tsx:239 | Modal | Cableado común verificado | Pendiente |
| W074 | components/empresa/ActivacionCobrosScreen.tsx:115 | Modal | Cableado común verificado | Pendiente |
| W075 | components/empresa/CatalogCategoryOrganizer.tsx:195 | GoScreenModal | Cableado común verificado | Pendiente |
| W076 | components/empresa/CatalogPhotoButton.tsx:27 | Modal | Cableado común verificado | Pendiente |
| W077 | components/empresa/CatalogPhotoButton.tsx:94 | Modal | Cableado común verificado | Pendiente |
| W078 | components/empresa/CatalogUniversalEditor.tsx:118 | GoScreenModal | Cableado común verificado | Pendiente |
| W079 | components/empresa/CatalogUniversalEditor.tsx:243 | GoScreenModal | Cableado común verificado | Pendiente |
| W080 | components/empresa/EmpresaConfigScreen.tsx:962 | Modal | Cableado común verificado | Pendiente |
| W081 | components/empresa/EmpresaConfigScreen.tsx:2752 | Modal | Cableado común verificado | Pendiente |
| W082 | components/empresa/EmpresaPanel.tsx:460 | Modal | Cableado común verificado | Pendiente |
| W083 | components/empresa/GoAdminDashboard.tsx:362 | Modal | Cableado común verificado | Pendiente |
| W084 | components/empresa/GoAdminDashboard.tsx:619 | Modal | Cableado común verificado | Pendiente |
| W085 | components/empresa/GoAdminDashboard.tsx:663 | GoScreenHost | Cableado común verificado | Pendiente |
| W086 | components/empresa/GoOcrImportSheet.tsx:501 | Modal | Cableado común verificado | Pendiente |
| W087 | components/empresa/GoRoadmapScreen.tsx:1083 | Modal | Cableado común verificado | Pendiente |
| W088 | components/empresa/GoRoadmapScreen.tsx:1451 | Modal | Cableado común verificado | Pendiente |
| W089 | components/espacios/CommercialDemoPanel.tsx:111 | Modal | Cableado común verificado | Pendiente |
| W090 | components/espacios/GoEspaciosScreen.tsx:752 | Modal | Cableado común verificado | Pendiente |
| W091 | components/espacios/GoEspaciosScreen.tsx:886 | Modal | Cableado común verificado | Pendiente |
| W092 | components/espacios/GoEspaciosScreen.tsx:964 | Modal | Cableado común verificado | Pendiente |
| W093 | components/espacios/GoEspaciosScreen.tsx:1016 | Modal | Cableado común verificado | Pendiente |
| W094 | components/espacios/GuidedRoomCapture.tsx:348 | Modal | Cableado común verificado | Pendiente |
| W095 | components/espacios/SectorTemplatesPanel.tsx:160 | Modal | Cableado común verificado | Pendiente |
| W096 | components/financial/FinancialUI.tsx:57 | Modal | Cableado común verificado | Pendiente |
| W097 | components/financial/FinancialUI.tsx:67 | Modal | Cableado común verificado | Pendiente |
| W098 | components/herramientas/HerramientasPanel.tsx:626 | Modal | Cableado común verificado | Pendiente |
| W099 | components/landing/LandingActionCompletion.tsx:159 | Modal | Cableado común verificado | Pendiente |
| W100 | components/landing/LandingSupport.tsx:223 | Modal | Cableado común verificado | Pendiente |
| W101 | components/landing/LandingSupport.tsx:224 | GoScreenHost | Cableado común verificado | Pendiente |
| W102 | components/landing/SupportAdminPanel.tsx:114 | Modal | Cableado común verificado | Pendiente |
| W103 | components/landing/SupportAdminPanel.tsx:120 | Modal | Cableado común verificado | Pendiente |
| W104 | components/landing/SupportTeamPanel.tsx:267 | Modal | Cableado común verificado | Pendiente |
| W105 | components/marketplace/MarketplaceHistorialScreen.tsx:499 | Modal | Cableado común verificado | Pendiente |
| W106 | components/notes/GoNoteEditor.tsx:369 | GoScreenModal | Cableado común verificado | Pendiente |
| W107 | components/notes/GoNoteEditor.tsx:371 | GoScreenCloseSurface | Cableado común verificado | Pendiente |
| W108 | components/notes/GoNoteEditor.tsx:423 | GoToolPanel | Cableado común verificado | Pendiente |
| W109 | components/notes/GoShoppingNote.tsx:418 | GoScreenModal | Cableado común verificado | Pendiente |
| W110 | components/notes/GoShoppingNote.tsx:421 | GoScreenModal | Cableado común verificado | Pendiente |
| W111 | components/notes/GoShoppingNote.tsx:647 | GoScreenModal | Cableado común verificado | Pendiente |
| W112 | components/notes/GoTaskScheduleStep.tsx:30 | GoScreenCloseSurface | Cableado común verificado | Pendiente |
| W113 | components/perfil/PerfilPanel.tsx:198 | Modal | Cableado común verificado | Pendiente |
| W114 | components/pilots/PilotLabPanel.tsx:30 | Modal | Cableado común verificado | Pendiente |
| W115 | components/quality/GoQualitySheet.tsx:150 | Modal | Cableado común verificado | Pendiente |
| W116 | components/solutions/IncidentSolutionsPanel.tsx:194 | Modal | Cableado común verificado | Pendiente |
| W117 | components/sports/SportsEventsAdminPanel.tsx:130 | Modal | Cableado común verificado | Pendiente |
| W118 | components/sports/SportsEventsDemo.tsx:820 | Modal | Cableado común verificado | Pendiente |
| W119 | components/ui/GoScreenModal.tsx:63 | GoScreenCloseSurface | Excepción documentada | Pendiente |
| W120 | components/ui/GoScreenModal.tsx:272 | NativeModal | Excepción documentada | Pendiente |
| W121 | components/ui/GoTimePicker.tsx:168 | Modal | Cableado común verificado | Pendiente |
| W122 | components/ui/GoToolRail.tsx:55 | GoScreenCloseSurface | Cableado común verificado | Pendiente |
| W123 | components/espacios/sectors/SectorWorkspace.tsx:622 | SpaceAsyncBoundary | Cableado común verificado | Pendiente |
| W124 | components/espacios/sectors/SectorWorkspace.tsx:747 | SpaceAsyncBoundary | Cableado común verificado | Pendiente |
| W125 | components/espacios/sectors/SectorWorkspace.tsx:897 | Modal | Cableado común verificado | Pendiente |
| W126 | components/espacios/sectors/SpaceAsyncBoundary.tsx:18 | GoScreenCloseSurface | Cableado común verificado | Pendiente |
| W127 | components/espacios/sectors/SpaceAsyncBoundary.tsx:20 | GoScreenCloseSurface | Cableado común verificado | Pendiente |
| W128 | components/espacios/sectors/SpaceSectorEntry.tsx:143 | SpaceAsyncBoundary | Cableado común verificado | Pendiente |
| W129 | components/espacios/sectors/SpaceSectorEntry.tsx:217 | SpaceAsyncBoundary | Cableado común verificado | Pendiente |

## Excepciones justificadas

1. Calendario: se conserva su presentador nativo y reconocedor aprobado; no es un segundo motor. Su JSX y núcleo quedan congelados por regresiones.
2. ErrorFallback: recuperación de fallo JavaScript. No depende del presentador que puede haber fallado; mantiene la salida nativa explícita. No añade un degradado meramente decorativo.
3. GoScreenModal: único punto de presentación nativa común.
4. AgendaOperativa.handlePan: expansión/colapso de Agenda interna ya aprobada con Calendario; no cierre de ventana nativa.
5. GoReservasConfigScreen.swipeGestureRef: navegación horizontal entre áreas, conservada por protección del alcance.
6. Landing raíz, navegador y recuperación de rutas no cierran la aplicación. Solo sus capas contextuales tienen salida. Los controles de volumen/tiempo, arrastre de órbitas, fichas, desplazamiento y cambio horizontal de vistas permanecen fuera del motor de cierre.
7. Los diálogos nativos del sistema (permisos, selector de fotos/documentos, confirmaciones del sistema) se rigen por iOS/Android; no se superpone un reconocedor a una ventana ajena a React Native.

## Ventanas concurrentes y coordinación

Se consultaron PR #115, #116, #117 y #118 y origin/desarrollo sin modificar ramas ajenas. #115 y #117 quedan preservadas en esta rama apilada; no se integran automáticamente. #116 (PC3, calculadora) modifica app/index.tsx: el integrador deberá conservar su entrada y el contenedor común; la calculadora existente ya hereda su BottomSheet. #118 (PC2, carta/presupuesto de restaurantes) sigue independiente. No se incorporan sus commits sin coordinar la integración. Las reglas AGENTS.md y el control CI son comunes para los tres ordenadores.

## Pruebas y procedimiento físico

Las pruebas ejecutan el PanResponder real instalado, eventos con touchHistory no enumerable, montaje/desmontaje React, teclado, borradores, cierre nativo, capas superpuestas y mediciones. Incluyen 320/375/390/430 puntos y tablet, lateralidades, distancias justo inferiores/iguales al umbral, movimientos lentos/rápidos, abortos, multitáctil, releases antiguos y duplicados. Los adaptadores nativos aportan coordenadas y confirmaciones de presentación; no son una prueba física del dispositivo.

El primer pase conjunto encontró pruebas acopladas al reconocedor global retirado y adaptadores incompletos de cabecera/permisos. Se actualizaron para ejercitar el motor común y los puertos nativos actuales, conservando las aserciones de aislamiento y datos. No se omitieron pruebas ni se relajó el umbral del cierre.

Para comprobar en PC1 8089:

1. Abrir Calendario; desde el degradado hacer un movimiento corto (no cierra) y otro deliberado y largo hacia abajo (mismo comportamiento aprobado).
2. Abrir una ficha de Calendario. Un gesto cierra solo la ficha; Calendario debe seguir abierto. Otro contacto nuevo puede cerrarlo.
3. Abrir NOTA, escribir un borrador y desplegar una herramienta. El gesto retrocede un nivel; respetar la confirmación existente antes de salir sin guardar. Repetir después de mostrar/ocultar teclado.
4. Abrir GO IA y sus herramientas/configuración. Probar cierre de cada nivel sin ejecutar consultas de pago.
5. Abrir Mensajes y una conversación existente. El gesto devuelve a conversaciones o a la ficha de origen según el acceso, sin enviar el borrador.
6. Abrir Empresa, ADMIN, reservas sin confirmar, ayuda y módulos. Verificar retroceso contextual y que la ventana previa conserva su estado.
7. Repetir en modo zurdo. Iniciar en distintos puntos del degradado donde quede espacio para el recorrido. Comparar scroll central y horizontal, flechas y X.

No se declara aprobada la experiencia física hasta la comprobación del propietario. No se inicia otra tarjeta.

## Prevención permanente

AGENTS.md exige GoScreenModal/GoScreenCloseSurface/GoToolPanel. scripts/check-go-window-close.mjs inventaría ventanas y rechaza Modal nativo nuevo, degradados sueltos, callbacks ausentes, herramientas sin guardia y reconocedores alternativos conocidos. El workflow de conformidad ejecuta el control, con parser TypeScript aislado. Las pruebas de política inyectan ventanas incompatibles y una ventana futura correcta para verificar la regla. El análisis estático no demuestra por sí solo todos los efectos de un callback arbitrario: se exige también regresión funcional y revisión física.

## Resultado automatizado final

Suite integrada 268/268 correcta; tras la protección adicional, 64/64 pruebas de cierre correctas, incluida la nueva regresión, 12/12 reglas de arquitectura y 17/17 salvaguardas. TypeScript móvil y bibliotecas correcto. Verificador: 129 puntos, cero infracciones. Bundle y SHA servido se registran después de publicar el commit y preparar 8089. Comprobación física pendiente.

Protección adicional reproducida: una superficie hija temporalmente deshabilitada sigue reservando la titularidad frente al presentador automático. Antes del ajuste, una prueba de guardado crítico permitía cerrar desde el padre (1 cierre indebido); tras el ajuste no puede hacerlo. No se alteran los estados de negocio ni la acción de la flecha.
