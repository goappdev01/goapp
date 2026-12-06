# PC2 · #929 · Carta digital y presupuesto · continuidad DEV

## Filtro Nelson y estado real

Base `desarrollo` `8ad5edb3ca4d5395eb7001a05e6d34cab7d6f415`, que incorpora la
reserva por mesa #928/PR #113 ya activada en Supabase y Railway DEV. Esta rama es
`codex/pc2-restaurant-menu-05-20261206`; no modifica el trabajo anterior ni los
entornos de prueba. MAIN, producción y otros ordenadores excluidos.

**Consulta de carta y estimación: no requieren cambio estructural.** Reutilizan
`getBookableItems(businessId,true)`, `groupCatalogMenuProducts`, `quoteCatalog`,
fotografías privadas/publicadas existentes y controles comunes. No se repiten
importadores, clasificadores, precios, catálogos ni motores de pago/reserva.

**La escritura conjunta sí requiere ampliar el contrato SQL/RPC.** El cuerpo
efectivamente instalado en Supabase DEV de `go_catalog_private.create_booking`
contiene `CATALOG_SERVICE_REQUIRED_FOR_BOOKING`: rechaza una selección formada
solo por productos. `go_create_restaurant_catalog_booking` no recibe la mesa
elegida. El RPC nuevo de #928 sí recibe mesa y comensales, pero no una selección
de carta/cotización. Estas dependencias se verificaron por metadatos/definiciones,
sin leer ni modificar negocios reales.

La autorización específica de CHECK/NOT NULL de #928 no se extiende a esta
ampliación de #929. No se ejecuta otra migración, se fuerza un servicio ficticio,
se confirma un pedido mediante notas libres ni se registra un presupuesto como
pago o precio vinculante de la reserva. Se separa la propuesta para revisión y
autorización de Nelson/propietario.

## Trabajo independiente conservado

- `data/restaurantMenu.ts`: proyección de productos activos/visibles de una sola
  empresa, sin borradores locales, archivados ni servicios. Orden/categorías del
  agrupador existente. Cotización mediante el motor común; no suma precios locales
  como sustituto del servidor ni inventa duración/precio. El resultado tiene
  `state: estimate`, `confirmed:false`, `paid:false`.
- `components/booking/RestaurantMenuEstimate.tsx`: carta opcional, fotografías
  existentes, categorías, nombres, descripciones/precios, posibilidad permanente
  de continuar sin platos, salto del paso vacío por callback de navegación,
  error/reintento, estimación visible separada de pedido/pago, acciones inferiores
  con espacio lateral según lateralidad. Permite calcular un presupuesto personal
  mediante el quote común; eso no habilita selección anticipada para el negocio.
  Cambios de sesión y negocio invalidan resultados anteriores; los controles
  bloquean duplicados. Al volver desde el resumen conserva los productos elegidos
  para cálculo y vuelve a consultar sus precios, sin reutilizar un total antiguo.
- En esta rama, `RestaurantTableFlow` conecta mesa → carta opcional → resumen.
  Si no hay productos publicados salta la carta; si falla permite reintentar o
  seguir sin platos. Atrás conserva la mesa y evita bucles ante carta vacía/fallo.
  El presupuesto aparece como **solo orientativo; no se enviará al restaurante**.
  La confirmación llama al motor previo solo con los parámetros de mesa. No se
  añaden productos, cotización, notas de pedido ni importes al comando de escritura.
  La reserva sigue siendo únicamente de mesa, sin cobrar ni encargar platos.
- La rama **no está integrada en desarrollo ni servida por los Metros**. La
  selección anticipada comunicada/persistida con el negocio continúa pendiente
  del contrato SQL revisado. No se declara cumplida esa parte ni terminada #929.
  La reserva por mesa publicada de #928 sigue operativa sin esta ampliación.

## Contrato de activación que falta

Revisar con Nelson una ampliación versionada del motor compartido que:

1. Reciba empresa, mesa, comensales, instante, condiciones revisadas, selección de
   catálogo/ofertas y clave durable, bajo el JWT original y ADMIN efectivo.
