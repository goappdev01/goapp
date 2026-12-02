# SALÓN real — preparación de la cadena, 02/12/2026

## Alcance y evidencia

Trabajo aislado de PC1 8089, rama `codex/go-spaces-guided-capture-20261201`, base `ff102817f4edcda01650896cd8d66b3ee4ba4df5`. No se envió ningún vídeo a KIRI, no se creó otra tarea, no se consumieron créditos, no se desplegó ni se modificó producción.

Fuente disponible: SALÓN, `38.418.233` bytes, `77,433333` segundos, H.264, 1920×1080, 30 FPS. SHA-256 de la copia conservada: `2a705afc1f24a69f7da7f4969f7129b27f1bac1371a1dff222407958bbd8f520`. La auditoría completa previa decodificó 2.323 fotogramas sin errores. La aceptación de luz/detalle no acredita fotogrametría, solapamiento, poses, escala ni reconstrucción satisfactoria.

En la consulta de lectura de esta misión se confirma el expediente de SALÓN `050c3a34-ff4f-431a-b17e-2f51dd45dea2`, espacio `5111d445-783c-44e4-be07-0360014ae4af`, estado `failed`, identificador de proveedor asignado y sin resultado. Hay un intento real fallido anterior: una nueva reconstrucción no sería el primer intento consumido. No se altera ni oculta ese historial.

## Compatibilidad y coste

La documentación oficial de KIRI limita el vídeo a 1920×1080 y tres minutos. SALÓN satisface ambos límites y el límite interno GO de 40 MB. No necesita otra compresión por tamaño; la preparación existente conserva una fuente MP4 H.264 compatible y sin giro sin recodificarla. El adaptador solicita `isMesh=1`, `isMask=0`, `fileFormat=glb`: representación 3DGS y malla GLB separada, sin máscara de objeto automática que elimine el entorno. Esto prepara la solicitud y no promete calidad profesional.

La tarifa pública consultada el 02/12/2026 es **1 crédito por operación 3DGS**, equivalencia publicada **1 USD por crédito** y recarga mínima publicada 500 créditos. La página advierte que estas tarifas de API de prueba pueden cambiar. No se contrata ninguna recarga. El saldo actual no se ha consultado al proveedor durante esta auditoría: la cifra histórica de 8 créditos no se presenta como actual. Antes de un intento nuevo: consultar saldo no facturable, confirmar tarifa vigente, obtener autorización explícita para el crédito y la transferencia privada y consultar saldo al terminar.

COLMAP local no usa créditos externos. El vídeo se convierte en imágenes derechas con FFmpeg; necesita vistas con solapamiento y textura, no únicamente fotos con luz suficiente. El modelo SfM no tiene escala métrica conocida automáticamente. Un modelo denso y texturado depende de la GPU/implementación/herramientas realmente disponibles y debe revisarse por separado; una nube dispersa no se presenta como una malla navegable.

Preparación real ejecutada en PC1: `go-spaces-colmap.mjs --prepare` extrajo **155 fotogramas** a 2 FPS, manteniendo proporciones y orientación, en `%TEMP%/go-salon-colmap-prepared-20261202`. Su manifiesto incluye hash fuente, dimensiones, matriz, duración y comandos pendientes. No se inició SfM ni otra reconstrucción. Se corrigieron los nombres de opciones: COLMAP instalado es **4.2.0 sin soporte GPU**, y exige `FeatureExtraction.use_gpu`/`FeatureMatching.use_gpu` en lugar de los antiguos `SiftExtraction.use_gpu`/`SiftMatching.use_gpu`. El plan limita CPU a dos hilos y las fases a diez minutos. La tarjeta instalada es GT 710 de **1.024 MB**; la malla densa no está disponible en esta compilación/política. El ensayo anterior conserva sólo 5 poses de 26 imágenes, sin malla; no se repite ni se presenta como vivienda reconstruida. Dos pruebas de plan/metadata superadas.

Preparación real KIRI ejecutada localmente, sin red: `prepareKiriVideo` inspeccionó SALÓN y devolvió el mismo MP4 H.264, 1920×1080, sin giro; el hash del preparado y del original es idéntico. No se pierde calidad por otra recodificación en esta preparación. La normalización de orientación para fuentes diferentes sigue aislada en esta rama, sin despliegue backend.

