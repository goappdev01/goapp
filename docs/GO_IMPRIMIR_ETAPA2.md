# GO Imprimir — etapa 2: API y recepción de archivos

Implementación local en `codex/go-imprimir-agent5`, sobre los archivos de la primera etapa. No se han aplicado migraciones, creado buckets ni configurado credenciales en producción. No hay commit, push, merge o despliegue.

## Estado real

La API implementa registro de pedidos, consulta privada, cola de imprenta, presupuestos, aprobación por el cliente, transiciones, búsqueda de recogida, recepción de documentos, descarga condicionada y retirada de archivos. Reutiliza los contratos y las reglas de la primera etapa y guarda las operaciones en transacciones PostgreSQL.

**La validación completa todavía no está disponible.** El entorno tiene `pdfinfo`, pero no un antivirus ni un analizador completo, aislado y verificado. El runtime de producción utiliza exclusivamente `unavailablePrintAnalyzer`; no existe variable para saltarse la cuarentena o declarar válidos los archivos. Los documentos que superan el filtro estructural se almacenan en privado como `quarantined` y responden HTTP 202 con `RELIABLE_ANALYZER_NOT_CONFIGURED`. No pueden descargarse, aceptarse ni entrar en producción.

Las pruebas del recorrido completo utilizan un analizador ficticio identificado como `TEST_DOUBLE_ONLY`, inyectado únicamente en el ejecutor de pruebas. Ese resultado no certifica análisis real, antivirus, integración Supabase ni impresión física. Para usar documentos reales en el piloto hace falta integrar y verificar el analizador aislado; no se contempla una aprobación manual que omita este requisito.

## Endpoints

Prefijo: `/api/go-print`. No se modifica la autenticación global de GO.

| Método y ruta | Acceso y función |
|---|---|
| GET `/capabilities` | Estado de configuración por variables, límites y analizador disponible; no certifica conexión a BD/Storage. |
| GET `/shops/:slug` | Catálogo habilitado de una empresa verificada, opciones y límites. |
| POST `/businesses/:businessId/orders` | Registro de pedido y reserva de sus metadatos de archivos; invitado o cliente GO autenticado. |
| GET `/businesses/:businessId/orders/:orderId` | Seguimiento y metadatos de documentos del pedido autorizado. |
| GET `/businesses/:businessId/queue` | Cola privada del propietario verificado de esa imprenta. |
| GET `/businesses/:businessId/configuration` | Cupos y gavetas de la imprenta autorizada. |
| POST `/businesses/:businessId/orders/:orderId/quote` | Oferta de precio/plazo; solo propietario verificado. |
| POST `/businesses/:businessId/orders/:orderId/approve` | Aprobación del presupuesto por su cliente, con versión esperada. |
| POST `/businesses/:businessId/orders/:orderId/transitions` | Cambio de estado autorizado, con versión esperada. |
| POST `/businesses/:businessId/pickup/lookup` | Código en el cuerpo JSON; devuelve pedido, estado y número de gaveta al personal autorizado. |
| PUT `/businesses/:businessId/orders/:orderId/documents/:documentId` | Un archivo binario por petición; autorización de control del pedido antes de leer el cuerpo. |
| GET `/businesses/:businessId/orders/:orderId/documents/:documentId/download` | Solo documentos realmente validados y vigentes; respuesta como adjunto, sin caché ni URL pública. |
| DELETE `/businesses/:businessId/orders/:orderId/documents/:documentId` | Retira inmediatamente el acceso y encola borrado físico; no permite retirar archivos durante producción. |

Los cuerpos JSON de creación, presupuesto, aprobación y transición siguen los contratos de `@workspace/api-zod/go-print`, incluidos `business_id` y `order_id` cuando corresponda. Los IDs del cuerpo deben coincidir con los de la ruta. La creación no acepta identidad del cliente, precio ni estado impuestos por el navegador.

La subida usa el `documentId` asignado al registrar los metadatos y un `Content-Type` PDF/JPEG/PNG; no utiliza multipart ni base64. El número real de bytes debe coincidir con `size_bytes`. La interfaz puede usar `fetch(..., { method: 'PUT', body: file })` y conservar la respuesta individual de cada documento.

## Credenciales y privacidad

La creación devuelve una sola vez un UUID de pedido, un `tracking_token`, un `upload_token` y un código de recogida independiente. Los tokens tienen 256 bits de aleatoriedad; el código contiene 16 caracteres hexadecimales aleatorios. La base conserva solo hashes SHA-256 de esas credenciales, en el esquema privado.

- `X-GO-Print-Token`: seguimiento de ese pedido. No permite subir, aprobar, administrar ni buscar recogidas.
- `X-GO-Print-Upload-Token`: control de ese pedido, subida, aprobación y retirada de documentos.
- `Authorization: Bearer <sesión GO>`: identidad real comprobada mediante Supabase Auth; el propietario y su verificación se consultan otra vez en BD para cada operación de personal.

