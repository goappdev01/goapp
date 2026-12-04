# GO Imprimir DEMO dentro de GO APP

## Alcance

La entrada **ADMIN → MÓDULOS → GO Imprimir · DEMO** se habilita en Expo Go con un propietario verificado y un origen privado configurado. Abre el módulo independiente de GO Imprimir dentro de una WebView y permite regresar a MÓDULOS. El anfitrión debe responder con el marcador exacto de la demo de la Orden 24 antes de que se monte la vista. Solo se permite navegar por las pantallas de impresión del mismo origen.

GO APP conserva su API DEV confirmada. La WebView no recibe la sesión, tokens, cookies ni identificadores de GO APP. El anfitrión de GO Imprimir usa la compilación, la API y el PDF ficticio de su propia demostración. La restricción de dispositivos y usuarios autorizados en la red privada es independiente del control OWNER que muestra la entrada.

## Activación en PC1 y PC2

1. Usar el worktree de visualización **8090** ya asignado a PC3. Configurar el sincronizador existente en modo `published`, desde `desarrollo`, con `publishedRef=origin/codex/pc3-go-imprimir-expo-demo`. No cambiar los worktrees de 8088 y 8089.
2. En un equipo autorizado para el servicio de ensayo, ejecutar el paquete privado **GO-Imprimir-DEMO-Orden24-Expo.zip** que entrega PC3. El servidor escucha en loopback. Verificar que la red privada permite acceso solo al propietario y a los operadores autorizados. Usar HTTPS válido de Tailscale Serve y comprobar GET `/demo/salud`. El origen admitido termina en `.ts.net` con puerto HTTPS 443 o 8443. Reservar un puerto dedicado libre si el origen comparte equipo con otro servicio. Mantener Tailscale Funnel deshabilitado. El paquete se entrega por canal privado.
3. En el `.env.local` ignorado de **cada 8090**, conservar el `EXPO_PUBLIC_API_URL` DEV ya verificado y añadir `EXPO_PUBLIC_GO_IMPRIMIR_DEMO_ORIGIN` con el origen HTTPS confirmado. No incluir ruta, credenciales, parámetros ni fragmento. Reiniciar únicamente el 8090 del worktree de visualización después de modificar el entorno.
4. Comprobar el manifiesto, el bundle iOS y la identidad de la rama y SHA con el mismo procedimiento de Metro DEV de PC1. Abrir **Expo Go → enlace privado de ese 8090 → ADMIN → MÓDULOS → GO Imprimir · DEMO**. Comprobar PDF ficticio, opciones, vista, total, envío y recepción en el panel. Volver a MÓDULOS. Repetir con un usuario sin OWNER y comprobar que la tarjeta está oculta.

## Aceptación y servicios

Antes de ampliar el acceso fuera de la demostración, Nelson debe indicar el origen autorizado de GO Imprimir y el contrato para verificar usuario, empresa, alcance, caducidad y protección contra repetición. También debe confirmar los recursos aislados de identidad, almacenamiento y procesamiento documental, ICE/TURN y la referencia del instalador Windows firmado. Las pruebas físicas y la aceptación del piloto conservan sus propios requisitos. Los mecanismos de cobro, liquidación e impresión física permanecen deshabilitados en la demo.
