# GO Imprimir — seguridad documental V1

Estado: 19 de octubre de 2026. Worktree y rama del Agente 5.

**Código y pruebas locales preparados; circuito con servicios reales todavía pendiente de cualificación.** En este Windows no están disponibles Docker/rootless Linux ni ClamAV. No se ha instalado un antivirus simulado, activado un conversor local sin aislamiento ni autorizado impresión física. La demo existente sigue en simulación con análisis real desactivado.

## Circuito y fronteras

1. La API autoriza la subida por empresa/pedido y conserva sus límites de cantidad, tamaño individual/total y 30 segundos de recepción. Comprueba bytes reales, extensión, MIME y estructura limitada. Esta comprobación no declara seguro el documento.
2. El original se guarda una sola vez en el bucket privado existente, con claves UUID independientes de su nombre, sin sobrescritura ni URL pública. El registro de objetos se confirma antes de escribir, incluso para derivados que puedan quedar incompletos.
3. `document_security` conserva un trabajo duradero por documento. El trabajador separado reclama con bloqueo y un lease de cinco minutos. Puede recuperar subidas interrumpidas y leases vencidos, con un máximo de tres intentos y cinco minutos entre errores recuperables.
4. ClamAV recibe los bytes por `INSTREAM` sobre un socket Unix privado. Se comprueban PING, versión aprobada, versión/fecha de firmas y resultado exacto. Firmas con más de 72 horas, ausentes, fecha futura, cambio de base durante la operación, detección, error o timeout bloquean. Se registra el hash del contenido analizado. No se utiliza el nombre del archivo en el protocolo.
5. Solo después de un resultado limpio se ejecuta la conversión en otro proceso dentro de un contenedor Linux rootless desechable. No se monta ningún directorio del host ni se entrega al contenedor una credencial. La entrada y salida pasan por tuberías.
6. PDF se rasteriza con Poppler a 300 dpi; JPEG/PNG se decodifican con Pillow, se aplica su orientación, se aplana transparencia contra blanco y se descartan metadatos. Se genera PDF con imágenes RGB de resolución completa y previsualizaciones PNG independientes. La miniatura nunca sustituye al imprimible.
7. Un verificador separado admite únicamente la gramática restringida `raster_pdf_v1`: catálogo, páginas y referencias exactas, matrices fijas, imágenes RGB Flate, longitudes y xref consistentes. Comprueba descompresión acotada. PNG solo admite IHDR RGB, IDAT e IEND, dimensiones acotadas, CRC y filas completas. No basta con que el conversor afirme que su salida es normalizada.
8. PDF y cada PNG se analizan otra vez con ClamAV. Se vinculan los hashes de esos análisis con los artefactos concretos. Después de almacenarlos se recuperan y comparan sus hashes; se vuelve a comprobar también el original. La publicación es transaccional y solo ocurre con todos los derivados completos.
9. El servidor permite previsualizar o descargar únicamente derivados vigentes y autorizados, nunca el original. Recomprueba permisos después de leer almacenamiento. Un cambio detectado invalida el acceso y los trabajos aún pendientes.
10. La orden hacia Windows incluye artefacto, hash, hash original, pedido, empresa, opciones aceptadas e identificador único. La autorización dura como máximo cinco minutos. El agente necesita su asociación empresarial y lease de trabajo; la versión local y el adaptador Windows rechazan documentos sin artefacto normalizado y bytes que no coincidan. Se conservan el diario persistente contra duplicados y la diferencia entre recibido por cola y completado.

Un análisis negativo y la normalización reducen riesgos; no garantizan ausencia absoluta de amenazas. Se necesita mantenimiento continuo y revisión técnica independiente.

## Estados y compatibilidad

Estados internos: `queued → scanning → converting → validated`; fallos `rejected`, `blocked`, `analysis_error`, `conversion_error` y `expired`. Los saltos se limitan en código y mediante trigger SQL. Caducidad, eliminación o pérdida del lease impiden publicar resultados tardíos.

