# GO Imprimir — una órbita, una función

18/10/2026. Corrección sobre el frontend existente, rama `codex/go-imprimir-agent5`, mismo worktree. No hay cambios de backend, contratos, tarifas, migraciones, autenticación, impresión física ni servicios externos.

## Antes y después

| Acción | Antes | Ahora |
|---|---|---|
| GO corto | Limpiaba estado y abría la hoja completa; había que pulsar Subir archivo | Abre el selector nativo múltiple directamente. Solo incorpora la selección al confirmarla; cancelar conserva la sesión. Selecciones repetidas no duplican accidentalmente los archivos |
| GO largo | Abría un espacio de IA desconectada con borrador y controles sin servicio | Mantiene el umbral de 510 ms. Muestra únicamente IA no disponible y Volver; no abre el selector ni ejecuta impresión |
| Documentos | Hoja completa de impresión | Lista y selección de archivos, eliminación y añadir documentos. Opciones y copias se conservan por identidad del archivo. Sin documentos inicia el selector directamente, sin panel vacío |
| Opciones | La misma hoja completa, con subida y confirmación | Configuración del archivo seleccionado: tamaño, color, orientación, caras/volteo y papel; productos, gramajes y acabados solo si están publicados. Sin documentos no abre un panel. No expone la asignación física de bandejas al cliente |
| Copias | La misma hoja completa | Solo selector de documento y cantidad con −, campo numérico y + táctiles. No tiene subida, opciones ni confirmación |
| Revisar | La misma hoja de edición/subida | Resumen de todos los documentos, selecciones y cantidades. Precio y desglose proceden exclusivamente del servidor. Única confirmación GO de Imprimir ahora; permanece bloqueada si faltan datos, seguridad, cálculo o autorización de confirmación |
| Seguimiento | Formulario vacío con instrucciones técnicas o detalle reutilizado en otras órbitas | Pedidos autorizados de la sesión, identificados por sus documentos, estado y detalle. Sin pedidos, recuperación específica mediante diálogo de enlace privado, sin lista vacía ni formulario de impresión |
| Recogida | Introducción mezclada con la hoja genérica inmediata | Lista exclusiva de pedidos para recoger con fecha solicitada y confirmada. Nuevo pedido para recoger es una acción explícita y diferenciada cuando existe servicio configurado. Su envío se llama Solicitar recogida. No utiliza la confirmación GO inmediata |

## Estado, privacidad y seguridad

- La navegación principal mantiene los seis satélites, nombres, tonos y posiciones; el núcleo es la séptima acción. La posición inferior móvil se conserva. Al abrir una función, la constelación compacta queda completa encima del panel, sin superposición con la cabecera.
- Los borradores de impresión inmediata y recogida conservan por separado archivos, selección, opciones y cantidades. Al enviar un pedido inmediato se limpia su hoja; el pedido queda en Seguimiento. Cambiar de órbita no reconstruye los datos ni los sustituye por los del documento seleccionado anteriormente.
- Se utiliza el motor de preparación, subida, selección, cálculo y confirmación ya existente. Continúan la exclusión de envíos concurrentes, el hash de cálculo, los conflictos de versión y la aceptación económica en servidor. El navegador no calcula un precio comercial propio.
- Se mantienen los presupuestos especiales y la modificación/confirmación de solicitudes de recogida existentes. En el detalle, las acciones económicas aparecen cuando son pertinentes y los bloqueos de análisis se muestran sin repetir fechas y códigos técnicos en la vista inicial.
- La lista de seguimiento contiene únicamente pedidos recibidos o abiertos con enlaces autorizados en esta sesión. No se consulta una lista global del establecimiento ni se guarda una biblioteca permanente. Los enlaces nuevos se validan por origen, imprenta, business_id y forma del token; el servidor debe autorizar su consulta antes de incorporarlos a la sesión.
- La deduplicación de selección utiliza metadatos del archivo para evitar repeticiones del selector. No lee contenido, interpreta PDFs ni pretende ser un análisis de seguridad.
- Sin análisis real, los archivos desconocidos siguen en cuarentena: sin miniaturas, apertura, descarga o impresión. El fixture blanco reconocido solo permite la simulación ya existente. El agente Windows, los permisos profesionales y las tarifas no se modifican.
- Sin configuración publicada no se ofrecen modalidades o creación de recogida imposibles. Los papeles adicionales y los productos independientes conservan sus precios y unidades del servidor, sin inventar materiales ni importes.

