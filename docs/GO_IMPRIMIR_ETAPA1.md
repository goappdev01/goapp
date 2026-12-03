# GO Imprimir — primera etapa

Objetivo: preparar el circuito de pedidos del piloto presencial del lunes 19 de octubre de 2026. Implementación local en `codex/go-imprimir-agent5`, base `8151f07`. Esta etapa no publica una web ni modifica la base de producción.

## Código y compatibilidad

- `lib/api-zod/src/go-print/contracts.ts`: contratos estrictos de imprenta, opciones habilitadas, petición de pedido, pedido persistido, documentos, cupos, gavetas, presupuestos, aprobación, eventos y seguimiento público.
- `lib/api-zod/src/go-print/rules.ts`: validación de plazos y cantidades, transiciones, aprobación del cliente, reserva/liberación de cupos, asignación de gaveta y acceso a documentos.
- `lib/api-zod/src/go-print/index.ts`: entrada del módulo. El único archivo existente modificado es `lib/api-zod/package.json`, con la exportación adicional `@workspace/api-zod/go-print`. La entrada principal conserva sus exportaciones.
- `artifacts/api-server/src/go-print/repository.ts`: lecturas acotadas con el transporte Supabase existente y el JWT del solicitante. Revalida identidad, propiedad y verificación en cada operación; no utiliza roles del cliente ni metadatos editables. No está montado en el router global.
- `artifacts/api-server/supabase/migrations/20261014224133_go_print_stage1.sql`: migración generada con `supabase migration new go_print_stage1`, preparada y probada únicamente en bases en memoria. No aplicada a GO/Supabase.

No se modifica Landing, Calendario, Comunicación, autenticación global, endpoints existentes, esquema Drizzle compartido ni las migraciones anteriores. No hay integración física, red territorial, datos reales sembrados, commit, push o despliegue.

## Modelo y reglas

La imprenta se vincula al `business_id` real de GO. Cada pedido, opción, documento, cupo, gaveta y evento lleva el mismo identificador. Claves foráneas compuestas impiden enlazar recursos de otra empresa. El catálogo queda vacío: no se atribuyen tamaños, materiales, precios ni capacidad a Gregorio.

La petición acepta únicamente una opción publicada, cantidad entera, plazo con zona horaria explícita, idioma ES/EN, pago en tienda y metadatos de los documentos. Identidad del cliente, precios, estados y validación de archivos proceden del servidor. Las opciones se copian al pedido para que cambiar el catálogo no cambie un trabajo ya solicitado.

Estados: recibido → pendiente de revisión → aceptado → en producción → preparado → entregado. Se permite propuesta alternativa y rechazo durante revisión, y cancelación antes de producción. Los estados terminales no se reabren. Rechazo y propuesta requieren motivo. El precio puede quedar pendiente de confirmación. Cambiar precio o plazo elimina la aprobación anterior; solo el mismo cliente puede aprobar la propuesta mediante la regla de dominio.

Aceptar requiere todos los documentos validados y vigentes, un presupuesto aprobado, el plazo acordado y un cupo habilitado que termine antes de ese plazo. Las unidades de carga representan impresiones de página (`páginas × copias`), sin inferir velocidad o modelo de impresora. La capacidad real y los límites por ventana son configurables.

Los cupos habilitados de una misma imprenta no se solapan. La base reserva capacidad con un UPDATE acotado que obtiene el bloqueo de la fila; la cancelación o preparación libera la reserva dentro de la misma transacción. Si falla una restricción posterior, se revierte todo. Un índice único evita dos pedidos preparados en la misma gaveta; entregar libera su ocupación y conserva el número asignado en el historial del pedido.

Las reglas de dominio trabajan con copias y versiones esperadas. La futura API debe guardar el pedido, la reserva y el evento en una transacción y usar comparación de versión para rechazar órdenes repetidas o desactualizadas. No se deben guardar por separado los objetos devueltos por `transitionPrintOrder`.

## Permisos y documentos

Las tablas nuevas tienen RLS habilitado y forzado. El propietario verificado ve los datos de su imprenta; un cliente ve únicamente sus pedidos y metadatos asociados. Una identidad anónima de Supabase no puede actuar como personal. Revocar la verificación retira el acceso empresarial. Los eventos privados no se muestran al cliente.

