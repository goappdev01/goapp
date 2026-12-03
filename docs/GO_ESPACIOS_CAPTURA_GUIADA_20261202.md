# GO Espacios — diagnóstico y corrección de captura guiada, 02/12/2026

## Alcance y material real

Trabajo aislado en PC1 8089, rama `codex/go-spaces-guided-capture-20261201`, base `ff102817f4edcda01650896cd8d66b3ee4ba4df5`. Se conservan los cambios de orientación anteriores. No se modifican MAIN, 8088, PC2, servicios ni originales; no se solicita ninguna reconstrucción.

Inicialmente se leyeron cuatro fotogramas de SALÓN previamente extraídos, de 256×144 píxeles. En la continuación se ha localizado la redirección real de Descargas a `E:\Usuario\Downloads` y se han recuperado mediante la sesión autorizada de Supabase los vídeos completos conservados de SALÓN y COCINA. No se incorporan imágenes ni vídeos privados a Git. El apartado siguiente sustituye la limitación anterior de disponer sólo de fotogramas sueltos.

| Fotograma | Luz media (0–255) | Detalle anterior | Resultado anterior | Densidad de bordes ≥20 | Resultado nuevo |
| --- | ---: | ---: | --- | ---: | --- |
| 10 s | 153,67 | 6,98 | Poco detalle, etiquetado «blur» | 14,04 % | Luz/detalle aceptados |
| 30 s | 158,42 | 10,89 | Aceptado | 26,25 % | Aceptado |
| 45 s | 135,04 | 15,01 | Aceptado | 35,02 % | Aceptado |
| 65 s | 142,13 | 9,49 | Aceptado | 20,08 % | Aceptado |

La primera imagen contiene bordes visibles de puertas y otros elementos sobre paredes lisas. El detector antiguo promediaba diferencias en sólo 192 posiciones; la media baja no demostraba desenfoque. Se comprueban ahora bordes distribuidos por la imagen y exposición. El identificador heredado `blur` significa detalle insuficiente, y no se presenta al usuario como un diagnóstico confirmado de enfoque. Los píxeles oscuros ya no cuentan como sobreexposición. Estos umbrales son heurísticos; cuatro imágenes no constituyen una validación de reconstrucción ni de toda la variedad de dispositivos/iluminación.

## Causas comprobadas en código

- Sólo cinco tiempos fijos del vídeo: un clip de 78 s dejaba aproximadamente 15,6 s entre muestras. Un instante malo podía representar injustamente todo un intervalo.
- El intervalo previo de fotos (3,5 s) se reiniciaba al cambiar `activeCell`; el giro frecuente impedía llegar a la siguiente comprobación.
- Al iniciar vídeo se borraban las celdas. La dirección activa se pintaba azul por encima de su estado y, al grabar, los colores se sustituían por gris.
- Cada muestra podía degradar un verde anterior. Una única imagen favorable producía verde sin una segunda comprobación.
- La voz alternaba avisos de movimiento/estabilidad cada 180 ms y detenía la frase anterior; evitar sólo dos mensajes idénticos consecutivos no evitaba la insistencia.
- Los fallos de extracción quedaban detrás de un error general. No había contabilidad separada de fotogramas no extraídos y fotogramas con poca luz/detalle.

## Cambios

- Rojo pendiente, amarillo pendiente de validación o con comprobaciones insuficientes, verde tras dos imágenes reales válidas y movimiento estable, separadas al menos 0,8 s. El verde no se revoca al cambiar de dirección o aparecer una muestra peor; la sesión no se reinicia al empezar otro clip.
- Flechas al sector angular pendiente más cercano. El aro utiliza el sentido horario de pantalla y el yaw normalizado de Expo en sentido antihorario. Son direcciones del dispositivo, no un mapa de superficies ni una medida del espacio.
- Guía de mantener aproximadamente 3 s para obtener dos muestras; el reloj nunca concede verde. Durante vídeo se registra dirección y movimiento con tiempo del grabador; una dirección grabada queda amarilla hasta disponer de comprobación de imagen.
- Foto de comprobación cada 1,5 s antes de grabar, sin reiniciar el temporizador al mover el móvil. Se descarta la muestra si cambió de sector durante su toma.
- Voz sólo en inicio, correcciones sostenidas y avances relevantes: mínimo 20 s entre frases, mínimo 60 s para repetir una misma instrucción. No se interrumpe una frase con otra.
- Revisión del vídeo al terminar: hasta 24 intervalos y tres candidatos cercanos por intervalo, máximo 72 fotogramas, procesados secuencialmente. Se usa el candidato con mejores comprobaciones para representar el intervalo y se conservan también las métricas de los demás. Elegir un candidato para análisis no elimina fotogramas ni modifica el vídeo.
- Se cuentan por separado los errores de extracción. Los tiempos reales de miniaturas iOS se relacionan con el registro del sensor sólo cuando hay evidencia temporal coherente. Sin tiempos/sensores, no se inventan sectores.
- Diagnóstico privado local junto al vídeo, sufijo `.capture-review-v2.json`, con métricas, tiempos y registro del sensor. No contiene el vídeo, fotografías, tokens ni claves. La escritura del diagnóstico es auxiliar; un fallo no elimina ni invalida el vídeo conservado.
- Acción «Revisar» en Vídeos guardados: usa la recuperación privada ya existente, analiza en el teléfono y muestra las causas observadas sin solicitar reconstrucción. Permite revisar vídeos antiguos sin volver a grabarlos. Guardado y revisión no anuncian un éxito que no se haya confirmado.