## Validación

279 pruebas: 106 web, 92 de API/reglas/agente y 81 de PostgreSQL temporal. Se conservan las 262 anteriores y se añaden 17 pruebas de acciones, estados vacíos, selección, deduplicación, restricciones de catálogo, resumen, precio del servidor, cuarentena, separación de recogida, recuperación privada y núcleo de IA desconectado. No se han debilitado las pruebas previas.

TypeScript web y compilación correctos. La advertencia ya existente del import estático/dinámico de QR no impide la compilación. Las regresiones del servidor y agente Windows se ejecutan con simuladores y bases temporales, sin impresoras físicas.

Comprobaciones en navegador a 390×844:

1. Sin archivos ni pedidos: Opciones, Copias y Revisar no abren paneles. Documentos/GO inician selección; Seguimiento permite recuperar un enlace; Recogida ofrece únicamente iniciar su circuito.
2. GO corto abrió el selector nativo múltiple sin pantalla intermedia. Se cargó un PDF ficticio local.
3. Primer archivo: A4, blanco y negro, vertical, una cara y 17 copias. Segundo fixture: A3, color, horizontal, una cara y una copia. Al volver al primero mantenía sus 17 copias y opciones.
4. Revisar mostró el total 2,10 € calculado por el servidor con las tarifas de demostración existentes; se confirmó el pedido ficticio, se limpió la sesión de archivos y el pedido permaneció en Seguimiento. Es un ejemplo de prueba, no una tarifa comercial nueva.
5. Solicitud ficticia de recogida con fecha deseada 19/10/2026 12:00: registrada, fecha confirmada vacía y documento en cuarentena. No se prometió plazo ni importe cerrado.
6. Se recuperó ese pedido en una sesión nueva mediante su enlace privado; solo se mostraron sus datos después de la respuesta autorizada del servidor.
7. Se comprobó geométricamente el panel: constelación de y=70 a y=340 y panel desde y=344, sin solapamiento.
8. En la compilación final, el núcleo largo abrió únicamente IA no disponible; Volver recuperó el mismo pedido. En la pantalla principal de 390×844, Recogida termina en y=830,5 y la constelación queda completa dentro del viewport. Opciones, Copias y Revisar sin documentos no abrieron contenido; la creación explícita de recogida mostró Solicitar recogida, sin GO inmediato ni biblioteca ficticia.

La prueba de navegador usa el viewport de iPhone; no controla Safari del dispositivo físico. La revisión final en Safari debe hacerse desde el iPhone. No se adjuntan capturas a la respuesta del usuario.

## Archivos

- Nuevo `artifacts/go-print-web/src/client-actions.tsx`: política de acciones, deduplicación, parser de recuperación y vistas específicas.
- `public.tsx`: conexión de cada órbita, selector nativo, estado individual, borradores separados e historial autorizado de sesión.
- `orbital.tsx`: acción directa opcional de órbitas y estado breve de IA para el cliente. El panel profesional conserva su comportamiento.
- `guided-order.tsx`: etiqueta de envío y ocultación opcional de biblioteca no operativa para el circuito de recogida.
- `styles.css`: controles y textos legibles, cantidades táctiles, recuperación y avisos que no desplazan la órbita móvil.
- `shared.tsx`: mensajes comprensibles para enlaces privados inválidos o sin autorización.
- Nuevo `tests/client-actions.test.mjs`: 17 pruebas adicionales.

## Demo

El servidor auxiliar existente continúa sirviendo la compilación actualizada, sin reiniciar la base temporal ni el puente Tailscale:

- Cliente iPhone: `http://100.105.48.111:5185/imprimir/demo-gregorio`
- Panel: `http://100.105.48.111:5185/imprimir/demo-gregorio/panel`
- PC actualizado: `http://127.0.0.1:5190/imprimir/demo-gregorio`

Usar documentos ficticios. No hay commit, merge, push, despliegue ni migración productiva.
