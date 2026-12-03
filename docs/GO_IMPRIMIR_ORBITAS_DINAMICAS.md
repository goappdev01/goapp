# GO Imprimir: órbitas dinámicas y pedidos autorizados

Reanudación: 18 de octubre de 2026. Rama `codex/go-imprimir-agent5`.

## Trabajo recuperado

La experiencia anterior, el motor de tarifas, las opciones por archivo, el envío inmediato, los presupuestos y el panel profesional estaban implementados. Se recuperaron tres módulos parciales (`order-access.tsx`, `order-overview.tsx`, `session-orders.ts`) que todavía no estaban conectados a las pantallas. Se han completado y reutilizado; no se han duplicado endpoints, tablas ni contratos del servidor.

## Comportamiento final

| Acción | Disponibilidad y resultado |
| --- | --- |
| GO | Siempre. Toque corto: selector nativo múltiple. Se conserva la deduplicación. Pulsación larga: reserva de IA con estado de indisponibilidad; no inicia una impresión. |
| Documentos | Siempre. Sin archivos abre el selector; con archivos muestra su lista, selección, eliminación, adición y acceso a las opciones individuales. |
| Opciones | Solo con documentos. Modalidades publicadas, independientes por archivo. Si no hay servicios disponibles, comunica ese bloqueo real; no hay campos vacíos ni botón sin respuesta. |
| Copias | Solo con documentos. Cantidad por archivo y controles táctiles existentes. |
| Revisar | Solo con documentos. Opciones, cantidades, importe del servidor y bloqueos. Único GO de confirmación inmediata. El circuito para recoger se inicia aquí, conservando el borrador inmediato y permitiendo regresar. |
| Seguimiento | Solo con pedidos cuyo acceso se ha comprobado. Abre Mis pedidos, activos primero e historial después. |
| Recogida | Solo con pedidos de recogida pendientes. Lista directamente sus condiciones; no inicia otro pedido ni muestra formularios vacíos. Las respuestas antiguas sin `fulfilment_mode` conservan su circuito de recogida mediante la fecha solicitada prevista en su contrato. |

Los satélites visibles se distribuyen equidistantemente. La altura se calcula a partir de los círculos presentes, sin reservar huecos, manteniendo el núcleo mayor, los colores, los nombres, el posicionamiento inferior, las áreas seguras y el espacio de trabajo desplazable. Las rutas internas permanecen disponibles para los enlaces y operaciones existentes.

El profesional entra directamente en los trabajos autorizados tras iniciar sesión. Los listados se agrupan según los estados reales y muestran fecha, modalidad, precio del servidor y estado con texto y color. La búsqueda filtra los trabajos ya autorizados sin exigir códigos. Se conservan los detalles, presupuestos, transiciones, gavetas, tarifas, productos, impresoras y reglas. El endpoint anterior de búsqueda por código permanece intacto; no es necesario para acceder al listado propio.

## Privacidad y recuperación

- Mis pedidos reúne únicamente accesos de esta pestaña y establecimiento. El servidor vuelve a autorizar cada pedido al recuperar el listado, al recuperar foco y cada 30 segundos mientras la vista cliente está activa. Nunca se consulta una cola empresarial con credenciales de invitado.
- `sessionStorage` guarda como máximo 20 accesos durante 24 horas, sin metadatos de pedidos, nombres de archivos ni documentos. Es una ayuda de recuperación de la pestaña, no una biblioteca ni una cuenta. Ese plazo no sustituye la autorización o retención del servidor. Los fallos temporales de red no borran el acceso guardado ni convierten datos sin autorizar en un pedido visible.
- Cerrar sesión profesional o elegir Olvidar accesos guardados limpia los accesos de la sesión de esta pestaña. Se invalidan las recuperaciones pendientes para evitar que restauren una sesión cerrada. No se cancela ni elimina el pedido del establecimiento.
- Se han eliminado los campos para pegar enlaces, las áreas de texto con tokens y los identificadores técnicos visibles de los listados. Los enlaces recibidos abren el pedido directamente, incluidos cambios de fragmento sin recargar toda la aplicación. El fragmento se retira de la barra de direcciones inmediatamente y las peticiones conservan `no-store` y `no-referrer`.
- Guardar/compartir y copiar son acciones explícitas. Cuando el navegador HTTP privado no admite compartir ni portapapeles, se descarga un archivo de texto con el enlace privado para conservarlo. No se envía automáticamente a terceros.
- El QR contiene un enlace con un token aleatorio de lectura limitado a ese pedido; **es un acceso privado que debe custodiarse**. No incluye credenciales de cuenta, permisos de modificación/subida, código de recogida ni datos personales. No se presenta como cifrado del contenido del QR. Al abrirlo se comprueba el alcance en el servidor. No sustituye la autorización profesional ni concede permisos administrativos.
- El historial utiliza metadatos autorizados. No prolonga la conservación de los originales. Los documentos caducados se indican como tales y no tienen descarga; no se ofrece reutilizar archivos ausentes ni documentos desconocidos.

