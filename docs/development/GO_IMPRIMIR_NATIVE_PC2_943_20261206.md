# PC2 — #943 — preparación de GO Imprimir nativo

Fecha: 06/12/2026. Solo desarrollo. No cierra la conversión completa ni inicia #921.

## Fuentes conservadas e integración aislada

- Revisión solicitada y contrastada en GitHub: `codex/pc3-go-imprimir-react-native`, `b4bb2c92d246e9967b60889fa814693c9df77ca9`.
- Base PC3: `f5f1df48abcc14bc4e3a83ab0489d1ec760074ee`; no contiene el desarrollo vigente `ad5993a9a40ceef2ebb278f0c2418302428aa260`.
- El sincronizador común exige que `origin/desarrollo` sea ancestro del `publishedRef`. No se ha relajado ni reprogramado ese control.
- Rama temporal de compatibilidad PC2: `codex/pc2-imprimir-native-943-compatible-20261206`, en worktree independiente. Merge de ambos historiales; rama PC3 intacta.
- Un único conflicto: `GoAdminDashboard.tsx`. Conserva el `leadingModule` actual, el cierre común, el refresco de permisos y la tarjeta GO Espacios; incorpora la tarjeta nativa GO Imprimir en ese mismo contenedor, sin restaurar el panel antiguo ni duplicar imports.
- Los cuatro componentes/adaptadores de GO Imprimir se reutilizan sin reconstruirlos. No importan WebView. No se integra en desarrollo o MAIN ni se despliega backend durante esta preparación.

## Pruebas y alcance de la evidencia

- TypeScript móvil completo correcto, reutilizando dependencias instaladas y las declaraciones API compiladas de fuentes idénticas a esta base. Configuración de chequeo temporal ignorada; sin cambios en versiones ni instalaciones.
- Pruebas dirigidas: **54 correctas, 2 omitidas**. Incluyen validación del origen HTTPS privado, transporte sin credenciales de GO APP, autorización administrativa y regresiones de paneles y cierre.
- Las dos pruebas de API independiente están omitidas porque falta el paquete. No se ha simulado un servidor para sustituir esa prueba.
- Inventario común: **132 ventanas, cero infracciones**. Se actualiza el inventario por la ventana nativa que ya aporta PC3.
- `git diff --check` correcto. Validación física iPhone/iPad y comunicación real con GO PRINT pendientes.

## Bloqueos externos comprobados

1. No se ha localizado `GO-Imprimir-DEMO-Nativa-API.zip` en las carpetas revisadas: Descargas, Escritorio, Documentos, OneDrive, adjuntos locales de Codex y D:/GO-PC2/Artifacts, Staging y Projects. No se afirma inexistencia global. La tarjeta #943 no tiene adjuntos. PC3 confirmó que su entorno no le permite entregar ni verificar ahora el ZIP, su SHA-256, comando o puerto. No se ha reconstruido ni sustituido el paquete.
2. Tailscale local está Running/Online y Serve no tiene configuración. La política efectiva local (`debug netmap`, solo lectura y sin guardar claves) contiene destinos IPv4/IPv6 completos, puertos 0–65535 y un conjunto amplio de fuentes tailnet. Esto no acredita una ACL limitada a los probadores autorizados. No se ha modificado la política ni activado Serve/Funnel. Es necesario confirmar las identidades/dispositivos y la ACL aplicable al puerto HTTPS elegido (8443) antes de publicar la API privada.

El propietario tiene solicitada la ubicación privada del paquete y la identificación/autorización de los probadores. No se le han pedido contraseñas, tokens ni claves.

## Servicios y datos conservados

- 8090 sigue con el checkout anterior y SHA `d7f1c8873cf6cecb4f47cc27e5fcb664cebb4cd5`.
- Nombre comprobado en manifiesto iOS: **GO APP 8090 TESO — PC2 — TABLET PC3**.
- API DEV de GO APP conservada; huella del proceso coincidente con la configuración previamente validada.
- No se ha escrito `EXPO_PUBLIC_GO_IMPRIMIR_DEMO_ORIGIN`: no existe todavía un origen HTTPS operativo verificado que deba configurarse.
- Se conserva el cambio previo no semántico de `expo-env.d.ts` del checkout original; no se ha sobrescrito ningún archivo en él.
- Sin cambios en 8088/8089, otros ordenadores, GO APP DB, producción, pilotos, cobros, gastos o fábrica.

## Secuencia pendiente, sin reemplazos simulados

1. Recibir el ZIP original por canal privado autorizado, contrastar hash con PC3 y revisar contenido/comandos, datos sintéticos, dependencias, destino de almacenamiento y escucha loopback antes de ejecutarlo. No apuntarlo a GO APP ni a producción.
2. Arrancar su API en el puerto original libre y comprobar `/demo/salud` en loopback.
3. Confirmar la ACL de probadores para 8443. Configurar únicamente Tailscale Serve hacia loopback, sin Funnel; verificar HTTPS y `/demo/salud` desde la red privada. Si falta autorización web de HTTPS, solicitar ese paso oficial al propietario.
4. Solo entonces asignar a 8090 la referencia compatible publicada y comprobada, conservando el checkout anterior como recuperación y el adaptador común. No asignar una referencia que falle la protección de base desarrollo.
5. Conservar configuración DEV existente y nombre del visor. Añadir únicamente `EXPO_PUBLIC_GO_IMPRIMIR_DEMO_ORIGIN` al `.env.local` ignorado correspondiente, sin credenciales, y reiniciar exclusivamente 8090 si la incorporación al bundle lo requiere.
6. Verificar manifiesto, bundle iOS, SHA JS/servidor, fuentes y comunicación real del cliente nativo con GO PRINT. Probar los dos casos de API pendientes contra el servidor aislado real, con datos ficticios.
7. Solicitar la prueba física: `exp://100.88.150.79:8090` → ADMIN → Módulos empresariales → GO Imprimir · DEMO (OWNER DEV). No declarar disponible hasta superar los pasos anteriores.

Referencias oficiales consultadas: [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve) y [control de acceso](https://tailscale.com/docs/features/access-control/acls). Serve aplica la política de acceso de la tailnet; que exista conectividad Tailscale no acredita por sí sola una lista autorizada de probadores.
