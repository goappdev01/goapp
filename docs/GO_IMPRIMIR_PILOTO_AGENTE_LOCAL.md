# GO Imprimir V1 — pedido inmediato y agente local

Continuación vigente: [autoconfiguración universal de impresoras](GO_IMPRIMIR_IMPRESORAS_UNIVERSALES.md). Este documento conserva la entrega anterior.

18 de octubre de 2026. Rama `codex/go-imprimir-agent5`. **Demo local de circuito completo con cola simulada; impresión física pendiente.** No se ha modificado GO principal, otros worktrees ni Metro 8086. Sin commit, merge, push, despliegue, migración productiva ni conexión de impresoras físicas.

## Recuperación

Se conservaron los archivos locales no confirmados, la composición orbital aprobada, la hoja guiada, la tabla de ocho tarifas básicas, el motor exacto del servidor, autenticación profesional, cuarentena, presupuestos, seguimiento, capacidad, gavetas y estados anteriores. La base de datos temporal y el proceso antiguo de demo se conservaron para no perder las tarifas editadas ni los objetos en memoria de los pedidos ficticios anteriores. No se utilizaron documentos personales.

La entrega amplía esa base; no reconstruye el backend ni la aplicación. Los informes de etapas anteriores describen el circuito de recogida. Esta nota documenta el nuevo circuito inmediato y las dependencias físicas actuales.

## Recorridos

**Imprimir ahora** es el recorrido inicial: GO corto → hoja con varios documentos → opciones individuales sin formato preseleccionado → precio verificable → GO para aceptar el importe y enviar. No pide fecha, negociación ni pago anticipado. La imprenta recibe el trabajo y «Imprimir» autoriza conjuntamente el envío de todos sus documentos a sus colas compatibles. El cliente puede consultar el envío desde Seguimiento; la hoja se limpia para el siguiente pedido. Iniciar otro pedido no muestra el seguimiento anterior ni elimina el historial del establecimiento.

**Pedido para recoger** permanece separado en la órbita Recogida. Conserva la fecha deseada y la confirmada, contrapropuestas, aceptación/rechazo, capacidad, gavetas y código de recogida. No se intercala en el recorrido inmediato. Cuando está preparado, su QR contiene solo negocio y código independiente, nunca las claves privadas del pedido. La lectura de cámara no se activa; el buscador admite el contenido de ese QR pegado y valida el negocio.

La hoja conserva borradores entre órbitas; muestra validaciones breves, selección resaltada y controles −/+. Los archivos se suben una vez por borrador y cambiar opciones actualiza metadatos con versión, sin volver a subirlos. Hay reintento explícito de preparación. El precio desaparece durante un recálculo; GO no confirma un cálculo anterior a la selección visible.

El núcleo mantiene la composición, nombres y posiciones fijas. Pulsación corta: nuevo pedido. Pulsación superior a 0,5 s: espacio de IA desconectada; no transmite datos ni ejecuta acciones. El selector Cliente/Profesional es más legible. Los cierres flotantes se conservan; en el circuito nuevo la doble flecha solo aparece cuando aporta un regreso distinto. No hay biblioteca ficticia en la hoja inmediata.

## Productos, tarifas y economía

Configuración → Tarifas conserva las ocho combinaciones básicas y su guardado conjunto. Configuración → Productos abre una hoja compacta con «Añadir producto», nombre, descripción, categoría, precio, unidad, disponibilidad y condiciones desplegables por fila. Permite tamaños personalizados, papel, gramaje, color, caras, impresoras compatibles y preferida. Se puede desactivar o retirar sin borrar las condiciones económicas históricas. No hay catálogo comercial ni precios nuevos precargados.

Los productos tienen tres tipos explícitos:

| Tipo | Cálculo |
| --- | --- |
| Modalidad completa | Sustituye el precio básico, incluye impresión y material |
| Suplemento incremental | Se añade al básico; no puede volver a cobrar material completo |
| Producto independiente | Cantidad de unidades × precio unitario, sin multiplicar por páginas |

Para cada documento con `P` páginas verificadas y `C` copias:

- Caras impresas = `P × C`.
- Una cara: hojas = `P × C`.
- Doble cara: hojas = `ceil(P / 2) × C`. Cada copia y documento comienza por separado; una página impar no se completa con el siguiente documento ni copia.
- Importe de cada concepto = precio unitario configurado en céntimos × caras, hojas o copias, según su unidad.
- Total = suma de líneas básicas o completas + suplementos compatibles + productos independientes.

