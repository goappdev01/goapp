# GO Espacios: reconstrucción privada V1

## Flujo implementado

El ADMIN autenticado crea un espacio DEMO privado, sube un vídeo MP4 y autoriza de forma expresa su envío a KIRI. La API usa exclusivamente `process.env.KIRI_API_KEY`; verifica saldo, reclama una fila única por vídeo y envía una sola tarea. Si el resultado del envío es incierto, la fila queda `needs_review` y GO no reintenta automáticamente ni consume otro crédito. Los estados se consultan al proveedor. Cuando el resultado está listo, GO descarga el ZIP con un límite de 40 MB, valida el GLB y el PLY opcional, y los guarda en el bucket privado existente. El resultado queda en revisión, sin publicación automática.

La malla se abre mediante una URL firmada por cinco minutos. Un dedo gira, dos dedos acercan o desplazan y una pulsación de 550 ms sin movimiento elige un punto mediante raycasting. La incidencia se guarda con coordenadas, normal, cámara y versión. El visor recupera los puntos guardados y la perspectiva desde el registro privado. El modelo no está calibrado en metros; no se garantiza precisión de 15 cm ni correspondencia entre versiones o habitaciones.

KIRI documenta vídeo de hasta 1920 × 1080 y tres minutos, generación simultánea de 3DGS y malla GLB, saldo consultable y retención del modelo de tres días. GO limita además cada archivo a 40 MB. El contrato actual acepta MP4 con duración y dimensiones disponibles; las capturas MOV de iPhone quedan privadas, pero requieren conversión verificada antes de procesar. No se envía automáticamente ningún archivo a un proveedor.

## Ruta local alternativa

`node artifacts/api-server/scripts/go-spaces-colmap.mjs --check` comprueba ffmpeg, ffprobe, COLMAP y memoria GPU sin instalar nada. `--run <video.mp4> <salida_nueva>` extrae fotogramas y genera poses y nube dispersa; `--dense` intenta nube densa, malla PLY y texturización con el `mesh_texturer` oficial cuando existe una GPU compatible de al menos 4 GB. El resultado no tiene escala métrica verificada. PC1 tiene GeForce GT 710 de 1 GB y no dispone actualmente de esos tres ejecutables, ni de un vídeo de prueba autorizado. Por tanto no se ha ejecutado reconstrucción local real ni se presenta esta salida como visita fotorrealista.

## Integración y límites verificables

- Migración: `20261129120000_go_space_reconstruction_jobs_v1.sql`. Solo crea trabajos privados y amplía MIME del bucket privado existente. No cambia su límite ni crea un bucket público.
- API: `/api/supabase/admin/spaces/reconstruction/balance` y rutas `/:spaceId/reconstructions`. Todas exigen JWT y ADMIN efectivo. No exponen la clave KIRI.
- Origen y permiso: cada vídeo necesita autorización en el dispositivo; el archivo privado puede contener personas o viviendas. Revisar permisos sobre ese contenido antes de enviar. No hay reenvíos automáticos.
- La primera prueba real requiere un vídeo autorizado de <=40 MB, <=3 min y <=1080p en MP4, una sesión ADMIN y saldo gratuito comprobado. La presencia de la variable en Railway no prueba por sí sola la autenticación con KIRI.
- El flujo multiusuario, la alineación de varias estancias, la calibración métrica, el procesamiento de MOV y la integración física con iPhone aún requieren pruebas o trabajo adicional. PC2 puede sincronizar MAIN más tarde sin bloquear el desarrollo en PC1.

Referencias oficiales: https://docs.kiriengine.app/3dgs-scan/video-upload/ , https://docs.kiriengine.app/balance/get-balance/ , https://docs.kiriengine.app/model/download-3d-models-zipped/ , https://docs.kiriengine.app/asset-retention/ , https://github.com/colmap/colmap .