## Validación realizada

- 137 pruebas web aprobadas: las 112 existentes más 25 de esta intervención. Solo se ha actualizado la expectativa anterior de seguimiento/recogida vacíos, sustituida expresamente por la nueva instrucción. No se han eliminado comprobaciones de seguridad.
- 76 pruebas de API aprobadas: permisos, formatos, cuarentena, tarifas, distribución, dispositivos e idempotencia. No se han cambiado archivos de backend ni del agente; los 20 archivos protegidos comprobados mantienen sus hashes.
- TypeScript y compilación Vite correctos. Vite avisa de que QR se importa también desde el panel y comparte el mismo paquete; no impide compilar.
- Navegador de escritorio con ventanas de contenido de 375×667, 390×844, 430×932, 768×1024 y 1280×800. Comprobada ausencia de desbordamiento horizontal y conservación del resumen al cambiar tamaño.
- Recorrido real contra la demo local: dos PDF ficticios; primer archivo A4/BN/vertical/una cara/17 copias, segundo A3/color/horizontal/doble cara/1 copia; total devuelto por el servidor, confirmación única, limpieza de la hoja, aparición de Seguimiento, recuperación tras recargar, copia del acceso, QR visible y enlace de solo lectura. Sin envío físico a impresoras.
- Enlace con token inválido rechazado sin revelar el pedido. Acceso antiguo de recogida recuperado con fecha solicitada, hora confirmada pendiente y documento en cuarentena. Inicio de sesión profesional, listado agrupado, búsqueda por modalidad y limpieza de accesos al cerrar sesión comprobados en navegador.
- Los estados finalizados, cancelados, grupos vacíos, caducidad de accesos guardados, respuestas 401/403/404/410, carreras de versiones, límites de geometría y desaparición de las órbitas al quedar sin documentos se comprueban con pruebas automatizadas. No se ha provocado una caducidad real de un enlace del servidor ni eliminado pedidos de la demo para probarla.

Estas comprobaciones de tamaño no equivalen a una prueba física de Safari/iPhone con sus barras y teclado reales. Esa revisión permanece pendiente.

## Dependencias reales

1. No existe todavía un listado de pedidos personales por cuenta ni una biblioteca web autorizada de documentos reutilizables. No se han simulado. El historial cliente actual corresponde a accesos privados comprobados de esta sesión; el profesional utiliza el listado empresarial existente, limitado por la API a los 100 pedidos más recientes.
2. El catálogo público no proporciona nombre comercial ni dirección de recogida. Se identifica «Esta imprenta» sin inventar un nombre o domicilio. No se activa entrega a domicilio ni reparto: el backend actual admite impresión inmediata y recogida.
3. Continúan pendientes el analizador real y el renderizado seguro de documentos. Los archivos desconocidos siguen en cuarentena, sin apertura, descarga ni impresión. La demostración económica usa exclusivamente los PDF ficticios reconocidos por el entorno de pruebas.
4. La conexión física con impresoras y la validación presencial siguen requiriendo el agente autorizado y controladores reales. No se ha accionado ninguna impresora ni conectado IA externa.

## Archivos de esta intervención

Modificados en `artifacts/go-print-web/src/`: `public.tsx`, `client-actions.tsx`, `orbital.tsx`, `staff.tsx`, `immediate.tsx`, `main.tsx`, `styles.css`, `types.ts`.

Nuevos/completados en esa carpeta: `order-overview.tsx`, `order-access.tsx`, `session-orders.ts`, `orbital-layout.ts`.

Pruebas: nuevo `artifacts/go-print-web/tests/dynamic-orders.test.mjs` y expectativa de estados vacíos actualizada en `client-actions.test.mjs`.

Documentación: este archivo. Los recursos compilados de `artifacts/go-print-web/dist` se regeneran para la demo. Las herramientas y registros de comprobación quedan en `.cache`; no forman parte del producto.

## Demo

- Cliente: <http://100.105.48.111:5185/imprimir/demo-gregorio>
- Profesional: <http://100.105.48.111:5185/imprimir/demo-gregorio/panel>
- Ambos dispositivos deben seguir conectados a Tailscale. Recargar Safari para obtener la nueva versión.
- Se conserva la demo local y su puente privado existentes. No se modifican sus reglas de acceso ni se reinicia el proceso que mantiene sus documentos ficticios.

No se han realizado migraciones, commit, merge, push ni despliegue.
