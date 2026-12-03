# GO Imprimir V2-01 · Auditoría inicial

Revisión de PC3 del 3 de diciembre de 2026 (UTC). La rectificación del propietario permite comenzar V2 con las pruebas físicas de Nelson pendientes. Esta auditoría se limita al ZIP recibido y al árbol de GitHub. Las capturas y resultados de ejecución actuales siguen pendientes.

## Manifiesto de la fuente

- Archivo recibido: `GO_IMPRIMIR_TRANSFER_PACK.zip`, 1 140 404 bytes.
- SHA-256: `30b4a57c7d941ce089f6599f85a0a834fb2a1f5a2178c3eb5ec8715111687a9a`. Coincide con la referencia de [V2-01](https://trello.com/c/tVA15svj) y el ZIP supera la prueba de descompresión.
- Los **122 archivos de fuente inventariados** y las **13 capturas históricas** coinciden con todos los tamaños y SHA-256 de `INVENTARIO_META.json`. La fuente inventariada contiene 44 archivos web, 35 de API (incluidas 11 migraciones), 17 del agente Windows, 11 del servicio documental, 14 de contratos y 1 de base de datos.
- Se encontró una entrada adicional fuera del manifiesto: `CODIGO_FUENTE_SANITIZADO/artifacts/go-print-documents/dist/runtime.mjs`, 187 435 bytes, SHA-256 `a24ae575ac0a7c70f9570586742c04480ea64db9136da3052b1f47e7e7b59c10`. Excluida de la fuente elegible para reutilización.
- El HEAD histórico `8151f07a3763b82d0910b9f5f9c10298b0e86003` identifica la base del worktree original. La procedencia de las copias con cambios locales se fija mediante los hashes por archivo. El recuento histórico de 64 archivos web en PC2 corresponde a otra recuperación. No se dispone de su listado para cotejarlo con los 44 de este inventario.

## Trazabilidad

Los nombres siguientes son relativos a la raíz del ZIP. La columna `Archivo` de cada CSV remite a `CODIGO_FUENTE_SANITIZADO` y la columna `Línea` indica la ubicación en la copia verificada.

| Evidencia | SHA-256 | Revisión |
| --- | --- | --- |
| `INVENTARIO_META.json` | `ab58bc900a5069f11b2ad1caec909835b03972f7351b8190ba6f5aac0c0e0c41` | Hash y tamaño por archivo y captura |
| `10_MANIFIESTO_ARCHIVOS.md` | `38e4a8dd8dc21502a15e5d64db84dc2abf949809785bcc499921b91e4faa7c16` | Manifiesto legible de la auditoría original |
| `04_INVENTARIO_BOTONES.csv` | `34dafa5e8e9249d6477bdc90d7e1c1425d3b8752d927779c52e026e240909a27` | 290 filas, 24 archivos y todas las líneas dentro de la fuente verificada. La documentación distingue 234 controles JSX y 56 destinos orbitales |
| `06_RUTAS_API.csv` | `cd1099950622740299d6ac1333043b14bb91f85a52990724d013fe68fdbeb3d3` | 78 filas en 6 archivos con referencias de línea válidas |

El cotejo verifica referencias estáticas. La ejecución de cada interacción y ruta queda pendiente.

## Comparación con MAIN y reutilización

MAIN remoto auditado: [`41dcc17671026d4e34deec0bb7e9a9cf8486b675`](https://github.com/goappdev01/goapp/commit/41dcc17671026d4e34deec0bb7e9a9cf8486b675). **0 de 122 rutas** del manifiesto están presentes en ese árbol. Se verificaron expresamente `artifacts/go-print-web/src/orbit-model.ts`, `lib/api-zod/src/go-print/contracts.ts` y la ausencia de una ruta de Imprimir bajo `artifacts/go-app-mobile/app/`. La documentación de publicación sitúa GO Imprimir en desarrollo como metadato. La comparación móvil cubre MAIN en GitHub. El worktree móvil original solo consta como referencia histórica del paquete.

| Parte recuperada | Reutilización prevista |
| --- | --- |
| `contracts.ts`, `rules.ts`, `pricing.ts`, `print-layout.ts` | Conservar contratos, reglas y cálculos. Verificar los imports del workspace, los permisos y la compatibilidad antes del portado |
| `orbit-model.ts`, `orbital-layout.ts`, `client-print-catalog.ts` | Reutilizar modelos, navegación y selección de variantes donde sean independientes de la plataforma, con el comportamiento visual original como referencia |
| `compact-print-options.tsx`, `document-summary.tsx`, `public.tsx`, `staff.tsx` y `styles.css` | Reutilizar el flujo y las piezas existentes en web. Adaptar la presentación DOM/CSS, la navegación, la cámara, la descarga y el almacenamiento para React Native |
| `document-preview.tsx`, routers y stores Express, servicio documental y agente Windows | Referencia para conectar el flujo autorizado. El análisis real, los permisos, el almacenamiento privado y el resultado en papel requieren comprobación propia |

Revisados el protocolo de V2-01 y `AGENTS.md` de MAIN. Quedan pendientes las capturas actuales en un entorno autorizado con datos sintéticos, la comprobación funcional de los cinco trabajos V1 y la validación del iPhone profesional, analizador e impresión física. Los 27 pedidos, 34 referencias y 1 objeto son observaciones históricas del paquete. No se importaron datos ni se accedió a V1, al puerto 5185, a PC1, a PC2 o a producción. La rama contiene este informe documental. Para revertirlo basta con descartar la rama o, si se integra, revertir su commit.
