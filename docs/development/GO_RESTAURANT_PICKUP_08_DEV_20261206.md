Estado vigente 06/12/2026: la conexión, catálogo canónico, recepción y protección de eliminación ya están implementados y probados aisladamente. Consulta [la revisión definitiva](GO_PICKUP_POSTGRES_REVIEW_20261206.md). La aplicación y activación central DEV siguen pendientes de autorización. Los apartados siguientes conservan la trazabilidad de los checkpoints anteriores.

# PC2 · #932 / Restaurante 08 · recogida independiente de mesa

## Alcance, base y filtro Nelson

Rama `codex/pc2-restaurant-pickup-08-20261206` desde desarrollo
`8ad5edb3ca4d5395eb7001a05e6d34cab7d6f415`. PR exclusivamente a desarrollo.
Se conserva la PR #118 de carta/presupuesto, sin fusionarla ni repetir su código.
No se modifica `RestaurantTableFlow`: la nueva entrada compone esa misma pantalla,
por lo que mantiene el desarrollo de mesa de #928 y podrá recibir el de #929.

**Esta entrega no modifica estructura de BD.** Completar el circuito central sí
requiere conectar el adaptador canónico y, si falta el recurso, acordar primero
una migración estructural con Nelson. No se implementa ni aplica DDL/SQL manual.
MAIN, producción, pilotos, otros ordenadores, Metros y fábrica quedan fuera.

## Auditoría y coordinación previas

Ya existen `lib/api-zod/src/pickup.ts`, `pickupService.ts`, `PickupScreen`,
`PickupBusinessPanel`, `PickupOrderCard` y cliente/borrador común de #935/#936.
Se reutilizan. El runtime `createPickupRouter()` no recibe `PickupRepository`:
capabilities mantiene `available:false` y las operaciones se cierran con
`503 PICKUP_PERSISTENCE_PENDING`. Ninguna variable activa un almacén simulado.

En las referencias publicadas auditadas de recogida/pedidos solo aparecen las
ramas PC2 de #935/#936. No se ha localizado otro adaptador publicado; no se afirma
que no exista trabajo ajeno sin publicar. Una consulta solo de metadatos en
Supabase DEV no encontró tablas/RPC con nombres pickup/takeaway/pedido/recogida;
no se leyeron registros de empresas ni pedidos. Los nombres por sí solos tampoco
demuestran que un recurso genérico no pueda reutilizarse: corresponde acordarlo.