No hay multiplicación por dos por elegir doble cara ni redondeos intermedios. Los precios se introducen con hasta dos decimales y se convierten a céntimos exactos; precisión adicional se rechaza. Se utiliza BigInt en las sumas/multiplicaciones y se rechaza desbordamiento. Ausencia de tarifa, producto inactivo y precio cero son estados distintos.

El servidor valida opciones, productos, cantidades y total; no acepta el importe del navegador como autoridad. Guarda una instantánea inmutable con las tarifas, productos, unidades, páginas, copias, opciones y cálculo aceptado. Un cambio previo a GO obliga a revisar y aceptar de nuevo. Un cambio posterior no altera el importe acordado. Los presupuestos especiales y endpoints de etapas anteriores siguen presentes en el circuito independiente; un pedido inmediato no accede a sus transiciones de recogida.

## Impresoras y distribución

Configuración → Impresoras permite registrar cualquier número de máquinas, sin inventar las cinco de Gregorio: nombre, modelo, cola, conexión, habilitación, agente, perfiles técnicos, cantidades mínimas/máximas, volumen en hojas y prioridad. Cada perfil es una combinación explícita de tamaño, papel, gramaje, color y caras; no se asume que todos sus atributos pueden combinarse entre sí. Un cambio de cola o perfiles revoca su confirmación hasta un nuevo informe del agente.

Configuración → Distribución guarda reglas opcionales por producto, tamaño, color, caras, papel, gramaje y rango de hojas, aplicado a un documento o al pedido completo. Orden determinista:

1. Compatibilidad técnica confirmada, negocio/agente correctos, límites y volumen agregado asignado a esa impresora.
2. Mayor prioridad de regla coincidente.
3. Impresora preferida del producto.
4. Mayor prioridad de impresora.
5. Identificador estable para resolver empates.

Cada documento puede tener una cola diferente. La selección manual anterior a imprimir se valida con las mismas restricciones. Sin cola compatible el botón permanece bloqueado. El servidor vuelve a comprobar la configuración al entregar el trabajo al agente. La aceptación de precio no reserva automáticamente fecha, capacidad ni disponibilidad.

## Agente local y archivos

Los adaptadores, diario durable, recepción autenticada, comprobación de parámetros/hash, prevención de duplicados, informes y estados están implementados. La detección Windows y validación PrintTicket están preparadas; las pruebas utilizan transporte y colas simulados. La CLI Windows falla expresamente hasta configurar el conversor autorizado. No abre servidor administrativo local ni público. Véase [README del agente](../artifacts/go-print-agent/README.md).

El analizador real **sigue sin estar disponible**. Comprobación de firma/formato no equivale a seguridad. Los documentos desconocidos conservan la cuarentena: no se abren para miniaturas, no tienen descarga profesional, precio cerrado ni impresión. Pueden registrarse como solicitud pendiente, con ese bloqueo visible.

La única excepción de esta demo es un PDF en blanco generado por el propio código de pruebas. Una lista local de hash exacto, MIME y número de páginas conocido autoriza exclusivamente su **simulación**. Su estado no cambia a validado. La miniatura es un dibujo del documento ficticio conocido, no una interpretación de un archivo desconocido. Ni ese manifiesto ni su autorización pueden utilizarse con Windows. No se ha simulado antivirus ni IA.

Los borradores abandonados o caducados se eliminan mediante el trabajador de limpieza. Los documentos de trabajos terminados se eliminan conforme a los minutos configurados por la empresa; sin configuración específica rige la caducidad general existente. El simulador ofrece explícitamente borrado al terminar para sus fixtures. Se conservan importe y registro operativo, sin las copias de archivo. El almacenamiento temporal nuevo y auxiliares se limpian; el diario solo guarda metadatos de ejecución. Trabajos activos o con resultado incierto no se borran mientras necesiten revisión. La biblioteca permanente continúa pendiente y requerirá cuenta y consentimiento explícito.

## Persistencia y API

Migración nueva: `artifacts/api-server/supabase/migrations/20261018011115_go_print_immediate_dispatch.sql`. Ejecutada solo en bases de pruebas efímeras y en la base temporal local verificada de esta demo. No en producción.

Añade `print_orders.fulfilment_mode` y permite fecha nula únicamente en inmediato. Tablas privadas nuevas: `operation_books`, `local_agents`, `product_options`, `immediate_orders`, `dispatch_jobs`. Mantienen claves compuestas por negocio, RLS forzada y revocación de acceso directo de clientes. La instantánea aceptada y el manifiesto tienen guardas de inmutabilidad; existe unicidad de trabajo por documento. Se conserva el esquema anterior.

Endpoints nuevos bajo `/api/go-print`:

| Ruta | Uso |
| --- | --- |
| `GET /shops/:slug/products` | Oferta de productos activa, sin datos de colas privadas |
| `GET/PUT /businesses/:businessId/operations` | Configuración versionada de productos, impresoras, reglas y retención |
| `POST .../agents` | Asociación autorizada; entrega una credencial una sola vez |
| `POST .../agents/:agentId/capabilities` | Informe autenticado de perfiles confirmados |
| `POST .../agents/:agentId/next` | Concesión única de un trabajo a ese agente |
| `GET .../agents/:agentId/jobs/:jobId/document` | Contenido únicamente con agente, concesión y autorización válidos |
| `POST .../agents/:agentId/report` | Estado de cola, recibo e incidencias |
| `POST .../immediate/drafts` | Borrador inmediato, sin fecha |
| `GET .../immediate/:orderId` | Cálculo, aceptación y seguimiento privados |
| `POST .../immediate/:orderId/selection` | Editar selección sin volver a subir documentos |
| `POST .../immediate/:orderId/submit` | Recalcular, contrastar y aceptar explícitamente el importe mostrado |
| `POST .../immediate/:orderId/abandon` | Abandonar el borrador y programar eliminación |
| `POST .../orders/:orderId/dispatch/plan` | Propuesta y alternativas compatibles para el profesional |
| `POST .../orders/:orderId/dispatch/print` | Autorizar una ejecución única con las opciones aceptadas |

Se reutilizan subida, seguimiento, autenticación y permisos existentes. El trabajador productivo solo se habilita explícitamente con `GO_PRINT_CLEANUP_ENABLED=1` y la lista de negocios `GO_PRINT_CLEANUP_BUSINESSES`; esa configuración no se ha aplicado a producción.

## Archivos de esta intervención

Nuevos: `lib/api-zod/src/go-print/operations.ts`; `artifacts/api-server/src/go-print/operations-store.ts` y `operations-router.ts`; migración anterior; `artifacts/go-print-agent/{package.json,tsconfig.json,build.mjs,README.md,src/agent.ts,src/windows.ts,src/windows-bridge.ps1,src/cli.ts}`; `artifacts/go-print-web/src/{immediate.tsx,operations-workspace.tsx,pickup-qr.tsx}`; `artifacts/go-print-web/tools/pilot-demo.mjs`; pruebas `go-print-dispatch.test.mjs`, `go-print-immediate-api.test.mjs`, `immediate.test.mjs`; este informe.

Ampliados: contratos, reglas y exportaciones de `lib/api-zod/src/go-print`; `artifacts/api-server/src/go-print/{store,pricing-store,router,index}.ts`; web `src/{public,staff,guided-order,orbital,shared}.tsx`, `src/{client-pricing,orbit-model,staff-state,types,styles.css}` y su expectativa de órbitas de configuración en `tests/orbit.test.mjs`; enlace de continuidad en `docs/GO_IMPRIMIR_ORBITAL.md`. El ajuste de transporte privado solo cambia el destino loopback del puente existente en `.cache`; conserva IP, puerto, lista de dispositivos y firewall.

## Demo para revisar

Se deja funcionando la demo actualizada sobre loopback 5190, conservando el proceso 5185 y los datos ficticios anteriores. El puente Tailscale existente apunta a 5190 y mantiene el mismo enlace del iPhone:

- Cliente: `http://100.105.48.111:5185/imprimir/demo-gregorio`
- Profesional: `http://100.105.48.111:5185/imprimir/demo-gregorio/panel`
- Desde el PC: `http://127.0.0.1:5190/imprimir/demo-gregorio` y `/panel`.
- Revisión iPhone 14 a 390 × 844: `http://127.0.0.1:5190/__demo/review?mode=phone&audience=client`.

Credenciales exclusivas de la demo ficticia: `operador@demo.invalid` / `Demo-local-2026!`. No son credenciales de producción. Acceso profesional exige comprobar el negocio en el servidor.

Recorrido de revisión: configurar tarifas → Impresoras → «Preparar cola ficticia y borrado al finalizar» → cliente GO → «Usar documento ficticio en blanco» → elegir opciones → ver total → GO → profesional Pedidos → seleccionar pedido → Imprimir. La pantalla avisa de la simulación y muestra el estado real del simulador; nunca una supuesta salida física. Productos adicionales se configuran manualmente, sin ejemplos comerciales activos.

Para volver a levantar el servicio actualizado **mientras la demo original sigue activa**:

```powershell
node artifacts/go-print-web/tools/pilot-demo.mjs
```

