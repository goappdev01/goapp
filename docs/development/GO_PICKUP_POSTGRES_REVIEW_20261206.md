# Estado vigente · migración aplicada exclusivamente DEV · 06/12/2026

El propietario autorizó expresamente la revisión corregida SHA-256
29232d3f2adf9ac6682526ea90f8fda14feecc1f0837f60803831c4283720411.
Aplicada una sola vez en goapp DEV mediante Supabase MCP. Registro generado por
la herramienta: versión 20261206070736, nombre 20261206044757_go_pickup_persistence_v1.
El archivo autorizado original y su hash se conservan; no se ha reescrito a mano
el historial ni aplicado otra migración. Consultar este registro por nombre/hash
antes de cualquier reparación de historial o push masivo de migraciones de Nelson.

Verificado en DEV: cinco tablas vacías con RLS habilitada/forzada; dos hooks de
eliminación activos; 14 funciones con search_path vacío; ejecutor NOLOGIN,
NOINHERIT, NOSUPERUSER, NOBYPASSRLS, sin CREATEROLE. Solo postgres es miembro.
Sin acceso Auth del ejecutor, sin permiso EXECUTE sobre minimización para ejecutor
o authenticated, sin nuevas FK CASCADE. Checksums y recuentos de negocios,
servicios, configuración y reservas idénticos al preflight. Advisor de seguridad
sin incidencias del esquema nuevo. No se han eliminado cuentas/empresas reales.
Los escenarios de eliminación, rollback y recuperación usan PostgreSQL aislado;
no se presentan como una prueba destructiva central sobre personas/negocios.

PR120 integrada en desarrollo 0edf88ba1d815fb7c10ee67d89ce35d73338a8e6.
Railway DEV SUCCESS 9ff03ac4-dd50-4fac-98b7-d96009140bcf, healthz 200;
recogida sin sesión devuelve 401. PC2 8088/8089 sirven ese SHA; 8090 independiente
se conserva. 24 PostgreSQL, 51 API y 110 móviles correctos; tipos correctos.

**Dependencia aceptada por el propietario:** Railway DEV carece de DATABASE_URL.
Se deja documentada; no solicitar valores por chat, crear/restablecer credenciales
ni activar el runtime sin la conexión segura del mismo proyecto DEV. La prueba
autenticada extremo a extremo CENTRAL sigue pendiente; 401/healthz no la sustituyen.
PC1 tiene la coordinación de consumidores del outbox en el comentario único #932.
QA física agrupada por orden del propietario después de la integración global.

Evidencia sanitizada: evidence/GO_PICKUP_DEV_ACTIVATION_20261206.json.
Recuperación específica local conservada; contención/resume y copia restaurada
se comprobaron aisladamente. No MAIN, producción, pagos, inferencias o fábrica.

Las secciones siguientes conservan la trazabilidad del preflight y la propuesta
anteriores a esta aplicación; sus solicitudes de autorización ya están resueltas.

---
## Preflight real DEV posterior a la autorización

El hash inicialmente autorizado era 2a49dd3b…848ec6e8. Antes de aplicar se verificó
que `postgres` no tiene GRANT OPTION sobre el esquema Auth gestionado. Los GRANT
propuestos no concederían acceso; la prueba aislada anterior no reproducía esa
propiedad. **No se aplicó la revisión defectuosa ni se alteraron permisos centrales.**

La revisión actual elimina únicamente esos GRANT y cambia las llamadas directas
a auth.uid() en el guard invocador y políticas por el assert_context() privado ya
existente. No añade objetos, privilegios ni otro motor. La prueba de operador
limitado ahora reproduce Auth como propiedad de la plataforma, demuestra ausencia
de USAGE para el ejecutor y verifica creación, confirmación y eliminación.
Las 24 pruebas PostgreSQL pasan con esta revisión. Se solicita aprobación de este
nuevo hash antes de su aplicación central, porque difiere del autorizado.

