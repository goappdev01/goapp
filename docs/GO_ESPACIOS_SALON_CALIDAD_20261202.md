# SALÓN: recuperación y mejora fotográfica — PC1 8089

## Continuación: grabación complementaria y arrastre directo (02/12, 20:44)

La dirección confirma físicamente una mejora considerable de la versión conjunta, pero todavía insuficiente para uso comercial. Se mantiene disponible con sus vídeos, coordenadas e incidencias, sin sobrescribirla.

- **Arrastre corregido:** en navegación interior de mallas, un desplazamiento horizontal del dedo hacia la izquierda gira la vista hacia su derecha actual, y viceversa. Se corrige el signo del incremento de yaw, sin cambiar la convención de cámara guardada, el eje vertical, el pinch zoom o el temporizador de selección de 550 ms. Prueba matemática desde cinco orientaciones y revisión en el mismo visor real sobre el GLB actual: izquierda muestra la pared situada a la derecha de la puerta, el gesto inverso vuelve. Evidencias privadas `direct-drag-before.jpg`, `direct-drag-left-looks-right.jpg`. Validación táctil iPhone pendiente.
- **Original complementario:** en SALÓN de PC1 8089 se conserva primero el MOV/MP4 original del dispositivo en PC1, con hash y autorización por la API existente. El selector iOS usa representación Current y exportación Passthrough. La recepción local admite hasta 1.000.000.000 bytes; otros espacios conservan su límite de origen habitual de 120 MB y los límites de adjuntos/envío remoto no cambian. La grabación guiada del SALÓN recibe el mismo límite de archivo y conserva su duración máxima de 180 segundos. No se afirma una resolución físicamente obtenida antes de inspeccionar el nuevo archivo.
- Un original superior a 120 MB queda conservado en dispositivo/PC1 y **pendiente de guardar en GO**: no se retira de la cola ni se comunica una subida remota que no ha ocurrido. No se inicia reconstrucción externa. Una prueba de transporte completa con 128 MiB de bytes ficticios confirma almacenamiento/hash y aislamiento del receptor; no es una grabación ni una prueba de calidad 3D. Una prueba de archivo/cola con metadatos de 350 MB verifica recuperación de la cola y preservación del original al recargar, con mocks nativos explícitos.
- **Ampliación preparada:** copia independiente en `%LOCALAPPDATA%/GO Espacios/salon-complement-20261202`: base SQLite COLMAP, 246 fotogramas nativos, sus recibos, miniaturas y las 237 cámaras anteriores. SHA de la base copiada `feb95766b8ef1fc5408052d47445c1575f48bbb646672f1dad7a505edd6be1c9`. El plan conserva originales/espacios/versiones; prevé añadir las nuevas características/coincidencias y reutilizar el registro mediante `--input_path` y `--Mapper.fix_existing_frames 1`, admitidos por COLMAP 4.2 instalado. No se ejecuta todavía esa ampliación: falta recibir y verificar el nuevo vídeo y sus imágenes. No se migran incidencias automáticamente.
- **Prueba de artefactos en curso:** se reutiliza el mismo motor OpenMVS y exactamente la malla conjunta, sin cerrar huecos ni decimar. La opción oficial `--virtual-face-images 3` agrupa triángulos coplanares para la asignación fotográfica; no crea caras nuevas. Se conserva la exportación anterior, se mantiene desactivada la nivelación de color que había ennegrecido las texturas y se prueba una variante separada. No se presenta como una mejora antes de revisar su salida. [Implementación oficial de OpenMVS](https://github.com/cdcseacave/openMVS/blob/v2.4.0/libs/MVS/SceneTexture.cpp).
- **Verificación:** TypeScript móvil superado; once pruebas dirigidas de recepción, cola, alcance por cuenta, cámara guiada, sentido del gesto y persistencia de incidencias superadas. Se reinicia solo el Metro 8089 para cargar el receptor actualizado; PID 5788 verificado escuchando. MAIN, 8088, PC2, servicios y pilotos sin modificar.

Para incorporar la nueva toma: Expo Go `exp://100.105.48.111:8089` → GO Espacios → Espacios → SALÓN → Capturar espacio → Subir vídeos. Mantener el original en Fotos. No pulsar Procesar para esta prueba local. La copia privada en PC1 permite analizar y combinar el archivo cuando termine de recibirse, sin nuevas credenciales ni créditos externos.

**Cierre técnico de esta preparación, 20:48:** la variante fotográfica termina su asignación con **325.058 parches frente a los 61.506 anteriores**, un aumento de fragmentación de 5,28 veces. Se rechaza por ese criterio técnico y se detiene exclusivamente ese cálculo antes de seguir gastando CPU en su empaquetado. No se afirma una mejora ni se publica otro modelo por esa prueba. Sus registros y archivos provisionales siguen en `photo-virtual3`; no se altera ninguna malla anterior. La opción por sí sola no ha resuelto los artefactos de este material.

El bundle nativo contiene la nueva recepción, el modo Current/Passthrough y la identidad de la rama. El visor usa un bundle DOM separado: también se descarga **la URL real emitida por Expo** y se comprueba allí `interiorLookAfterDrag`, el signo positivo del incremento horizontal, el pinch zoom, los 550 ms y el raycast. Evidencia privada `expo-dom-direct-drag-proof.json` (4.656.850 bytes, SHA-256 `86e918af6905b32e487bdc8ee35512a2969af57c344dc352998cc20fcef2dad5`). No se confunde el proxy nativo del WebView con el código que ejecuta la escena.

Los huecos geométricos y la calidad comercial continúan pendientes. A esta hora no se ha recibido un original complementario nuevo en PC1. La siguiente reconstrucción solo incorporará el archivo cuando exista, se confirme que es del SALÓN y pase análisis/selección de fotogramas. No se repiten ni eliminan los originales o modelos actuales.

## Entrega conjunta verificable (02/12, 20:16)

**Disponible en PC1 8089:** GO Espacios → Planos → Espacios realistas → SALÓN → **Ver SALÓN · nueva reconstrucción** → Pantalla completa. Los accesos anteriores «SALÓN» y «SALÓN · texturas» permanecen con sus versiones e incidencias. Expo Go: `exp://100.105.48.111:8089`.

| Evidencia | Resultado real |
|---|---|
| Originales recuperados | 11 MOV, incluidos los diez pendientes; 1.040.982.352 bytes, SHA-256 comprobados. Copia privada en PC1, cola del iPhone conservada; no se afirma que sus subidas remotas estén completadas. |
| Fuentes del modelo | Diez grabaciones del SALÓN; el vídeo del baño se conserva y se excluye. 246 JPEG nativos seleccionados de 10.819 fotogramas del SALÓN decodificados. |
| Registro conjunto | 237 cámaras de las diez grabaciones, 37.387 puntos dispersos, error medio 1,037 px. |
| Geometría densa | 227 mapas fusionados, 1.281.566 puntos, 1.607.128 triángulos antes de excluir el parche sin fotografía. Sin relleno de huecos, suavizado ni modo torre. |
| Versión móvil | Activo `3b06119c-1062-4d3d-8f42-f2e4c75251f0`, versión `d9071763-dbb9-43e1-8800-bce0522e89ce`, **39.858.668 bytes**, **1.593.547 triángulos**, diez atlas fotográficos. |
| Integridad | GLB SHA-256 `a427b08bcae2c68ce72f6ce666a24d78fe367d0ef2bc5e1a8fe0fe0b8308baf0`; copia al catálogo privado vuelve a coincidir con el hash. Solicitud anónima al catálogo real: 401. |
| Puntos | 71 impactos válidos de 81 rayos de prueba desde la cámara inicial; puntos, normales, cámara y versión sobreviven exactamente la serialización. No se migra ninguna incidencia anterior ni se certifica precisión métrica. El visor conserva pulsación de 550 ms y cancelación por movimiento/multitáctil. |
| Muestreo de vistas | 432 rayos desde cada quinta cámara registrada: 386 impactos fotográficos, 46 sin geometría, sin píxeles negros o de relleno en esos impactos. No equivale a certificar toda la sala; no se compara directamente su porcentaje con recorridos anteriores distintos. |
| Pruebas | TypeScript móvil superado tras retirar la transferencia automática ya completada; recuperación, aislamiento, versiones, incidencias, orientación y exclusión del parche JPEG verificadas con pruebas dirigidas. La última batería dirigida de ocho pruebas pasa. Fixtures de permisos/persistencia diferenciados del modelo real. |
| Revisión visual | El mismo `SpaceModelReview.dom.tsx` abre el GLB real, notifica diez superficies y permite recorrer los ángulos interiores y vista general sin error. Evidencias privadas: `combined-front.jpg`, `combined-curtains.jpg`, `combined-red-sofa-wall.jpg`, `combined-missing-wall.jpg`, `combined-overview.jpg`. Rendimiento/calidad física de esta versión nueva en iPhone pendientes. |

La malla y diez atlas 4096² íntegros están en `salon-multi-originals-20261202/photo-reference`; no se modifican. El primer empaquetado completo supera el límite móvil conservador (50.864.860 bytes tras cuantizar y compactar índices) y se detiene antes de publicarse. Se prepara una **copia separada** de los atlas a 2048² con Lanczos y JPEG 4:4:4; no se cambia la geometría. La memoria base decodificada de las texturas baja de 671.088.640 a 167.772.160 bytes; no es una medición de memoria del iPhone. Se conserva recibo de hashes, dimensiones y PSNR frente al atlas nativo reescalando la copia: 30,80–48,04 dB, incluyendo los píxeles sin utilizar. Esa cifra no certifica por sí sola el aspecto del salón.

La cuantización móvil de posiciones/UV es de 16 bits, sin eliminar triángulos: error máximo por coordenada 0,000140745 unidades de modelo. La escala no está calibrada y no se traduce esa cifra a centímetros. Se excluyen únicamente 13.581 caras del parche de color sin fotografía, identificado en las UV originales antes de reducir texturas. El OBJ íntegro conserva también esas caras para auditoría. Los modelos anteriores vuelven a verificarse por hash y siguen intactos.

### Causa y límites, sin ocultar huecos

- **Confirmado:** el ennegrecimiento de la primera exportación procedía de la nivelación de color global/local, contrastado con control sobre la misma geometría. La representación actual conserva fotografía y no presenta ese ennegrecimiento masivo.
- **Confirmado:** una parte de los defectos restantes es geometría ausente, no un fallo de carga o color del visor. La referencia OBJ independiente y GO reproducen huecos; el raycast confirma las ausencias.
- **Confirmado:** las caras magenta eran un parche no fotografiado del OBJ. Se detectan mediante UV colapsadas y color JPEG alterado, sin descartar superficies fotografiadas por su color.
- **Observado:** se recuperan más suelo, marcos, paredes y mobiliario. Persisten huecos grandes en paredes lisas sobre los sofás, sectores del techo y superficies de vidrio; también hay cambios de color entre parches fotográficos y algunos fragmentos. **No se considera alcanzada la calidad comercial.**
- **Hipótesis compatibles con la evidencia, sin causa única demostrada:** falta de correspondencias estables en superficies lisas, reflejos/transparencia, oclusiones y cambios de exposición entre grabaciones. Que un vídeo supere luz/detalle no acredita profundidad. No se afirma que una zona visible en las imágenes nunca se grabara.

Se han utilizado las diez grabaciones compatibles; no se solicita otra grabación para validar este avance. Si después de la prueba física se decide completar zonas, el plan dirigido es:

| Zona visible incompleta | Captura complementaria propuesta, no garantía de reconstrucción |
|---|---|
| Pared sobre el sofá claro, entre el cuadro abstracto y la vitrina; pared sobre el sofá rojo | Una pasada por pared de 12–15 s desde el lado opuesto, a unos 1,5–2 m si hay espacio. Desplazamiento lateral continuo de 1–1,5 m, conservando cuadro, moldura o marcos visibles como referencias. No girar desde un único punto. |
| Techo central y uniones techo/pared | Tres posiciones separadas aproximadamente 0,7–1 m; inclinar 30–45° hacia arriba e incluir moldura y parte superior de muebles o marcos. Unos 5 s por posición y traslados lentos entre ellas, 20–25 s en total. |
| Cristales de puertas/vitrina | No prometer que otra pasada reconstruya vidrio transparente o reflejos. Priorizar marco y superficies opacas; solo anclar incidencias donde exista geometría verificada. |

Mantener luz y mobiliario estables, evitar giros del dispositivo durante cada clip y desplazarse despacio. La orientación vertical u horizontal sigue admitida. Este plan se ofrece para decidir tras la revisión, sin pedir ahora nuevas grabaciones ni asumir que resuelva todas las limitaciones.

No se han consumido créditos ni enviado vídeos/imágenes a proveedores, cambiado producción, MAIN, 8088, PC2/PC3 o los pilotos. Código publicado únicamente en la rama aislada; integración en MAIN diferida hasta revisión y coordinación con PC2. Los archivos privados no entran en Git. Las secciones siguientes son historial de ejecución, no pendientes actuales de recuperación/cálculo.

## Resultado de la recuperación y cálculo conjunto (02/12, 19:18)

Los diez pendientes son recuperables: se han conservado **once MOV originales**, incluidos los diez pendientes y el original del vídeo preparado de 77 segundos. Son 1.040.982.352 bytes y sus SHA-256 coinciden con los recibos de transferencia. La recuperación está archivada privadamente en PC1; no equivale a haber completado sus cargas remotas. No se borran originales ni cola. Terminada esa recuperación autorizada, se retira su disparador automático para no reenviar el mismo gigabyte al reabrir la biblioteca. Sigue disponible la acción manual con bloqueo de duplicados y recibos.

La revisión visual identifica **diez grabaciones del SALÓN y una del baño**, que se conserva excluida. Auditoría completa: 11.543 fotogramas decodificados, 10.819 del SALÓN, sin errores de decodificación. Dos fotogramas oscuros del clip de 13,6 segundos no superan iluminación; los demás superan los controles disponibles de luz/detalle. Esto no certifica enfoque óptico, solapamiento o cobertura 3D. No se han solicitado nuevas grabaciones.

Se han extraído **246 JPEG a resolución nativa**, seleccionando el mejor candidato aceptado de cada ventana de 1,5 segundos de las diez grabaciones. Hashes, tiempos reales y resoluciones quedan en `salon-multi-originals-20261202/recordings.json`, fuera de Git. Las imágenes de baja resolución se usan únicamente para proponer parejas; SIFT y geometría verifican las coincidencias sobre las imágenes de trabajo. Resultado: 2.308 parejas con al menos 40 correspondencias válidas, 1.549 entre vídeos distintos.

COLMAP termina en un único componente con **237/246 cámaras registradas de las diez grabaciones**, 37.387 puntos y error medio de reproyección de 1,037 píxeles. La mediana del máximo ángulo de triangulación muestreado pasa de 5,45° en el vídeo único a 8,88° en el conjunto. No es una medición en centímetros ni una garantía de superficies completas. Las nueve perspectivas no registradas no se colocan artificialmente. Las cámaras de cada grabación tienen intrínsecos independientes. Las tomas giradas no determinan la orientación vertical común: se usa como referencia el recorrido original verificado. Dos pruebas dirigidas de esta protección superadas.

La densificación del vídeo único termina con 995.463 puntos y una malla de 1.331.330 triángulos, sin suavizado ni cierre de huecos. El candidato fotográfico de 38.336.860 bytes, con tres atlas 4096², está **fuera del catálogo**: la revisión en el mismo visor de GO reconoce puerta, lámpara y mobiliario, pero sigue mostrando superficies ausentes. Sus 279 rayos muestreados dan 82 sin geometría y 197 fotográficos, sin muestras negras en esos impactos. No se compara ese porcentaje directamente con las 111 cámaras antiguas: los recorridos y vistas muestreadas son diferentes.

Una variante de control sin mipmaps conserva exactamente la geometría y fotografías; no elimina los artefactos de color a distancia y se descarta como solución. No se publica una modificación del visor basada en esa hipótesis. Las variantes, capturas y archivos originales siguen conservados privadamente. El filtrado no explica por sí solo los huecos.

La referencia independiente `OBJLoader/MTLLoader` reproduce los mismos defectos del GLB. Una inspección puntual localiza `face:746526`, UV `[0.002441,0.999756]`, en el parche sin fotografía del atlas, con píxel `[221,32,187]`. La auditoría completa encuentra **15.088 caras con exactamente las mismas tres UV colapsadas**, todas en ese único parche. El JPEG había mezclado el magenta con el borde: exigir `[255,0,255]` impedía detectarlo. Se corrige la exportación exigiendo simultáneamente UV colapsadas y dominancia del color de diagnóstico; no se rechaza una superficie fotografiada por su color. Dos pruebas dirigidas superadas. La variante corregida de control conserva 1.316.242 triángulos, 37.751.508 bytes y las tres fotografías originales incrustadas. Revisión en el visor GO: desaparecen los triángulos magenta, permanecen los huecos. Evidencia privada `single155-observed-only-overview.jpg`, comparable a `single155-OBJ-reference-overview.jpg`. No se borra ni modifica el OBJ ni se publica aún esta variante de control.

**Cálculo conjunto todavía en ejecución a esta hora:** imágenes de textura sin recorte y hasta 3840 píxeles; profundidad móvil con máximo de 768, una iteración de consistencia geométrica, fusión de al menos tres vistas y dos hilos CPU. La pasada inicial de 1280 resultó demasiado lenta: sus doce mapas terminados se conservan en `density-1280-cache`. La reducción operativa de profundidad no se aplica a los originales ni a las fotografías usadas para texturas. Se desactivan expresamente el modo torre, el recorte automático ROI, el suavizado y el relleno de huecos. El resultado pasa por validación de archivo, raycast y revisión visual antes de incorporarse como **nueva versión**, sin trasladar incidencias anteriores.

Los apartados siguientes son el registro de las etapas anteriores; sus antiguos pendientes de recuperación y emparejamiento han quedado resueltos por los resultados de esta sección. La calidad comercial del nuevo conjunto sigue pendiente de su terminación y de la comprobación física.

## Continuación tras la prueba física (02/12, tarde)

- Corregida la biblioteca real: nombre/estado en una fila propia y acciones en dos columnas que crecen verticalmente; los botones de los trabajos de reconstrucción usan la misma disposición. Revisión visual RN Web del componente real a 320/390/430 px, con diez pendientes ficticios claramente identificados. Captura privada `library-controls-320-390-430.png`. TypeScript y las 11 pruebas dirigidas de incidencias/recuperación superadas. Encabezado separado del área de Ajustes, sin modificar ese control.
- **Recuperados 11/11 originales** en PC1: diez pendientes más el MOV original de 77 segundos. Inventario recibido desde la sesión autorizada el 02/12 a las 17:02:31 UTC; hashes comprobados contra los archivos locales, 1.040.982.352 bytes. Nueve fuentes están codificadas en 3840 × 2160 y llevan rotación de presentación; no se confunde resolución codificada con orientación visible. La cola y los originales del iPhone no se eliminan. La copia a PC1 no se presenta como una subida ya completada al almacenamiento remoto de GO.
- Una grabación (`mx5juind-qlnqtv4m4z`, 24,13 s) es del **baño**, comprobada visualmente en trece instantes de 0 a 24 s. Se conserva pero se excluye por completo del modelo de SALÓN. El resto de contactos muestran el salón. `recovered-originals.json` y `all-originals-contact.jpg` permanecen privados fuera de Git.
- El muestreo del modelo texturizado actual desde las cámaras originales arroja 207 rayos: **52 sin triángulos**, 155 sobre fotografía, 0 muestras negras y 0 de color de relleno. Esto localiza cortes reales de geometría en esas vistas; no certifica toda la cobertura de la sala. Resultado reproducible en `coverage-evidence.json`, junto al modelo anterior. No se toca el visor para disimularlo.
- Comparación acotada de ocho fotogramas coincidentes del MOV original y MP4 preparado: 1920 × 1080 en ambos, PSNR de 35,07 a 43,67 dB en sus exportaciones JPEG. Incluye la compresión JPEG de extracción; no es una certificación exhaustiva del códec. Hay diferencias de imagen, pero el muestreo anterior demuestra que parte importante del negro corresponde a geometría ausente, no a píxeles negros de la copia preparada.
- El emparejamiento global previo terminó sin errores y la reconstrucción `sparse-final/1` registra **155/155 cámaras y 31.921 puntos**, error medio de reproyección 0,825 px. El componente `0` de dos cámaras se conserva como diagnóstico descartado; la densificación usa expresamente el componente `1`. La densificación de este recorrido está en ejecución; no se afirma que haya producido aún el modelo final.
- Auditoría completa de los originales y preparación multigrabación en marcha. Fotogramas a resolución nativa, una selección de detalle aceptado por ventana de 1,5 s, sin tocar las fuentes. Cámaras separadas por grabación. La selección de posibles parejas por miniaturas solo reduce trabajo: COLMAP debe verificar SIFT y geometría antes de unirlas. No se mezclan las imágenes del baño. No se han consumido créditos externos.

El resto del documento recoge la primera entrega y sus evidencias; las cifras de material recuperado y de cámaras de esta continuación sustituyen los antiguos pendientes correspondientes. El objetivo comercial sigue pendiente de nuevo modelo y validación física.

## Alcance y protección

Trabajo aislado de `codex/go-spaces-guided-capture-20261201`, partiendo de `8221d3527c618526b6ba72acb3d612b11e3cfb34`. Sin cambios en MAIN, 8088, PC2/PC3, servicios, permisos o reconstrucciones externas. No se modifica el visor ni el repositorio de incidencias que el propietario ha validado físicamente.

## Material disponible y recuperación

La consulta de solo lectura de `go_spaces`, `go_space_media` y `storage.objects` verifica un único vídeo remoto de SALÓN, `mx4m3g1g-u67nvvn4kq`: 38.418.233 bytes, 77,433333 s, H.264, 1920 × 1080, 30 fps. SHA-256 `2a705afc1f24a69f7da7f4969f7129b27f1bac1371a1dff222407958bbd8f520`. La copia repetida en Descargas tiene el mismo hash: no es otra perspectiva.

Es una copia preparada. Los metadatos conservan el hash del MOV original de 84.682.807 bytes (`08e9b4e3e501f23932f76fb678f698a3c9430b96810db8f7d7bb50e487e3bf54`); ese original no está en Storage. Los diez pendientes comunicados por el propietario no constan en el servidor. Su cantidad y recuperabilidad todavía requieren leer la cola y archivos privados del iPhone; no se presupone que hayan desaparecido.

Se incorpora recuperación optativa **solo en 8089 y para SALÓN**: «Conservar originales en PC1», en Vídeos guardados. Revalida el acceso contra la API oficial, copia el MOV/MP4 original por IDs de la cola/catálogo del espacio y devuelve recibos con tamaño y SHA-256. No borra archivos ni entradas de cola, no envía al proveedor, no cambia permisos. Reintentos idénticos no duplican el original; bytes diferentes se conservan separadamente. Archivos interrumpidos quedan como `.partial`, nunca como una copia completa. No hay ruta pública de descarga.

El cliente restringe esta recuperación a la dirección autorizada `100.105.48.111:8089`; no se ofrece ni se envían credenciales a otros Metros/ordenadores.

Destino privado: `%LOCALAPPDATA%\GO Espacios\recovered\<spaceId>`. La copia preparada ya está archivada y verificada. La recuperación de los pendientes necesita que el iPhone ejecute esta transferencia; Windows no puede leer por sí solo el sandbox de Expo Go.

## Defecto encontrado y corrección ejecutada

La representación anterior de SALÓN eran 327.807 puntos de color medidos y una malla invisible de inspección. No eran gaussianas entrenadas. La geometría procedía de 111 cámaras registradas de 155 candidatas; había otros componentes desconectados. Una imagen que supera controles de iluminación/detalle no acredita profundidad o cobertura geométrica.

La exportación texturizada OpenMVS original y la OBJ independiente muestran aproximadamente **96,47 % de centroides de triángulos muestreados negros**. La prueba de control sobre la misma escena de baja resolución, sin corrección global/local de uniones de color, reduce esa cifra a **0,227 %**. La escena con imágenes de mayor resolución y esas correcciones desactivadas da **0,220 %**. Esto identifica la etapa de nivelación de color como causa del ennegrecimiento; no es un fallo de navegación de GO. No se atribuye todavía a una de las dos correcciones por separado.

Se genera GLB con UV por esquina a partir del OBJ medido, JPEG fotográfico incrustado, material sin iluminación artificial y doble cara. Sin decimación ni cierre de huecos. No se retocan paredes, objetos ni texturas con IA.

Nueva versión servida privadamente: `5bc2be01-8fdd-4157-82c1-5a2313d1aa67`, versión espacial `8f862eb5-610b-4026-8f2e-97bf61a4a20f`, 14.779.608 bytes, 465.094 triángulos, atlas 4096². SHA-256 `ab054a7b681c770d097067dfcf925f6a66ba8f31033bfae00ae3d39e092e9ae7`. Nombre «SALÓN · texturas».

Verificación real en el mismo `SpaceModelReview.dom.tsx`: muestra puerta, cuadro, lámpara, suelo y mobiliario con fotografía reconocible. Se ha girado y usado la vista general. Persisten huecos grandes, techo incompleto y zonas sin geometría; **no es aún una reconstrucción comercialmente aceptada**.

Evidencias privadas en `%LOCALAPPDATA%\GO Espacios\salon-quality-20261202`: `after-texture-front.png`, `after-texture-missing-view.png`, `after-texture-overview.png`. Los candidatos rechazados se conservan fuera del catálogo. Todos los modelos anteriores siguen intactos.

## Geometría e incidencias

Comparación de las 1.395.282 esquinas: diferencia máxima `9,5367431640625e-7` unidades de modelo por redondeo OBJ; misma orientación y cámara inicial. 59/81 rayos alcanzan la malla nueva. Dos puntos distintos y sus normales/cámaras/versiones sobreviven una serialización y lectura exactas. No se ha migrado ninguna incidencia anterior ni certificado precisión de 15 cm. La nueva versión tiene IDs propios, por lo que un anclaje antiguo sigue abriendo su modelo anterior.

## Extracción y ampliación geométrica

Se reutiliza la auditoría completa de los 2.323 fotogramas ya decodificados, sin repetirla. Selección de la mejor puntuación de detalle aceptada por cada medio segundo: **155 JPEG a resolución nativa 1920 × 1080**, sin escalarlos a 1280. Los originales y sus hashes permanecen intactos. Los umbrales de luz/detalle no rechazaron candidatos; esto no certifica enfoque óptico, solapamiento ni geometría. Se excluyen del procesamiento los demás candidatos temporales, no del vídeo conservado.

Carpeta `salon-quality-20261202\best-1080`: manifiesto de cada fotograma con instante real, puntuación, tamaño y hash; base COLMAP independiente. Extracción SIFT CPU terminada; emparejamiento global en ejecución para intentar conectar más perspectivas que la pasada secuencial anterior. No se publicará una nueva geometría sin comprobar registro, texturas, alineación y visor. Los diez pendientes no se incluyen ficticiamente en este cálculo.

Una instantánea SQLite coherente, leída sin modificar la base del cálculo, contiene 985 parejas con al menos 40 correspondencias verificadas e integridad `ok`. La reconstrucción provisional de esa instantánea registra 97 cámaras y 13.816 puntos en un solo componente, incluidas imágenes del inicio y del final. No es el resultado definitivo del emparejamiento global ni sustituye al modelo servido. Quedan `registration-snapshot.db`, `mapping-snapshot.log` y `sparse-snapshot/0` para reproducibilidad sin repetir esta prueba.

## Motores y límites contrastados

- [COLMAP](https://colmap.github.io/tutorial.html): poses y reconstrucción dispersa local; OpenMVS permite densificación y texturas CPU con los recursos ya instalados. Es el recorrido gratuito efectivamente ejecutado.
- [OpenMVS, opciones de texturizado v2.4](https://github.com/cdcseacave/openMVS/blob/v2.4.0/apps/TextureMesh/TextureMesh.cpp): prueba controlada con `--global-seam-leveling 0 --local-seam-leveling 0 --close-holes 0 --decimate 1 --sharpness-weight 0`.
- [KIRI 3DGS imágenes](https://docs.kiriengine.app/3dgs-scan/image-upload/): puede procesar imágenes y generar gaussianas más malla opcional. No se ha enviado ninguna imagen ni vídeo ni iniciado otra tarea. El fallo previo de SALÓN queda conservado.
- [3DGS de referencia](https://github.com/graphdeco-inria/gaussian-splatting#hardware-requirements): requiere GPU CUDA de capacidad 7.0+. La GT 710 de PC1 tiene 1 GB; esta no es una ruta local viable de calidad equivalente. Las gaussianas de COCINA no corresponden a SALÓN y no se reutilizan como si fueran suyas.
- [OpenSplat](https://github.com/WebODM/OpenSplat): alternativa libre que admite CPU, documentada como aproximadamente 100 veces más lenta; necesitaría compilación y dependencias que no están disponibles en PC1 (`cmake`, `cl`, `nvcc` no encontrados). No se compra el binario ni se hace una instalación masiva para aparentar una solución inmediata.

## Pruebas y acceso

TypeScript móvil superado. Pruebas dirigidas de recuperación, aislamiento, versiones, persistencia de incidencias, calendario e interacción espacial superadas (fixtures expresamente separados del modelo real). Bundle iOS de 8089 contiene la recuperación y los módulos de incidencias; la confirmación no se basa solo en HTTP 200.

Expo Go: `exp://100.105.48.111:8089` → GO Espacios → Planos → Espacios realistas → SALÓN → **Ver SALÓN · texturas** → Pantalla completa. La versión anterior «Ver SALÓN» permanece disponible con sus incidencias.

Pendientes: recuperar material del iPhone, completar y comparar el nuevo cálculo geométrico, combinar únicamente grabaciones verificadas del mismo espacio, rendimiento/calidad física en iPhone y aceptación del propietario. No se declara cumplido el objetivo comercial.
