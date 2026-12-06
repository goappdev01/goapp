# Recogida común · revisión SQL aislada · 06/12/2026

## Autorización y estado

El propietario autoriza preparar y probar SQL exclusivamente en PostgreSQL
aislado. **No se ha aplicado esta migración a Supabase DEV ni a producción.**
No se ha activado el repositorio en el router, concedido el rol a una conexión
central, ejecutado un despliegue o alterado los Metros.

Continuación de la PR #120, rama `codex/pc2-restaurant-pickup-08-20261206`.
Se conserva el controlador `pickupService.ts` de #932/#935/#936 y su contrato.
La referencia revisada más reciente de desarrollo es
`fb1038381941df26899a3537926e165ae21917e3`: los avances posteriores a la base
`b3186113` solo afectan al Landing, no a recogida ni a su esquema.

La coordinación con PC1/Nelson sigue en el comentario único de
[la tarjeta #932](https://trello.com/c/fNIOe3wu). La lista de chats accesibles
no contiene PC1; no se ha intervenido en sus procesos. El contrato de sucursal,
catálogo y conexión debe ser acordado antes de una activación central.

## Cambios estructurales propuestos

Archivo generado por la CLI Supabase 3.5.0, comando local `migration new`:
`artifacts/api-server/supabase/migrations/20261206044757_go_pickup_persistence_v1.sql`.

| Objeto nuevo | Función y protección |
| --- | --- |
| Rol `go_pickup_executor` | NOLOGIN, NOINHERIT, NOBYPASSRLS, sin superusuario, creación de roles o bases. No se asigna a nadie. Solo una futura conexión servidor autorizada podrá asumirlo. |
| Esquema `go_pickup_private` | Sin USAGE ni operaciones para PUBLIC, anon, authenticated o service_role. Sin RPC pública. |
| `configurations` | Una configuración/revisión por establecimiento, JSON coherente con IDs; solo el titular administra. |
| `orders` | Identidad, cliente, establecimiento, revisión, intervalo y documento completo con líneas, condiciones, propuesta e historial. Índices por cliente, negocio y capacidad activa. |
| `usuals` | Pedido habitual del cliente, sin crear pedidos automáticamente. |
| `receipts` | Clave por actor/solicitud, huella y resultado durable en la misma transacción que el pedido. |
| `outbox` | Una proyección por pedido/revisión. No implica recepción de un aviso o evento externo. |
| Ocho funciones privadas | Acceso interno vigente, titularidad, contexto bloqueado, negocios propios, bloqueo del establecimiento, visibilidad, capacidad mínima e integridad del historial. `search_path` vacío y EXECUTE solo para el rol interno. |
| Un trigger nuevo | Solo en la tabla nueva de pedidos: no cambiar identidad, fecha de creación o historia anterior; revisión consecutiva y autor del nuevo movimiento. |

Las cinco tablas tienen RLS habilitada y forzada, sin privilegio DELETE. No se
crean ni cambian roles comerciales de GO. Los auxiliares SECURITY DEFINER se
limitan a consultar autorización/titularidad y bloquear/leer referencias
existentes; no hay una función privilegiada pública de escritura. La consulta
de capacidad omite clientes, textos, importes y mensajes ajenos.

Se añade USAGE de `auth` y EXECUTE de `auth.uid()` únicamente al rol nuevo.
Las referencias a `businesses` y `profiles` son FK `ON DELETE RESTRICT`: si hay
historial de recogida, su borrado físico quedaría impedido. Este efecto debe
aprobarse; no se añade cascada ni se borra dato alguno.

No se altera ninguna columna, restricción, política o trigger de las tablas
empresariales o de reservas existentes. La prueba compara ACL/RLS/constraints
antes/después y conserva una reserva de peluquería y sus datos exactamente.
La migración aborta antes de crear objetos si falta una dependencia, hay colisión
del esquema/rol o el operador no puede crear el rol; un fallo posterior revierte
toda la transacción, incluidos rol y grants.

## Motor y transacción

`pickupPostgresRepository.ts` es un adaptador propuesto, **no conectado al runtime**.
Se inyectan una conexión, el verificador oficial del bearer original y el resolver
canónico del catálogo. No lee variables o credenciales por su cuenta.

El callback ya existente de `pickupService` se ejecuta en una única conexión con
BEGIN/COMMIT, rol interno y contexto local de la identidad comprobada. Cada
operación vuelve a verificar el bearer y el permiso ADMIN/development vigente;
no confía en correo, metadata editable o roles enviados en el cuerpo.
La titularidad se comprueba de nuevo y se bloquea durante la operación, también
al recuperar un recibo. El contexto local desaparece al terminar la transacción.

Los bloqueos de solicitud y establecimiento son transaccionales PostgreSQL, no
mutex de Node. Se serializa capacidad por establecimiento, incluyendo cambios de
configuración. La fila del pedido y su revisión impiden sobrescrituras; guardar
pedido, recibo y outbox es atómico. No se reintenta automáticamente un COMMIT
incierto: el usuario puede recuperar el resultado con la misma clave.
La consulta de catálogo se realiza después de bloquear las referencias y en la
misma conexión; la prueba acredita que una actualización concurrente del precio
se refleja antes de guardar. La lógica de estados, cantidades, precios,
presupuesto y aceptación sigue siendo la del motor común, sin réplica SQL.

## Decisiones aún necesarias antes de Supabase DEV

1. **Sucursal.** La propuesta aislada usa `branchId = businessId`, el ID real de
   un establecimiento, sin crear sucursales ficticias. La auditoría previa no
   identificó una tabla canónica de sucursales. PC1/Nelson deben confirmar esta
   correspondencia o indicar la referencia existente; no se presume acuerdo.
2. **Catálogo.** El adaptador exige un resolver del catálogo existente en la misma
   transacción, respetando publicación, canales, asociaciones/ofertas, variantes,
   unidades, restricciones y fotos. El resolver de la prueba es explícitamente
   sintético y lee filas SQL reales de su clúster aislado; **no es el resolver de
   producción ni un catálogo alternativo**. El contrato simple actual todavía
   no representa extras/ofertas estructurados. No se oculta esta dependencia.
3. **Conexión.** Revisar con Nelson una conexión DEV de servidor existente y la
   membresía exacta necesaria para asumir el rol; no se crea ni solicita una
   contraseña. La propuesta no concede membresías. No se puede activar este
   callback transaccional encadenando llamadas REST independientes.
4. **Proyecciones.** PC1 debe confirmar los consumidores comunes del outbox y su
   deduplicación. La prueba acredita salida durable por revisión; no acredita
   notificaciones, Calendario ni recepción entre dispositivos centrales.
5. **Preflight central.** Comparar el esquema efectivo DEV con la base versionada,
   ACL, RLS, triggers, roles, IDs y dependencias, revisar el efecto de FK RESTRICT
   y la estrategia de conservación. No extrapolar el resultado aislado a DEV.

Mientras falte cualquiera de estas fronteras y la aprobación central, el router
existente conserva `available:false` / `PICKUP_PERSISTENCE_PENDING`.

## Pruebas y evidencias

Se reutiliza el arnés nativo existente de restaurantes: PostgreSQL 17.12 en
loopback, puerto libre y directorio efímero propio, sin URLs centrales ni fallback
a DATABASE_URL. Dos conexiones independientes prueban el último cupo; se observa
su bloqueo real con `pg_stat_activity` y `pg_blocking_pids`.

El esquema de prueba se construye con las migraciones versionadas existentes,
incluida la reserva por mesa; no se presenta como réplica actual de Supabase DEV.
Las identidades, empresas, productos y permiso de piloto son sintéticos y locales.
El verificador de autenticación de tests es una lista aislada, no autenticación
real de GO. Los motores de pedidos y PostgreSQL sí son reales.

Casos: persistencia desde conexiones nuevas; precio/título del catálogo frente al
cliente; cupo concurrente; doble confirmación y recibo tras reconstruir el
repositorio; RLS SELECT/UPDATE/INSERT adversaria; roles públicos sin acceso;
permiso y titularidad revocados; precio concurrente y producto inactivo/ajeno;
cancelación y liberación de capacidad; revisión e historial; propuestas rechazadas
y aceptadas y presupuesto exacto; estados hasta entregado; desactivación
concurrente; rollback tras insertar; contención y recuperación de grants;
reinicio real de PostgreSQL y replay; copia lógica con hash y restauración en
otro clúster; conservación de reserva de peluquería, configuraciones y seguridad.

El resultado sanitizado y el hash SHA-256 del SQL UTF-8 normalizado a LF se publican en
`docs/development/evidence/GO_PICKUP_POSTGRES_20261206.json`.
La suite informa 17 tests TAP: 16 escenarios y su contenedor. Además se ejecutan
las 36 pruebas del controlador/rutas existentes, TypeScript API, el comprobador
de controles comunes, privacidad y `git diff --check`. No se repiten las pruebas
móviles anteriores al no modificar interfaz o integración runtime en esta fase.

Desde `artifacts/api-server`, con binarios PostgreSQL existentes autorizados:

```powershell
$env:GO_PICKUP_POSTGRES_BIN = '<ruta absoluta al bin de PostgreSQL>'
node --experimental-strip-types --test tests/pickup-persistence.postgres.test.mjs
node --experimental-strip-types --test tests/pickup.test.mjs tests/pickup-routes.test.mjs
```

Sin ruta explícita la prueba nativa queda OMITIDA: ese resultado no acredita
persistencia. La ejecución registrada no tiene omisiones ni inferencias pagadas.

## Recuperación preparada

`supabase/recovery/go_pickup_persistence_v1_contain.sql` retira solo las escrituras
del rol interno nuevo; conserva lectura, cinco tablas, pedidos, configuración,
historial, recibos y proyecciones. `..._resume.sql` repone exactamente sus grants
originales tras revisión. Ambos se prueban en el clúster aislado; no son permiso
para aplicarlos centralmente.

La copia lógica probada incluye **las cinco tablas completas**, versión/hash de
la migración y checksum del contenido. Se verifica el archivo y se restaura en
una base vacía de un segundo clúster con las mismas dependencias sintéticas;
no sobrescribe filas existentes. Se comparan todos los registros restaurados.
Es recuperación específica de recogida, no un respaldo integral de GO o de Auth.
Los artefactos con datos quedan locales; GitHub recibe solo evidencia sanitizada.

Antes de una futura aplicación autorizada: acordar los puntos anteriores, revisar
el diff/hash exacto, obtener recuperación específica de los objetos afectados,
aplicar solo en DEV mediante migración, comprobar ACL/RLS y datos, y después
habilitar el adaptador y consumidores únicamente por el procedimiento autorizado.
Si falla antes de COMMIT, rollback; si falla tras activar, contener escrituras y
volver al código cerrado, conservando datos y realizando reparación hacia delante.
No hay DROP, TRUNCATE, borrado de filas ni reversión destructiva preparada.

## Referencias técnicas contrastadas · 06/12/2026

La separación entre grants y RLS y el uso de funciones privilegiadas limitadas
se contrastan con [RLS de Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security).
Los bloqueos que duran hasta el final de la transacción se contrastan con
[PostgreSQL 17, Explicit Locking](https://www.postgresql.org/docs/17/explicit-locking.html).
Se revisó el [changelog de Supabase](https://supabase.com/changelog.md);
no se actualizó ningún SDK, proyecto o servicio.