## Límites que permanecen

Expo Go no expone aquí un procesador continuo de fotogramas del vídeo mientras se graba. No se abren dos cámaras ni se intenta decodificar simultáneamente el archivo que aún está escribiendo el grabador. Los verdes previos corresponden a fotos de comprobación reales; las imágenes del vídeo se validan después de terminarlo. Por ello no se considera implementada una validación continua de calidad del vídeo durante la grabación. Para ella hace falta evaluar un desarrollo nativo con acceso al flujo de fotogramas, fuera del alcance de esta corrección en Expo Go.

Los doce sectores son referencias angulares horizontales. No acreditan cobertura de suelo, techo, zonas ocultas, traslación de cámara, solapamiento geométrico, nitidez óptica certificada ni escala métrica. La señal de finalización significa que las vistas de referencia satisfacen estos controles locales. No garantiza el resultado de KIRI/COLMAP. Los vídeos antiguos sin trayectoria no permiten recuperar estos sectores de forma fiable.

## Verificaciones y recorrido

Pruebas dirigidas del núcleo, acumulación, orientación de flechas, voz, ventanas de muestreo y revisión con fixtures nativos explícitos; regresión del menú orbital. Los fixtures prueban la lógica de selección, liberación de recursos y errores, no el funcionamiento físico de AVFoundation/Android. TypeScript móvil y bundle iOS efectivo se verifican antes de entregar; la prueba física permanece pendiente.

Acceso: `exp://100.105.48.111:8089` → GO Espacios → Espacios → Capturar espacio → Vídeos guardados → Revisar. No pulsar Procesar para este diagnóstico y no es necesario grabar un vídeo nuevo. El backend de normalización de orientación de la intervención anterior sigue sin desplegarse; esta misión sólo modifica el cliente aislado.

Referencias: https://docs.expo.dev/versions/v58.0.0/sdk/camera/ y https://docs.expo.dev/versions/v58.0.0/sdk/video/ .

## Continuación: análisis completo de las copias privadas

El panel autorizado de Storage se ha consultado de nuevo y muestra tres carpetas raíz: una contiene SALÓN, otra el vídeo y los derivados de COCINA y otra una fotografía. Hay dos vídeos fuente en ese bucket. Se han usado exclusivamente los controles de descarga, sin cambiar permisos ni generar credenciales. Railway mantiene la configuración pública/RLS y su sesión CLI no concede por sí misma acceso a los vídeos del usuario. La API efectiva del bundle 8089 es la oficial, y el host Supabase de Railway coincide con el del panel consultado.

La copia de SALÓN descargada coincide byte por byte con otra copia anterior presente en la carpeta redirigida. Se han calculado y comparado hashes antes y después de cada auditoría; ambos vídeos quedan intactos. Se repitió la auditoría sobre los mismos archivos tras corregir los avisos breves. No hubo llamadas a reconstrucción.

| Vídeo conservado en GO | Tamaño | Duración | Codificado | Presentación | FPS | Fotogramas decodificados | Luz/detalle aceptados ahora | Por revisar ahora |
| --- | ---: | ---: | --- | --- | ---: | ---: | ---: | ---: |
| SALÓN | 38.418.233 B | 77,433333 s | H.264, 1920×1080 | Horizontal, sin giro | 30 | 2.323 | 2.323 | 0 |
| COCINA | 26.300.043 B | 21,103333 s | H.264, 1280×720 | Vertical, 720×1280, matriz −90° | 29,995 | 633 | 615 | 18 |

