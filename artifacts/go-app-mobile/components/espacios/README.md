# GO Espacios · DEMO aislada

Worktree: `C:\Users\Usuario\.codex\worktrees\go-espacios-demo\goapp`.
Los cambios del módulo se mantienen en una rama aislada y no habilitan su
publicación comercial. Esta guía describe el Metro 8089 de PC1; no autoriza ni
realiza cambios en MAIN remoto, producción, PC2, GO Imprimir, Supabase o Tailscale.

## Arranque PC1 · Expo Go por Tailscale

El inicio de sesión nativo exige `EXPO_PUBLIC_API_URL`. Este worktree aislado
no tiene `.env.local`; sin la variable, `loginApiBase` falla antes de enviar
credenciales y el proveedor común muestra «No se pudo comprobar tu empresa».
Usa el procedimiento versionado de
[`development/pc1-metro-sync.md`](../../../../development/pc1-metro-sync.md):

```powershell
& 'C:\Users\Usuario\.codex\worktrees\go-espacios-demo\goapp\development\sync-start-pc1-metros.ps1' -OnlyPort 8089
```

El script obtiene en memoria únicamente `EXPO_PUBLIC_API_URL` y
`EXPO_PUBLIC_GO_BRIDGE_URL` de la configuración local autorizada de MAIN,
valida sus destinos y los pasa al proceso Metro de Espacios. No copia archivos
de entorno ni incorpora secretos al worktree. Verifica el manifiesto y el
bundle iOS completo, incluida la URL efectiva de API, antes de declarar listo
el puerto. Expo Go: `exp://100.105.48.111:8089`.
El Metro de respaldo 8191 está detenido. Su regla de firewall local,
`GO Espacios Metro 8191`, sigue pendiente de retirada porque esta sesión
no dispone de privilegios de administrador de Windows. Desde PowerShell
abierto como administrador, retirarla con:

```powershell
Remove-NetFirewallRule -DisplayName 'GO Espacios Metro 8191'
```

Entrar con una sesión ADMIN autorizada, abrir la vista ADMIN de GO, y usar
la tarjeta «GO Espacios» o el botón de planos entre AJUSTES y COMPRAS.
La ruta directa es `/espacios`, que también comprueba el acceso.

## Implementado en DEMO

- Vivienda de seis zonas navegables con geometría Three.js y selección por
  intersección real del rayo con superficies. Se guardan punto y normal 3D,
  cámara, habitación, superficie y versión del modelo.
- Incidencias locales aisladas por identidad ADMIN: creación, edición,
  resolución, reapertura, historial, responsables ficticios, fechas, filtros,
  agenda y avisos internos enlazados al punto espacial. Sin push.
- Configuración comercial local: tramos y tarifas vacíos inicialmente,
  validación de solapes, publicación explícita y contratos DEMO con
  instantánea de condiciones. Sin cobro ni contrato real.
- Plantillas sectoriales locales: crear, editar borradores, duplicar, versionar,
  publicar versiones inmutables y asignar una copia a espacios ficticios.
  La plantilla activa aporta categorías, campos dinámicos, obligatoriedad,
  checklist editable, estados permitidos y plazo inicial a incidencias nuevas.
  Las incidencias ya creadas retienen su instantánea.

## Límites comprobados

- La escena es funcional y tridimensional, pero su acabado es esquemático;
  las capturas son del mismo modelo en un render técnico de escritorio.
  Dirección ya confirmó que vivienda y selector aparecen físicamente en iPhone.
  La navegación táctil y el anclaje de incidencias siguen en comprobación.
- Protocolos, roles, escalado, documentos, indicadores, informes,
  inspecciones recurrentes y tarifas adicionales de plantillas se conservan
  como configuración local; sus automatismos y permisos multiusuario
  todavía no están activos.
- No hay subida de fotos/vídeos, inventario, QR de activos, PDF, importación
  de espacios, mediciones calibradas, sincronización remota, IA ni segundo
  espacio industrial. No hay servicios, cobros o notificaciones push reales.
- La persistencia local sirve solo a esta DEMO ADMIN. Un borrado de datos
  de la aplicación o cambio de dispositivo no conserva registros.

## Comprobaciones ejecutadas

- TypeScript `tsc --noEmit`.
- Seis pruebas dirigidas (geometría, incidencias, persistencia local,
  configuración comercial, plantillas e integración geométrica en Landing).
- `git diff --check`.
- Exportación web y paquete iOS de desarrollo con DOM bundle.
- Dirección confirmó que GO abre físicamente desde Expo Go en 8089 y que
  la vivienda 3D y el selector de estancias se muestran.
  El primer intento de login mostró `LOGIN_API_UNCONFIGURED`; se compararon
  los bundles de 8088 y 8089, se configuró solo `EXPO_PUBLIC_API_URL` y se
  reinició únicamente 8089. El nuevo manifiesto y bundle iOS respondieron
  HTTP 200 y el bundle contiene la URL pública de la API autorizada.
  `/api/healthz` respondió 200 y `/api/supabase/auth/me` sin credenciales
  respondió 401, sin transmitir contraseña ni token.
- Capturas técnicas de las seis estancias en el directorio de visualizaciones.

Para evitar que el arrastre del visor desplace la ruta iOS y deje ver el
Landing por debajo, solo `/espacios` desactiva el gesto nativo de volver;
el visor DOM tampoco permite rebote ni desplazamiento de la WebView. El
botón Atrás de GO Espacios permanece disponible. El resultado físico de
este ajuste, la navegación por las seis estancias, la selección arbitraria
de superficies y «Ir a ubicación» siguen pendientes de dirección.