Si se ha cerrado también el proceso original, iniciar primero `node artifacts/go-print-web/tools/demo.mjs` en otra terminal. Ese arranque crea una nueva base ficticia temporal; no es recuperación de datos productivos. Después ejecutar el comando anterior. La ampliación rechaza bases remotas y exige exactamente una base local de la demo. El puente privado existente debe seguir activo; no se han abierto nuevos puertos de red ni tocado el firewall.

## Qué falta para el piloto presencial / producción

Para imprimir físicamente el lunes faltan los datos de las cinco impresoras, controlador y capacidades confirmadas, conversor autorizado, canal del agente y autorización expresa de prueba física. Para documentos desconocidos falta además el analizador real y extracción segura de páginas; la lista de fixtures de simulación no sirve para ello.

Se necesitan, por máquina: nombre deseado, marca/modelo exactos, nombre local de cola, puerto/IP/conexión, versión/tipo de controlador, tamaños y medios realmente admitidos, color/duplex, gramajes confirmados, límites y preferencias del negocio. No basta con asignar «color a impresora 1»: primero deben verificarse las capacidades.

Producción requiere provisionar persistencia/almacenamiento privado y migraciones mediante autorización independiente, instalar/proteger el agente y sus credenciales, acordar retención y atender resultados inciertos, probar con hardware y habilitar análisis real. El alta real de empresa se conserva dentro de la arquitectura GO; esta demo ya tiene una empresa ficticia y no modifica su autenticación global.

## Validación

Resultado final: **250 pruebas aprobadas, 0 fallos**: 86 web, 84 API/reglas/agente y 80 PostgreSQL/API con migraciones temporales. Se conservan las pruebas anteriores; la expectativa de Configuración se amplía para incluir Productos, Impresoras y Distribución, sin eliminar las rutas anteriores. Las nuevas pruebas incluyen permiso privado de control, aislamiento, inmutabilidad, productos fotográficos/gramajes, suplementos sin doble cobro, cantidades 1/17/100, páginas impares, volumen agregado, selección manual, ausencia de máquina, diario durable, fallo de notificación sin reimpresión y borrado con historial conservado.

TypeScript correcto en contratos/db, API, web y agente. Compilaciones web, API y agente correctas. Vite informa únicamente de que QRCode, ya utilizado por el panel, comparte módulo con la importación diferida del QR de recogida; no es un error de compilación ni incorpora una dependencia nueva.

Revisión real de navegador en 390 × 844 por la dirección privada Tailscale: seis órbitas fijas y núcleo mayor, selector legible, pulsación larga de 650 ms con IA desconectada, pulsación corta, cierre inferior, hoja sin fecha, conservación de selección entre órbitas, 17 copias y pedido multidocumento A4/B/N + A3/color. Se comprobó el total del servidor antes de GO, recepción profesional, envío único de ambos trabajos a la cola ficticia, sus estados completados, el bloqueo de repetir y ambos archivos «Eliminado» en la vista profesional. También se guardó, recuperó y retiró un producto de comprobación ficticio sin precio, nunca ofertado; la API pública devuelve cero productos adicionales activos. No se ha manejado físicamente Safari del iPhone ni se ha comprobado salida de una impresora.

Comandos utilizados desde la raíz (los tests generales de API se ejecutan desde su paquete):

```powershell
node node_modules/typescript/bin/tsc -b lib/api-zod lib/db
node node_modules/typescript/bin/tsc -p artifacts/api-server/tsconfig.json --noEmit
node node_modules/typescript/bin/tsc -p artifacts/go-print-web/tsconfig.json --noEmit
node node_modules/typescript/bin/tsc -p artifacts/go-print-agent/tsconfig.json --noEmit
node --test artifacts/go-print-web/tests/*.test.mjs
node --test artifacts/api-server/supabase/tests/go-print-stage1.test.mjs artifacts/api-server/supabase/tests/go-print-stage2.test.mjs artifacts/api-server/supabase/tests/go-print-pricing-schema.test.mjs artifacts/api-server/supabase/tests/go-print-pricing-api.test.mjs artifacts/api-server/supabase/tests/go-print-immediate-api.test.mjs
node node_modules/vite/bin/vite.js build --config artifacts/go-print-web/vite.config.ts
node artifacts/api-server/build.mjs
node artifacts/go-print-agent/build.mjs
```

Desde `artifacts/api-server`: `node --test tests/*.test.mjs`. Logs locales: `.cache/go-print-web-pilot.log`, `.cache/go-print-api-pilot.log`, `.cache/go-print-sql-pilot.log`. No se considera probado hardware por haber superado los adaptadores simulados.