Railway desarrollo está verificado: goapp-api sigue origin/desarrollo, healthcheck
/api/healthz, sin cambios staged. No existe DATABASE_URL entre sus variables
(incluidas las selladas). La conexión transaccional necesita la conexión DEV
existente introducida en ese campo seguro por su responsable; no se solicita su
valor por chat ni se crea/resetea una credencial. No activar ni declarar pruebas
autenticadas centrales mientras falte esa conexión.

Referencia oficial contrastada 06/12/2026:
https://supabase.com/kb/troubleshooting/permission-errors-when-granting-custom-roles-access-to-the-auth-schema-9e32e7

# Recogida común · propuesta definitiva para DEV · 06/12/2026

## Estado y alcance

Continuación conservada de PR #120, rama `codex/pc2-restaurant-pickup-08-20261206`.
La revisión sustituye la propuesta inicial del checkpoint `fc34ead7`: resuelve
la conexión, catálogo, recepción y el bloqueo de eliminación que introducían sus
FK RESTRICT. **La migración no está aplicada ni activada en Supabase DEV.**
No se han modificado producción, MAIN, empresas/cuentas reales, credenciales,
Railway, Metros, PC1/PC3, Tailscale ni fábricas. No hay pagos ni inferencias.

La tarea sí propone cambios estructurales. Archivo único pendiente de aprobación:
`artifacts/api-server/supabase/migrations/20261206044757_go_pickup_persistence_v1.sql`.
SHA-256 del SQL UTF-8 normalizado a LF:
`29232d3f2adf9ac6682526ea90f8fda14feecc1f0837f60803831c4283720411`.

## Eliminación y protección de datos

La auditoría del código y de metadatos DEV no encontró un endpoint genérico
operativo de eliminación de cuentas/empresas ni una función central de borrado
personal reutilizable. El control de perfil consultado no tiene acción conectada.
Esto no autoriza crear otra API de eliminación. Se respetan los permisos y FK del
procedimiento que efectivamente elimine el padre: Auth → profiles y businesses.

Se añaden dos hooks BEFORE DELETE en `public.profiles` y `public.businesses`.
Actúan en la misma transacción de una eliminación ya autorizada; no la conceden,
no modifican Auth ni eluden restricciones de otros módulos. Si una restricción
existente rechaza la eliminación, también se revierte íntegramente la minimización.

| Referencia nueva | Tratamiento ante eliminación autorizada |
| --- | --- |
| Cliente de pedido | FK nullable SET NULL; pedido conservado con mismo ID y estado, histórico minimizado y solo lectura. |
| Empresa de pedido/configuración | FK nullable SET NULL; se retira referencia y se desactiva la configuración. No se crean sustitutos vacíos. |
| Pedidos habituales | Se elimina el contenido personal del borrador; para persona eliminada se retiran también sus identificadores. |
| Recibos idempotentes | Se suprime resultado privado y huella. Las claves del sujeto eliminado se retiran; para contrapartes vivas queda una lápida técnica que impide recuperar el resultado anterior. |
| Outbox | Proyecciones anteriores minimizadas y nueva revisión invisible con el mismo origen; no se publica el contenido retirado. |

Se reconstruye una lista blanca del historial: fuera nombres, notas, preparación,
mensajes, propuestas, snapshots de catálogo y autores identificables. Permanecen
ID técnico del pedido, estado, fechas, cantidades e importes necesarios para el
historial. La contraparte no eliminada puede conservar su referencia autorizada:
**esto es minimización y desvinculación del sujeto, no una garantía de anonimato
absoluto**. La base jurídica y el plazo concreto de conservación siguen siendo
una decisión del responsable; no se inventa una obligación de conservación.

No hay DELETE/TRUNCATE/DROP de datos existentes, ni nuevas cascadas. La única FK
RESTRICT restante pertenece a outbox → pedido dentro del esquema nuevo, sin
bloquear perfiles ni empresas. La identidad/historial de un pedido no minimizado
sigue inmutable salvo la nueva revisión autorizada. Un registro minimizado no
puede editarse, repetirse ni recuperarse mediante un recibo antiguo.

## Objetos y permisos exactos

- Cinco tablas nuevas: configurations, orders, usuals, receipts y outbox, con
  claves, índices, coherencia JSON, RLS ENABLE + FORCE en todas.