Se conserva el contrato público anterior: `quarantined`, `validated`, `rejected`, `deleted`. Preparación/previsualización son capacidades del documento validado; la autorización de impresión es una operación profesional separada, con precio y parámetros aceptados. Un archivo validado no confirma capacidad, fecha ni entrega.

Se conservan «Imprimir ahora», «Pedido para recoger», tarifas, presupuestos, identidad, QR, permisos y aislamiento. El precio utiliza páginas de derivados publicados; una marca antigua de validación sin representación normalizada no basta en el runtime nuevo.

## API y experiencia

- `GET /api/go-print/businesses/:businessId/orders/:orderId/documents/:documentId/security`: estado y, cuando procede, páginas/dimensiones. No entrega claves de almacenamiento ni contenido del original.
- `GET .../documents/:documentId/preview/:page`: únicamente PNG derivado, autorizado y verificado; `no-store`, `nosniff` y sin credenciales en URL.
- El endpoint de descarga existente sirve el PDF normalizado en el runtime nuevo.
- El transporte de documentos al agente mantiene su ruta anterior y pasa a exigir el artefacto validado y su autorización temporal.

`SafeDocumentPreview` es común a Cliente/Profesional, utiliza solo derivados y libera sus URL de memoria al cambiar documento, página o sesión. Muestra mensajes breves: preparando, listo, bloqueado, caducado o probar otro archivo. No incorpora botones para aprobar seguridad manualmente. La hoja inmediata actualiza el cálculo sin repetir subidas ni aceptar importes por sí sola. Se limita la frecuencia de consulta para respetar el control de abuso.

**Alcance visual real:** la previsualización es la página normalizada del documento. Todavía no es una prueba física final de escala, márgenes, posición o recorte sobre el papel de una máquina concreta. Falta cualificar el renderizador PDF→XPS y el área imprimible/controlador reales. No se ha inventado esa geometría ni presentado una miniatura como prueba final del trabajo. Debe resolverse antes de autorizar impresión física del piloto.

## Persistencia, limpieza y privacidad

Migración creada con Supabase CLI: `artifacts/api-server/supabase/migrations/20261019064209_go_print_document_security.sql`.

Añade únicamente `go_print_private.document_security`, índices, restricciones y trigger de estado. Tiene `FORCE RLS`; no concede acceso a `anon`, `authenticated` ni `service_role`. El rol interno mantiene el filtro por `business_id`. No añade usuarios, roles empresariales ni buckets. Se ha aplicado solamente a bases temporales de pruebas; **no a la demo ni producción**.

Se reutiliza `file_objects` y su limpiador con leases y reintentos: originales, PDF, PNG y salidas incompletas tienen registros y caducidad. Los objetos se registran antes de escribir, de modo que un fallo de almacenamiento o reinicio no deje archivos creados por este circuito fuera del inventario. La limpieza no enumera ni borra objetos ajenos al inventario autorizado.

Para documentos nuevos del runtime de seguridad, los invitados de impresión inmediata tienen un máximo de 24 horas, limitado además por el plazo menor del establecimiento. Los pedidos para recoger conservan el plazo temporal de la imprenta para no invalidar una recogida futura legítima. Las cuentas también utilizan ese plazo, con el máximo ya existente de 30 días; no se crea biblioteca permanente. Tras finalizar/cancelar el uso, se aplica `retention_minutes` configurado; si no existe, una hora. Se conserva el historial mínimo del pedido y su instantánea económica aunque se eliminen bytes. Los documentos previos no reciben una modificación masiva de fechas.

La política operativa debe revisarse antes de producción, incluidos posibles requisitos de conservación y excepciones autorizadas. No existe todavía un mecanismo de retención legal extraordinaria; no debe asumirse que la configuración técnica resuelve esos casos.

