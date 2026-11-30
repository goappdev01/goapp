# GO Espacios · análisis privado de COCINA (30/11/2026)

Este informe compara copias locales del resultado ya archivado de la tarea `91bf771e-acf8-46c3-8aad-0555ba8032f1`. No se envió el vídeo ni se solicitó otra reconstrucción. Los archivos de escena y las capturas comparativas permanecen fuera de Git.

SHA-256 de las copias usadas: ZIP original `d5600fb0ba68cfe5a27f50712d11b93c6423cb473ce82c7b33f850f0032cf38e`; GLB original `1c4580db2e4b02319346f99d137c5416d7b7f0c45e2367d0779800faa2e2c675`; GLB móvil alojado `93a75dc02f6a7a6848a4685b2ece727c08753758a42568053f0fefb06264da0e`; candidato local 45 % `eeaf7ba80ede3ae99fcd893153e0bbd792d63e6563330af22d25900007574802`.

| Versión | Tamaño | Triángulos | Textura JPEG | Celdas de superficie ocupadas* |
| --- | ---: | ---: | ---: | ---: |
| GLB original | 216.1 MB | 1,979,988 | 2,411,781 B | 44,182 |
| GLB móvil conservado | 15.1 MB | 356,253 | 2,411,781 B | 40,470 (40,242 coinciden con el original) |
| Candidato local 45 % | 30.8 MB | 890,936 | 2,411,781 B | 43,023 (42,854 coinciden con el original) |

\* Malla de 128³ celdas sobre los centroides de triángulos, en el mismo marco espacial. Es una medida relativa de cobertura; no demuestra que una superficie sea continua, completa ni métrica. Los tres GLB tienen la misma caja envolvente. El atlas JPEG embebido es idéntico byte a byte entre original y derivado móvil.

El renderizado del original y del derivado desde la misma cámara muestra agujeros, deformaciones y fragmentos sueltos **ya presentes en el GLB original**. La reducción móvil añade pérdida visible de detalle y pequeñas discontinuidades, pero no explica los defectos mayores. La simplificación conserva superficies locales: el triángulo más largo pasa de 1.279 a 1.395 unidades sin calibrar, sin crear caras que crucen la vivienda. El error geométrico devuelto por el simplificador para la versión de 15.1 MB es 0.000220. Una primera lectura binaria que ignoraba el `byteStride: 32` del derivado producía una falsa alarma de geometría corrupta; se corrigió y se contrastó con una relectura mediante glTF Transform.

El ZIP original contiene además `3DGS.ply` de 168,401,715 B: 679,033 gaussianas con opacidad, escalas, rotaciones y coeficientes de color esféricos. Esto permite estudiar una visualización Gaussian Splatting real. Sus coordenadas incluyen valores extremos aproximados de ±241 unidades frente al rango mucho menor de la malla; hay que filtrar artefactos y **validar** la transformación entre splat y malla antes de usar puntos de selección compartidos. No se puede tratar el splat como una superficie física ni extraer de él precisión métrica.

## Decisión técnica

1. Conservar intactos el ZIP/GLB original, el PLY, el derivado actual y el vídeo privado. Mantener la versión de 15.1 MB como referencia navegable hasta validar rendimiento móvil de otra versión.
2. Para mejorar la vista, probar localmente el splat en un visor compatible y comprimirlo con un formato de ejecución (por ejemplo SOG), sin cambiar su procedencia ni subirlo a servicios externos. El visor debe cargar visualmente el splat y usar la malla **solo** para raycast y anclajes versionados. Rechazar selección donde no exista geometría fiable; no rellenar agujeros inventando superficies.
3. El candidato de 30.8 MB conserva más cobertura que la reducción actual y cabe bajo el límite de 39 MB, pero requiere medición de memoria, carga y gestos en iPhone antes de sustituir el derivado alojado. Una malla más densa no recupera las superficies ausentes en el original.
4. Filtrado de fragmentos, reconstrucción de superficies, calibración y alineación splat/malla deben revisarse visualmente antes de publicar una versión apta para inspección profesional. El resultado actual permanece privado y sin calibrar.

El visor del cliente incorpora un modo a pantalla completa y conserva el flujo actual para crear incidencias sobre la malla existente. No se ha validado físicamente la mejora de calidad ni el splat en iPhone.

## Referencias técnicas

- KIRI Engine, Video Upload: `isMesh=1` genera un archivo de malla separado del PLY 3DGS. https://docs.kiriengine.app/3dgs-scan/video-upload/
- PlayCanvas, SuperSplat Viewer: visor abierto con soporte para splats y malla de colisión separada. https://github.com/playcanvas/supersplat-viewer
- PlayCanvas, formatos de importación/exportación: PLY sin comprimir, PLY comprimido y SOG. https://github.com/playcanvas/developer-site/blob/main/docs/user-manual/supersplat/editor/import-export.md

### Comprobación local posterior de las 679.033 gaussianas

El PLY privado original de 168.401.715 B se convirtió **localmente**, sin subirlo a ningún proveedor, con `@playcanvas/splat-transform` 3.12.0. El SOG resultante ocupa 8.356.706 B y su metadato conserva las 679.033 gaussianas y tres bandas de color esférico. También se generó un HTML autónomo de 14,6 MB para evaluar su visualización. Estos derivados de prueba permanecen fuera de Git y no sustituyen el PLY, el GLB original ni la malla móvil privada.

La conversión acredita compatibilidad de formato y una reducción notable de transferencia; **no acredita calidad visual en iPhone, alineación con la malla ni precisión de los anclajes**. Tras 25 segundos de carga real, el visor local de escritorio generó un fotograma de interior con colores y texturas fotográficas, aunque con zonas borrosas y fragmentos incompletos. La captura privada quedó fuera de Git en `%TEMP%/go-cocina-sog-cdp.png`. El siguiente paso es comparar vistas de splat y malla en un mismo sistema de coordenadas, filtrar los puntos extremos sin eliminar superficies válidas y medir memoria y fotogramas en iPhone. Hasta verificar esa correspondencia, las incidencias continúan ancladas exclusivamente a la malla real versionada.

### Regresión del visor tras PR #50

Se reprodujo localmente con el GLB móvil privado: el cargador emitía `ready`, pero quedaban **cero** canvas en el DOM y la pantalla permanecía oscura. La PR #50 hizo que el texto de carga se retirara del mismo nodo donde Three.js había insertado imperativamente el canvas; al reconciliar ese nodo, React retiraba también el canvas. Se separó un contenedor exclusivo para WebGL del aviso React. Con el mismo GLB, la prueba de escritorio pasó de `ready / 0 canvas` a `ready / 1 canvas`. La visualización física en iPhone después de esta corrección sigue pendiente de comprobación.
