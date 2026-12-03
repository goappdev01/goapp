# GO Imprimir — resultado sobre papel (20/10/2026)

Continuación con intervalos y porcentaje dentro de Opciones: [páginas, escala y vista integrada](GO_IMPRIMIR_PAGINAS_ESCALA.md).

## Trabajo recuperado y alcance

Se continúa el recorrido inmediato ya existente. Estaban escritos los contratos de composición, migración, trabajador, interfaz opcional y entrega del PDF preparado. Se han terminado las comprobaciones de concurrencia, cambios de perfil, aislamiento, precio, adaptador Windows e integración de la demo. No se reconstruyen las órbitas ni se regeneran instaladores.

Al terminar la configuración individual se abre Visualizar (identificador interno `review`, antes Revisar). Pregunta «¿Quieres ver cómo quedarán tus documentos antes de imprimirlos?», con Sí/No. Sí abre la composición y sus ajustes; No continúa por el resumen existente. Ambos caminos usan el mismo borrador, precio del servidor y único GO final. La decisión de omitir la vista no evita análisis, preparación segura ni compatibilidad.

No es obligatorio visitar todas las páginas. Se conserva la aceptación de configuración y el GO registra las condiciones finales. Se guardan únicamente las páginas realmente servidas y cargadas que la sesión aporta; no se fabrica una aceptación visual de todas ellas. Las aceptaciones y pedidos históricos conservan su política anterior. El circuito independiente de recogida/presupuestos especiales mantiene sus reglas previas; no se le atribuye esta nueva composición como si ya estuviera integrada.

## Qué se compone

El servidor utiliza metadatos de páginas ya verificadas y las dimensiones del formato configurado, junto con el área imprimible comunicada por el agente y controlador. Las prioridades y límites se resuelven para el pedido completo, igual que al distribuir sus documentos a impresoras.

Coordenadas en milímetros sobre el papel orientado. El rectángulo útil es la intersección del área del controlador y los márgenes de usuario, medidos desde el borde del papel. Para una página original de tamaño W×H:

- Ajustar: escala = mínimo(ancho útil/W, alto útil/H), conservando proporción.
- Tamaño real: escala = 1; solo se ofrece con tamaño físico del original verificado.
- Porcentaje: escala = porcentaje/100, entre 10 y 400.
- Centrado o anclaje al margen, más desplazamientos horizontal/vertical.
- La composición se recorta al área útil. El original no se altera.

Un original cuya geometría excede el área genera «posible recorte»: es una advertencia conservadora sobre la página, no una afirmación de haber detectado cada marca de tinta. También se avisan diferencias de papel, escalas importantes y áreas no verificadas. Un perfil sin área verificada no permite confirmar el pedido.

La doble cara mantiene páginas, caras, hojas y borde de volteo separados: página impar en anverso, par en reverso y `ceil(páginas/2)` hojas por copia. No se añade una cara impresa ficticia a un documento impar. Los PNG muestran la cara preparada, con su hoja/anverso/reverso; no simulan el manejo físico de la hoja.

El compositor real de píxeles produce un PDF canónico de imágenes y sus PNG. Blanco y negro está en esos píxeles. La pantalla permite anterior/siguiente, página concreta, cambio de documento, pantalla completa, zoom y desplazamiento. Ajustar papel, orientación, escala, márgenes o posición oculta el resultado anterior hasta obtener el nuevo. Cambiar una modalidad solicita el precio de nuevo; no se sobrescribe un importe aceptado con tarifas posteriores.

## Seguridad y persistencia

Flujo: original en cuarentena → análisis real → normalización aislada → fuente normalizada validada → nuevo análisis y composición aislada sobre papel → análisis de todos los derivados → publicación privada. Las verificaciones incluyen gramática canónica, tamaños físicos, hashes, versión de configuración, perfil vigente, leases, caducidad y autorización. Un renderizado tardío no puede publicar una configuración obsoleta. Los derivados sustituidos entran en la limpieza existente, respetando leases activos.

