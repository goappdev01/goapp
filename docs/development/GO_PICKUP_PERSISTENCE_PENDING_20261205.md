# Decisión de persistencia pendiente · Nelson / PC1 · #932 / #935 / #936

Estado actualizado 06/12/2026: propuesta SQL preparada y probada exclusivamente
en PostgreSQL aislado por autorización posterior del propietario. **No aplicada
a Supabase DEV ni producción.** Revisión, objetos y recuperación:
[GO_PICKUP_POSTGRES_REVIEW_20261206.md](GO_PICKUP_POSTGRES_REVIEW_20261206.md).
Esta página conserva los requisitos y decisiones pendientes de activación central.

Antes de una activación central, PC1 debe identificar el motor común publicado
de recogida (rama, SHA, contrato, rutas y migraciones autorizadas). Se reutiliza
el controlador ya publicado; la preparación SQL aislada no presume acuerdo de
sucursal, conexión o resolver del catálogo. Reutilizar el recurso canónico si
existe. El canal pickup del catálogo no sustituye un pedido ni su autorización.

## Garantías que requiere PickupRepository

1. Resolver el JWT original y las membresías vigentes de cliente, comercio, organización y sucursal. No usar service_role, metadata editable ni IDs/roles del cuerpo como autoridad. Mantener el control interno ADMIN inicial, sin habilitación comercial automática.
2. Un solo registro lógico de encargo y sus líneas, términos, revisiones y propuestas. El cliente no elige customerId ni precio contractual. Referencias estables a catálogo y establecimiento; los productos libres no obligan a inventar catálogo ni precio.
3. Recibo de idempotencia durable por actor + clave, huella de términos, resultado original y conflicto si cambian los términos. Una respuesta perdida debe poder recuperarse tras reiniciar procesos, no mediante una caché en memoria.
4. Transacción con bloqueo común de capacidad por sucursal/franja y compare-and-swap de revisión. Dos procesos/dispositivos no pueden superar capacidad ni sobrescribir una edición aceptada. Incluir configuración y pedido habitual en esta garantía.
5. Validar en servidor los horarios existentes del negocio, zona horaria, antelación, disponibilidad de productos y capacidad. No confundir horario de recogida con reservas de profesional/mesa ni inventar precios.
6. Persistir sustituciones, mensajes y cambio de hora/importe con autor y aceptación del cliente. El acuerdo anterior se mantiene hasta aceptar la propuesta concreta; un sobrecoste solo queda autorizado para ese importe exacto. No reabrir estados terminales.
7. Proyección transaccional/outbox por ID y revisión, consumida por adaptadores GO existentes de Calendario/Listados/comunicación. Reintento deduplicado; no enviar notificaciones desde la transacción si el resultado externo es ambiguo. Nunca duplicar pedidos o eventos.
8. Lectura/escritura aisladas por cliente/comercio/sucursal/organización, RLS y permisos mínimos; acceso revocado o sesión caducada deniega cada operación. No exponer notas/preferencias privadas a otros negocios. Definir conservación mínima de mensajes, historial y claves sin registrar JWT ni contenido en logs técnicos.
9. Preferencias/configuración/habituales centrales recuperables entre dispositivos. Los borradores del móvil siguen siendo explícitamente locales hasta acordar sincronización; no prometer recuperación remota que no se ha implementado.

## Si hay brecha estructural real

Nelson decide recurso/tablas existentes que se amplían, índices de aislamiento y claves idempotentes, policies/RLS, triggers de revisión y la estrategia de bloqueo. Preparar entonces una migración autocontenida cronológica en artifacts/api-server/supabase/migrations/, con pruebas PostgreSQL aisladas de concurrencia, rollback, permisos y recuperación. Revisar impacto en pilotos y datos existentes y pedir la autorización específica correspondiente. Nada de SQL manual ni DDL destructivo, bases duplicadas, pagos o producción.

Criterios de aceptación antes de conectar el adaptador: dos instancias independientes, reinicio de servidor entre reintentos, concurrencia de capacidad/revisión, revocación, segregación entre empresas, outbox deduplicado, recuperación de respaldo autorizada si afecta datos existentes y vuelta atrás compatible sin pérdida. Las pruebas actuales usan un repositorio sintético de tests y NO cumplen por sí solas estos criterios centrales.

