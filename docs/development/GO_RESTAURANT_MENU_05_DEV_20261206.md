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
  con espacio lateral según lateralidad. Selección desactivada por defecto hasta
  recibir autorización efectiva del contrato servidor. Cambios de sesión y
  negocio invalidan resultados anteriores; los controles bloquean duplicados.
- La superficie **no está conectada al flujo publicado** ni crea reservas/pedidos.
  Se conserva la reserva por mesa operativa mientras se resuelve su escritura
  conjunta. `onContinue` solo entrega una estimación; nunca implica una escritura
  ni autorización de pedido/pago.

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

Tras autorizar y probar el contrato: conectar el componente entre mesa y resumen,
saltar carta inexistente, permitir continuar sin selección, persistir únicamente
el snapshot no vinculante autorizado, recuperar la misma reserva/selección y
probar carrera de precio/disponibilidad/doble confirmación en PostgreSQL aislado.
No activar centralmente esta fase mientras falte ese contrato revisado.

## Pruebas y límites

13 pruebas móviles correctas: siete nuevas de modelo/React y seis vigentes de
entrada única GO IA. Cubren filtrado por empresa/publicación, orden, cotización
común, rechazo de servicios/IDs ajenos, carta sin selección, ausencia de carta,
error/reintento, total del servidor, distinción estimación/pedido/pago, sesión,
duplicados y lateralidad. Hardware, transporte y proveedor IA sustituidos en los
fixtures; no equivalen a importación ni reserva real desde iPhone. Sin inferencias
de pago, imágenes generadas, escrituras DEV o datos reales.

TypeScript móvil y `git diff --check` correctos. La entrada única GO IA existente
para cámara/galería/PDF y procesamiento explícito de URL/instrucciones queda
conservada; no se reactiva OCR ni se repiten las pruebas físicas ya aprobadas.

Pendientes: revisión/autorización del contrato SQL anterior, integración completa,
pruebas centrales y comprobación física. Esta PR de continuidad no declara #929
terminada ni cambia los Metros. Fábrica parada.