Migración aditiva `20261020143705_go_print_paper_results.sql`:

- Política y decisión opcional en `go_print_private.order_reviews`.
- `go_print_private.paper_results`: planes y artefactos privados con estados/leases/retención.
- `go_print_private.result_confirmations`: condiciones inmutables, documento/configuración, hashes, artefacto, decisión, páginas mostradas, actor y fecha.

Las tablas nuevas tienen FORCE RLS y no admiten acceso directo de roles públicos. Solo se actualiza la política de borradores aún no confirmados. No se modifican pedidos históricos aceptados. La migración se prueba en PostgreSQL temporal y se aplica únicamente al clúster local verificado de la demo, nunca a producción.

API aditiva bajo los permisos existentes de pedido:

- `POST /businesses/:businessId/orders/:orderId/results/prepare`.
- `POST …/results/decision`.
- `GET …/documents/:documentId/results/:resultId/security`.
- `GET …/documents/:documentId/results/:resultId/preview/:page`.

El GO final exige la huella vigente de composición, precio recalculado y, si procede, aceptación expresa del posible recorte. La operación se bloquea y deduplica con las reglas existentes. La consulta profesional distingue configuración, decisión de previsualizar y páginas efectivamente mostradas, sin exponer tokens ni rutas de almacenamiento.

## Coherencia con Windows y dependencias reales

La entrega selecciona el PDF preparado exacto, su SHA-256 y plan: papel en mm, área aprobada, escala de salida 100 % y una página por cara. Los ajustes del cliente ya están incorporados en ese PDF. El adaptador exige un renderizador PDF→XPS que declare y devuelva la misma geometría; verifica PrintTicket, papel, orientación, color, dúplex, bandeja, copias y que el área actual cubra la aprobada. Los cambios incompatibles se bloquean; no se ajusta silenciosamente a otro papel/cola. Recibir un ID de cola sigue significando enviado a cola, no impresión física completada.

**Pendiente y bloqueante para documentos de clientes:** cualificar ClamAV y sus firmas, reconstruir/cualificar la imagen Linux de conversión rootless con `paper.py` y `raster_pdf.py`, conectar trabajador/almacenamiento privado y cualificar el renderizador exacto PDF→XPS. No se ejecuta el conversor de producción sin aislamiento en este Windows. La demo no incorpora escáner ni controlador simulados para desbloquear archivos.

**Pendiente físico:** comprobar márgenes reales por controlador/material/bandeja, color, escala, dúplex y salida de impresora; Safari real, áreas seguras y teclado. El código genérico del agente compila, pero su instalador EXE no se ha reconstruido, reemplazado ni instalado durante este trabajo. El DEMO cerrado anterior de QR/página de prueba conserva su circuito.

## Validación

Regresión consolidada: 123 pruebas API/contratos/adaptador, 194 web, 154 PostgreSQL y 4 de píxeles Python: **475 pruebas distintas**. No se suman las repeticiones ni el contenedor de la sesión manual de navegador. En la ejecución SQL paralela dos suites agotaron el tiempo de `initdb`; ambas se ejecutaron después por separado. Las incidencias de preparación de los nuevos datos de prueba se corrigieron sin relajar validaciones.

Se prueban A4 vertical/horizontal, A3, medio folio con dimensiones explícitas y formatos fotográficos 100×150, 150×200 y 200×300 mm, geometría, páginas impares, 1/17/100 copias, recortes, márgenes, precio al cambiar papel, confirmación con/sin vista, inmutabilidad, RLS, accesos ajenos, revocación, malware, cancelación, cambios de perfil y carreras con renderizados tardíos. Los formatos no se publican ni activan en el catálogo de Gregorio por aparecer en una prueba.

