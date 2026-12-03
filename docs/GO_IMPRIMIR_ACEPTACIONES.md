# GO Imprimir — recorrido guiado y aceptaciones (20/10/2026)

> Evolución posterior del mismo día: [resultado preparado sobre papel](GO_IMPRIMIR_PREVISUALIZACION_PAPEL.md). Los nuevos borradores inmediatos permiten previsualización opcional y revisar solo algunas páginas; el GO final registra las condiciones confirmadas y las páginas efectivamente mostradas. No se exige ni se fabrica la aceptación visual de páginas no vistas. La política histórica descrita abajo se conserva para pedidos anteriores. La cuarentena, el precio del servidor y la compatibilidad siguen siendo obligatorios.

## Alcance operativo

El pedido inmediato reutiliza su borrador, subidas, selección individual, cálculo y confirmación existentes. GO abre el selector nativo; al seleccionar archivos comienza Opciones. Cada documento muestra sus opciones publicadas, copias y «✓ Aceptar». Tras configurar todos se abre Visualizar; aceptar sus visualizaciones conduce al resumen y precio, con el único GO de confirmación. Las órbitas siguen siendo accesos voluntarios. El identificador interno `review` se conserva por compatibilidad; el nombre visible pasa a Visualizar / Preview.

Los valores predeterminados se eligen entre modalidades publicadas y con tarifa, prefiriendo A4, blanco y negro y una cara cuando existan. No se inventan modalidades, papeles ni precios. Los botones seleccionados mantienen su estilo también durante hover/foco táctil; el foco de teclado conserva su indicador.

Al añadir o retirar archivos se modifica el mismo borrador. Se conservan los identificadores y subidas de los restantes. Cambiar opciones, copias o materiales invalida únicamente las aceptaciones del documento afectado y la del conjunto. Volver de A a B y de nuevo a A tampoco recupera una aceptación antigua.

El circuito anterior de pedidos para recoger y presupuestos especiales se conserva. Su petición y su confirmación económica siguen teniendo sus propias reglas; no se atribuyen retrospectivamente las nuevas aceptaciones a pedidos antiguos ni a ese circuito. No se implementan entregas nuevas.

## Tres estados distintos

1. **Configuración aceptada:** evento del servidor vinculado al documento, SHA-256 original, revisión, configuración concreta, actor autorizado y fecha.
2. **Visualización aceptada:** requiere configuración aceptada y vista previa normalizada vigente. Cada PNG realmente servido genera una constancia privada de corta duración, ligada a página, archivo, artefacto, configuración y actor. La interfaz registra la página al cargar la imagen; el servidor exige constancias de todas las páginas. Su emisión vuelve a comprobar el hash del PNG servido. Una constancia caducada, de otro documento o de otra configuración no sirve. Esto acredita el recorrido y sus versiones, no demuestra que una persona haya leído o comprendido el contenido.
3. **Pedido confirmado:** solo el GO final reutiliza `submitImmediate`, que comprueba las visualizaciones y recalcula el precio en la misma operación protegida contra duplicados. Aceptar una visualización o el conjunto no envía ni paga nada. Los cambios posteriores de tarifas conservan el precio ya contratado; un precio distinto durante la preparación requiere otra confirmación explícita.

Las aceptaciones individuales son inmutables. El profesional autorizado puede consultarlas en **Pedido → Documentos**, con configuración, cantidades, fechas e historial mínimo. El historial conserva evidencia de lo aceptado aunque los archivos caduquen; no ofrece archivos que ya no estén disponibles. Los pedidos anteriores sin estos eventos se identifican como anteriores, sin fabricar aceptaciones.

## Vista previa y bloqueo real

La web solo consume PNG normalizados del circuito documental seguro existente, con autorización, integridad y `no-store`. No genera URLs de originales, ni interpreta PDF/JPEG/PNG subidos antes del análisis. Permite pantalla completa, ampliación, desplazamiento y páginas. Blanco y negro se representa como aproximación de pantalla; no se simulan el controlador, el perfil de color ni los márgenes físicos. La interfaz informa de esos límites.

**La demo actual no tiene cualificados ClamAV, el contenedor aislado rootless ni el conversor final.** Los nuevos documentos se conservan bloqueados; no pueden obtener aceptación visual ni confirmar el nuevo recorrido de precio cerrado. No se instala un analizador simulado en la demo. Para completar esa parte con documentos reales falta cualificar y conectar el trabajador de análisis/renderizado ya preparado, sus versiones y el almacenamiento privado autorizado. No se habilita impresión física de documentos de clientes.