Fuentes primarias:

- [KIRI Video Upload](https://docs.kiriengine.app/3dgs-scan/video-upload/).
- [KIRI API y tarifa](https://www.kiriengine.app/api).
- [Retención de modelos: tres días](https://docs.kiriengine.app/asset-retention/).
- [COLMAP: requisitos de imágenes y reconstrucción](https://colmap.github.io/tutorial.html).

## Cadena existente y comprobación técnica

1. **Captura y almacenamiento:** copia privada local, carga mediante API oficial con sesión y permisos ADMIN y almacenamiento privado sujeto a RLS. El adaptador utiliza únicamente la clave del servidor. No contiene secretos cliente.
2. **Autorización y envío:** la ruta exige consentimiento específico, valida la captura almacenada, consulta saldo, reclama un expediente en DB y sólo el ganador envía. Una respuesta incierta pasa a `needs_review`; no se repite automáticamente. La preparación inspecciona el archivo real con ffprobe y conserva el original.
3. **Estados:** el adaptador interpreta −1 upload, 0 processing, 1 failed, 2 provider_ready, 3 queued y 4 expired. Una respuesta con código/identificador incompleto no se considera éxito; HTTP 200 solo no basta.
4. **Recepción:** `materialize` vuelve a consultar el estado antes de recuperar el resultado. Descarga el ZIP existente y lo conserva por partes privadas de máximo 30 MB, con manifest y SHA-256. En reintentos lee el archivo guardado y comprueba su integridad antes de interpretarlo. El extractor exige GLB real y admite PLY 3DGS; el simplificador conserva atributos/UV y no sustituye la escena por la vivienda ilustrativa.
5. **Versionado:** se crea `kiri-<jobId>` con `calibrated=false`, marco y alineación explícitamente desconocidos. La malla derivada y representación visual siguen en esa versión; el archivo ZIP preserva el original.
6. **Visor:** URL privada firmada con cinco minutos, GLTFLoader/WebGL, cámara general e interior, giro con un dedo, zoom/desplazamiento en modo general y movimiento interior con controles. La retención del archivo en GO no depende de la URL temporal. La vista 3DGS actual es visual; los puntos se eligen en la malla hasta validar su alineación.
7. **Incidencias:** una pulsación de 550 ms (superior al umbral solicitado de 500 ms) sin movimiento mayor de 8 px ni multitáctil realiza raycast contra geometría real. Guarda punto, normal, cámara, superficie, espacio y versión; muestra el formulario sin persistir hasta Guardar. `Ir a ubicación` usa el mismo espacio y versión.

### Correcciones concretas del visor en esta misión

- La normal de superficie se transforma con la matriz normal inversa transpuesta. Antes se trataba como una dirección y podía quedar incorrecta con escalas no uniformes del modelo.
- El retorno a una incidencia restaura el yaw/pitch de cámara guardado. Antes sustituía la orientación por mirar al punto de incidencia, que puede estar descentrado en la imagen original. Se mantiene la convención existente para no invalidar anclajes guardados.

Ambas correcciones tienen pruebas numéricas dirigidas, sin modelos sintéticos presentados como reconstrucciones reales.

## Prueba con la geometría real conservada de COCINA

Se ha leído la copia de GLB privado existente de COCINA, `15.143.768` B, SHA-256 `93a75dc02f6a7a6848a4685b2ece727c08753758a42568053f0fefb06264da0e`, una superficie de malla y 356.253 triángulos. La geometría se ha leído con glTF Transform, incluyendo matrices de nodo; Three.js intersectó un triángulo real. Punto obtenido en unidades de modelo: `[7.559366703033447, -4.496030807587517, 1.4196272133950518]`. Error numérico del rayo respecto al centro de la cara elegida: `9,16×10⁻16` unidades de modelo. La serialización JSON recupera exactamente el punto y el hash de fuente permanece idéntico.

Esta prueba demuestra lectura de geometría real y selección/serialización; **no mide precisión física**, no equivale a una incidencia grabada en producción y no prueba un modelo de SALÓN que todavía no existe. No se muestran coordenadas virtuales como metros.

## Pruebas ejecutadas

- 5 casos del adaptador, rutas de reconstrucción, ZIP y descarga: consentimiento, MP4/MOV, estados, respuestas incompletas, ausencia de doble envío y destinos de descarga no seguros. Respuestas de proveedor simuladas y explícitas; no hubo llamadas externas a KIRI.
- 10 casos de esquema, API, simplificación de modelo y extracción gaussiana. El esquema se verifica en PGlite local: aislamiento, comandos de incidencia, punto exacto y repetición idempotente. No demuestra persistencia física de una nueva incidencia del SALÓN.
- 2 casos numéricos de coordenadas del visor: vuelta exacta de orientación y normal perpendicular con escala no uniforme.
- Lectura y raycast del GLB real de COCINA descritos arriba.

## Bloqueos reales antes de enviar SALÓN otra vez

1. **Intento anterior fallido:** `go_space_reconstruction_jobs` conserva `unique(space_id, source_media_id)`. El cliente oculta Procesar si ya hay expediente para esa captura. Esto evita duplicados de gasto deliberadamente. No se debe duplicar el archivo ni cambiar IDs para esquivar esa protección.
2. **Nuevo intento autorizado:** el contrato y su migración ya están preparados y probados localmente en esta continuación, según el apartado siguiente. En producción aún falta revisar/aplicar la migración y publicar el backend compatible para reutilizar la misma fuente después de un fallo terminal. La activación y el crédito requieren autorización; una respuesta incierta nunca habilita otro envío. Esta misión no aplica la migración ni crea una tarea nueva.
3. **Seguimiento independiente:** el código actual consulta estado desde la pantalla autenticada cada 15 s y materializa mediante otra petición autenticada. No hay un worker servidor autónomo que conserve el resultado si el usuario cierra GO. Antes de afirmar seguimiento independiente hace falta un mecanismo autorizado con credenciales/ámbito mínimo y ejecución persistente; no se guardan ni se reutilizan clandestinamente tokens de sesión del usuario.
4. **Límites de resultado:** el archivo privado actual limita manifest de archivo a 250 MB, extracción a 230 MB y nueve partes. Un resultado mayor requerirá preparación explícita del límite/pipeline, sin perder originales. No se conoce anticipadamente el tamaño de otro resultado de SALÓN.
5. **Visor y precisión de SALÓN:** no existe una malla de este intento fallido. La navegación, anclaje y rendimiento sobre SALÓN no se consideran verificados hasta obtener un resultado real revisable.

## Comprobación preparada para el objetivo de 15 cm

Conservar el modelo sin calibrar y anclajes en su versión. Tomar una referencia real medida dentro de la estancia, identificar sus dos extremos sobre geometría fiable y calcular escala sólo con esos datos. Después usar puntos de control independientes, repartidos por la estancia y no reutilizados para calibrar; medir distancias reales y compararlas con las del modelo. Registrar instrumento, tolerancia, posición, error máximo/medio y versión; probar retorno de incidencias desde varias perspectivas.

Un solo segmento no valida la deformación local. El objetivo ≤0,15 m sólo puede declararse satisfecho en los puntos y condiciones efectivamente medidos. Donde falte geometría, haya agujeros o no se pueda identificar un punto real, no se crea una superficie inferida para pasar la prueba. No se migra una incidencia a otra versión sin correspondencia validada; se conserva la anterior y se solicita revisión.

## Preparación revisable del reintento explícito (sin activación)

Tras preservar la intervención anterior en `52e5018f217ebe115f83e686d6ce1d3757a5f042`, se ha implementado localmente el contrato de otro intento para la misma fuente. **La migración `20261202042407_go_space_explicit_reconstruction_retry.sql` NO está aplicada**. Fue creada con el CLI oficial mediante `supabase migration new`; no se conecta para aplicarla ni se cambia producción.

La tabla conserva sus expedientes y añade referencia al intento anterior, límite de crédito autorizado y copia de la tarifa publicada estimada. Sustituye la exclusividad absoluta de fuente por un único expediente abierto y un único hijo por intento anterior. Un trigger con el JWT/RLS existente y bloqueo de transacción por fuente impide crear otro ID inicial, reintentar un intento incierto/activo/revisado o reutilizar una autorización antigua. No se duplica el archivo ni cambia su ID. La función de reclamación es `SECURITY INVOKER`: no amplía permisos ni usa una clave de servicio.

La ruta existente acepta opcionalmente `retryOfJobId` y `authorizedCreditLimit:1`, junto al consentimiento de transferencia específico y un `requestId` nuevo de intento. La reclamación atómica devuelve `claimed:true` únicamente al insert ganador; una repetición con el mismo `requestId` devuelve `claimed:false` y jamás reenvía al proveedor. Una autorización ausente o límite distinto de 1 se rechaza antes de enviar. `needs_review` continúa bloqueado. La preparación, envío y estados reutilizan el mismo adaptador.

La disponibilidad no se deduce de `failed` ni de HTTP 200: `GET /reconstruction/retry-policy` comprueba una capacidad de esquema de versión 1. El cliente sólo muestra «Otro intento» si esa capacidad está confirmada; un backend antiguo, la migración ausente o un error de consulta mantienen el control oculto. Antes de solicitar consentimiento se vuelve a verificar la capacidad. El diálogo explica que es una nueva operación de 1 crédito y conserva el historial. No existe autorización de gasto para ejecutarla ahora.

Pruebas dirigidas locales: 2 pruebas PGlite verifican conservación, fuente única sin archivo duplicado, consentimiento/coste, replay idempotente, otra cuenta y bloqueo de `needs_review`; 2 pruebas de rutas (MP4 y MOV) verifican esquema ausente, capacidad explícita, consentimiento, límite de crédito, envío único y replay. Las llamadas de proveedor son fixtures, no KIRI real. La prueba de esquema no es una aplicación de migración en Supabase ni una prueba distribuida de concurrencia real.

Antes de habilitar: revisión de la migración y políticas, autorización expresa para aplicarla y desplegar el backend compatible, comprobación de la capacidad publicada, nueva autorización concreta para el crédito y la transferencia del vídeo conservado. El seguimiento autónomo y la existencia del modelo SALÓN siguen pendientes; esta preparación no afirma haberlos resuelto.

## Captura nativa y cierre de esta preparación

Se han añadido Swift/AVFoundation y Kotlin/CameraX sobre la cámara existente, plugin optativo versionado y adaptador con detección del binario real. La captura guiada consume métricas nativas sólo si hay tiempos coherentes de sensor/cámara, secuencias nuevas y entrega reciente; en Expo Go la extensión está ausente y mantiene la revisión previa. `imageChange` no acredita solapamiento. Ver `artifacts/go-app-mobile/modules/go-space-capture-native/README.md`.

El perfil real `eas.json` deja preparada `spaces-development`, sin iniciar compilación. Se ha confirmado la sesión Expo con `expo whoami`. Faltan configurar identificadores autorizados de desarrollo y proyecto EAS, instalar la dependencia compatible `expo-dev-client`, verificar cuota gratuita y disponibilidad/autorización de firma Apple y UDID. No se crea una cuenta ni se modifica un certificado. El inventario local se repite sin red con `node scripts/check-spaces-native-readiness.mjs` desde la app móvil.

Las pruebas integradas de móvil (captura, nativo, integración de relojes, viewer y menús) suman 30 casos superados; el typecheck móvil es correcto. Las pruebas nativas son de generación de fuentes/contratos con fixtures, no compilaciones Swift/Kotlin. No se declara captura continua operativa hasta compilar y validar el binario. PC1 8089 sigue en el mismo Metro; MAIN, 8088, PC2 y producción se han preservado.

Verificación final de 8089: PID 10820, projectRoot del worktree aislado, host anunciado `100.105.48.111:8089`. El bundle iOS efectivo contiene el adaptador y el consumidor nativo. El HTML DOM y su bundle web independiente del visor contienen `savedCameraDirection` y `worldSurfaceNormal`; no se confunde el proxy DOM del bundle iOS con la implementación web. Ambos se sirven correctamente. Estas comprobaciones de compilación/inclusión no equivalen a ejecución física del nuevo binario ni a una reconstrucción satisfactoria de SALÓN.
