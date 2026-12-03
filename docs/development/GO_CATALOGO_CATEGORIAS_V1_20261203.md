# Carta digital: categorías, fase 1

PC2, 3 de diciembre de 2026. Checkpoint recuperado y conservado en GitHub: `b8bc55d96f586832dcac20b024a3737028ace157`, rama `codex/pc2-catalog-categories-checkpoint-20261203`. La rama final de esta fase es `codex/pc2-catalog-categories-v1-20261203`.

## Funcionalidad

La lectura automática de Cámara, Galería y PDF sigue usando exclusivamente GO IA para cartas de Restaurantes. La revisión conserva la secuencia de encabezados y productos del documento. Los productos siguen teniendo duración cero; no se convierten en servicios de reserva. La carta pública agrupa por categoría y por orden guardado, respetando el control de publicación existente.

En Servicios → Productos y carta, **Editar y ordenar categorías** abre una revisión local del catálogo guardado. Permite renombrar un grupo completo, crear una categoría escribiendo su nombre, cambiar la categoría de un producto y subir/bajar grupos. **Aplicar categorías** confirma el cambio; **Cancelar** no escribe. El orden se conserva al volver a abrir. La edición manual admite hasta 1.000 productos por operación; no realiza inferencias.

**Organizar con GO IA** propone categorías de hasta 40 productos pendientes por petición expresa. Solo transmite nombre y descripción, utilizando alias transitorios para los identificadores. No se envían precios, fotografías, datos de clientes ni reservas. La propuesta no escribe hasta aplicar. Las categorías confirmadas y las categorías antiguas que ya tenían nombre quedan protegidas de esa propuesta. Una edición concurrente impide aplicar datos obsoletos. No existen reintentos automáticos de pago y se conserva la clave de petición ante resultado incierto.

## Persistencia y permisos

Se reutilizan `services.ui_metadata`, el importador atómico existente y el documento empresarial central. La función aditiva `go_import_catalog_menu_services` incorpora orden al importador sin reemplazarlo. Para editar categorías de productos existentes, el modo exclusivo de metadatos bloquea las filas por ID, compara el estado revisado y modifica únicamente categoría/orden. No cambia nombres, importes, duración, fotos, capacidades ni reservas. Una fila obsoleta hace fallar toda la operación. El propietario del negocio verificado se comprueba dentro de la función. `anon` no tiene EXECUTE.

Los documentos privados conservan el mismo guardado central y su revisión, con una única transformación de catálogo; no se guarda fila a fila. No se publica automáticamente ningún establecimiento.

## Evidencia técnica

- 33 pruebas móviles dirigidas: lectura automática y deduplicación, orden de origen, revisión, productos sin duración, edición de 50 productos, categorías confirmadas, cancelación, concurrencia, campos y asociaciones de servicios existentes.
- 14 pruebas API/SQL: aislamiento y titularidad, presupuesto central con proveedor simulado, importación atómica, actualización de metadatos sin reescribir datos comerciales, rollback, fotos privadas y contratos de interpretación.
- TypeScript móvil/API y compilación local del backend.
- Exportación iOS de Expo completada, con bundle Hermes y tres bundles DOM/WebView.
- Las pruebas de modelo son simuladas: ninguna inferencia de pago se realiza durante el desarrollo. Las pruebas SQL usan PostgreSQL aislado (PGlite), sin crear usuarios ni empresas en producción.

La comprobación física de importar, revisar, guardar y recuperar desde iPhone sigue correspondiendo al propietario. No se presenta la simulación como validación física.

## Estado de publicación de esta fase

Código validado: `347e83ae9a7460a0191cb7538c7716c30ac1e5d3`. Base de integración comprobada sin cambios concurrentes: `460030f82f5442926d36410c79ffe87a6a7b5125`.

Tras la autorización expresa del propietario, se aplica exclusivamente `20261203123000_go_catalog_menu_order_atomic_v1.sql` en el proyecto oficial GO. El historial de Supabase la registra con nombre `go_catalog_menu_order_atomic_v1` y versión asignada por el conector `20261203011148`; no son dos migraciones distintas. La función dependiente `go_import_catalog_services` ya estaba presente y no se modifica.

El respaldo privado de recuperación se conserva en `.local/catalog-categories/recovery-20261203/`, excluido de Git. Incluye la definición SQL anterior y los 10 documentos empresariales centrales, comprimidos y cifrados con DPAPI de la cuenta Windows de PC2. Se comprueba descifrado y SHA-256 sin mostrar datos. El manifest permite comprobar la integridad. La recuperación de datos requiere revisión y autorización; no se ejecuta una restauración sobre versiones posteriores automáticamente.

La aplicación de DDL no cambió datos: las huellas agregadas de documentos, servicios y configuración coinciden antes y después. `anon` no tiene EXECUTE; la función usa `search_path` vacío y comprobación de propietario. No se crean cuentas, empresas ni reservas para pruebas en producción. La persistencia positiva se ha probado en PostgreSQL aislado; el recorrido autenticado en iPhone sigue pendiente.

8088 y 8089 de PC2 utilizan `100.88.150.79`. La comprobación de publicación coteja manifiesto, bundle iOS, mapa de fuentes y SHA incorporado en el JavaScript, sin intervenir en PC1. El informe de entrega identifica el SHA final de GitHub, Railway y los dos Metros.

## Fase independiente pendiente: fotografías ilustrativas

Esta entrega no implementa ni activa generación de imágenes. La gestión existente de fotos propias permanece disponible. El checkpoint conserva los avances previos de la misión completa.

Antes de habilitar imágenes se necesita extender el control presupuestario transversal: reserva atómica del máximo verificable por imagen/lote, cómputo separado de tokens de texto e imagen, conciliación con uso real, bloqueo ante consumo incierto, recuperación de resultados y aprobación antes de publicación. El límite acumulado de 4 USD no cambia. El cálculo de texto de `centralUsageCost` no sirve para facturar salida de imagen. No se añade otro presupuesto ni proveedor.

Las tarifas deben consultarse nuevamente antes de activar: https://developers.openai.com/api/docs/pricing y https://developers.openai.com/api/docs/guides/image-generation. No se realizan generaciones de pago en esta fase.