- Rol `go_pickup_executor`: NOLOGIN, NOINHERIT, NOSUPERUSER, NOBYPASSRLS, sin crear
  bases/roles y sin DELETE. Nunca se concede a anon/authenticated/service_role,
  authenticator ni cuentas GO. En PostgreSQL gestionado se concede solo al
  operador SQL actual que crea el esquema; se prueba también sin SUPERUSER/BYPASSRLS.
- Catorce funciones privadas con search_path vacío; EXECUTE mínimo. La función
  de minimización no es ejecutable por el rol interno ni por los roles públicos.
- Tres triggers: integridad de identidad/historia en pedidos y los dos hooks de
  eliminación de padres. No se sustituyen triggers existentes ni reglas de reservas.
- Las políticas de acceso requieren permiso ADMIN/development vigente y titularidad
  comprobada. La consulta de capacidad solo devuelve ID, ámbito, estado e intervalo.

Preflight transaccional: dependencias y firmas canónicas, ausencia de colisiones
de rol/esquema y capacidad CREATEROLE del operador. Si algo falla antes del COMMIT,
no queda esquema, rol ni grant parcial. No se amplían roles comerciales.

## Dependencias resueltas sin duplicar motores

**Establecimiento/sucursal.** No se encontró una tabla canónica de sucursales en
la arquitectura auditada. Versión 1 usa el UUID del establecimiento ya existente:
branchId = businessId, con restricción explícita. El titular puede tener varios
establecimientos independientes. No se crea una sucursal, empresa ni identidad
paralela. Una futura referencia de PC1 se adaptará mediante contrato versionado.

**Catálogo.** Resolver real `pickupCatalogResolver.ts` y funciones privadas leen
`businesses`, `services`, `availability` y el editor canónico `editor_items` /
`editor_quote` / `editor_rule_pass`. Productos activos, publicados y en EUR;
servicios ajenos a recogida y stock gestionado sin integración se rechazan. IDs,
fotos, orden, asociaciones y ofertas pertenecen al catálogo original. catalogIds
es un filtro de referencias, no otra tabla de productos. Precios libres/desconocidos
quedan por confirmar; no se inventa cero. Ofertas y suplementos se revalidan por
canal pickup, cantidad y fecha real. No se exige profesional ni servicio ficticio.

La UI reutiliza `CatalogComplementSelector` y su desglose; el servidor cotiza
en la misma transacción antes de guardar. La vista previa nunca inventa una fecha.
El importe mostrado es orientativo y el importe final requiere el flujo de
aceptación existente, incluido el presupuesto máximo.

**Conexión.** `pickupRuntime.ts` reutiliza el pool servidor de `@workspace/db` y
el verificador oficial del bearer original. Una sola conexión por transacción,
rol/contexto local, revalidación de autorización/titularidad y bloqueos comunes
`go-booking:<business>` antes del bloqueo de recogida. No REST encadenado, mutex
Node ni almacenamiento en memoria como fallback. Pedido, revisión, recibo y
outbox se confirman juntos. Un COMMIT incierto no se reintenta automáticamente.

El runtime queda cerrado por defecto: requiere simultáneamente
`GO_PICKUP_PERSISTENCE_ENABLED=true`, `GO_PICKUP_ENVIRONMENT=development`,
`RAILWAY_ENVIRONMENT_NAME=desarrollo`, `GO_PICKUP_EXPECTED_SUPABASE_PROJECT_REF`,
y que SUPABASE_URL y DATABASE_URL correspondan a ese mismo proyecto. Exige el
protocolo privado 2. No se ha configurado ninguna variable ni conexión central.

**Recepción.** El titular autorizado puede consultar/aceptar/proponer/preparar/
marcar listo/entregado en el mismo `PickupBusinessPanel`. Se integra como Pedidos
en Operaciones diarias (`GoReservasConfigScreen`), sin nueva pantalla ni motor.
Reutiliza el refresco GO de primer plano/sesión y la acción Actualizar. Cambio de
identidad invalida los datos. No se promete una notificación remota o recepción
en segundo plano. Los borradores del móvil siguen siendo locales y explícitos.

