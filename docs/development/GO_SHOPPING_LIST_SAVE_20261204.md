# PC2 — #933: guardar sin lista y acciones orbitales

Base: `origin/desarrollo`, `f5f1df48abcc14bc4e3a83ab0489d1ec760074ee`. Se conserva el checkpoint funcional `1b756905dbaf60056917b58fde4796c3c6781a04` y se incorpora sin duplicarlo el soporte DEV común publicado por PC1 en `d7f1c8873cf6cecb4f47cc27e5fcb664cebb4cd5`.

Al pulsar GUARDAR sin destino activo, Compras conserva categoría, productos y cantidades y pide únicamente el nombre de la lista dentro de la misma pantalla. Cancelar ese formulario no escribe nada. Crear y guardar utiliza una única actualización serializada de `updateShoppingLog`; la lista y la selección se guardan juntas mediante la operación canónica existente. No se crea una lista vacía si la selección no es válida.

El identificador de lista y de operación permanecen estables durante un reintento. Si falla la selección del destino activo después de guardar, se recupera el registro ya confirmado en lugar de crear otro. Una solicitud pendiente conserva su selección original hasta resolver el resultado. Una coincidencia con una lista eliminada, otra cuenta o una identidad distinta se rechaza; nunca se restaura o sobrescribe por este flujo.

Los productos personalizados utilizan exactamente la misma copia de presentación que las operaciones existentes: conservan identificador, unidades, precios, favoritos y referencias; el origen no cambia. Con una lista activa se mantiene el guardado habitual. El éxito vuelve al Landing de Compras para seguir seleccionando, y Lista conserva su acceso voluntario.

Mis listas sustituye la disposición escalonada por acciones circulares de tamaño uniforme, con espejo por lateralidad, sin áreas táctiles superpuestas. Las acciones de una lista aparecen solo cuando existe un destino activo. Se mantienen los campos de nombre y las listas, el selector, renombrado, compartición y eliminación recuperable con confirmación. El catálogo orbital aprobado y los flotantes comunes no cambian.

## Alcance de persistencia y seguridad

- No cambios de esquema ni SQL; no requiere migración ni configuración nueva del backend.
- Se conserva la API de sincronización y sus comprobaciones de identidad, revisión y conflictos.
- No se modifican datos centrales, empresas, reservas, pagos o autorizaciones durante las pruebas.
- La creación de listas sin selección mantiene la firma anterior de la API local; la selección inicial es un parámetro opcional.
- Los botones adaptados devuelven sus promesas a GoPressable y mantienen el contexto de error y el bloqueo de repetición.

## Verificación técnica

107 pruebas dirigidas de Compras correctas con perfiles y almacenamiento sintéticos, incluyendo escrituras, lecturas, reintentos, concurrencia, conflictos, fuentes personalizadas, aislamiento, cantidades, navegación y gestos. Los adaptadores HTTP simulados verifican el contrato; estos resultados no certifican persistencia en Supabase ni interacción física. TypeScript móvil y `git diff --check` correctos.

La geometría comprueba tamaños de móvil/tablet, límites, diámetro uniforme, separación positiva y espejo por lateralidad. La legibilidad nativa, teclado, alcance y solapamientos con posiciones personalizadas requieren comprobación física.

## Comprobación física pendiente

1. Utilizar una cuenta DEV de prueba sin lista activa; no borrar listas reales para crear este escenario.
2. Abrir Compras, seleccionar varios productos, ajustar cantidades y pulsar GUARDAR.
3. Cancelar el formulario: la selección y sus cantidades deben seguir preparadas.
4. Volver a GUARDAR, escribir un nombre y Crear y guardar. Comprobar el mensaje solo después de guardar y el retorno a las categorías.
5. Abrir Lista y Mis listas: comprobar nombre, productos, cantidades y acciones circulares; cambiar de lista, renombrar y compartir.
6. Cancelar la eliminación y verificar que no cambia nada; confirmar únicamente sobre una lista de prueba y comprobar su recuperación existente.
7. Cerrar y volver a entrar, comprobar persistencia con la API DEV y desde otro dispositivo autorizado.
8. Repetir con lateralidad izquierda, teclado y tamaños de texto habituales en iPhone/tablet.

Publicar la rama y PR contra desarrollo. No integrar automáticamente: la rama desarrollo alimenta Railway DEV y esta tarjeta no autoriza despliegues. Coordinar con el parche común del sincronizador de PC1 antes de la integración; para QA puede servirse la rama publicada en 8089, manteniendo 8088 estable y 8090 reservado para PC3. Conservar API DEV, sesión y configuración de puertos. Esta previsualización no equivale a integrar la PR ni a desplegar el backend.

## Recuperación

Conservar el commit y su rama. Si la revisión exige cambios, corregir en la misma rama y repetir solo las pruebas afectadas. Cualquier reversión futura del código debe realizarse mediante el flujo coordinado de revisión; no revertir datos, listas ni el estado de sincronización para ocultar un fallo.
