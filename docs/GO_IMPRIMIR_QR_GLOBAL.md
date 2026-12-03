# GO Imprimir — QR global, lectura y verificación

Estado local: revisión de continuidad del 19 de octubre de 2026. Rama `codex/go-imprimir-agent5`.

## Recuperación y cierre de la continuidad

Al reanudar ya estaban escritos los contratos, la migración, la autorización QR, el lector común, la generación de imágenes y sus conexiones con cliente, historial y profesional. También estaban corregidos el cierre del lector y la apertura de otra referencia en un panel profesional ya abierto. Se contrastaron los archivos y las fechas de los registros: 355 pruebas aprobadas, compilaciones posteriores a los cambios correspondientes y 10 pruebas QR de PostgreSQL aprobadas después de la última ampliación de ese fichero de pruebas.

En esta continuidad no fue necesario cambiar código, repetir las suites, reiniciar servicios ni crear pedidos. Se completó la comprobación de Configuración → QR en el navegador: imagen del establecimiento, enlace público correcto y acciones de guardar/compartir disponibles. Abrir y cerrar el lector devuelve a esa misma pantalla, restaura el foco y retira el bloqueo de la interfaz de fondo; sin desbordamiento horizontal a 390×844. Se restituyó el viewport y se cerraron únicamente las pestañas temporales de revisión.

La descarga PNG se intentó desde el control existente, pero el navegador automatizado no confirmó un evento de descarga. Por tanto, esa comprobación no se declara superada. El guardado y el menú nativo de compartir siguen pendientes de validación física; la cámara web en Safari requiere además el HTTPS privado descrito al final. Los servicios existentes y las rutas Cliente/Profesional respondieron mediante HTTP sin cambiar datos ni configuración.

## Circuitos implementados

Se reutilizan los enlaces privados, los tokens de lectura existentes, el catálogo público, las sesiones, el historial y las transiciones del pedido. No se crea una segunda clase de pedido ni se emiten nuevos accesos al visualizar un QR.

**Establecimiento:** el QR representa su enlace `/imprimir/<slug>`. Abre el catálogo validado por el servidor y permite imprimir como invitado. El profesional puede mostrarlo, guardar/compartir su imagen PNG y compartir/copiar el enlace desde las vistas de establecimiento existentes.

**Pedido invitado:** representa el acceso privado de lectura ya generado al crear el pedido. Se omiten los permisos de subida/modificación, el código de recogida, credenciales de cuenta y datos personales. El token opaco de lectura permanece en el fragmento del enlace, que no se envía como parte de la URL HTTP. Sigue siendo un acceso privado: quien conserve ese QR puede consultar ese pedido mientras su autorización esté vigente. No se presenta como contenido cifrado.

**Pedido de cuenta personal:** su historial ofrece una referencia al pedido que exige identidad autenticada y autorizada. Conocer los identificadores no concede acceso. Se reutiliza el sistema de cuentas de la entrega anterior, sin simular cuentas en la demo.

La creación de un borrador de impresión inmediata no habilita el QR. Debe existir confirmación válida mediante el cálculo y la instantánea económica del servidor. Tras confirmar, se muestra directamente la ficha con su QR; la hoja de documentos queda limpia para poder iniciar otro pedido. Las solicitudes válidas para recoger conservan su seguimiento aunque aún estén pendientes de valoración o aceptación: el QR no confirma precio, capacidad, horario ni entrega.

La imagen y los enlaces se recuperan desde los accesos autorizados de la sesión o desde el historial personal. La visualización repetida no cambia el token, no crea otro pedido y no vuelve a confirmar el importe.

## Un lector común

Cliente y Profesional utilizan `QrLauncher` y `QrReader`, con una sola entrada «Leer QR» en la barra de herramientas del contexto correspondiente.

