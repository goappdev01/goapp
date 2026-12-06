# Restaurantes 04 · revisión de seguridad SQL · 06/12/2026

## Estado y alcance

PR #113, exclusivamente a `desarrollo`. El propietario rechazó la solicitud de
aplicación por la advertencia SQL; el conector devolvió `declined`. No se repitió
por CLI, SQL directo ni otra vía. La comprobación posterior a ese rechazo confirmó
que el RPC nuevo no existía y `bookings.service_id` seguía siendo NOT NULL.
Posteriormente el propietario autorizó expresamente los dos cambios revisados:
se aplicaron exclusivamente en DEV con el conector y se verificaron. El historial
y las evidencias posteriores figuran al final. MAIN y producción quedan excluidos.

Destino inspeccionado: Supabase DEV `goapp`, PostgreSQL 17.6. Dependencias de
timeline, fases, huecos, calendario, selección, capacidades y membresías presentes.
Una consulta inocua a un ID inexistente desde la API Railway `desarrollo` se
correlacionó en los logs de este proyecto DEV. No se copiaron secretos ni datos
personales. El fingerprint de configuración tras el rechazo coincide con el de
la lectura inmediatamente anterior.

Archivo revisado:
`artifacts/api-server/supabase/migrations/20261206003718_restaurant_table_selection_v1.sql`.
La revisión inicial se llamó `20261205225933_...`; el nombre final coincide con la
versión registrada por el conector en DEV. El contenido SQL revisado es idéntico.

## Inventario completo de sentencias de activación

| Sentencia o bloque | Objetos afectados | Datos, permisos y seguridad |
| --- | --- | --- |
| BEGIN, SET LOCAL y COMMIT | Transacción y sesión actual | Sin datos; espera de lock máxima de 5 s y sentencia máxima de 60 s. Un error revierte el conjunto. |
| DO de dependencias | Consulta de catálogos PostgreSQL | Solo lectura; aborta si falta un contrato. |
| ADD CONSTRAINT `restaurant_service_optional` | Regla CHECK nueva en `public.bookings` | Valida filas existentes sin reescribirlas; impide NULL de servicio salvo la forma canónica de mesa. |
| DO: leer definición del CHECK anterior | `booking_service_snapshot_shape` | Solo definición, sin leer el contenido de reservas. |
| DO: ADD CONSTRAINT `booking_service_snapshot_table_v1` | CHECK ampliado provisional | Se instala y valida mientras sigue vigente el CHECK antiguo. Conserva su expresión de servicios y añade únicamente la forma de mesa sin servicio ficticio. |
| DO: DROP CONSTRAINT `booking_service_snapshot_shape` | **Solo el CHECK antiguo** | Retirada imprescindible, pendiente de autorización específica. No borra tabla, filas, columna, índice ni FK. La regla ampliada ya está validada y activa. Sin CASCADE. |
| DO: RENAME CONSTRAINT | CHECK ampliado → nombre anterior | Conserva el nombre utilizado por el sistema. Todo ocurre bajo el lock de la misma transacción. |
| ALTER COLUMN `service_id` DROP NOT NULL | Solo obligatoriedad de esa columna | Pendiente de autorización específica. No elimina columna ni valor ni FK. Los CHECKs y triggers conservan la exigencia de servicio para los demás sectores. |
| CREATE FUNCTION `require_table_admin` | Función privada nueva | Consulta `auth.uid()` y membresía ADMIN efectiva. No escribe usuarios ni roles. |
| DO: copiar `plan` a `plan_before_restaurant_table_v1` | Nueva copia privada de función | Conserva exactamente el motor anterior; no copia ni escribe reservas. |
| REVOKE de esa copia | ACL de la función **nueva** | Sin ejecución directa por PUBLIC/anon/authenticated; los permisos del contrato original no cambian. |
| CREATE OR REPLACE FUNCTION `plan` | Cuerpo del compilador compartido | Conserva firma, OID, propietario y ACL. Con servicios delega al cuerpo anterior; la rama nueva verifica ADMIN, negocio, capacidad, horario, ocupación y términos. No ejecuta reservas al instalarse. |
| CREATE FUNCTION `guard_table_booking_v1` | Guard adicional para filas sin servicio | No sustituye ni cambia el guard original. Comprueba identidad de mesa y condiciones de modificación. |
| CREATE OR REPLACE TRIGGER `zzz_restaurant_booking` | Definición del trigger anterior | Evita DROP TRIGGER. Mantiene su función original y orden; se aplica a filas con servicio. |
| CREATE TRIGGER `zzz_restaurant_table_booking` | Trigger nuevo | Se aplica solo a filas sin servicio; el guard común sigue vigente. |
| DO: CREATE OR REPLACE de `receipt(uuid)` | Cuerpo del recibo común | Solo cambia JOIN de servicios a LEFT JOIN para leer reservas por mesa. Firma/OID/ACL permanecen; no modifica registros ni historiales. Aborta si no reconoce la definición esperada. |
| CREATE FUNCTION `go_restaurant_tables` | RPC nuevo de consulta | Solo disponibilidad y geometría pública mínima. ADMIN efectivo, locks compartidos, ningún dato de clientes ajenos. El cuerpo no se ejecuta durante la instalación. |
| CREATE FUNCTION `go_create_restaurant_table_booking` | RPC nuevo de escritura autorizada | En uso delegará al motor canónico con clave durable, permisos, locks y revalidación; instalarlo no crea reservas. Sin pagos ni llamadas IA. |
| REVOKE/GRANT finales | ACL exclusivamente de los **cuatro objetos nuevos** | Se retira el acceso predeterminado y se concede a authenticated solo el helper ADMIN y los dos RPC. El guard nuevo queda sin ejecución directa. No se modifica la membresía de nadie ni permisos de tablas/RLS. |
| NOTIFY pgrst | Caché del esquema API | Solicita recarga del esquema; sin datos, credenciales ni infraestructura nueva. |

