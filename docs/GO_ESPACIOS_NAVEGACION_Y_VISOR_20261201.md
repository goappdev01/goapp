# GO Espacios: navegación y diagnóstico de COCINA (1 diciembre 2026)

## Regla de navegación aprobada

En todas las pantallas de GO Espacios, incluida la portada orbital y Planos, la pareja flotante se sitúa abajo en el lateral configurado: derecha para diestros, izquierda para zurdos. Atrás va encima de Cerrar. La posición horizontal queda fija; no se aparta de las órbitas para evitar solapamientos. La posición vertical sigue la preferencia del módulo y se limita a la zona segura. El componente compartido aplica `lockToHandedSide` únicamente cuando se solicita, sin cambiar otros módulos. Las pruebas `space-floating-navigation.test.mjs` y el caso GO Espacios de `navigation-buttons-v1.test.mjs` cubren ambos laterales, anchos móviles y arrastre horizontal.

## Causa de la apertura tardía

Los registros HTTP de Railway muestran dos aperturas autenticadas del mismo modelo privado, ambas con respuesta 200, separadas por unos 70 segundos. El cliente anterior marcaba error de forma automática tras 60 segundos aunque el visor siguiera cargando. No hubo petición a `prepare-splat` durante esa comprobación: la representación vista en iPhone era la malla. El cliente ya espera el evento real de carga o error del visor, comunica el progreso de descarga cuando el servidor informa bytes, muestra actividad mientras obtiene el enlace privado e impide solicitudes simultáneas.

## Evidencia visual y límites

La consulta de solo lectura al almacenamiento oficial confirmó el archivo original privado por partes y la malla móvil de 15.143.768 bytes. No había ningún derivado SOG guardado en producción en el momento de la consulta. El original gaussiano de 679.033 puntos ya se abrió localmente con un visor PlayCanvas de referencia: muestra textura más fotográfica, pero también desenfoque, huecos y cobertura incompleta. Esto demuestra que la malla no es la única fuente de defectos y que la vista gaussiana no puede inventar las partes ausentes de la captura. La comparación de calidad en iPhone entre ambos modos sigue pendiente; no se declara aptitud profesional ni precisión métrica. Las incidencias existentes continúan ancladas únicamente a la malla y no se transfieren automáticamente al SOG.

No se volvió a enviar el vídeo, reconstruir ni consumir créditos del proveedor. No se modificaron ni eliminaron los archivos originales o sus derivados.
