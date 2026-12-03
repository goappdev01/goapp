# GO Imprimir — autoconfiguración empresarial de impresoras

Continuación del piloto existente, 18/10/2026. Rama `codex/go-imprimir-agent5`. Sin integración, despliegue, cambios productivos ni impresión física. Conserva el motor económico, presupuestos especiales, cuarentena, estados y navegación orbital anterior.

## Qué está operativo

- Descubrimiento de Windows en lectura: nombre exacto de cola, modelo, puerto/conexión, clasificación USB/red cuando el dato permite determinarlo, estado comunicado, tamaños y dimensiones, color, orientación, doble cara, medios, límite de copias y bandejas de Print Schema. Una capacidad ausente o un error se muestran sin inventar valores. `online: null` significa conexión física no verificada, aunque la cola exista.
- Inventario autenticado por agente y negocio. Empresa → Configuración → Impresoras → Añadir impresora detectada permite actualizar el inventario y asociar una cola con sus datos. La asociación nace deshabilitada y sin perfiles certificados.
- Configuración compacta existente ampliada: productos/servicios asignados, formatos con dimensiones exactas y nombre comercial editable, relación papel → medio del controlador, orientación, borde de volteo, acabado, bandejas, papel cargado, gramaje, límites y prioridad. No hay cinco posiciones fijas ni tres bandejas fijas.
- Productos personalizados conservan precio completo, suplemento e independiente, precios en céntimos y prevención de cobro duplicado. Acabado es opcional; no se precarga ninguna oferta ni precio de papel brillante, mate o rugoso.
- El cliente selecciona vertical/horizontal de forma independiente de caras y volteo. Estas preferencias se conservan en el borrador, cálculo aceptado y manifiesto. Los documentos sin analizar siguen bloqueados; la miniatura es exclusivamente la del fixture blanco conocido.
- Selección automática y alternativa manual conservan compatibilidad primero, reglas por prioridad, impresora preferida por producto, prioridad del equipo e ID para desempatar. Se añade orientación/acabado y coincidencia de bandeja con formato, papel, gramaje y acabado. No se cambia la modalidad solicitada. Una bandeja sin ID de controlador o sin confirmación de carga no habilita distribución automática.
- Trabajo autorizado conserva huella de configuración del dispositivo y bandeja escogida. Cambios posteriores de configuración bloquean el trabajo pendiente; no sustituyen sus parámetros. Permanecen la exclusión por documento, concesión exclusiva, diario local, buzón durable y ausencia de reenvío físico automático.
- `Probar impresora`: prueba de comunicación y parámetros, sin documento ni envío a cola; resultado persistido por negocio y vinculado a la configuración comprobada. La solicitud física exige casilla explícita y devuelve bloqueo en esta versión. No se presenta un ticket validado como una hoja impresa.

## Seguridad y límites reales

El canal Windows actual es únicamente configuración saliente. **La CLI no imprime físicamente** ni toma trabajos del circuito de documentos. El adaptador separado conserva la interfaz de envío XPS con ticket y verificación de estado; falta un renderizador confiable PDF/JPEG/PNG → XPS y la autorización documental real. No se ha instalado un escáner ficticio ni un conversor que abra documentos en cuarentena.

Cada configuración comercial se contrasta con el inventario autenticado. El navegador no puede asignar `capability_source: driver`; los cambios relevantes invalidan evidencia previa. El agente confirma combinaciones mediante PrintTicket y rechaza cambios del controlador. Los gramajes declarados no equivalen a capacidades verificadas: sin extensión/mapeo fiable de fabricante se bloquean en Windows. El acabado del papel y el stock son declaraciones del operador, no lecturas físicas del dispositivo.

Medio folio requiere dimensiones y tamaño detectado que el empresario nombre así; no se convierte en A5. Los formatos fotográficos 100×150, 150×200 y 200×300 mm solo son modalidades comerciales si se configuran con tarifa/producto y un tamaño admitido real. Si el controlador no comunica dimensiones o selección de bandeja, esa capacidad queda pendiente, sin valores supuestos.

En este ordenador se leyeron seis colas locales/virtuales. No se asociaron ni se imprimió en ellas. Esta comprobación prueba detección Windows en el equipo de desarrollo; **no valida las cinco máquinas de la imprenta**.

## Persistencia y rutas nuevas

Migración versionada `20261018023712_go_print_device_inventory.sql`, generada mediante CLI. Solo aplicada a bases temporales de pruebas y a la demo PostgreSQL local identificada. Añade inventario/fecha/solicitud de actualización a `go_print_private.local_agents` y tabla `go_print_private.printer_checks`, con FK por negocio, petición idempotente e índice de pendientes. RLS forzada y sin permisos directos de anon/authenticated/service_role en la tabla nueva.

Rutas bajo `/api/go-print/businesses/:businessId`:

| Ruta | Acceso y función |
|---|---|
| POST `/printers/refresh` | Personal autorizado: solicitar actualización |
| POST `/printers/check` | Personal autorizado: prueba de parámetros o bloqueo físico explícito |
| GET `/agents/:agentId/configuration` | Agente autenticado: impresoras asociadas y pruebas pendientes |
| POST `/agents/:agentId/inventory` | Agente autenticado: publicar inventario |
| POST `/agents/:agentId/check` | Agente autenticado: registrar resultado sin impresión física |

GET/PUT `/operations` conserva control de versión, reglas y productos; ahora incluye inventarios y últimas pruebas solo para el personal. El catálogo público no recibe colas, puertos, credenciales ni inventario. Las rutas anteriores de presupuestos, tarifas, pedidos y seguridad permanecen.