2. Recalcule la cotización común dentro del mismo lock transaccional de negocio
   que la ocupación. Una modificación de precio/condición invalida el resumen;
   no se sustituye por otro importe sin revisión del usuario.
3. Use el mismo registro canónico de reserva y sus claves de concurrencia,
   historial/proyecciones. Incluya la selección en la huella idempotente para
   impedir reutilizar una clave con platos distintos.
4. Distinga un snapshot **solo estimativo** de un pedido confirmado y un pago.
   No reutilizar sin revisar la rama actual de `catalog_snapshot`: el guard de
   catálogo copia su total a `bookings.total_price`, lo que mezclaría conceptos y
   además contradice el CHECK de reserva por mesa con precio desconocido.
   Decidir el almacenamiento apropiado tras revisar sus consumidores; si hace
   falta columna/estructura adicional, debe ser aditiva, nullable, con permisos y
   migración cronológica autocontenida. Esta propuesta no crea esa estructura.
5. Obtenga del servidor si el restaurante permite selección anticipada. No
   habilitarlo por defecto ni deducirlo de la presencia de carta. La consulta y la
   reserva sin platos siguen posibles aunque no permita selección anticipada.
6. Preserve el motor anterior con servicios para peluquería y otros sectores;
   ningún producto adquiere duración ni profesional ficticio.

Tras autorizar y probar el contrato: habilitar la selección anticipada según la
autorización efectiva del restaurante, persistir únicamente el snapshot no
vinculante autorizado, recuperar la misma reserva/selección y
probar carrera de precio/disponibilidad/doble confirmación en PostgreSQL aislado.
No activar centralmente esta fase mientras falte ese contrato revisado.

## Pruebas y límites

84 pruebas móviles correctas, sin omitidos, en la selección dirigida de esta rama.
La ampliación añade pruebas del recorrido React padre real, además de las del
componente/modelo: mesa → carta → presupuesto → resumen, salto de carta ausente,
fallo/reintento/salto, Atrás/X, conservación de mesa/selección, recálculo de precios
al volver, sesión reemplazada durante escritura y rechazo de respuestas tardías.
Verifican que el comando de reserva mantiene únicamente sus parámetros canónicos
de mesa y no recibe un pedido/cotización disfrazados. Se conservan las pruebas de
entrada única GO IA, catálogo público autenticado y timeline/otros sectores.

Hardware, transporte y proveedor IA están sustituidos en los fixtures; estas
pruebas no equivalen a importación, reserva autenticada ni QA física desde iPhone.
Sin inferencias pagadas, imágenes generadas, escrituras DEV ni datos reales.

Desde `artifacts/go-app-mobile`:

```powershell
node --experimental-vm-modules --test tests/restaurant-table-flow.test.mjs tests/restaurant-menu-estimate.test.mjs tests/catalog-unified-intake.test.mjs tests/booking-public-catalog-auth.test.mjs tests/booking-timeline-ui.test.mjs
```

TypeScript móvil y `git diff --check` correctos. La entrada única GO IA existente
para cámara/galería/PDF y procesamiento explícito de URL/instrucciones queda
conservada; no se reactiva OCR ni se repiten las pruebas físicas ya aprobadas.

Pendientes: revisión/autorización del contrato SQL anterior, integración completa,
pruebas centrales y comprobación física. Esta PR de continuidad no declara #929
terminada ni cambia los Metros. Fábrica parada.

## Consulta de arquitectura y activación

El 06/12 se registró la consulta dirigida al miembro verificado Nelson
`@nelsonrodriguez86` en el comentario vigente de
[la tarjeta #929](https://trello.com/c/oULwF8E3), conservando el prompt y la
descripción vacía. Se solicita acordar contrato y almacenamiento antes de
implementar/aplicar SQL. No se asume aprobación por silencio ni por la autorización
anterior de CHECK/NOT NULL de #928.

No se cambia el estado de esta PR a lista ni se integra la fase completa mientras
esté pendiente la decisión. Si se autoriza publicar por separado solo la consulta
y cálculo personal, revisar explícitamente ese alcance: no equivale a habilitar
comida anticipada ni crea un pedido o pago.