No se detectaron errores de decodificación ni de extracción local. Se usaron los tiempos de presentación reales, incluidos los del vídeo con frecuencia variable. Son las copias almacenadas en GO: no se ha recuperado el original sin comprimir de SALÓN de Fotos del iPhone, por lo que no se afirma una comparación con ese original ni se inventa la lente usada.

El código anterior habría marcado por poco detalle 1.009 fotogramas de SALÓN y 570 de COCINA. El cambio acepta 1.009 y 552 de esos fotogramas respectivamente; la inspección de ejemplos confirma bordes claros en imágenes antes rechazadas. No se considera que los 1.561 casos sean falsos rechazos certificados individualmente. El nuevo control sólo mide exposición y presencia de detalle, no nitidez óptica certificada ni aptitud para reconstrucción.

Los 18 casos restantes de COCINA se encuentran entre 9,868333–10,935 s y 13,268333–13,468333 s, con interrupciones de imágenes válidas. El motivo concreto es una densidad de bordes fuertes inferior al 3 % (entre 1,93 % y 2,99 %); uno tiene además detalle medio inferior a 3. La luz media va de 123,16 a 161,97, por lo que el rechazo no procede de falta de luz ni sobreexposición. La vista inspeccionada muestra principalmente muebles y azulejos lisos: no se debe describir como fallo de enfoque comprobado. Cada índice, tiempo y métrica está registrado en el CSV privado.

Revisión acotada equivalente al cliente, usando el mismo núcleo con píxeles escalados por FFmpeg:

- SALÓN: 72 candidatos extraídos/analizados, 72 aceptados, 0 por revisar, 24/24 intervalos con imagen válida. El muestreo antiguo de cinco instantes daba 2/5.
- COCINA: 24 candidatos extraídos/analizados, 24 aceptados, 0 por revisar, 8/8 intervalos con imagen válida. El muestreo antiguo daba 1/5. La auditoría densa sí revela los 18 casos breves entre esos instantes: el muestreo acotado no representa todos los fotogramas.

No se afirma equivalencia bit a bit entre el decodificador/escalador local y las miniaturas nativas iPhone. La ruta Expo se comprueba por separado con fixtures explícitos. Ambos vídeos completos carecen de trayectoria de sensores guardada: no es posible verificar sobre ellos los sectores físicos, movimiento del teléfono o solapamiento geométrico. Las pruebas de acumulación usan evidencia y trayectorias controladas, sin presentar ese resultado como cobertura real de estas habitaciones.

Se detectó y corrigió otra deficiencia: `expo-video` iOS informa `naturalSize` en la pista, pero genera miniaturas con `preferredTransform`. COCINA podía etiquetarse como horizontal por sus píxeles codificados. Ahora se conservan ambos tamaños y se usa la orientación de presentación observada en la miniatura; si no se puede comprobar, se informa desconocida.

También se separan fallo de extracción, fallo al analizar una imagen ya extraída y rechazo de calidad. La interfaz cuenta solicitadas, extraídas, aceptadas y por revisar, y conserva las causas de todos los candidatos, incluso si un vecino mejor representa el intervalo.

La política de voz anterior a esta continuación habría emitido una corrección de poco detalle en COCINA por un caso breve. Se añade una condición de problema mantenido durante 2,5 s, reiniciada cuando llega una imagen válida, además de los límites 20/60 s. La reproducción sobre las señales de imagen del vídeo completo da cero correcciones de calidad en ambos. Es una reproducción de política sobre señales reales, no un registro del audio hablado por el iPhone; sin trayectoria no se cuantifican avisos de movimiento reales.

Herramienta reproducible, sin red ni credenciales: `artifacts/go-app-mobile/scripts/diagnose-capture-video.mjs`. Los informes privados completos de la última ejecución están en `%TEMP%/go-capture-full-review-ewnFev`, con `summary.json` y `video-1/frames.csv`, `video-2/frames.csv`. La herramienta sólo lee las copias y escribe otro directorio temporal.

No se han localizado más vídeos en el bucket consultado. Esto no demuestra que se hayan perdido: pueden estar aún en la cola privada del iPhone, en otro entorno/cuenta o en otro destino. No se dispone de sus identificadores ni de acceso al contenedor privado iOS para distinguir esas posibilidades. No se pide otra grabación ni se presenta una de esas hipótesis como causa comprobada.

