# GO Espacios · misión 02 · captura privada y estudio de reconstrucción

## Estado implementado

La vivienda DEMO, sus incidencias, el calendario y la órbita de misión 01 permanecen intactos. Desde **Visitas** o **Admin → Capturar espacio privado**, un ADMIN autorizado puede crear un espacio de captura con nombre propio, grabar vídeo corto o seleccionar varios vídeos de su galería, conservar una copia local de cada archivo y subirlo al bucket privado existente `go-space-files`. Los archivos alojados se recuperan al entrar desde otra sesión de la misma cuenta y se pueden abrir o eliminar. Una carga interrumpida conserva la cola aislada por cuenta y espacio para reintento manual; la lista alojada es la fuente de verdad.

La creación usa `go_space_create_private_capture(request_id,name)` con clave estable derivada del UUID de petición. Crea espacio, habitación provisional y versión sin calibración de forma atómica e idempotente. Solo admite membresía ADMIN activa. El espacio es `kind=demo`, privado y `published=false`: **no es una publicación comercial**. No se ha ampliado acceso a particulares o empresas ni se ha convertido una fotografía o vídeo en geometría.

El límite actual del bucket y de la API es **40 MB por vídeo**. La cámara se acota a 30 segundos; la galería admite varios archivos, cada uno sujeto a 40 MB. No hay carga por fragmentos ni compresión automática. Para recorridos completos harán falta cargas reanudables y una política de tamaño/coste aprobada antes de ampliar el límite.

## Proveedores contrastados (29-11-2026)

| Proveedor | Capacidades documentadas | Bloqueo para GO |
| --- | --- | --- |
| [KIRI Engine API](https://docs.kiriengine.app/3dgs-scan/video-upload/) | Vídeo de hasta 3 min y 1920×1080, 3DGS con malla opcional GLB; consulta de [estado](https://docs.kiriengine.app/model/retrieve-3d-model-status/) y descarga ZIP temporal. [Retención de modelos: 3 días](https://docs.kiriengine.app/asset-retention/). | No hay clave ni consentimiento de transferencia. La [tarifa API anunciada](https://www.kiriengine.app/api) es 1 crédito/USD por tarea y recarga mínima de 500 créditos; coste y términos comerciales requieren decisión. No hay prueba de alineación de varias habitaciones ni de precisión métrica. |
| [Polycam Reconstruction API](https://poly.cam/docs/api/reconstruction) | Fotogrametría y splats desde conjuntos de imágenes; carga multipart, estados y resultados. | Acceso limitado a Enterprise, habilitación por Polycam y créditos prepagados. El precio por modelo se negocia. No hay cuenta autorizada. |
| [Splat3D](https://docs.splat-3d.com/quickstart) | Vídeo o fotos → SPZ/PLY/SOG, carga firmada de hasta 5 GB y progreso. [Tarifas anunciadas](https://splat-3d.com/pricing): USD 1–7 por escena; beta. | El splat no aporta por sí solo malla calibrada para anclar incidencias en cualquier superficie. Su [política de privacidad](https://splat-3d.com/privacy) describe procesamiento en EE. UU. y terceros; requiere revisión y consentimiento. |
| Alternativa propia | Fotogrametría/Gaussian Splatting autogestionados permitirían controlar retención y datos. | Requiere cómputo GPU y operación no autorizados; no se ha instalado ni contratado infraestructura. |

**Selección técnica provisional:** KIRI para una prueba autorizada con vídeo sintético y salida de malla; Splat3D como alternativa de visita visual sin prometer anclajes métricos. Ninguna API demuestra automáticamente una vivienda completa con habitaciones comunicadas. Antes de elegir proveedor final se necesita comprobar licencia comercial, acuerdo de datos, coste total, borrado, calidad multiestancia y correspondencias geométricas. No se creó cuenta ni se envió contenido.

`spaceReconstructionProvider.ts` define una frontera de proveedor intercambiable y un adaptador KIRI comprobado solo con respuestas sintéticas. Requiere consentimiento explícito, límites de vídeo y clave suministrada en servidor; no está conectado a ninguna ruta de ejecución y no realiza llamadas reales. `provider_ready` no equivale a revisión GO ni a publicación: el modelo debe descargarse a Storage privado, validarse y asociarse a una versión antes de habilitarlo. Los anclajes de la versión antigua permanecen intactos hasta verificar una transformación.

## Pendiente para el flujo de publicación

- Procesamiento asíncrono persistente, callbacks o sondeo, cancelación y reintentos con coste controlado; copia privada de resultados antes de que expiren los enlaces del proveedor.
- Extracción de fotogramas, compresión, cargas reanudables de archivos grandes, cobertura guiada por habitación y aviso de finalización.
- Visor de panoramas y resultados fotográficos, revisión espacial, correspondencias entre habitaciones y calibración opcional verificable.
- Permisos de particulares/empresas y publicación explícita con RLS y control de acceso. La entrada actual sigue ADMIN.
- Prueba real con proveedor y recursos autorizados, escritura/lectura con sesiones autenticadas en dos dispositivos y QA física iPhone/Android.

Las pruebas técnicas no sustituyen esas verificaciones. No se modificaron 8088, pilotos ni autenticación compartida.