## Equipos comunicados por Gregorio

Son notas de establecimiento, no perfiles habilitados ni nombres de cola Windows:

| Equipo comunicado | Información aportada, pendiente de contrastar |
|---|---|
| HP M1212 | Blanco y negro, red |
| DNP RX1 | Fotografía 10×15 cm, brillante, USB |
| DNP DS80 | Fotografía 15×20 y 20×30 cm, brillante, USB |
| Develop 258 | B/N y color, doble cara, vertical/horizontal, A3, varios gramajes; tres bandejas declaradas; conexión por detectar |
| HP M110 | Etiquetas de medio folio, dimensiones por confirmar, vertical/horizontal, USB |

Las notas aparecen solo en el entorno ficticio de revisión; ninguna máquina se registra automáticamente. En la imprenta hace falta ejecutar el agente bajo el usuario Windows que tiene las colas instaladas, asociarlas, revisar controlador/formatos/bandejas reales y declarar el stock. No hace falta cambiar código por cada impresora que use características estándar disponibles. Las funciones propietarias no expuestas por Print Schema pueden exigir un adaptador de fabricante.

## Pruebas y revisión

262 pruebas aprobadas: 89 web, 92 API/reglas/agente y 81 PostgreSQL. Se conservan las 250 anteriores y se añaden doce. Cubren asociación y permisos por negocio, inventario, cinco bandejas, dimensiones, orientación/volteo independientes, materiales y gramajes, prioridades, límites, comprobación sin spool, idempotencia de prueba, bloqueo físico, persistencia y RLS; también las regresiones anteriores de precios, cuarentena, limpieza y duplicados.

TypeScript de contratos/DB, API, web y agente; compilaciones de web/API/agente correctas. Advertencia de compilación ya existente: QR importado tanto de forma estática como dinámica; no es error de compilación.

Revisión de navegador: cliente a 390×844 mediante la dirección privada Tailscale, orientación horizontal, borde corto, 17 copias y precio del servidor comprobados. Captura local `.cache/go-print-orientacion-iphone.png`. La revisión automática impidió introducir credenciales ficticias en una pestaña nueva; la prueba visual autenticada del panel nuevo queda pendiente de autorización o de inicio de sesión personal. Las pruebas automatizadas del panel, autenticación, persistencia y permisos sí están ejecutadas. Se preservó la pestaña profesional anterior sin recargar ni perder posibles borradores.

Demo actual conservada en loopback 5190 y a través del puente Tailscale privado existente 5185:

- Cliente: `http://100.105.48.111:5185/imprimir/demo-gregorio`
- Empresa: `http://100.105.48.111:5185/imprimir/demo-gregorio/panel`
- En el PC actualizado: `http://127.0.0.1:5190/imprimir/demo-gregorio/panel`

El simulador ofrece una cola explícitamente ficticia, cuatro bandejas ficticias y tamaños de prueba. No simula seguridad de archivos. Tras guardar ajustes compatibles, `Consultar detección y pruebas` muestra el resultado del agente simulado. Las tarifas existentes se conservan.

Inicio, si ambos servidores estuvieran detenidos, desde la raíz y en terminales independientes:

```powershell
node artifacts/go-print-web/tools/demo.mjs
node artifacts/go-print-web/tools/pilot-demo.mjs
```

No reiniciar el primero durante la revisión: mantiene la base temporal y los objetos antiguos en memoria. El puente Tailscale existente se conserva. La disponibilidad física desde el iPhone debe comprobarse en Safari; se verificaron respuestas HTTP desde el ordenador por ambas direcciones.

## Pendiente presencial y de producción

Archivos de esta ampliación: nuevos `lib/api-zod/src/go-print/devices.ts`, `artifacts/go-print-agent/src/setup.ts`, `artifacts/go-print-web/src/printer-setup.tsx`, prueba `artifacts/api-server/tests/go-print-devices.test.mjs`, migración de inventario y este documento. Modificados los contratos/exports de operaciones, store/router de operaciones y cuota de transporte del router, adaptador/puente/CLI y README del agente, editor profesional, hoja inmediata y borrador de opciones del cliente, estilos limitados a los controles añadidos, demo auxiliar, pruebas web/integración existentes y enlace en la documentación del piloto. No se modificó la fórmula económica ni el frontend principal de GO.

Presencial: inventario real de las cinco colas, revisión de drivers, tamaños específicos y etiquetas, bandejas, papel y gramaje reales, estado de conexión y pruebas individuales autorizadas. Antes de cualquier envío físico: analizador/autorización documental fiable, renderizador local seguro y extensiones fiables para gramajes no expuestos. Después deben probarse salida física y estados reales por máquina; una aceptación en cola no demuestra impresión terminada.

Producción: instalación y protección del agente/credenciales, HTTPS, análisis documental fiable, almacenamiento privado y eliminación operativa, migraciones revisadas y autorización separada de despliegue. El piloto productivo con documentos reales no está terminado.

Fuentes técnicas: [Microsoft PrintCapabilities](https://learn.microsoft.com/en-us/dotnet/api/system.printing.printcapabilities?view=windowsdesktop-9.0), [validación de PrintTicket](https://learn.microsoft.com/en-us/dotnet/api/system.printing.printqueue.mergeandvalidateprintticket?view=windowsdesktop-9.0), [InputBin](https://learn.microsoft.com/en-us/dotnet/api/system.printing.printticket.inputbin?view=windowsdesktop-9.0), [RLS de Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security). La interpretación conservadora es bloquear parámetros no verificables.