No contiene DELETE, TRUNCATE, DROP TABLE, DROP COLUMN, DROP INDEX, DROP FUNCTION,
DROP POLICY, CASCADE ni DML de negocios/reservas en la instalación. Las referencias
a INSERT/UPDATE de los triggers describen sus eventos futuros; no ejecutan esas
operaciones durante la migración.

## Por qué queda una sustitución imprescindible

El CHECK anterior exige entre 1 y 32 servicios para un snapshot calculado. Una
reserva de mesa legítima tiene `service_ids=[]`, ningún profesional y duración
definida por la política del restaurante. Mantener el CHECK antiguo impediría
guardarla; asignar un servicio o minutos de producto ficticios incumpliría el
contrato. PostgreSQL 17 no permite cambiar una expresión CHECK mediante ALTER
CONSTRAINT. Se valida antes la regla ampliada y se sustituye únicamente esa regla.

También debe retirarse la obligatoriedad global de `service_id`; se sustituye por
obligatoriedad condicional comprobada. No se solicita retirar FKs, RLS, IDs,
índices, reservas, datos de negocio ni privilegios existentes.

La retirada del trigger sí era evitable y se ha sustituido por CREATE OR REPLACE.
Además se conserva **intacta** la función guard original, eliminando su copia y
reemplazo innecesarios. Referencias primarias de PostgreSQL 17:
[CREATE TRIGGER](https://www.postgresql.org/docs/17/sql-createtrigger.html) y
[ALTER TABLE](https://www.postgresql.org/docs/17/sql-altertable.html), consultadas
el 06/12/2026.

## Recuperación preparada y verificada

Se conserva una copia privada exacta de definiciones, ACL, triggers y constraints
DEV y fingerprints de tablas, fuera de GitHub. No contiene registros de negocio,
tokens ni contraseñas. SHA-256 de la copia:
`D28BFD664DDD79FF53A7476A03DCCB8EAC858A3EF482236D984D3198B99C8288`.
No es un backup completo de datos; la migración no escribe ni borra esos datos.

`scripts/render-restaurant-table-recovery.mjs` prepara dos procedimientos distintos:

- Contención: revocar únicamente los dos RPC nuevos a authenticated. Conserva
  consultas comunes, recibos, reservas e historial; no revierte datos.
- Recuperación estructural completa: solo si no existe ninguna reserva sin
  servicio y coinciden las definiciones esperadas de funciones, triggers y CHECKs.
  Restaura cuerpos y regla exactos previos, NOT NULL y trigger original, y retira
  únicamente los objetos nuevos. Sin CASCADE ni borrado de filas. Si hay cambios
  concurrentes, se aborta transaccionalmente. **Es un procedimiento de revisión,
  no se ejecuta automáticamente ni se autoriza su aplicación central aquí.**

Tras una aplicación autorizada se deben guardar las huellas posteriores mediante
`restaurantTableRecoveryPostimageSql`; solo con esa imagen puede generarse el SQL
completo. Nunca restaurar un backup antiguo encima de nuevas reservas.

## Evidencia reproducible

PostgreSQL nativo 17.12 aislado, con las funciones exactas de DEV 17.6 y conexiones
separadas. Solo se generan identidades y datos sintéticos en un clúster temporal
loopback. No usa DATABASE_URL ni conexión DEV como fallback.

Desde `artifacts/api-server`, configurar `GO_RESTAURANT_POSTGRES_BIN` con el binario
nativo local y, para repetir compatibilidad exacta, `GO_RESTAURANT_SQL_PREIMAGE`
con la copia privada revisada. Ejecutar:

```powershell
node --test tests/restaurant-table-concurrency.postgres.test.mjs tests/restaurant-table-selection.test.mjs tests/restaurant-table-routes.test.mjs tests/restaurant-bookings.test.mjs
```

22 resultados correctos, sin omitidos. Incluyen conservación de una reserva de
peluquería anterior, sus IDs y contenido, OID/ACL/propietarios de contratos, RLS,
PK/FK/índices, recuperación/reaplicación, rechazo de recuperación ante edición
concurrente, carrera real por una mesa, doble reintento al mismo ID, rollback del
primer competidor, cambio de política concurrente, contención sin perder recibos,
permisos y aislamiento, negociación y cancelación comunes, aprobación y cobros
bloqueados. PGlite valida los otros escenarios SQL; no sustituye la carrera nativa.

## Activación autorizada y comprobación central DEV

El 06/12/2026 el propietario autorizó específicamente sustituir el CHECK validando
previamente su reemplazo y retirar NOT NULL sin eliminar columna, valores ni
relaciones. Se comprobó de nuevo que las funciones, trigger y CHECK originales
coincidían exactamente con la copia probada, y que Railway seguía en entorno
`desarrollo`, repositorio `goappdev01/goapp`, rama `desarrollo`, sin cambios staged.

El conector Supabase respondió `success:true`. Historial DEV:
`20261206003718 / restaurant_table_selection_v1`. SHA-256 del archivo aplicado:
`F59D7233F53C992153052507772A3EA6F7E6429EEC1D61736B05CF02D18BA163`.
No se instalaron dependencias/drafts ni otras migraciones.

Comprobaciones posteriores:

- 0 reservas antes/después, mismo fingerprint. No se crearon reservas centrales
  de prueba; las pruebas de conservación con reservas existentes se realizaron
  en el PostgreSQL nativo aislado.
- 3 configuraciones empresariales antes/después, mismo fingerprint
  `e94d44c4521642cd20d2afc196406212` con el mismo método de cálculo.
- RLS, políticas y ACL de `bookings` idénticos; función guard original idéntica.
- Copia privada del compilador exactamente igual al cuerpo previo.
- CHECK ampliado y protección condicional presentes; columna `service_id` y sus
  relaciones conservadas, sin NOT NULL global.
- Ambos RPC presentes; anon sin EXECUTE; authenticated con EXECUTE; copia del
  compilador sin ejecución directa. La comprobación ADMIN continúa en cada RPC.
- Invocaciones reales sin identidad a ambos RPC rechazadas antes de consultar o
  escribir negocios; contador de reservas sigue en 0.
- Advisor de seguridad: advertencia esperada de SECURITY DEFINER ejecutable por
  authenticated para `go_restaurant_tables`. Se revisó: es una consulta privilegiada
  deliberada de ocupación/configuración que RLS no debe ocultar al cálculo. Exige
  ADMIN efectivo al inicio, usa search_path vacío y devuelve solo geometría y
  disponibilidad permitidas; anon está revocado. No se convierte en acceso general
  ni se cambian RLS para silenciar el aviso. Los avisos de otros objetos quedan
  fuera de esta intervención. Referencia del
  [advisor](https://supabase.com/docs/guides/database/database-linter?lint=0028_authenticated_security_definer_function_executable).

Se guardaron imagen posterior y SQL de recuperación con guards de concurrencia
en almacenamiento privado ignorado. SHA-256 del SQL de recuperación preparado:
`71B78A825C948BF49FB1ABF990A91DE5A4AFE49A6077C75E986B94D2B33776F5`.
No se ejecutó esa recuperación ni se publicaron secretos/datos privados.

Integración y despliegue DEV se verifican a través de PR #113. Pruebas autenticadas
con establecimiento autorizado y validación física en iPhone siguen pendientes.
