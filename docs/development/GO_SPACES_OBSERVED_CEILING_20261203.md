# SALÓN: refinamiento fotográfico independiente del techo

## Alcance y conservación

Se reutiliza `REALISTA SIMULADO · entrada mejorada`. El nuevo derivado se llama
`REALISTA SIMULADO · techo y entrada`. No se reconstruye de nuevo la estancia,
no se trasladan incidencias y no se cambia la interfaz ni el visor.

Los vídeos, fotografías, configuraciones de cámara, modelos y comprobaciones
privadas permanecen fuera de Git, bajo `%LOCALAPPDATA%\GO Espacios`.
No se han realizado llamadas a proveedores, migraciones ni despliegues.

## Material y registro incremental

- Nueva grabación: 114.795.410 bytes, 105,348 segundos, 1920 × 1080, HEVC HDR.
- Original íntegro: hash de recepción comprobado y decodificación completa de
  3.160 fotogramas sin errores.
- Controles existentes de luz/detalle: 2.869 aceptados y 291 con detalle bajo.
  Este último resultado no prueba por sí solo desenfoque óptico: un techo liso
  también puede tener poco detalle.
- Se seleccionaron 69 imágenes nativas. Se reutilizaron las características,
  correspondencias y 317 cámaras anteriores, sin reconstrucción densa nueva.
- El registro inicial situó 49 vistas nuevas. La comprobación de proyección
  restringe cuáles pueden usarse en cada superficie. No todas son fiables ni
  todas miran al techo.
- Se fijaron los parámetros intrínsecos de la nueva cámara para comprobar de
  nuevo sus posiciones: quedaron 48 vistas y las 317 posiciones anteriores
  permanecieron idénticas. Las imágenes HDR tienen
  copias SDR de igual tamaño para el material del visor; el original no cambia.

## Herramienta

`artifacts/api-server/scripts/bake-observed-ceiling.mjs` recibe el modelo
preservado, una configuración privada y un directorio de salida independiente:

```powershell
node --max-old-space-size=4096 artifacts/api-server/scripts/bake-observed-ceiling.mjs <modelo> <configuracion-privada.json> <salida-nueva>
```

La configuración referencia el SHA del modelo y del vídeo, las cámaras COLMAP,
las fotografías nativas y polígonos revisados de techo visible. Los polígonos
evitan extender cortinas, paredes o mobiliario sobre el techo. No constituyen
una segmentación automática ni una medición de cobertura tridimensional.

Se requieren al menos 30 correspondencias a menos de cuatro píxeles, una
fracción de correspondencias válidas del 80 % y error mediano inferior a
2,5 píxeles. Se registra también el percentil 95, incluidos sus valores
atípicos; no se presenta la calibración como exacta.

Cuatro fotografías se proyectan sobre el techo estimado ya existente. Se
compensan diferencias de exposición y se suavizan las uniones. La iluminación
de la pintura no observada se estima mediante un ajuste robusto limitado al
rango observado. Los píxeles estimados y la geometría del techo siguen
identificados como tales. La exclusión opcional de reflejos verdes solo se
activa tras revisar visualmente este techo pintado; no debe aplicarse a
superficies verdes reales.

## Verificaciones y límites

- Derivado de 23.190.648 bytes, frente a los 23.022.444 de la versión conservada.
- Posiciones, normales, UV, índices y transformaciones: idénticos. Ningún objeto,
  puerta o ventana se mueve. Se conservan las fotografías de la malla original.
- 1.593.547 triángulos fotográficos idénticos, comprobados en coordenadas
  globales. También permanecen los doce triángulos del cerramiento estimado.
- 81 rayos de selección y seis direcciones interiores con intersección;
  coordenadas y versión del anclaje conservadas al serializar. No se crean
  incidencias reales durante las pruebas.
- Comparación con una vista reservada de la misma grabación: error RGB medio
  123,46 → 10,25 sobre los puntos evaluados del techo. Es una comprobación
  fotométrica limitada, no una prueba independiente de precisión geométrica.
- La textura tiene un 64,6 % de píxeles con proyección fotográfica válida según
  las máscaras. El resto es pintura estimada. No equivale al porcentaje de
  superficies reales reconstruidas.
- Comparaciones CPU desde cámaras idénticas y pruebas del archivo completo a
  través del middleware privado, con autorización de prueba en un servidor
  efímero. Esta prueba no suplanta la sesión real del propietario ni valida
  el rendimiento del iPhone.
- En las dos vistas superiores evaluadas, el salto medio conjunto entre techo
  estimado y fragmentos fotográficos disminuye un 33,2 %. La vista de entrada
  mejora claramente; la de cortinas empeora ligeramente en ese indicador
  (67,27 → 69,27). Esta limitación permanece registrada y no se presenta la
  mejora como uniforme en toda la estancia.

El resultado sigue siendo parcial. Persisten defectos de la geometría anterior,
uniones pendientes y limitaciones del plano estimado. No se certifican precisión
métrica ni calidad comercial. La valoración visual y la fluidez en iPhone quedan
pendientes de comprobación física.

## Presentación aislada

La promoción se realiza copiando únicamente el derivado revisado a un directorio
temporal ignorado por el catálogo, comprobando sus hashes y renombrándolo a su
nuevo UUID. No se sobrescribe ningún modelo ni se cambia la selección guardada.
Las incidencias anteriores siguen abriendo su versión exacta.

El catálogo de 8089 lee los modelos al entrar al módulo. No requiere reiniciar
Metro, modificar MAIN, 8088, PC2 ni alterar los permisos de acceso existentes.