No hay un chat PC1 accesible en la lista de esta sesión. Se registró coordinación
con PC1 y `@nelsonrodriguez86` en el comentario vigente de
[la tarjeta #932](https://trello.com/c/fNIOe3wu), solicitando rama/SHA, contrato,
rutas, migraciones aprobadas y recurso canónico. Se conserva el prompt y la
descripción vacía. Propuesta de persistencia previa:
`GO_PICKUP_PERSISTENCE_PENDING_20261205.md`. No se interpreta el silencio como
aprobación ni se interviene en PC1.

## Conexiones implementadas en esta rama

- `RestaurantBookingEntry` sustituye únicamente la entrada del restaurante ADMIN
  en el overlay común. Consulta capacidades y configuración del establecimiento
  con la identidad original. Si no existe adaptador, recogida está desactivada o
  solo llegan datos de otro negocio, abre directamente el flujo de mesa anterior.
- Si el servidor habilita una sucursal del restaurante, muestra exactamente dos
  intenciones: **Reserva de mesa** y **Pedido para recoger**. No pide servicio,
  desayuno/comida/cena, profesional, mesa o comensales para un pedido. Una lectura
  fallida permite reintento o continuar con mesa; no inventa habilitación.
- `PickupScreen` admite un ámbito opcional de negocio. Reutiliza el mismo cliente,
  formulario, borrador, estados, historial y operación idempotente. Filtra vistas
  de negocios/pedidos/habituales; esta proyección nunca sustituye permisos/RLS.
  Una sola sucursal habilitada se abre directamente; varias conservan su selector.
  No muestra categorías alimentarias ajenas ni permite cambiar a otro negocio.
- Cantidades, preparación, observaciones, fecha/franja, presupuesto y confirmación
  siguen en el motor común. El resumen ahora utiliza `pricePickupLines` para sus
  importes orientativos, con datos de catálogo del servidor. Si una línea queda
  sin precio, el total es **Por confirmar**, nunca cero inventado. Un fallo de
  producto/precio impide un envío nuevo; un reintento incierto conserva su clave.
- La pantalla conserva **Pago en el establecimiento**, estado inicial pendiente y
  confirmación obligatoria del comercio. Los importes orientativos no se convierten
  en precio final/pago al enviar. No se escribe ninguna reserva de mesa.
- El paso Política de reservas del asistente muestra el mismo `PickupBusinessPanel`
  solo para restaurante ADMIN. Terminología de pedidos y color de actividad, sin
  selector de carnicería/pescadería. Preparación/franjas/capacidad/activación usan
  el mismo contrato. El panel se remonta por ID de negocio; no crea una configuración
  vacía cuando falta la persistencia ni afirma haber guardado sin respuesta real.

La carta sigue siendo la del negocio. Los productos elegibles/precios deben llegar
del adaptador desde el catálogo/canal pickup existente; esta rama no mantiene otra
carta ni cambia servicios, fotografías, precios o disponibilidad de negocios.

## Dependencias que impiden declarar el circuito central operativo

1. PC1/Nelson deben acordar y publicar `PickupRepository`/recurso canónico. Requiere
   JWT original, membresías vigentes, aislamiento de cliente/negocio/sucursal,
   revisión, idempotencia durable, bloqueo de capacidad y recuperación. Sin él no
   hay envío, recepción, guardado de configuración ni sincronización entre equipos.
2. El contrato candidato actual tiene productos/líneas simples; no contiene una
   selección estructurada de variantes/ofertas/extras con precios. Debe coordinarse
   su referencia a las asociaciones/ofertas reales del catálogo. No convertirlas
   en texto libre con precios inventados ni generar productos duplicados.
3. Las franjas se solicitan dentro de la configuración mostrada; su validación de
   horario/zona/antelación/capacidad es del controlador común en servidor. La
   disponibilidad agregada real exige el adaptador, no puede inferirse de los
   pedidos visibles de un cliente. No se anuncian huecos centrales comprobados.
4. Proyecciones/outbox por ID/revisión están contratadas, pero recepción en
   Calendario/Listados/comunicación/notificaciones y recuperación entre dispositivos
   necesitan conexión real. No se afirma entrega de avisos externos.

No se presenta el repositorio de tests como almacenamiento definitivo. El estado
visual histórico de Trello no constituye evidencia de cierre; esta misión sigue
pendiente hasta conectar y probar estas dependencias y realizar QA física.

## Evidencias técnicas y reproducción

Pruebas nativas React de entrada habilitada/deshabilitada, negocio equivocado,
capacidad ausente, reintento, cambio de sesión/respuesta tardía, dos intenciones,
ámbito de negocio, apertura directa, cantidades/precio, pago presencial, Back sin
envío y configuración compartida sin empresas vacías. Regresiones de Compras,
alimentación, mesa y peluquería. El controlador y las rutas HTTP comunes verifican
estados/propuestas, precios, permisos, idempotencia y capacidad con un repositorio
**sintético de tests**, no con PostgreSQL central.

Desde `artifacts/go-app-mobile`:

```powershell
node --experimental-vm-modules --experimental-strip-types --test tests/restaurant-pickup-entry.test.mjs tests/restaurant-pickup-scoped.test.mjs tests/restaurant-pickup-config.test.mjs tests/pickup-native.test.mjs tests/shopping-pickup-navigation.test.mjs tests/booking-timeline-ui.test.mjs tests/restaurant-table-flow.test.mjs
```

Desde `artifacts/api-server`:

```powershell
node --experimental-strip-types --test tests/pickup.test.mjs tests/pickup-routes.test.mjs
```

TypeScript móvil y diff comprobados. Las pruebas sustituyen hardware/transporte/
persistencia: no acreditan teclado, gestos, notificaciones ni envío real en iPhone.
No se consumió IA de pago ni se usaron datos reales.

## Activación y comprobación posteriores al acuerdo

Tras revisión/autorización del contrato y, si procede, su SQL versionado: conectar
el mismo router al adaptador, probar con dos identidades sintéticas autorizadas y
dos procesos/dispositivos, verificar lectura/escritura/RLS, conflictos de capacidad
y revisión, reintentos tras reinicio, outbox deduplicado y recuperación. Integrar
solo por desarrollo y desplegar DEV únicamente por el procedimiento autorizado.

ADMIN → Reservas → Restauración → restaurante de prueba autorizado. Desactivado:
mesa directamente. Activado: elegir Pedido para recoger → platos/cantidades →
franja → revisar/pago presencial → confirmar una vez. Cliente debe ver pendiente;
comercio acepta o propone otra hora, cliente acepta la propuesta, preparar/listo/
entregado. Recuperar el mismo ID en ambos perfiles y comprobar ausencia de reservas
de mesa/pagos. No realizar esta prueba en negocios reales ni declarar cerrada la
tarjeta sin esta evidencia y la validación física del propietario.

## Continuación de compatibilidad · 06/12/2026

Se incorpora desarrollo `b3186113ebee7dc8da6357df213c2b360e7eabd0` mediante merge,
conservando los cambios de PC1 en fichas y cierre universal. El checkpoint original
`dc72e7f6809253947ce6b8a20db2ac7c790aaa5d` sigue recuperable en la historia.
`BookingSearchOverlay` conserva el presentador común y sus protecciones nuevas.

La raíz del formulario común de recogida reutiliza `GoScreenCloseSurface` con el
mismo `KeyboardAvoidingView`, sin cambiar geometría ni crear otro gesto. El
degradado llama al mismo Atrás: desde revisión vuelve al formulario; desde el
formulario conserva el borrador antes de salir. Durante la operación pendiente
queda deshabilitado y conserva la propiedad de la ventana frente al padre,
siguiendo la reparación común de PC1. La X conserva su acción diferenciada.

Dos pruebas adicionales comprueban esa conexión contextual, el borrador y la
protección durante el envío con transporte sintético. Se conserva la prueba del
reconocedor común con ambos laterales y ventanas anidadas; no es QA física iPhone.
La revisión concreta del recurso y la frontera atómica está en la propuesta de
persistencia anterior. No se ha recibido un contrato nuevo de PC1/Nelson.

Verificación de esta continuación: 100 pruebas móviles después del merge y dos
pruebas nuevas de cierre; las 26 afectadas por la conexión de recogida/Compras
quedan correctas tras adaptar sus fixtures al import compartido. Son **102 casos
móviles distintos**, no 126. Además, 12 pruebas de política de cierre correctas;
inventario actualizado de 130 ventanas sin infracciones, TypeScript móvil y
`git diff --check` correctos. Las 36 pruebas API previas se conservan: no se repiten
porque el contrato/controlador no cambió. No hay prueba de persistencia central
ni de envío real nueva. Metros, backend y bases no se han modificado.

## Propuesta SQL aislada autorizada posteriormente

El propietario autoriza preparar/probar la persistencia, manteniendo pendiente
la aplicación central. Se añade `pickupPostgresRepository.ts` como adaptador
sin conexión al router, migración `20261206044757_go_pickup_persistence_v1.sql`,
scripts de contención/recuperación y pruebas nativas PostgreSQL. Reutiliza el
mismo `pickupService`; no convierte la lógica en un segundo motor SQL.

La [revisión estructural y evidencias](GO_PICKUP_POSTGRES_REVIEW_20261206.md)
detalla cinco tablas, RLS, rol interno sin membresías, bloqueos, recibos/outbox,
restricciones de sucursal/catálogo, copia restaurada y reinicio real del clúster
aislado. No se debe confundir con persistencia central, conexión de notificaciones
o QA física. La PR sigue en borrador hasta resolver las fronteras y autorizaciones.
