# COCINA: representación gaussiana privada

## Material conservado

- El vídeo privado de 26,3 MB, el archivo original de reconstrucción, el GLB original y el GLB móvil permanecen intactos. Esta modificación no consulta KIRI ni inicia otro trabajo.
- El archivo PLY original contiene 679.033 gaussianas. Una conversión local sobre ese archivo produjo un SOG de 8.503.586 bytes conservando las 679.033 gaussianas. El derivado SOG se genera en GO a partir del ZIP privado ya archivado, bajo la misma cuenta y versión del modelo. No se publica.
- La conversión local tardó 123,8 segundos en PC1. Este tiempo es una medición de PC1, no una estimación del servidor ni del iPhone.

## Correspondencia espacial

Una muestra de 48.177 centros gaussianos y 33.029 vértices del GLB mostró el mejor solapamiento de celdas de 0,35 unidades con el cambio de ejes `[x, -z, y]` y un desplazamiento aproximado de `[-0,10, -0,09, -0,31]`. El solapamiento fue del 33,54 %. Esto solo confirma relación aproximada entre ambos resultados; no valida una transformación de precisión ni una escala métrica. Por tanto, la vista gaussiana es solo visual y las incidencias se seleccionan y anclan en la malla validada por el flujo existente. No se transfieren automáticamente puntos entre representaciones.

## Calidad y límites

La captura real de la escena gaussiana original muestra apariencia más fotográfica que la malla móvil, pero también desenfoque y cobertura incompleta. La compresión de la malla no puede reparar agujeros o geometría ausente en la reconstrucción original. La vista gaussiana conserva los puntos originales y evita volver a triangularlos. La calidad y fluidez en Expo Go para iPhone requieren comprobación física; la compilación iOS solo valida empaquetado.

## Operación

La preparación del SOG es idempotente por trabajo y lee solo las partes del ZIP privado existentes. Comprueba manifiesto y SHA antes de convertir. El resultado se guarda en el bucket privado y se sirve con URL firmada de cinco minutos. Si el servidor se reinicia durante la preparación, se puede reintentar la conversión local sin consumir créditos de reconstrucción. El GLB anterior queda disponible como alternativa y como geometría para incidencias.