**Coordinación PC1.** Contrato y decisiones publicados en el comentario único de
#932: https://trello.com/c/fNIOe3wu, y enlace a PR120. La última consulta de #938
no contiene una respuesta técnica nueva de PC1. Los consumidores de outbox para
Calendario/Listados/avisos siguen pendientes de confirmar con PC1; la recepción
HTTP/panel se prueba sin depender de ellos. No se inventan eventos ni duplicados.

## Evidencias y límites

PostgreSQL nativo 17.12, clústeres temporales loopback, puerto libre y datos
sintéticos. **24 tests TAP: 23 escenarios + contenedor, cero omitidos**. Incluyen:
HTTP → runtime → catálogo real → SQL → lectura/confirmación por comercio y
recuperación por cliente; cupo concurrente; revisiones/idempotencia/reinicio;
permisos vigentes, RLS adversaria y separación de negocios; catálogo/precio
concurrente, ofertas/extras/canal/cantidad; eliminación Auth/empresa sin pérdida
histórica ni replay privado; rollback por eliminación rechazada; operador sin
SUPERUSER/BYPASSRLS; contención y recuperación; copia completa de las cinco tablas
restaurada y comparada en otro clúster; reserva de peluquería y ACL/RLS anteriores
conservadas. La verificación JWT de estas pruebas usa identidades sintéticas
permitidas; no acredita sesiones centrales reales.

Evidencia sanitizada y hash: `docs/development/evidence/GO_PICKUP_POSTGRES_20261206.json`.
Además: 36 pruebas de controlador/rutas, 89 pruebas móviles de recogida, catálogo,
Compras, reserva por mesa y cierre común; TypeScript API/móvil y diff. Inventario
de 130 ventanas sin infracciones. La compilación local no es un despliegue.

La base de prueba reutiliza las migraciones existentes y la fuente revisada del
editor como fixture; no vuelve a ejecutar ni elimina el guard histórico de su
migración de activación. Los metadatos DEV confirman el editor existente, pero la
base aislada no es una réplica íntegra del esquema o datos actuales centrales.

## Recuperación y aplicación pendiente de autorización

`supabase/recovery/go_pickup_persistence_v1_contain.sql` retira solo escrituras al
rol nuevo, conservando lectura/datos. `..._resume.sql` repone sus grants exactos.
Ambos probados. Copia lógica: cinco tablas completas, versión/hash y checksum;
restauración en un segundo clúster vacío con comparación exacta. No es copia
integral de GO/Auth. No restaurar datos personales legítimamente eliminados.

Antes de aplicar DEV: revisar el hash/diff exacto, esquema/roles/FK/trigger efectivos
y destino por variables, obtener recuperación específica de definiciones afectadas,
aplicar mediante migración aprobada en una transacción, comprobar ACL/RLS/filas y
solo entonces activar el runtime DEV para el piloto autorizado. No extender roles,
publicación comercial ni usar negocios reales. Si falla después, cerrar activación,
contener escrituras y reparar hacia delante sin DROP ni pérdida de pedidos.

**Se solicita autorización específica para esta migración en Supabase DEV.**
No se solicita ni se realiza producción, pagos o ampliación de permisos GO.
Después seguirían prueba autenticada central y QA física iPhone; no se declara
operativo centralmente ni cerrada la tarjeta mientras falten esas comprobaciones.

Referencias técnicas contrastadas 06/12/2026: RLS y grants de
[Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security)
y bloqueos transaccionales de
[PostgreSQL 17](https://www.postgresql.org/docs/17/explicit-locking.html).

## Integración de código en desarrollo · comprobación previa

La rama incorpora origin/desarrollo 06c69fe93e6c82ff77db5c442ca9d83d93c2c1b4 mediante merge sin conflictos, conservando las mejoras publicadas de GO Espacios, Landing y reprogramación de mesa. TypeScript API/móvil y 110 pruebas móviles de compatibilidad pasan tras ese merge; inventario 130 ventanas sin infracciones. La integración de código no activa la persistencia ni autoriza SQL de un hash distinto. La aplicación central y las pruebas autenticadas siguen pendientes de los dos requisitos del preflight.
