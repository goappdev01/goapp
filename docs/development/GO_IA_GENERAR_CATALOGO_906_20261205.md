# PC3 · GO IA genera catálogo y configuración de ventas · #906

Base auditada `goappdev01/goapp`, último `origin/desarrollo` `f5f1df48abcc14bc4e3a83ab0489d1ec760074ee`. El piloto consume el contrato temprano de GO VISUAL #905 publicado en el PR #74, revisión `de3fc7934efe7fdc0493cce7f7b25c51aba4aa7a`. El contrato está en revisión hacia desarrollo. [Tarjeta #906](https://trello.com/c/BzP5tqrV) · [GO VISUAL #905](https://trello.com/c/5wctRPNW) · [PR #74](https://github.com/goappdev01/goapp/pull/74) · [Contrato](../contracts/GO_VISUAL_V1_20261204.md)

## Ensayo GO UÑAS

Desde la cara dorada de GO IA, un ADMIN propietario autorizado puede abrir **Generar mi catálogo y configurar mis ventas** para su empresa DEMO seleccionada. El acceso directo valida la misma cuenta mediante la API de membresía y solo permite el documento DEMO seleccionado. Si falta actividad, se ofrece Uñas para la prueba. Si la empresa ya tiene fichas, se conserva su catálogo. No se piden datos que no usa el ensayo.

El operador produce 26 fichas de prueba, cuatro grupos comerciales y veinte zonas de uñas. Distingue manicura, pedicura, preparación, retirada, extensión, venta adicional y opciones visuales por uña. Contiene longitudes, formas, esmaltes, colores, diseños y complementos. La selección usa grupos reutilizables con límites, dependencias e incompatibilidades del contrato. Reutiliza la ilustración original del PR #74. Los precios y duraciones del borrador son orientativos, y el subtotal del lienzo corresponde a las opciones seleccionadas por uña. Los servicios completos se revisan aparte en las fichas del catálogo. No se declaran inventario, plantilla, horarios o recursos disponibles.

El resultado entra directamente en el mismo lienzo y en el editor canónico con un adaptador local. El editor permite corregir nombres, descripciones, precios, duraciones y agrupaciones y añadir o desvincular fichas. El lienzo conserva la selección, clonación y edición de geometría, y permite retirar las reglas de ejemplo. La clave del borrador incluye cuenta y empresa. Se recupera tras reabrir, y repetir Generar devuelve el borrador conservado. El trabajo tiene identificador, fases, cancelación antes del guardado y reintento tras interrupción. Un conflicto de revisión obliga a reabrir. La persistencia local no sincroniza dispositivos ni modifica los datos de la empresa DEMO, catálogos existentes o reservas.

### Investigación comprobada el 5 de diciembre de 2026

- La oferta comercial separa manicura, pedicura, tratamientos, retirada y decoración. Se usó esa separación y se redactaron fichas originales. [Nails & Friends](https://www.nailsandfriends.es/precios)
- Las extensiones permiten elegir formas como parte de la personalización. El ensayo conserva forma y longitud como opciones revisables. [AURA Lab](https://auralab.es/)

Los nombres, cantidades, precios orientativos y compatibilidades concretas son propuestas ficticias de este ensayo. No se descargan imágenes de esas webs ni se copian sus listas de precios. En esta fase las fuentes se incorporan al simulador con fecha. El flujo no hace búsqueda automática al ejecutarse.

## Medición y decisiones de Nelson

El trabajo mide tiempo local por fase y conserva un formato de uso con llamadas, herramientas, reintentos, imágenes, tokens disponibles, coste, moneda y tarifa de referencia. El ensayo informa cero llamadas de IA e imágenes generadas, tokens no aplicables y cero coste externo. Muestra también el tamaño del borrador en caracteres y su duración antes del guardado final. No usa el precio orientativo de los servicios como coste técnico de IA.

Comparar en el ensayo autorizado el tiempo de generación íntegra, las correcciones por ficha y grupo, las imágenes aceptadas y el tiempo del mismo responsable al producir manualmente una muestra. Para calcular horas ahorradas, sumar revisión y correcciones al tiempo de generación y comparar con la referencia manual. La cotización comercial seguirá siendo una decisión separada del responsable. No se fijan precios, márgenes ni paquetes de cobro.

El trabajo nuevo es local y no requiere SQL. La activación real depende del cierre del adaptador de cotización por destino, la revisión de la persistencia visual remota, la publicación y un presupuesto transversal capaz de conciliar investigación, texto, imágenes, almacenamiento y reintentos. Antes de programar un registro remoto de trabajos o modificar tablas, funciones SQL, triggers o RLS, separar el alcance y consultar a Nelson. Las imágenes de fichas, la edición completa de reglas, el resto de sectores y la ampliación de catálogos existentes quedan pendientes. Mantener el contrato canónico del editor y el motor de reserva. No aplanar los veinte destinos en una lista única.

## Verificación

- 53 pruebas dirigidas de móvil, incluidas seis de #906. Cubren la entrada ADMIN, entrega de 26 fichas y veinte zonas, clonación, duplicados, cancelación, recuperación, empresas separadas, edición y persistencia.
- 35 pruebas de contratos de GO VISUAL y 17 salvaguardas. TypeScript móvil contra el código fuente del contrato de esta rama. El caché de dependencias del entorno apuntaba al contrato anterior, por lo que la comprobación usó una configuración temporal con el origen explícito de `@workspace/api-zod`.
- El catálogo usa respuestas simuladas declaradas. Ningún motor de pago, producto publicado, compra, reserva, migración, despliegue o cambio de producción. Pendientes el SHA servido en DEV y la comprobación física con el responsable.