Dentro del conversor, los temporales están únicamente en tmpfs limitado y desaparecen al eliminar el contenedor. Se desactiva el driver de logs del contenedor para que su salida binaria no termine duplicada en logs de Docker. Hay timeout del host, alarma y límite CPU interiores; se intenta retirar por nombre exacto el contenedor incluso tras timeout. Las plantillas limitan swap y core dumps. Windows conserva su limpieza temporal y no recibe originales desde la subida; todavía debe auditarse la retención de spool y cachés del controlador real.

## Límites iniciales

- Recepción: hasta cinco archivos, 20 MiB cada uno y 50 MiB por pedido; la configuración existente puede reducirlos.
- Análisis: 30 segundos por archivo, sin resultado limpio por error, límite o timeout.
- Conversión: 120 segundos, una CPU, 512 MiB RAM sin swap adicional, 32 procesos, 64 descriptores, tmpfs 256 MiB, sin red, raíz de solo lectura, usuario 65532, sin capacidades y sin nuevos privilegios.
- Hasta 100 páginas; 40 millones de píxeles por página y 200 millones por documento; dimensiones entre 1 y 3600 puntos. El presupuesto de píxeles puede limitar antes un PDF largo o A3.
- PDF imprimible de hasta 20 MiB; PNG por página de hasta 2 MiB y 1200×1200; salida total hasta 50 MiB.
- Original cifrado, activo, corrupto, no compatible, animado o fuera de límites: no se libera. No se recupera silenciosamente una conversión parcial.

## Instalación reproducible en el host de procesamiento

No ejecutar estos pasos en el ordenador de Gregorio ni automáticamente desde la web.

1. Preparar un Linux dedicado y actualizado, Docker rootless con cgroups v2 y límites efectivos, Node compatible y ClamAV de una rama mantenida. Aprobar versiones de motor, dependencias y una imagen por su hash. El adaptador rechaza Docker remoto/TCP, falta de rootless/seccomp o ausencia de límites de memoria/CPU/procesos.
2. Instalar ClamAV/FreshClam desde el proveedor oficial o distribución mantenida. Ejecutar FreshClam para cargar firmas; mantener el servicio de actualización y comprobar su éxito. El escáner no requiere salida de red; únicamente el actualizador necesita acceso autorizado a las fuentes oficiales.
3. Adaptar `artifacts/go-print-documents/ops/clamd.conf` y `go-print-clamd.service`. Crear el grupo privado `go-print-scan` y conceder acceso al socket solo al escáner y al trabajador. **No** usar permisos abiertos ni publicar TCP 3310. Las unidades son plantillas de despliegue, aún no ejecutadas en este Windows.
4. Construir el conversor con una base revisada por digest:

   ```sh
   docker build --pull --build-arg BASE_IMAGE='<base-revisada>@sha256:<digest>' -t go-print-converter:v1 artifacts/go-print-documents/converter
   docker image inspect --format '{{.Id}}' go-print-converter:v1
   pnpm --filter @workspace/go-print-documents build
   ```

   El Dockerfile instala Poppler/Pillow y conserva `/package-versions.txt`. El runtime exige el `sha256:...` local real y `--pull=never`; no acepta `latest` ni inventa un digest. Un build inicial con repositorios de paquetes variables no es idéntico bit a bit: antes de producción deben fijarse la base, fuentes/versiones de paquetes y SBOM de la imagen aprobada. Revisar también licencias de distribución.

5. Crear el fichero real de entorno fuera del repositorio a partir de `ops/documents.env.example`, con permisos 0600 del usuario dedicado. No copiar secretos al frontend, a imágenes o al conversor. Usar una conexión DB sin privilegios administrativos globales, con permiso de adoptar el rol interno existente, y credenciales de almacenamiento protegidas.
6. Autorizar explícitamente las empresas de `GO_PRINT_DOCUMENT_BUSINESSES`. Configurar socket Unix, versiones mantenidas aprobadas, URL/credenciales privadas del backend y el hash real de la imagen. `DOCKER_HOST` debe ser el socket Unix del daemon rootless del mismo host.
7. Aplicar la migración únicamente al entorno expresamente autorizado, asegurar que el bucket existente sigue privado y desplegar la API nueva junto con ese esquema. El runtime bloquea sin los componentes necesarios.
8. Ejecutar primero las pruebas reales del apartado siguiente. Después adaptar/activar la unidad de usuario `go-print-documents.service`. No publica interfaces de administración ni puertos de impresión.