## Revisión concreta para Nelson · 06/12/2026

Base contrastada: desarrollo `b3186113ebee7dc8da6357df213c2b360e7eabd0`.
El router sigue construyéndose sin repositorio. La consulta de metadatos de
Supabase **goapp DEV** identificó `businesses`, `business_settings`, `services`,
`availability`, documentos empresariales, reservas, catálogo y sus recibos;
no identifica un agregado de pedidos para recoger entre las tablas consultadas
de `public` y `go_*`. No se consultaron filas comerciales. La consulta no cubre
otros esquemas ni trabajo sin publicar: confirmar el recurso canónico sigue siendo
necesario antes de diseñar otro.

| Frontera | Reutilización y decisión necesaria |
| --- | --- |
| Identidad y establecimiento | Usar los IDs, JWT y autorización empresarial existentes. Confirmar cómo se resuelve sucursal: el candidato exige `businessId` y `branchId`; no inventar una sucursal persistente a partir del negocio. |
| Carta y precios | Leer productos/canales/ofertas del catálogo existente, conservando IDs, fotos, orden y condiciones. Acordar la referencia de variantes/extras y su versión; el contrato simple actual no los representa. |
| Pedido | Un agregado propio del motor común de recogida, no una copia del catálogo o de Compras. `bookings` es la reserva existente con efectos de mesa/servicio y no se reutilizará insertando reservas ficticias. Nelson debe indicar el recurso canónico o aprobar uno aditivo. |
| Configuración y habituales | Confirmar contenedor central, revisión y propiedad. No guardar datos de otros clientes dentro de la configuración privada del empresario ni considerar los borradores locales una copia central. |
| Recibos | Clave por actor y operación, huella de términos, resultado original recuperable tras reinicio; mismo recibo y mutación en la transacción. No reutilizar recibos de reserva con semántica distinta. |
| Capacidad y concurrencia | Una transacción debe bloquear la misma sucursal/franja para crear, cambiar condiciones o desactivar capacidad; revalidar catálogo, acceso y revisión dentro del bloqueo. Definir orden estable para cambios entre franjas y su calendario/zona. |
| Proyecciones | Una salida durable por pedido/revisión. Coordinar con PC1 adaptadores reales de Calendario/Listados/avisos; publicar un evento de outbox no acredita que el cliente o comercio lo recibió. |

### Frontera transaccional que debe aprobarse

`PickupRepository.transact` recibe actualmente un callback TypeScript con varias
lecturas/escrituras. El transporte existente `supabaseRequest` realiza peticiones
HTTP autenticadas independientes; encadenar llamadas no satisface por sí mismo el
contrato atómico. Antes de programar el adaptador hay que acordar una de estas
fronteras: operación completa en RPC versionada con JWT original, o transacción
de conexión dedicada con identidad y RLS correctamente establecidos y auditados.
La segunda exige una conexión autorizada que esta tarjeta no crea ni configura;
la primera exige revisar cómo conservar el mismo contrato y validaciones sin
introducir un segundo motor divergente. No se conectará un adaptador que solo
imite atomicidad con una caché, mutex de Node o varias llamadas REST.

### Secuencia de autorización y revisión

La preparación y las pruebas aisladas de los puntos siguientes ya fueron
autorizadas por el propietario el 06/12/2026 y tienen su informe enlazado arriba.
La aprobación del contrato y de una aplicación central sigue pendiente.

1. PC1/Nelson: confirmar recurso, sucursal, contrato publicado y frontera
   transaccional, o aceptar la preparación de una propuesta aditiva común.
2. Solo después, implementar y probar esa propuesta en PostgreSQL **aislado**:
   dos conexiones y dos identidades sintéticas; último cupo concurrente,
   desactivación concurrente, cambio de franja, claves repetidas/conflictivas,
   pérdida de respuesta/reinicio, revisión, propuestas y revocación; rollback y
   recuperación conservando reservas y configuración ajenas.
3. Presentar diff SQL cronológico, matriz de objetos/ACL/RLS/triggers afectados y
   evidencia de recuperación. La aplicación central DEV requerirá la autorización
   específica que corresponda; esta revisión documental no la concede.

No hay DDL ejecutable, migración nueva, activación, credenciales nuevas, permiso
ampliado ni escritura central en esta propuesta. No se declara cerrado #932.