En esta etapa no hay escrituras directas de `anon` o `authenticated` sobre tablas de impresión. La capa de lectura conserva el JWT y la clave pública existentes. El rol privilegiado está reservado a procesos de servidor; ninguna clave nueva se configura ni se incorpora al código. La siguiente etapa deberá ofrecer comandos acotados, con autorización en servidor/RPC, antes de admitir pedidos reales. No debe abrirse un proxy genérico con credenciales privilegiadas.

La migración prepara un bucket privado `go-print-documents`. Solo permite leer archivos validados, vigentes y pertenecientes al solicitante o a su imprenta. Políticas restrictivas acotadas a ese bucket impiden que otra política general de Storage habilite lectura de cuarentena o escrituras de clientes. Las rutas incluyen empresa, pedido y documento. Los hashes de seguimiento y recogida quedan en un esquema privado.

Límites técnicos provisionales: PDF/JPEG/PNG, cinco archivos, 20 MiB por archivo y 50 MiB por pedido; la imprenta puede reducirlos. Los documentos entran en cuarentena. Digest SHA-256, recuento de páginas y fecha de validación son obligatorios para marcarlos validados. **Esta etapa valida contratos y estados, no analiza el contenido binario ni ejecuta un antivirus.** El trabajador de validación aún debe implementarse; no se deben marcar archivos como seguros por extensión/MIME.

La retención es configurable entre 1 y 30 días desde creación, con valor SQL inicial de siete días. El acceso se bloquea al expirar. La eliminación física de Storage, archivos huérfanos y sesiones invitadas corresponde al trabajador de limpieza de la siguiente etapa; todavía no se ejecuta un borrado programado.

## Pruebas reproducibles

Con las dependencias del repositorio instaladas desde su lockfile:

```powershell
node --test artifacts/api-server/tests/go-print.test.mjs artifacts/api-server/tests/go-print-permissions.test.mjs
pnpm exec tsc -b lib/api-zod lib/db
pnpm --filter @workspace/api-server typecheck
```

Para las pruebas SQL se utiliza una herramienta aislada y fijada, no una dependencia de la aplicación:

```powershell
npm install --prefix .cache/go-print-pg17 --no-save --no-package-lock --ignore-scripts @electric-sql/pglite@0.3.14
node --test artifacts/api-server/supabase/tests/go-print-stage1.test.mjs
```

También se puede indicar una instalación existente con `GO_PRINT_PGLITE_MODULE` (ruta absoluta a `dist/index.js`). El ejecutor crea PostgreSQL 17.5 en memoria, interfaces mínimas de GO/Supabase y la migración completa; destruye la instancia al terminar. No utiliza `DATABASE_URL`, credenciales, conectores ni conexiones remotas. `go-print-bootstrap.sql` es una fixture de pruebas y nunca debe aplicarse a producción.

Se comprueban contratos, plazos, cantidades, transiciones, aprobación, documentos, accesos cruzados, revocación, política Storage frente a políticas generales, capacidad agotada, rollback y exclusividad de gavetas. PGlite utiliza una conexión: estas pruebas no sustituyen una prueba de concurrencia con varias sesiones ni una validación integral del servicio Auth/Storage de Supabase.

En esta ejecución se reutilizan copias locales de Zod 3.25.76, TypeScript 5.9.3 y esbuild 0.27.3 ya instalados; no se actualiza el lockfile. Las herramientas y dependencias de prueba quedan en directorios ignorados.

Resultado de la entrega: 41 pruebas aprobadas (incluido el contenedor de los 16 casos SQL), cero fallos y ninguna prueba omitida. Compilación TypeScript de `api-zod`, `db` y backend completo correcta; `git diff --check` correcto. No se ha realizado una prueba web, física ni contra Supabase real.

## Siguiente etapa

1. Comandos API/RPC de configuración, creación, presupuesto, aprobación y cambio de estado, con identidad derivada de sesión, aislamiento y comparación de versión. Aplicación de la migración solo al entorno expresamente autorizado.
2. Subida controlada con cuotas, cuarentena, inspección real del contenido y validación aislada; descargas temporales autorizadas y limpieza efectiva.
3. Web pública ES/EN y panel privado conectados al mismo circuito; seguimiento, recogida y gaveta, usando la configuración real ya recopilada.
4. Avisos, QR permanente, impresión manual del cartel por el mismo circuito y prueba completa en tienda. La impresión automática sigue fuera de este alcance.
