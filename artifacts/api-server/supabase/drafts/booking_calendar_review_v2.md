# Revisión local del circuito de reservas

Este parche no ejecuta SQL ni consulta producción. La referencia local de
`origin/main` era `1e75cd62`; no se ha consultado el remoto para actualizarla.
No hay evidencia aquí del esquema aplicado, el proyecto activo en Railway ni
de un respaldo productivo recuperable. No activar toda la cadena de borradores.

## Cambios preparados

- `booking_calendar_timezone_v1.sql` ya no sustituye
  `go_booking_calendar_business(text)`: antes borraba los vínculos devueltos
  por `booking_calendar_source_guard_v1.sql` cuando se aplicaba después.
- `booking_calendar_source_guard_v1.sql` conserva la propiedad verificada y
  admite la identidad UUID del catálogo cuando no existe un ID de origen local.
- `booking_calendar_contract_v2.sql` repara únicamente la función de lectura
  sobre tablas de vínculos **ya existentes**. Es repetible y transaccional;
  no activa reservas privadas, no vincula negocios, no aprueba empresas y no
  sustituye el motor. No ejecutarlo si el preflight no coincide.
- `booking_calendar_timezone_guard_v2.sql` conserva el mismo bloqueo y la
  prohibición de cambiar zona con reservas/excepciones ante escrituras directas
  autenticadas. Sin compromisos, sincroniza horarios y settings en la misma
  transacción. Su `_down.sql` quita solo los objetos nuevos, sin borrar datos;
  si esos nombres ya existen, capturar y restaurar sus definiciones previas.
- El endpoint local preparado `GET /api/supabase/booking-backend` devuelve solo
  `projectRef`, `transport` y `contractVersion`. El identificador público procede
  exclusivamente del hostname estándar de `SUPABASE_URL`; nunca se leen claves.
  Compararlo con la referencia pública del proyecto autorizado cuando el
  coordinador revise Railway. Un identificador coincidente no prueba las RPC.

## Dependencias y seguridad

El montaje local usa las migraciones versionadas, multi_service_v2, negotiation,
verification, timeline, phase_wait, gap_policy, exceptions, business_links,
source_guard y timezone, por ese orden. Exceptions necesita el motor de rangos;
timezone necesita exceptions. Source_guard necesita ambas tablas privadas de
business_links y las versiones exactas de plan/availability que comprueba.
No es una lista de SQL autorizado para producción.

Las RPC exigen `auth.uid()`, propietario y empresa verificada; usan
`SECURITY DEFINER SET search_path=''`. Las tablas de trazabilidad tienen RLS y
no conceden acceso directo a anon/authenticated. Los vínculos solo pueden
registrarse por el procedimiento administrativo revisado con evidencia de
propiedad; un nombre parecido no es prueba. La API sigue usando clave pública
y JWT del llamante, nunca service_role. La lectura de compatibilidad del 501
no concede `bookingAuthority` ni crea vínculos. Una columna o RPC ausente se
declara incompatible; una cuenta sin propiedad conserva el 403/404.

## Operaciones pendientes para el coordinador y el propietario

1. Con acceso administrativo ya autorizado, ejecutar exclusivamente el
   `booking_live_preflight.sql` de lectura en el proyecto correcto. Comparar
   historial de `supabase_migrations.schema_migrations`, columnas, firmas,
   huellas, grants, triggers y RLS con la copia restaurada. No se consultó ese
   historial en esta fase local.
2. Obtener un respaldo completo con roles/esquema/datos y restaurarlo en un
   PostgreSQL aislado compatible. Registrar fecha, identidad pública, versión,
   checksum, resultado y recuentos; proteger los datos del respaldo. El respaldo
   local probado por los tests no acredita un respaldo productivo.
3. Guardar en un archivo privado la definición previa exacta y su ACL:
   `select pg_get_functiondef('public.go_booking_calendar_business(text)'::regprocedure);`
   `select proacl from pg_proc where oid='public.go_booking_calendar_business(text)'::regprocedure;`
   Preparar la reversión como una transacción que restaure esa definición y
   esos permisos y termine con `notify pgrst,'reload schema'`. Probar ida y
   vuelta en la copia restaurada. No usar una definición supuesta del repositorio
   para revertir un esquema desplegado desconocido.
4. Si solo falta el contrato de lectura y el esquema coincide, revisar el SQL
   mínimo `booking_calendar_contract_v2.sql`. Si faltan tablas, columnas o el
   motor, adaptar una migración específica contra el preflight. No ejecutar
   los borradores de creación sobre tablas ya operativas.
5. Solicitar la autorización expresa del SQL exacto y del plan de reversión.
   Sin copia recuperable o autorización no modificar producción.
6. Tras las fases del coordinador, comprobar con dos cuentas legítimas la
   misma reserva, sus modificaciones y cancelación después de cerrar sesión
   y desde otro dispositivo. Las pruebas locales sustituyen solo la frontera
   HTTP/PostgREST y no acreditan un recorrido real en Railway/Supabase/iPhone.

Publicación en MAIN y verificación de Metro 8088 pertenecen al coordinador.
8089 y Trello no se han tocado.

## Evidencia local

Desde `artifacts/go-app-mobile`:

`node --test --test-reporter=spec tests/booking-assistant.test.mjs tests/booking-cards-qr.test.mjs tests/booking-gap-config.test.mjs`

Resultado final: 48 pruebas correctas, 0 fallos, 0 omitidas. Se ejecutan
Express, el adaptador móvil y PostgreSQL PGlite con los SQL reales: aislamiento,
verificación, idempotencia, conflictos, cierres, persistencia, negociación y
cancelación. Se restaura una copia de la base local y se prueba la reversión
de funciones y trigger. Se conserva DEMO sin red y los UUID al renombrar.
La autenticación y la frontera Supabase/PostgREST son adaptadores de prueba;
no acredita producción ni concurrencia entre conexiones independientes.
Express avisa de Promises de otro contexto VM en el arnés, sin fallos de pruebas.

Desde la raíz finalizaron con código 0:

- `pnpm exec tsc -b lib/api-zod`
- `pnpm --filter @workspace/api-server typecheck`
- `pnpm --filter @workspace/go-app-mobile typecheck`
- `git diff --check`

Se corrigió la invocación antigua del test para pasar la empresa seleccionada.
La primera comprobación de API necesitó generar las declaraciones locales
de api-zod; no se alteraron dependencias.
