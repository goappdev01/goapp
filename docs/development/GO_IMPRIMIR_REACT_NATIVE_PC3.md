# GO Imprimir nativo · PC3 · primera conversión

Rama de GO APP desde `desarrollo`. Entrada **ADMIN → Módulos empresariales → GO Imprimir · DEMO**. Se exige un usuario OWNER en una sesión DEV y un origen de ensayo privado configurado. La interfaz es React Native y reutiliza GoPressable, la navegación GO y las posiciones, nombres y colores del modelo de cliente de GO Imprimir. El permiso de cámara se solicita para el QR de establecimiento. La pulsación larga declara GO IA deshabilitada en este ensayo.

## Recorrido implementado

El cliente incorpora de uno a tres PDF ficticios producidos por el sistema aislado. Cada archivo mantiene su configuración. La oferta viene del servidor. Orientación, tamaño, color, caras, papel, gramaje, acabado, copias, escala y selección de la única página de ensayo se aplican por separado. El servidor genera el precio y el PNG. La vista comprueba ámbito, configuración y revisión del artefacto. El resumen muestra los bloques y el precio de cada archivo y exige confirmar un posible recorte. El envío del pedido inmediato usa versión, precio y hash del servidor. Pedidos, reintentos, borrador y seguimiento se prueban contra la API de ensayo. El profesional accede con cuenta ficticia, revisa la cola y abre el detalle.

El catálogo nativo consume el escaparate, la foto y los estados de consulta y reserva del proveedor ficticio. Se comprueba cancelación y se conserva la compra deshabilitada.

La WebView anterior queda retirada. El nuevo paquete privado de ensayo **GO-Imprimir-DEMO-Nativa-API.zip** solo sirve la API y su PDF ficticio, sin interfaz web.

## Visualización en 8090

1. PC1 o PC2 mantienen su Metro DEV y el worktree de 8090 asignado a PC3. En el sincronizador existente, seleccionar `publishedRef=origin/codex/pc3-go-imprimir-react-native` y comprobar el SHA servido. Preservar 8088 y 8089.
2. En un equipo autorizado para ensayo, ejecutar el paquete privado de la API. Su servicio escucha en loopback. Comprobar `GET /demo/salud`. El origen HTTPS debe ser el Tailscale Serve autorizado con ACL de probadores. Usar 443 o 8443 sin activar Funnel. Conservar la API DEV de GO APP y configurar únicamente `EXPO_PUBLIC_GO_IMPRIMIR_DEMO_ORIGIN` con el origen HTTPS sin rutas ni credenciales en el `.env.local` ignorado de cada visor.
3. Verificar manifiesto, bundle iOS y SHA en 8090. Desde Expo Go, iniciar sesión OWNER en GO APP DEV y abrir **ADMIN → Módulos empresariales → GO Imprimir · DEMO**. Seleccionar el PDF de ensayo, cambiar dos configuraciones, comprobar vista y precio, enviar y abrir el panel profesional. Comprobar que un usuario sin OWNER no ve la entrada.

El backend, los documentos y el almacenamiento siguen separados de GO APP. Las credenciales de GO APP no se envían a la API de ensayo. La prueba local de integración usa HTTP de loopback y no es una prueba física de Expo Go.

## Pendientes

Quedan la segunda entrada desde el Landing, los QR privados y de recogida, las cuentas completas, el selector Expo para archivos privados, los recibos de aceptación visual nativos, la solicitud y presupuestos de recogida, el resto de destinos del panel profesional, configuración, tarifas, edición profesional de catálogo y conexión con los proveedores comerciales autorizados. Aceptación visual, iPhone, Windows, instalador firmado, validación de seguridad documental, ICE/TURN y contratos de fábrica se verifican por separado. Compra, cobro, liquidación, piloto e impresión física siguen cerrados.