Las pruebas usan PDF y píxeles sintéticos con dobles explícitos de escáner/conversor dentro de PostgreSQL temporal. La prueba opcional de navegador del archivo de pruebas no se conecta a la demo, al agente Windows ni a impresoras. Superar esas pruebas no cualifica infraestructura documental ni impresión física. La comprobación real de Safari en iPhone sigue correspondiendo a una revisión física.

## Persistencia y API

Migración aditiva `20261020122243_go_print_document_review.sql`:

- `go_print_private.order_reviews`: aceptación del conjunto.
- `document_review_versions`: revisión individual.
- `document_acceptances`: eventos mínimos inmutables y configuración acordada.
- `review_page_receipts`: constancias efímeras; solo se almacena su hash.

Todas con FORCE RLS y ámbito de empresa en el backend; sin acceso directo de roles públicos. La migración documental previa es necesaria. Se aplican en pruebas temporales y en el clúster local verificado de la demo; **ninguna migración productiva ejecutada**. Los documentos originales y sus derivados mantienen las políticas de caducidad y limpieza existentes, independientes de estos metadatos. La retención productiva de metadatos debe ajustarse a la política autorizada del establecimiento.

Endpoints aditivos, bajo los permisos existentes de pedido:

- `GET /businesses/:businessId/orders/:orderId/review` (`?history=1` para historial autorizado).
- `POST …/documents/:documentId/configuration/accept`.
- `POST …/documents/:documentId/visual/accept`.
- `POST …/review/accept`.
- `POST /businesses/:businessId/immediate/:orderId/documents` para edición del mismo borrador.

No se cambian importes, roles, tarifas, QR, impresoras ni contratos anteriores. El estado de revisión se añade a la respuesta inmediata. El control de autoría se realiza en servidor; leer como profesional no permite aceptar por el cliente.

## Archivos de esta intervención

- Contratos: `lib/api-zod/src/go-print/review.ts`, `index.ts`.
- API, en `artifacts/api-server/src/go-print/`: `review-store.ts`, `review-router.ts`, `store.ts`, `operations-store.ts`, `document-security-store.ts`, `router.ts`, `index.ts`.
- Migración: `artifacts/api-server/supabase/migrations/20261020122243_go_print_document_review.sql`.
- Web, en `artifacts/go-print-web/src/`: `review-flow.tsx`, `document-preview.tsx`, `public.tsx`, `client-actions.tsx`, `immediate.tsx`, `orbit-model.ts`, `staff.tsx`, `styles.css`.
- Demo: `artifacts/go-print-web/tools/pilot-demo.mjs`.
- Pruebas: `artifacts/api-server/supabase/tests/go-print-review.test.mjs`, `artifacts/go-print-web/tests/review-flow.test.mjs`.
- Este documento. No se modifica el agente Windows ni su instalador.

## Validación y demo

Regresión: **442 pruebas distintas aprobadas** (187 web, 116 API, 139 PostgreSQL, incluido el nuevo caso de identidad y caducidad), TypeScript y ambas compilaciones correctos. Las repeticiones dirigidas de seguridad y aceptaciones no se suman dos veces.

Prueba de navegador aislada: dos PDF sintéticos de dos páginas, selección directa, opciones predeterminadas, 17/1 copias y después 100/1, avance automático, color del último botón pulsado, pantalla completa, zoom, paginación, aceptaciones individuales, conjunto, resumen, GO y seguimiento. Al editar el primer archivo, el segundo conserva su aceptación. Un nuevo pedido comienza con sus opciones iniciales, sin arrastrar las anteriores. Visor comprobado a 375×667, 390×844, 768×1024 y 1280×800, sin desbordamiento horizontal ni controles fuera del viewport. No equivale a Safari físico. La adición y retirada incremental de documentos se comprueba en PostgreSQL/API; una comprobación adicional de navegador de ese caso quedó interrumpida al cambiar a la pantalla profesional y no se presenta como aprobada.

La demo existente conserva los **18 pedidos, 25 filas de documentos y cinco objetos** anteriores, además de tarifas y configuración (comparación de hashes sin cambios). Se actualiza solo el servidor piloto 5190; no se detienen el servidor original 5185, el puente Tailscale ni Metro 8086. Los ensayos completos con aceptaciones se realizan en una base temporal independiente, eliminada al cerrar la prueba.

- Ordenador: `http://127.0.0.1:5190/imprimir/demo-gregorio`.
- iPhone privado: `http://100.105.48.111:5185/imprimir/demo-gregorio`.
- Profesional: añadir `/panel`.

La demo sigue activa. Si fuese necesario recuperar el servidor piloto, conservando antes el servidor original y la base local ya existentes: `node artifacts/go-print-web/tools/pilot-demo.mjs`. No usar el reinicio del servidor original como mecanismo de actualización de la demo conservada.

Sin commit, merge, push, despliegue ni impresión física durante esta intervención.