La sesión de navegador usa una base efímera separada y PDF de una y tres páginas generados para pruebas. Se ejecuta el compositor real de píxeles y el escritor PDF; **escáner y perfiles de impresora son dobles explícitos de prueba**, no una cualificación de seguridad. Se verifican opciones 1/2 copias, vertical/horizontal, A4/A3, escala 75 %, margen de 20 mm, navegación/página concreta, zoom, recorte y corrección, omitir/volver a la vista y GO desde la composición. No hay errores de consola. Viewports 360×640, 390×664, 430×740, 768×1024 y 1280×800, sin desbordamiento horizontal; no equivale a Safari físico ni a una impresión real.

Para repetir ese ensayo local aislado: compilar la web y ejecutar `GO_PRINT_RESULTS_UI_FIXTURE=1 node --test artifacts/api-server/supabase/tests/go-print-results.test.mjs` con la sintaxis de variables del shell correspondiente. `.cache/go-print-results-browser.json` indica la dirección y los dos PDF sintéticos permitidos; la sesión dura como máximo 20 minutos. No es la demo de Gregorio ni usa sus archivos.

## Archivos de la intervención

- `lib/api-zod/src/go-print/`: `print-layout.ts` (nuevo), `index.ts`, `operations.ts`, `security.ts`, `devices.ts`, `review.ts`.
- `artifacts/api-server/src/go-print/`: `print-result-store.ts`, `print-result-worker.ts`, `print-result-router.ts` (nuevos); `operations-store.ts`, `review-store.ts`, `router.ts`, `index.ts`, `document-converter.ts`, `document-worker-cli.ts`.
- Migración indicada y `artifacts/api-server/supabase/tests/go-print-results.test.mjs` (nuevo).
- `artifacts/api-server/tests/`: `go-print-layout.test.mjs` y `helpers/go-print-paper-fixture.{mjs,py}` (nuevos), `go-print-dispatch.test.mjs`.
- `artifacts/go-print-documents/`: `converter/paper.py`, `converter/raster_pdf.py`, `tests/paper_test.py` (nuevos); `converter/normalize.py`, `converter/Dockerfile`.
- `artifacts/go-print-agent/src/`: `windows.ts`, `windows-bridge.ps1`. Solo fuente/adaptador genérico; instalador sin cambios.
- `artifacts/go-print-web/src/`: `print-result.tsx`, `print-result-labels.ts` (nuevos); `review-flow.tsx`, `document-preview.tsx`, `client-actions.tsx`, `client-pricing.tsx`, `immediate.tsx`, `public.tsx`, `styles.css`.
- `artifacts/go-print-web/tests/print-result.test.mjs` (nuevo), `tools/pilot-demo.mjs`, este documento y referencia en `GO_IMPRIMIR_ACEPTACIONES.md`.

## Demo conservada

- Ordenador: `http://127.0.0.1:5190/imprimir/demo-gregorio`.
- iPhone con Tailscale: `http://100.105.48.111:5185/imprimir/demo-gregorio`.
- Profesional: añadir `/panel`.

En el iPhone se puede comprobar el recorrido y la invitación, omitir o solicitar la vista y los bloqueos. Un archivo nuevo no obtiene una vista real ni un precio cerrado hasta cualificar las dependencias anteriores. No introducir documentos personales para probarlo.

Se actualiza únicamente el servidor piloto 5190, activo como PID 37200 al finalizar. Se conservan servidor original 5185 (PID 7404), puente privado (PID 9364), Metro 8086, instalador y datos. Al reanudar había **19 pedidos, 26 filas de documentos y cinco objetos** (un pedido más que en el informe anterior); la comparación posterior de hashes de pedidos, documentos, tarifas, opciones, capacidad, gavetas, catálogo y objetos resulta idéntica. Se toma una nueva huella sin sustituir la anterior ni revertir cambios válidos del usuario. Las rutas cliente/profesional devuelven HTTP 200, también por la IP Tailscale desde Windows. Sin commit, merge, push, despliegue ni impresión física.