- Una pulsación abre el lector y solicita exclusivamente vídeo de la cámara trasera cuando el navegador lo permite; nunca micrófono.
- La lectura se realiza localmente con `jsqr@1.4.0`, cargado bajo demanda. No se envían fotogramas a servicios externos ni se conservan grabaciones.
- Se reconocen únicamente enlaces del mismo origen de GO Imprimir, con rutas y campos admitidos. Se rechazan destinos externos, esquemas ejecutables, campos duplicados y formatos ajenos. Los enlaces antiguos de gestión se reconocen sin reenviar sus secretos de control o recogida al resolutor QR.
- Cada lectura se detiene antes de abrir el destino; el cierre cancela la cámara, incluidos permisos concedidos después de cerrar, y no admite resultados de decodificación tardíos.
- Se ofrecen mensajes breves ante cámara denegada, ausente, incompatible o conexión insegura. El vídeo vacío se oculta cuando no hay cámara disponible.
- «Abrir enlace copiado» usa el portapapeles solo por petición expresa. Si no está disponible, se indica abrir el enlace recibido desde Mensajes, Mail o Cámara, sin introducir códigos ni escribir enlaces en formularios.
- Un enlace válido abierto directamente se procesa sin pedir otro escaneo.
- El lector utiliza una capa global fuera de los paneles, navegación flotante común, foco delimitado, Escape y devolución del foco al control de origen.

La generación PNG también es común (`QrCode`) para establecimiento y pedido. Al pulsar guardar/compartir se usa el menú nativo de archivos cuando existe soporte; como alternativa, se prepara la descarga PNG. Los enlaces conservan sus mecanismos habituales de guardado y copia.

## Autorización y apertura profesional

El servidor comprueba la identidad con la infraestructura existente y el permiso empresarial vigente. En modo profesional no utiliza el token de invitado contenido en un QR para sustituir la autorización de empresa.

Una referencia profesional abierta sin sesión conserva únicamente la localización del pedido y conduce al acceso. Después del inicio de sesión autorizado abre su ficha directamente. También se contempla la apertura de otra referencia en una ventana profesional ya abierta. Un pedido de otro establecimiento no se muestra por disponer de su identificador o de un QR de cliente.

Los listados habituales de la empresa y el historial personal siguen disponibles sin escanear. Una caducidad o revocación del enlace no elimina la titularidad autenticada ni el historial autorizado.

## API y persistencia

Rutas nuevas dentro de `/api/go-print`:

| Ruta | Función |
| --- | --- |
| `POST /qr/resolve` | Reconoce el destino, valida catálogo o autorización y devuelve una referencia mínima. No modifica el pedido. |
| `GET /businesses/:businessId/orders/:orderId/qr` | Comprueba autorización, confirmación aplicable, caducidad y revocación antes de mostrar el QR. |
| `POST /businesses/:businessId/orders/:orderId/qr/revoke` | Revoca el acceso privado bajo autorización de control o profesional; repeticiones no generan operaciones adicionales. |

Los errores y respuestas no incluyen el QR original ni secretos innecesarios. Se mantienen `no-store`, `no-referrer`, validación estricta y límites de peticiones. El registro HTTP existente no registra cuerpos ni cabeceras de autorización; no fue necesario modificarlo.

Migración nueva, creada con Supabase CLI:

`artifacts/api-server/supabase/migrations/20261018182410_go_print_qr_access.sql`

Añade `access_expires_at` y `access_revoked_at` a `go_print_private.order_secrets`. No crea otra tabla de usuarios, pedidos o tokens. Conserva `FORCE RLS` y el aislamiento por `business_id`; únicamente concede al rol interno la actualización de la columna de revocación.

La vigencia inicial de enlaces privados es de 30 días desde la creación del pedido. Los enlaces antiguos no reciben 30 días adicionales al aplicar la migración. La revocación invalida el QR y los enlaces privados del invitado, incluidos los de gestión. No altera el pedido, sus precios o sus documentos. En Profesional hay una acción independiente con confirmación expresa para revocar tanto pedidos inmediatos como de recogida.

La autorización de una cuenta o del personal sigue comprobándose aparte. No se adivinan ni reconstruyen tokens privados desde sus hashes. La caducidad de documentos y sus mecanismos de eliminación continúan siendo independientes; un QR no amplía la retención de los originales.

La migración se ejecutó en PostgreSQL temporal de pruebas y en la base ficticia local ya identificada por la herramienta de demo. **No se aplicó a producción.** Un servidor sin la migración no debe presentar el QR como disponible.

