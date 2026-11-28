# GO Espacios · misión 01 · estado técnico (28-11-2026)

## Alcance comprobado en el worktree aislado

- Worktree `codex/go-espacios-mision-01` sincronizado con `origin/main` mediante merge conservador. Conserva la órbita ADMIN publicada en `64ef315e6d4e2a26b518e375e60d24e4214ad3d1` y la entrada de GO Espacios. MAIN y Metro 8088 no se editaron.
- Incidencias: detección, actuación y límite utilizan `GoNoteDatePicker`, el calendario nativo ya usado por GO. La fecha se muestra `DD/MM/YYYY` y se conserva como día local `YYYY-MM-DD`. El estado de resolución conserva `resolvedAt` automático. La validación permite el límite el mismo día de la actuación. Los errores no cierran el borrador ni retiran sus archivos.
- Se corrigió la pérdida de `attachments` y `comments` al cambiar únicamente el estado de una incidencia.
- La navegación principal de GO Espacios utiliza una órbita nativa de ocho estaciones alrededor de GO. La vista WebGL permanece montada al abrirla. El cierre principal usa el componente compartido `GoCloseButton`. El acceso continúa limitado por la verificación ADMIN de la ruta y la pantalla.
- El adaptador `spaceCalendarEvents` emite IDs estables para actuación y límite, con espacio, habitación, incidencia, responsable, prioridad, estado y anclaje. La agenda interna DEMO usa esa proyección; reprogramar cambia fecha sin duplicar ID y resolver retira eventos activos.
- `spaceAssetContract` distingue geometría 3D, plano 2D, panorama y fotografía. La vivienda actual no se presenta como medición calibrada. Un traslado de anclaje entre versiones exige transformación explícitamente verificada. `spaceAiContract` prepara acciones estructuradas y un filtro local de contexto; no ejecuta IA ni sustituye la autorización del servidor.

## Límites reales de integración

- El calendario madre actual obtiene `GoEntry` de `go_log_v1` en AsyncStorage. No existe un contrato alojado de eventos de GO Espacios ni una ruta compartida para abrir la ficha desde ese calendario. Por ello la agenda visible sigue etiquetada como interna DEMO. Integrarla como si se sincronizara en Supabase produciría una afirmación falsa. Los campos y los IDs estables del adaptador son el punto de coordinación con el trabajo de PC2.
- Supabase `goapp` está activo y contiene 30 migraciones conocidas, pero no tiene tablas de GO Espacios. El conector disponible no ofrece exportación de backups; la página de Backups en el navegador de esta sesión redirige a inicio de sesión. No se localizaron en este entorno credenciales ni un respaldo actual restaurable. No se ejecutó DDL ni se alteraron políticas, Storage o datos de producción. Incidencias, archivos, plantillas y tarifas continúan locales por cuenta ADMIN. No hay aún sincronización entre dispositivos.
- La API central de IA ya tiene herramientas de reservas, pero no ejecutor de acciones de GO Espacios. El contrato de acciones no se expone al modelo y no envía información privada. No se contrató ni invocó ningún proveedor de reconstrucción.
- No se añadieron fotografías de estancias: no hay un juego licenciado de seis imágenes de la vivienda ficticia. La vista «Fotos reales» conserva su importación local honesta, sin confundir fotos 2D con reconstrucción.

## Interfaz de importación para misión 02

`SpaceAssetRecord` separa captura, carga privada, procesamiento, revisión y publicación. Un activo lleva tipo, MIME, bytes, versión, marco de coordenadas y señal de calibración. `SpatialAnchorV2` conserva puntos y normales de una malla, coordenadas normalizadas de plano/fotografía o ángulos de panorama. Ninguna imagen 2D recibe coordenadas 3D estimadas sin correspondencia validada. La elección de proveedor queda fuera de los datos persistentes y del visor.

Investigación preliminar, sin cuenta ni transferencia de archivos:

| Proveedor | Entrada y salida documentadas | Condición relevante |
| --- | --- | --- |
| [KIRI Engine](https://docs.kiriengine.app/photo-scan/video-upload/) | API de vídeo, salidas OBJ, FBX, STL, PLY, GLB, glTF, USDZ y XYZ | Procesamiento externo; revisar contrato y privacidad antes de integrar |
| [Polycam](https://learn.poly.cam/hc/en-us/articles/30549121659412-How-to-Create-Photogrammetry-and-Gaussian-splats-from-Existing-Images-and-Videos-on-Mobile-and-Web) | JPG/PNG y vídeo MP4/MOV/AVI/M4V; exportación de GLTF y otros formatos | El [API de gestión](https://learn.poly.cam/hc/en-us/articles/49623303995284-Content-Management-API) está limitado a Enterprise; se procesa en la nube |
| [Splat3D](https://splat-3d.com/) | Vídeo, fotos o ARKit; salidas SPZ, PLY y SOG | Servicio externo con [precio por escena](https://splat-3d.com/pricing); no equivale a una malla GLB calibrada |

Ninguna opción se ha activado. Para misión 02 hay que definir consentimiento de transferencia, retención, coste autorizado, calibración y transformación verificable por versión antes de subir espacios reales.

## Verificación

- TypeScript de `@workspace/go-app-mobile`: correcto.
- 12 pruebas dirigidas de GO Espacios: correctas. Incluyen los días `2026-11-30` y `2026-12-06`, bisiesto, conservación de archivos/comentarios, órbita en anchuras de móvil, IDs de agenda, anclajes y permisos preparatorios.
- `git diff --check`: correcto.
- Metro 8089: manifiesto Expo iOS anuncia `100.105.48.111:8089`; descarga local completa del bundle iOS, HTTP 200, 22 446 793 bytes. Metro 8088 `/status` también respondió 200 y no se reinició.
- El render físico de la nueva órbita, el cambio de fechas y la desaparición definitiva del aviso anterior de Expo Go quedan pendientes de dirección en iPhone. No se ha verificado persistencia alojada ni acceso no ADMIN mediante dos sesiones reales.