Verificación final de esta continuación: 22 pruebas dirigidas superadas, incluido el núcleo de sectores, giros de las flechas, persistencia del verde, límites de voz, problema breve frente a sostenido, menú orbital y extracción/orientación con fixtures nativos explícitos. TypeScript móvil superado. El bundle iOS real de 8089 contiene acumulación, voz sostenida, contadores separados de fallo y orientación de presentación; tamaño de respuesta observado 23.176.574 B. Metro conserva PID 10820 y projectRoot del worktree aislado. No se reinició ni se tocó 8088. Estos datos no sustituyen una prueba física del dispositivo.

## Análisis nativo durante la grabación: resultado de viabilidad

Versiones reales revisadas: Expo 58.0.19, React Native 0.88.0 y expo-camera 58.0.12. La API JavaScript instalada no expone buffers arbitrarios del vídeo. El código nativo iOS ya usa `AVCaptureVideoDataOutput` internamente para el escáner, pero entrega sólo resultados del escáner; no es una API de calidad ni se reutiliza el escáner como una vía oculta para extraer imágenes. En Android, el `ImageAnalysis` interno ni siquiera se enlaza en modo vídeo en la implementación instalada. Cambiar JavaScript no puede añadir esa capacidad al binario existente de Expo Go.

La opción que más reutiliza el sistema es ampliar la sesión de cámara existente mediante un cambio nativo versionado y una compilación de desarrollo de GO, conservando la UI, grabación, cola, revisión, persistencia y núcleo de sectores actuales:

1. iOS: salida `AVCaptureVideoDataOutput` en la misma `AVCaptureSession` del grabador; YUV/luminancia de baja resolución, cola de análisis separada y `alwaysDiscardsLateVideoFrames=true`. Procesar inicialmente 2–5 muestras/s y enviar a JavaScript métricas compactas. Mantener el vídeo original y no bloquearlo para analizar. Comprobar `canAddOutput` y combinaciones soportadas antes de prometer grabación 4K simultánea.
2. Android: `CameraX ImageAnalysis` junto con `Preview` y `VideoCapture`, si el hardware soporta esa combinación. Usar `STRATEGY_KEEP_ONLY_LATEST`, limitar resolución y cerrar cada `ImageProxy` en `finally`. Si falta capacidad, comunicarlo y desactivar el análisis, sin bajar silenciosamente la calidad del original.
3. Contrato de cada muestra: ID de sesión y fotograma, tiempo del medio, orientación aplicada, tamaño, métricas de luz/detalle, disponibilidad de enfoque/movimiento y número de muestras descartadas. Mantener relojes nativos coherentes con el vídeo y los sensores. No enviar píxeles por el puente ni a proveedores.
4. El mismo `acceptGuideEvidence` consume las comprobaciones reales; dos muestras válidas no deben convertirse en cobertura geométrica. Para solapamiento hacen falta correspondencias de características u optical flow medidos; para traslación/pose, ARKit/ARCore donde estén disponibles. El iPhone 14 no necesita LiDAR para obtener fotogramas o poses ARKit, pero eso tampoco proporciona una malla métrica completa.
5. Validar pérdida de fotogramas del vídeo, temperatura, memoria, orientación, interrupciones y rendimiento en el iPhone antes de activar el análisis. Descartar análisis antes que bloquear la grabación. El fotograma original no debe recortarse ni recomprimirse como efecto de esta guía.

Alternativa: VisionCamera ofrece una salida de fotogramas y procesamiento nativo/worklets. La documentación vigente llama `useFrameOutput` a lo que V1–V4 llamaban `useFrameProcessor`. No se ha instalado, no se presupone compatibilidad con el proyecto por el mero número de versión y no se cambia el motor de cámara sin un ensayo aislado de compilación/rendimiento.

PC1 es Windows: no dispone de Xcode ni puede compilar iOS localmente. La continuación de esta misma misión ha incorporado una implementación nativa candidata y el perfil EAS para compilar en macOS remoto, sin disponer de un Mac físico. El estado actual y los requisitos de firma están en `GO_ESPACIOS_RECONSTRUCTION_READINESS_20261202.md` y en `artifacts/go-app-mobile/modules/go-space-capture-native/README.md`; este avance sustituye el estado anterior de sólo investigación. No se han contratado compilaciones, servicios ni cuentas ni se ha alterado Expo Go. La implementación nativa todavía no está compilada ni se presenta como operativa.

Fuentes primarias: [AVCaptureVideoDataOutput](https://developer.apple.com/documentation/avfoundation/avcapturevideodataoutput), [CameraX ImageAnalysis](https://developer.android.com/media/camera/camerax/analyze), [salida de fotogramas VisionCamera](https://visioncamera.margelo.com/docs/frame-output), [compilaciones de desarrollo Expo y sistemas admitidos](https://docs.expo.dev/develop/development-builds/introduction/).
