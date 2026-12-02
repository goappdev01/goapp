# GO: versiones servidas y sincronización conservadora de Metro

Fecha de revisión: 2026-12-02. PC2 TESO SYSTEM. Base inicial bf9451a; durante el inventario MAIN avanzó a 6e4ee05 y se incorporó sin sobrescrituras.

## Protección e inventario

Respaldo local privado: `C:/Users/Usuario/AppData/Local/GO-Sync-Recovery/20261202-063843`. Bundle Git de todas las referencias (19.4 MB), parches binarios, archivos no versionados, estados y configuración de los dos Metros. Inventario de 76 worktrees: ocho con cambios; todos sus HEAD locales estaban incluidos en MAIN. No se reseteó, limpió, ocultó ni movió trabajo. El directorio histórico `repositorio-goapp` conserva numerosas eliminaciones locales: no sirve Metro y no se ha restaurado ni actualizado.

- 8088 PC2: PID inicial 3052, checkout independiente `GO-Metro-MAIN-90747de967e3`, HEAD bf9451a. Bundle y mapa previamente cotejados con ese SHA, configuración API conservada.
- 8089 PC2: PID inicial 15068, checkout `GO-Expo-TESO-8089/workspace`, HEAD 27ca8fa. Manifiesto y bundle HTTP 200; Landing, asistente y store coinciden exactamente con 27ca8fa en el mapa servido. El lanzador aún declaraba d361547: una configuración fijada no acreditaba la versión real. No había commits exclusivos ni trabajo funcional pendiente en ese checkout, solo el archivo generado de Expo.
- PC1 8088: la consulta a `100.105.48.111:8088` agotó 12 segundos. No hay un agente PC1 conectado ni canal de ejecución remota disponible. No se ha tocado su proceso ni se afirma sincronización o instalación allí.

## Avances conservados e integración

MAIN ya contiene el Landing funcional negro/blanco, blancos nuevos, recordatorio, calculadora, linterna, REDES, ADMIN/HUMANITY independientes, posiciones manuales por tamaño y la corrección empresarial bf9451a. Los valores exactos personales de las tres posiciones no se han inventado ni reemplazado; su conversión en defaults globales sigue requiriendo el export real pendiente del dispositivo.

Se recuperan por merge, conservando su autoría y ascendencia, los commits existentes e2c99dc y ff10281 de captura guiada orbital: menú de captura, rueda común, revisión y mejoras de vídeo. Son interfaz y procesamiento local existente; no se activa reconstrucción pagada ni se ejecutan migraciones. Los avances posteriores 52e5018/99fb8fa de la rama de PC1 (reconstrucción, adaptador nativo y reintentos con SQL) permanecen fuera de esta integración y necesitan el flujo de su misión. No se presentan como perdidos o ya operativos en Expo Go.

Quedan protegidos los cambios sin commit de los worktrees históricos de agentes 1, 4 y 5, fábrica y validación de Restaurantes; no se consideran aprobados para publicación automática. `worktrees.json` y parches del respaldo indican exactamente archivos, rutas y HEAD.

## Motor reutilizable, sin fábrica

`tools/metro-sync/sync.cjs` y `build-info.cjs` son un único motor parametrizado por checkout/puerto. No ejecutan tarjetas, despliegues, migraciones, llamadas de IA, reservas ni push. La tarea de sincronización no activa ninguna fábrica.

8088 es un espejo limpio de origin/main (en PC2 detached, porque main pertenece a otro worktree). Solo avanza por fast-forward; nunca acepta commits exclusivos como MAIN. 8089 utiliza su propia rama `codex/pc2-metro8089`. Si sus cambios son compatibles con fast-forward se incorpora MAIN. Si desarrolla commits propios y MAIN diverge, **se detiene y registra integration_required**, conservando ambas historias para integración revisada; no crea merges ciegos sobre trabajo activo. Cambios locales, ramas inesperadas, bloqueo concurrente, dependencias cambiadas o fallo de servido detienen esa actualización sin descartar datos.

El watcher consulta origin/main cada minuto y actualiza checkouts limpios. No instala dependencias, no habilita scripts de paquetes ni mata procesos automáticamente. Una actualización que precise instalación o reinicio queda bloqueada explícitamente para una intervención controlada. La política segura no promete actualización incondicional de trabajo divergente o dependencias desconocidas.

Hay exclusión mutua local, checkpoints Git antes de avances, verificación de cuenta/repositorio mediante la URL de origen y estados JSON por puerto. La integración MAIN usa el rechazo normal de push no fast-forward y revisión de avances concurrentes. No se afirma un mutex global entre ordenadores inaccesibles. El watcher no publica a GitHub.

## Versión del JavaScript cargado

Metro genera localmente `lib/__generated__/goBuildInfo.js` (ignorado por Git) con SHA real, rama, base MAIN, equipo, puerto y presencia de cambios. Se incluye como módulo en el bundle. **Ajustes → al final → Versión de GO cargada** muestra ese sello completo; no consulta únicamente el estado del servidor. Una app abierta con JS viejo conserva visible su versión anterior hasta recargar. Los cambios locales se identifican y no se presentan como versión oficial exacta.

`/__go/version` es un diagnóstico independiente del servidor, sin secretos ni rutas privadas. El verificador descarga manifiesto, bundle y source map, compara fuentes relevantes con `git show SHA:archivo`, verifica el sello incluido en JS, la revisión del servidor y la API configurada. HTTP 200 por sí solo no genera el estado verified. Cada prueba real conserva SHA-256 del bundle y lista de fuentes comprobadas en el archivo de estado local.