## Recogida y entrega

El escaneo solo localiza y abre el pedido autorizado. No marca recogida ni entrega y no ejecuta impresión física.

Cuando el pedido de recogida está preparado y la API permite su transición, el profesional dispone de «Confirmar recogida». Se reutiliza la transición `entregado`, con la versión esperada del pedido, bloqueo transaccional y condiciones existentes. Dos confirmaciones simultáneas no producen dos entregas. La actualización aparece en el seguimiento cliente.

Solo se utilizan las modalidades existentes: impresión inmediata y recogida en establecimiento. No se ha implementado ni simulado reparto a domicilio.

## Validación

**355 pruebas aprobadas**, sin fallos ni pruebas omitidas en la validación final:

- Web: 167.
- API: 89.
- PostgreSQL nativo temporal: 99, incluyendo 10 del circuito QR.

TypeScript de web y API, compilación Vite y compilación API: correctos. El lector se carga bajo demanda y la compilación final no presenta el aviso anterior de importaciones QR duplicadas.

Las pruebas QR comprueban:

- Referencias públicas, privadas y de cuenta; ausencia de credenciales de control en QR y navegación profesional.
- Decodificación real de píxeles de un QR sintético mediante jsQR.
- Cámara permitida simulada, denegada, ausente, insegura, cierre pendiente y activo, doble lectura y resultados tardíos.
- Rechazo de enlaces externos o malformados, identidad ajena, empresa distinta, caducidad y revocación.
- Conservación de credenciales profesionales cuando existe también una sesión personal, y descarte de respuestas de la cuenta anterior.
- QR estable, sin creación de pedidos o cambios de versión al consultarlo repetidamente.
- Borrador inmediato sin QR, confirmación ficticia válida y mantenimiento de cuarentena.
- Revocación explícita de impresión inmediata y recogida, idempotencia y límites de RLS.
- Recogida preparada: escaneo sin transición, confirmación explícita, dos peticiones simultáneas con una sola entrega e historial autorizado posterior.

La prueba completa de recogida utiliza únicamente documentos y metadatos sintéticos dentro de PostgreSQL temporal; no habilita un analizador ficticio en el producto.

Comprobaciones en navegador contra la demo privada:

1. Apertura y cierre del lector en Cliente, mensaje correcto de HTTPS y recuperación de la pantalla de origen. Se detectó y corrigió una invocación incorrecta de las funciones de animación del navegador al cerrar; su regresión queda cubierta.
2. Lector adaptado a 320×667, 390×844, 430×932, 768×1024 y 1280×800, sin desbordamiento horizontal ni controles de retorno fuera del viewport.
3. Selector nativo con un único PDF ficticio en blanco, opciones ya publicadas, precio del servidor, confirmación y aparición automática del QR.
4. Recarga, recuperación del pedido invitado y comparación de la imagen QR: idéntica; no se creó otro pedido al recuperarlo.
5. Referencia profesional sin credenciales, solicitud de acceso y apertura directa de la ficha correcta después del acceso local ficticio.

Las pruebas de cámara son simuladas y la decodificación de píxeles es automatizada. Las comprobaciones de navegador son de viewport; no equivalen a una prueba física con la cámara, barras y menú de compartir de Safari/iPhone.

Comandos principales:

```powershell
node --test --test-reporter=spec artifacts/go-print-web/tests/*.test.mjs
node --test --test-reporter=spec artifacts/api-server/tests/go-print*.test.mjs
node --test --test-reporter=spec artifacts/api-server/supabase/tests/go-print*.test.mjs
node node_modules/typescript/bin/tsc -p artifacts/go-print-web/tsconfig.json --noEmit
node node_modules/typescript/bin/tsc -p artifacts/api-server/tsconfig.json --noEmit
node artifacts/go-print-web/node_modules/vite/bin/vite.js build --config artifacts/go-print-web/vite.config.ts
node artifacts/api-server/build.mjs
```

## Demo y dependencias reales

La demo continúa en `127.0.0.1:5190`, detrás del puente privado de Tailscale en `100.105.48.111:5185`:

- [Cliente](http://100.105.48.111:5185/imprimir/demo-gregorio)
- [Profesional](http://100.105.48.111:5185/imprimir/demo-gregorio/panel)

Se actualizó únicamente el proceso de la demo 5190. El proceso base 5185 y el puente privado permanecen intactos. Una comparación de hashes y recuentos antes y después del reinicio confirmó la conservación de los 16 pedidos previos, tarifas, opciones, configuración y archivos. Después se añadió un pedido ficticio nuevo mediante el recorrido de navegador descrito. No se pulsó «Imprimir» ni se accionó una máquina física.

El arranque local del piloto aplica la migración únicamente tras comprobar que utiliza la base ficticia de este worktree. Al reconectar el simulador conserva su configuración, sin reprovisionar impresoras ni reenviar capacidades por el simple reinicio. El arranque de la demo base nueva también incorpora la migración QR.

Dependencias pendientes:

1. **Cámara web en el iPhone:** la dirección actual es HTTP. [getUserMedia requiere un contexto seguro](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia). Para usar el lector dentro de Safari hace falta un origen HTTPS privado con certificado válido y autorización de los dispositivos. No basta cambiar `http` por `https`. No se modificaron Tailscale, firewall, certificados ni permisos globales. Los enlaces y QR abiertos por la cámara del sistema siguen utilizando su acceso privado habitual.
2. **Prueba física:** confirmar cámara, permisos y guardar/compartir en el iPhone real cuando exista ese HTTPS privado. La aplicación gestiona su ausencia sin fingir lectura.
3. **Cuentas personales:** la integración QR con el historial está escrita y protegida, pero el registro, correo y backend de cuentas siguen pendientes de activación y comprobación real según `GO_IMPRIMIR_CUENTAS_HISTORIAL.md`. No se simuló una cuenta personal ni un historial real en esta demo.
4. **Documentos y producción:** continúan pendientes el análisis y renderizado seguros y la validación de impresoras físicas. Los documentos desconocidos permanecen bloqueados. La migración e integración en un entorno productivo requieren la autorización correspondiente.

## Archivos de esta intervención

Contratos y API:

- `lib/api-zod/src/go-print/qr.ts` — nuevo.
- `lib/api-zod/src/go-print/index.ts`.
- `artifacts/api-server/src/go-print/store.ts`.
- `artifacts/api-server/src/go-print/router.ts`.
- `artifacts/api-server/supabase/migrations/20261018182410_go_print_qr_access.sql` — nueva.

Web:

- `artifacts/go-print-web/src/qr-links.ts` — nuevo.
- `artifacts/go-print-web/src/qr-camera.ts` — nuevo.
- `artifacts/go-print-web/src/qr.tsx` — nuevo.
- `artifacts/go-print-web/src/order-access.tsx`.
- `artifacts/go-print-web/src/main.tsx`.
- `artifacts/go-print-web/src/public.tsx`.
- `artifacts/go-print-web/src/staff.tsx`.
- `artifacts/go-print-web/src/accounts.tsx`.
- `artifacts/go-print-web/src/api.ts`.
- `artifacts/go-print-web/src/session-orders.ts`.
- `artifacts/go-print-web/src/types.ts`.
- `artifacts/go-print-web/src/shared.tsx`.
- `artifacts/go-print-web/src/styles.css`.
- `artifacts/go-print-web/package.json` y `pnpm-lock.yaml` — jsQR fijado en 1.4.0.

Pruebas y demo:

- `artifacts/go-print-web/tests/qr.test.mjs` — nuevo.
- `artifacts/api-server/supabase/tests/go-print-qr.test.mjs` — nuevo.
- `artifacts/go-print-web/tools/pilot-demo.mjs`.
- `artifacts/go-print-web/tools/demo.mjs`.
- `docs/GO_IMPRIMIR_QR_GLOBAL.md` — este informe.

Los registros y utilidades de comprobación temporal se mantienen en `.cache`, excluida de Git. Se conservaron los cambios anteriores del worktree.

No se modificaron tarifas, reglas económicas, cuarentena, el agente Windows, GO principal ni otros worktrees. Sin commit, merge, push, despliegue ni migración productiva.