Los invitados reciben un principal aleatorio limitado al pedido: no se crean cuentas en Auth, perfiles ni permisos administrativos. Las cuentas GO existentes conservan su clave foránea a `auth.users`. Las políticas RLS impiden que una cuenta autenticada use un UUID coincidente para acceder a un principal invitado.

Los tokens y códigos no se pasan en rutas ni query strings. La web debe conservarlos fuera de URLs registrables y de almacenamiento compartido; si genera un enlace privado, utilizar fragmento y retirarlo tras leerlo. En modo mostrador debe limpiar por completo esos datos entre clientes. Las respuestas privadas usan `Cache-Control: no-store`.

La consulta pública devuelve una proyección sin `customer_id`, gaveta ni rutas de Storage. Los registros de operaciones incluyen únicamente identificadores, tipo de actor, operación, resultado y fecha: no guardan tokens, códigos, nombres, IP ni contenido documental. El código de recogida se consulta exclusivamente con sesión de personal verificado y se vincula a la imprenta solicitada.

## Recepción y cuarentena

Se mantienen cinco archivos, 20 MiB por archivo y 50 MiB por pedido como límites provisionales. La creación aplica los límites por imprenta y registra todos los archivos esperados en una transacción. Las subidas comprueban el tamaño declarado y el realmente recibido; no permiten añadir documentos ajenos o adicionales.

El filtro de contenido inspecciona bytes: estructura y CRC de PNG, marcadores/dimensiones de JPEG y cabecera/estructura mínima de PDF. Rechaza inconsistencias, datos adicionales, imágenes desmesuradas, animaciones no admitidas y nombres PDF de acciones, JavaScript, adjuntos, formularios activos o cifrado, incluidas ciertas codificaciones escapadas. **No es un decodificador completo ni prueba ausencia de malware.** El contenido comprimido, las estructuras complejas y otros riesgos requieren el analizador pendiente.

Cada documento tiene una reserva temporal de subida, adquirida bajo bloqueo del pedido. Una petición competidora recibe conflicto. Cada intento usa una clave de objeto distinta; un intento tardío no puede sobrescribir otro. Los errores ambiguos de Storage dejan el objeto registrado para limpieza. El analizador debe vincular su respuesta al digest de los bytes recibidos; un digest distinto o un fallo mantiene la cuarentena.

La descarga comprueba nuevamente autorización, estado, vigencia y digest del objeto antes de responder. Nunca devuelve enlaces públicos, abre un visor, ejecuta un documento o envía trabajos a impresoras.

## Persistencia, concurrencia y abuso

La migración `20261015065239_go_print_stage2.sql` es adicional a la primera. Prepara un rol SQL sin login ni bypass de RLS, registros de recepción, objetos y operaciones, y soporte para principales invitados. No toca Landing, Calendario, Comunicación, roles globales de GO ni sus endpoints de autenticación.

Cada transacción usa la misma conexión, `SET LOCAL ROLE go_print_backend`, un `business_id` y la identidad autenticada. Las políticas del rol restringen filas al negocio seleccionado incluso si falta un filtro WHERE. No se reutiliza ni se cambia `DATABASE_URL`. La conexión específica debe pertenecer a una identidad de servidor con permiso de asumir exclusivamente el rol necesario; no debe utilizarse una credencial administrativa general para la puesta en marcha.

Las operaciones bloquean el pedido y verifican `expected_version`. Cupos y gavetas se bloquean antes de aplicar las reglas. Los contadores de capacidad los actualizan los triggers de la primera etapa; la API no los incrementa por separado. Los conflictos se revierten por completo.

La aceptación también exige que los archivos sigan vigentes hasta el final de la ventana de producción. Una retención más corta no puede convertir un plazo aceptado en un trabajo sin archivos disponibles.

Límites adicionales conservadores: dos subidas simultáneas por proceso, tres intentos por documento, diez creaciones por dirección de conexión y diez minutos, 300 operaciones por dirección y diez minutos y 200 pedidos por imprenta en 24 horas. El último límite está serializado en BD entre procesos. No se confía en `X-Forwarded-For` arbitrario; antes de publicar hay que verificar la topología del proxy y ajustar el límite por dirección para que varios clientes legítimos no queden agrupados. El registro local de direcciones utiliza hashes en memoria y tiene tamaño acotado.

La lectura de un archivo se corta a los treinta segundos; Storage tiene veinte segundos por solicitud y el adaptador del analizador tiene diez segundos. Los resultados desconocidos o fallidos no liberan el documento.

## Eliminación y operaciones

`runPrintCleanup(store, storage, businessId, limit)` permite ejecutar lotes acotados de limpieza desde un trabajador de servidor. No hay un endpoint público de limpieza ni una programación activada. Selecciona objetos caducados, borrados solicitados e intentos huérfanos; usa reservas y `SKIP LOCKED` para coordinar trabajadores. No borra objetos de una subida aún vigente.

Solicitar un borrado retira el estado accesible antes de tocar Storage. El trabajador elimina el objeto, registra el resultado y reintenta errores con espera. Un objeto inexistente se considera eliminado. Los intentos en curso, las claves antiguas y los objetos no confirmados permanecen registrados hasta limpiarse. La activación de un trabajador periódico y sus alertas operativas queda para la puesta en marcha autorizada.

