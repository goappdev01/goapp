# Organizador visual de categorías · PC2 · 03/12/2026

## Alcance

Sustituye exclusivamente la revisión anterior de categorías dentro de Servicios → Productos y carta → Editar y ordenar categorías. No cambia la importación automática Cámara/Galería/PDF, otras pantallas aprobadas, reservas, datos del catálogo, el proveedor ni el límite acumulado de GO IA.

La revisión usa toda la pantalla: grupos delimitados por colores con títulos centrados y fichas de anchura natural con nombre y precio. Una pulsación prolongada de 400 ms activa el gesto nativo de `react-native-gesture-handler`, ya incluido en Expo Go. Los productos se pueden mover entre grupos y dentro del grupo; las categorías se pueden reordenar desde su título. La vista previa muestra el hueco de destino y redistribuye las fichas vecinas. Mantiene el origen nativo montado durante todo el gesto, sin colapsarlo o transferirlo entre padres. Desplaza automáticamente el listado cerca de sus bordes y abre un grupo plegado después de mantener el destino sobre él.

El título permite renombrar; el botón de carpeta permite crear un grupo. Las categorías vacías son contenedores temporales para colocar productos: el contrato existente persiste categorías y orden asociados a productos, no crea una entidad nueva de categoría vacía. Cancelar descarta únicamente el borrador; Guardar mantiene el contrato atómico existente. Deshacer recupera la última modificación de la revisión. Para accesibilidad también se puede tocar una ficha y elegir su categoría, sin escribir nombres por producto; las acciones de accesibilidad del encabezado permiten reordenar grupos.

Los controles inferiores respetan `GoNavigationHand`, las áreas seguras y el teclado. Pueden distribuirse en más de una fila con texto ampliado. No se reserva una columna lateral ni se añade otro engranaje.

## Motor, datos y consumo

`CatalogCategoryOrganizer` gestiona solo el borrador visual. `ServiceComplementManager` continúa utilizando `catalog.mutate`, las comprobaciones de concurrencia y el guardado central atómico de metadatos de carta ya publicado. Se mantienen ID, nombre, precio, descripción, variantes, fotos y asociaciones. Las escrituras no crean servicios ni duplican productos.

El GO dorado abre una autorización breve antes de transmitir nombres/descripciones. «Todo el catálogo» autoriza explícitamente una propuesta también para categorías confirmadas; «Solo productos pendientes» conserva sus clasificaciones. La propuesta se revisa y puede deshacerse antes de Guardar. Para más de 40 productos usa lotes secuenciales del mismo endpoint y presupuesto existentes, sin incrementar límites. Conserva resultados completados y el identificador de cada petición para no volver a pagar lotes correctos al reintentar expresamente. No reintenta automáticamente una petición fallida ni cambia de proveedor/modelo. Una respuesta incierta puede ser rechazada por la idempotencia central al reutilizar su identificador: no se genera otro para eludirla.

No se ejecutaron inferencias de pago ni generaciones de imágenes durante esta intervención. No se modifica la base de datos ni se aplica ninguna migración.

## Verificación

Pruebas dirigidas en `tests/catalog-category-draft.test.mjs`, `tests/catalog-categories.test.mjs`, `tests/catalog-menu-auto.test.mjs` y `tests/service-complements.test.mjs`: 29 casos. Incluyen geometría de filas con salto, destinos vacíos, orden por ID, movimientos sin pérdida de campos, creación/renombrado, plegado, deshacer, cancelación, cambio concurrente, guardado solo de metadatos, consentimiento, 85 productos en lotes 40/40/5, caché sin nuevas llamadas y fallo sin reintento automático. Los callbacks nativos de activación, movimiento, liberación y cancelación se ejecutan con un adaptador de prueba; **eso no acredita el gesto físico de un iPhone**.

Revisión visual del componente real mediante su bundle web local con datos sintéticos, en anchuras de escritorio y 390 puntos. Esta vista temporal no llama a la API, no guarda datos reales ni se publica como una segunda interfaz. Se comprobó la representación de grupos, fichas, ajuste de filas y controles inferiores. No equivale a Expo Go ni a una prueba física.

Superados: 29/29 tests, TypeScript móvil y `git diff --check`. La exportación iOS de JavaScript y sus tres wrappers DOM finalizó correctamente (`--no-bytecode`, comprobación del bundle, no compilación nativa). Una primera exportación reutilizó una referencia DOM de caché a un checkout antiguo; se repitió con TEMP/TMP aislados en esta misión, sin modificar Espacios ni las cachés de los Metros activos. Tras la publicación, cotejar el sello y las fuentes de `ServiceComplementManager`, `CatalogCategoryOrganizer` y `catalogCategoryDraft` en los source maps de ambos Metros; no basta HTTP 200.

## Comprobación pendiente del propietario

1. PC2 8088 o 8089 → Empresa → seleccionar restaurante → Configuración → Servicios → Editar y ordenar categorías.
2. Mantener una ficha 400 ms y moverla a otro grupo; comprobar el hueco previo, soltar y Deshacer. Repetir dentro del mismo grupo.
3. Mantener el título de una categoría y cambiarla de posición. Plegar grupos y arrastrar cerca del borde superior/inferior para comprobar el desplazamiento automático.
4. Crear/renombrar un grupo, colocar productos, Guardar y volver a entrar. Comprobar orden, categorías, precios y fotografías; repetir en tablet.
5. Si se desea usar GO IA, pulsar GO y elegir el alcance autorizado. Revisar la propuesta, corregirla o deshacerla y Guardar únicamente cuando sea correcta.

La aceptación visual y táctil en iPhone sigue pendiente hasta la comprobación real del propietario. No se declara completada a partir de tests ni de la vista web.