Variables del trabajador: `GO_PRINT_DOCUMENT_WORKER_ENABLED=1`, `GO_PRINT_DOCUMENT_BUSINESSES`, `GO_PRINT_DATABASE_URL`, `SUPABASE_URL`, `GO_PRINT_STORAGE_SERVICE_KEY`, `GO_PRINT_CLAMAV_SOCKET`, `GO_PRINT_CLAMAV_APPROVED_VERSIONS`, `GO_PRINT_CONVERTER_IMAGE`, `DOCKER_HOST` y `XDG_RUNTIME_DIR`. El conversor recibe exclusivamente MIME e identidad de imagen, nunca estos secretos.

## Cualificación, monitorización y recuperación

En el Linux preparado:

```sh
GO_PRINT_REAL_SECURITY_TESTS=1 pnpm --filter @workspace/go-print-documents test:real
```

Esta prueba no sustituye al motor real: exige Linux, ClamAV operativo con firmas vigentes y el contenedor aislado. Comprueba un PDF/PNG sintético, conversión real, análisis de derivados y detección de la cadena de prueba inocua EICAR generada solo en memoria. No conecta la DB ni las impresoras. **No se ha ejecutado aquí.**

Supervisar disponibilidad, edad/versión de firmas, trabajos por estado/antigüedad, intentos agotados, tiempos de proceso, fallos de integridad, limpieza pendiente y consumo del host. No registrar cuerpos, nombres, tokens, rutas privadas ni contenido. Las operaciones guardan códigos y asociaciones internas autorizadas.

Tras un reinicio se recuperan leases vencidos sin publicar resultados tardíos. Un error de borrado conserva `delete_pending` y reintenta. Revisar contenedores huérfanos solo con la etiqueta `go.imprimir.role=document-converter` y sus nombres generados; nunca ejecutar un prune global. No habilitar descargas ni impresión para resolver una incidencia.

Actualizaciones: mantener FreshClam automático; revisar EOL/CVE de motor, Poppler, Pillow, Node, Linux y runtime de contenedores; reconstruir en un entorno separado; repetir pruebas adversarias y reales; aprobar la imagen nueva por hash y actualizar la lista de versiones permitidas. No cambiar automáticamente de rama mayor ni omitir análisis mientras se actualiza.

## Validación local y pendientes

Resultado final: **383 pruebas aprobadas**, sin fallos ni omitidas: 171 web, 100 de reglas/API/adaptadores y 112 sobre PostgreSQL temporal. Incluyen 13 del circuito documental persistente. Se conservan las 355 anteriores. TypeScript de contratos, API, web y agente Windows correcto; compilaciones de API, web, agente y trabajador documental correctas. El paquete nuevo reutiliza esbuild ya presente en caché; no se ha instalado un antivirus ficticio ni descargado malware.

Los registros finales se encuentran en `.cache/go-print-document-*.log`. Las pruebas de API/reglas y PostgreSQL utilizan adaptadores de análisis/conversión **simulados y explícitos**, exclusivamente en los tests. Prueban permisos y fallos; no acreditan que ClamAV o Docker estén funcionando aquí. La sintaxis Python se ha comprobado sin ejecutar un conversor sobre documentos.

Pendientes bloqueantes para documentos reales:

- Instalar y cualificar el host Linux, ClamAV/FreshClam, imagen y aislamiento efectivo; ejecutar pruebas reales, incluidos límites, cifrado, corrupción y recuperación durante conversión.
- Completar y validar la preparación final de página, escala/márgenes/recortes y el renderizador PDF→XPS con el controlador autorizado. La vista actual acredita el documento normalizado, no ese resultado físico final.
- Aplicar migración e integrar API/Storage/identidad reales bajo autorización; verificar políticas del bucket y secretos en ese entorno.
- Revisión técnica independiente del protocolo ClamAV, gramática restringida, posibles escapes de contenedor, fuzzing, RLS, credenciales y retención. Valorar una VM/microVM o aislamiento adicional para servicio público: rootless comparte kernel y no es garantía absoluta.
- Evaluar calidad de texto/foto a 300 dpi, gestión de color y necesidades de reanálisis/revocación frente a nuevas firmas o vulnerabilidades. La V1 no implementa revocación global por una nueva amenaza ni resuelve obligaciones de conservación especiales.

## Prueba física controlada

Con operador presente y autorización expresa: cargar un PDF sintético por el flujo normal (sin whitelist de simulación), comprobar original privado, análisis real, conversión, verificación y derivados; revisar todas las páginas y opciones finales; aceptar el precio de servidor; autorizar una sola cola real confirmada por el controlador; activar el adaptador físico solo con el renderizador cualificado; pulsar Imprimir una vez; observar aceptación, proceso y resultado verificable; comprobar que una repetición no duplica; registrar error si el resultado no se conoce; ejecutar y verificar la limpieza al caducar la necesidad operativa.

La fixture de la demo conserva `simulation_fixture` y nunca es un permiso para imprimir físicamente. No se ha enviado ningún trabajo a impresoras durante este desarrollo.

## Archivos de esta intervención

- `lib/api-zod/src/go-print/security.ts`, `index.ts`, `operations.ts`.
- `artifacts/api-server/src/go-print/document-scanner.ts`, `document-converter.ts`, `document-artifact-verifier.ts`, `document-security-store.ts`, `document-worker.ts`, `document-worker-cli.ts`.
- `artifacts/api-server/src/go-print/files.ts`, `store.ts`, `pricing-store.ts`, `operations-store.ts`, `router.ts`, `operations-router.ts`, `index.ts`.
- `artifacts/api-server/supabase/migrations/20261019064209_go_print_document_security.sql`.
- `artifacts/go-print-documents/`: paquete/build/runtime, Dockerfile/conversor Python, plantillas operativas y prueba con servicios reales.
- `artifacts/go-print-agent/src/windows.ts`: rechazo adicional de originales y comprobación de integridad, sin ejecutar impresión.
- `artifacts/go-print-web/src/document-preview.tsx`, `immediate.tsx`, `public.tsx`, `staff.tsx`, `i18n.ts`, `styles.css`.
- Pruebas `go-print-document-security.test.mjs` de API y PostgreSQL, `document-preview.test.mjs`, `go-print-files.test.mjs`, helper de archivos y fixture del test de Windows reforzada con rechazo de original/manipulación.
- `pnpm-lock.yaml`: reutiliza esbuild 0.27.3 para el paquete nuevo; sin dependencia npm de análisis ficticio.
- Este informe. Las instrucciones anteriores y sus archivos se conservaron.

## Referencias técnicas

- [Protocolo ClamD](https://docs.clamav.net/manual/Usage/ClamdProtocol.html): framing y análisis por streaming.
- [Uso de ClamAV](https://docs.clamav.net/manual/Usage/Scanning.html): límites, firmas y advertencia sobre sockets TCP sin autenticación.
- [Docker rootless](https://docs.docker.com/engine/security/rootless/) y [restricciones de ejecución](https://docs.docker.com/engine/containers/run/).
- [Logs de contenedores](https://docs.docker.com/engine/logging/configure/) y [prueba estándar EICAR](https://www.eicar.org/download-anti-malware-testfile/).
- [Pillow y límites de imágenes](https://pillow.readthedocs.io/en/stable/reference/Image.html).
- [Acceso a Storage de Supabase](https://supabase.com/docs/guides/storage/security/access-control).

No se modificaron GO principal, otros worktrees, firewall o Tailscale. Sin migración productiva, datos reales, commit, merge, push ni despliegue.