## Configuración pendiente de autorización

La API arranca con el módulo inactivo si faltan:

```text
GO_PRINT_ENABLED=1
GO_PRINT_DATABASE_URL=<conexión de servidor limitada y autorizada>
SUPABASE_URL=<URL HTTPS del proyecto autorizado>
GO_PRINT_STORAGE_SERVICE_KEY=<credencial exclusivamente de servidor>
```

No se han solicitado, escrito ni configurado esas credenciales. La clave de Storage no se incorpora a bundles web, contratos, respuestas ni registros. El bucket privado fijo es `go-print-documents`; el código no crea buckets automáticamente.

Para comprobar sesiones de personal se reutiliza también la configuración pública de Auth ya existente (`SUPABASE_PUBLISHABLE_KEY` o `SUPABASE_ANON_KEY`); no se cambia su flujo ni se sustituye por la clave de Storage.

Falta aplicar las migraciones en el entorno autorizado, conceder a la identidad de conexión el rol específico, preparar/configurar el almacenamiento y conectar un analizador real. El catálogo real ya recopilado deberá cargarse por el procedimiento autorizado; las pruebas no lo sustituyen ni insertan hechos sobre Gregorio.

## Archivos de esta etapa

Creados:

- `lib/db/src/go-print.ts`.
- `artifacts/api-server/src/go-print/files.ts`, `store.ts`, `router.ts`, `index.ts`.
- `artifacts/api-server/supabase/migrations/20261015065239_go_print_stage2.sql`.
- `artifacts/api-server/tests/go-print-files.test.mjs`.
- `artifacts/api-server/tests/helpers/go-print-files.mjs`, `go-print-native.mjs`.
- `artifacts/api-server/supabase/tests/go-print-stage2.test.mjs`.
- Este documento.

Modificados: `lib/db/package.json` (exportación adicional aislada), `artifacts/api-server/src/routes/index.ts` (montaje de `/go-print`), `lib/api-zod/src/go-print/rules.ts` y su prueba `go-print.test.mjs` (vigencia hasta terminar producción), y `lib/api-zod/src/go-print/index.ts` (exportación de `ZodError` para no introducir una dependencia directa no declarada en el backend). El resto de la primera etapa y su cambio previo de `api-zod/package.json` se conservan.

## Pruebas reproducibles

Los contratos y pruebas de backend utilizan las dependencias ya fijadas en el lockfile. No se añaden dependencias de ejecución ni se modifica el lockfile.

```powershell
cd artifacts/api-server
node --test tests/*.test.mjs
```

Pruebas de ambas migraciones y de HTTP con varias sesiones reales de PostgreSQL 17, desde la raíz:

```powershell
npm install --prefix .cache/go-print-pg17 --no-save --no-package-lock --ignore-scripts @electric-sql/pglite@0.3.14
npm install --prefix .cache/go-print-native --no-save --no-package-lock embedded-postgres@17.10.0-beta.17
node --test artifacts/api-server/supabase/tests/go-print-stage1.test.mjs artifacts/api-server/supabase/tests/go-print-stage2.test.mjs
pnpm exec tsc -b lib/api-zod lib/db
pnpm --filter @workspace/api-server typecheck
```

El ejecutor nativo crea un clúster nuevo dentro de `.cache`, con contraseña aleatoria, puerto libre y escucha exclusivamente en `127.0.0.1`; lo detiene y elimina al terminar. No usa cuentas del sistema, servicios instalados, bases existentes ni producción. Las interfaces Auth/Storage se simulan para probar los permisos del módulo. Las operaciones SQL y las carreras entre conexiones se ejecutan realmente en PostgreSQL, sin mutex en memoria que sustituya esos bloqueos.

Resultado de esta entrega: **84 pruebas aprobadas**, cero fallos y ninguna omitida: 46 de backend (incluidas regresiones de módulos existentes) y 38 de migraciones, permisos y concurrencia. TypeScript de `api-zod`, `db` y backend completo correcto; empaquetado real con esbuild correcto; `git diff --check` correcto. Las pruebas de la segunda etapa utilizan PostgreSQL nativo 17.10 con varias conexiones. No se ha probado Supabase/Storage real, un analizador real, una interfaz web ni impresoras físicas.

## Conexión de la siguiente etapa

La web ES/EN puede consultar capacidades y catálogo, registrar el pedido, subir los archivos con sus IDs, presentar cuarentena/rechazo y consultar el seguimiento. Debe mostrar precio pendiente o presupuesto y ofrecer su aprobación con la versión actual; un 409 exige recargar el estado. Un 423 indica archivo bloqueado. La imprenta podrá usar su sesión GO para cola, configuración, revisión, presupuesto, transiciones y recogida, sin acceso administrativo global.

La publicación de web/panel, los avisos y el QR permanente siguen pendientes. El analizador real y la activación autorizada de persistencia/Storage son requisitos para imprimir documentos reales en el piloto del lunes 19 de octubre. La impresión automática y la red territorial siguen fuera de alcance.