## Uso e instalación

Ejemplos versionados: `development/metro-sync-pc2.example.json` y `metro-sync-pc1.example.json`. La configuración efectiva se guarda fuera del repositorio en `%LOCALAPPDATA%/GO-Metro-Sync/config.json`. Revisar rutas/rama antes de usarla; no copiar la configuración PC2 sobre PC1.

Desde un checkout actualizado y con Node existente:

```powershell
& $node --use-system-ca tools/metro-sync/sync.cjs --config $config --verify-only
& $node --use-system-ca tools/metro-sync/sync.cjs --config $config
& $node --use-system-ca tools/metro-sync/sync.cjs --config $config --watch
```

`--start --port 8088` o 8089 solo arranca un puerto libre desde su checkout y utiliza exclusivamente la URL API pública autorizada existente. No detiene el Metro previo. `--allow-dependency-update` autoriza avanzar el checkout en una intervención manual tras revisar/instalar el lockfile; nunca se usa en el watcher permanente.

`development/Install-GOMetroSync.ps1 -ConfigPath ... -NodePath ... -InstallLogonTask` instala una tarea de inicio de sesión del usuario, permisos limitados, instancia única y sin contraseñas. No altera políticas de ejecución. Sin el último switch únicamente verifica. Parada: `Stop-ScheduledTask -TaskName 'GO Metro MAIN Sync - EQUIPO'`; no detiene los Metros. No reemplaza una tarea existente sin revisión.

La preparación para PC1 está publicada, pero su instalación y verificación real requieren entrega al agente/propietario en ese ordenador. El script anterior `sync-start-pc1-metros.ps1` recuperado de la rama mantiene su función de intervención controlada; es una operación puntual, no el watcher permanente.

## Pruebas y límites

Pruebas con Git real aislado: estados MAIN/desarrollo, divergencia, cambios versionados/no versionados, entorno ignorado, cambios de dependencias, exclusión mutua, sello generado y rechazo de código antiguo aunque HTTP sea 200. Prueba UI del SHA completo y aviso de cambios locales. Pruebas propias de captura guiada y resolución real Expo/WebView. TypeScript móvil y diff-check. Ninguna prueba aislada se presenta como QA física ni como actualización de PC1.

Instalación exacta mediante pnpm/lockfile y certificados del sistema. Los scripts de compilación de esbuild/webgpu bloqueados por la política no se habilitan; se enlazan dependencias sin ejecutarlos. Se elimina únicamente el bloque allowBuilds placeholder que pnpm introdujo en este worktree, conservando las políticas originales.

La comprobación física iPhone/tablet sigue a cargo del propietario: recargar 8088/8089, consultar Ajustes, revisar Landing y sus preferencias guardadas, abrir Espacios/captura orbital y verificar sus controles. No se borran preferencias ni datos locales. No hay acceso remoto operativo a PC1 para completar esa mitad de la sincronización.


## Hallazgos reales al activar el seguimiento

El checkout 8088 no tenía remoto `origin`: las actualizaciones anteriores llegaban mediante fetch manual de otra carpeta. Se respaldó su configuración Git y se añadió únicamente `https://github.com/goappdev01/goapp.git`; su referencia origin/main antigua d361547 se actualizó por fetch. No se cambiaron credenciales ni roles.

La tarea por usuario `GO Metro MAIN Sync - DESKTOP-D05P009` se instaló y arrancó. Su entorno no hereda el PATH temporal de Codex y la primera ejecución detectó SYNC_ENOENT. El instalador conserva la ruta del Git existente como gitExecutable en la configuración local, sin cambiar variables globales. El motor y el sello utilizan esa ruta también al ejecutarse fuera de Codex. Se añade una regresión con PATH vacío.

La comprobación real corrigió además el límite de salida Git (el Landing supera 1 MB) y la conservación del salto de línea final en comparaciones de fuentes. La prueba incluye un archivo de más de 1 MB con salto final y rechaza código distinto aunque responda HTTP 200. No se relajan las comprobaciones para obtener un resultado positivo.


El instalador escribe la configuración UTF-8 sin BOM también en Windows PowerShell, para que el mismo JSON sea compatible con Node. Se conserva la configuración previa antes de completar la ruta de Git. La tarea de PC2 usa el usuario interactivo autorizado, sin contraseña ni elevación global; los Metros permanecen independientes de su parada o arranque.

## Seguimiento real de archivos, corrección al integrar PR #62

La comprobación ampliada detectó cuatro módulos nuevos ausentes del bundle aunque el sello Git y las fuentes existentes coincidían. La causa real fue `CI=1` en el lanzador: Expo SDK 58 desactiva el watcher en ese modo. El arranque de desarrollo elimina únicamente esa variable heredada, conservando API, host, puerto y checkouts. Una prueba ejecuta un CLI aislado y comprueba el entorno efectivo del proceso hijo. Se requiere un reinicio controlado de los Metros ya iniciados con CI; no se fuerza el avance de sus checkouts.

Los ejemplos incorporan once fuentes de GO IA adicionales para detectar expresamente módulos nuevos ausentes. No basta el sello generado ni la respuesta HTTP. PC1 debe usar este arranque y validar localmente sus fuentes, sin alterar su desarrollo divergente. La actualización por Git fue automática en PC2; la reparación del proceso se informa por separado.
