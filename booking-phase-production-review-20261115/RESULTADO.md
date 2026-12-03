# GO reservas: paquete para autorización productiva (15/11/2026)

**Estado:** preparado y ensayado localmente. No se ha aplicado en Supabase, desplegado Railway ni publicado en GitHub.

## Compatibilidad verificada en lectura

- `origin/main`: `3f65d58c86bb90e00949f153b8c21fc0b280af0e`, sin commits posteriores al efectuar la consulta.
- Proyecto Supabase `xiyxziyjpgnqfecbhmqn`, base `postgres`, PostgreSQL 17.6, ejecutor SQL `postgres`.
- Las cuatro funciones existentes `go_booking_timeline_private.plan`, `availability`, `shift` y `lock_configuration` conservan respectivamente los MD5 `3b92ab7cdae2a8873e687119ebbec454`, `c5cfb2be9b6b4ff86ac87e44d02599d9`, `df36f60a9e3747aaaf057cf2659c714d` y `9c0c3f90af4cadd9ee05d5c12a12459e`. Propietarios, SECURITY DEFINER/INVOKER, ACL y search_path coinciden con la copia local ensayada.
- Estructura de columnas de `availability`, `bookings`, `businesses`, `services` y `staff`: misma huella que la copia restaurada. Los cuatro disparadores `a_go_timeline_config` tienen las mismas definiciones y propietario `postgres`.
- Las 19 funciones nuevas del paquete no existen en producción. Tampoco existen las dos RPC de versión. No hay snapshots con `phasePolicyVersion=1` en la consulta agregada actual.
- La lista de migraciones alojadas acaba en `go_booking_receipt_contacts_v1`; no consta allí la ampliación de fases/huecos.

## SQL preparado

- `booking_phase_gap_goapp_production_review.sql`: migración atómica y mínima como conjunto coherente. Crea 19 funciones, entre ellas `public.go_booking_gap_policy_version()` y `public.go_booking_phase_policy_version()`, y sustituye cuatro funciones canónicas. No altera tablas ni filas. Guardia transaccional: base/rol, esquema, cuatro definiciones y ACL, cinco tablas, cuatro disparadores y ausencia de colisiones. SHA-256: `2AF34F0A4C0BEEAD4824E87B5CEC9FAFFF1A988D82E49CB79503163E5D4CF0D9`.
- `booking_phase_gap_goapp_production_rollback_review.sql`: restaura las cuatro definiciones anteriores con `CREATE OR REPLACE`, elimina solo las 19 funciones nuevas con `DROP FUNCTION ... RESTRICT` y recarga el esquema de PostgREST. Guardia: estado migrado exacto de 23 funciones y ausencia de reservas escritas con `phasePolicyVersion=1`. SHA-256: `8E31E5C416780B110FD2C49F64992CAD82D318D8CF93A5F4854C5E383E55DF59`.
- Los dos archivos son propuestas para ejecutar **solo** contra el proyecto identificado mediante herramienta dirigida a `xiyxziyjpgnqfecbhmqn` y tras autorización nueva. PostgreSQL no expone de forma fiable la referencia de Supabase dentro del SQL; las guardias verifican su esquema, no reemplazan la selección explícita del proyecto.

## Prueba adicional en PostgreSQL local aislado

Se clonó una base local vacía del ensayo revertido y se alinearon sus propietarios/ACL con producción. Se usó una variante de prueba que solo sustituyó en las guardias el nombre de base `postgres` por el de la base local.

- Aplicación de la migración: salida 0; ambas RPC devolvieron 1.
- Reversión: salida 0; cuatro MD5 y ACL originales restaurados; ambas RPC nuevas ausentes.
- Segunda aplicación y segunda reversión: salida 3, rechazadas por las guardias antes de alterar el esquema.
- Reversión ante cuatro reservas sintéticas con `phasePolicyVersion=1`: salida 3, rechazada con `BOOKING_PHASE_POST_MIGRATION_BOOKINGS_REQUIRE_REVIEW`; las reservas sintéticas permanecieron intactas.
- El ensayo funcional previo ya cubrió fases, huecos, disponibilidad, conflicto, aislamiento, idempotencia y la ruta de reserva sencilla. No se repitió.

## Railway y decisión

`goapp-api` producción conserva el despliegue `3a50e925811069e23f3af07b2e4c6aa14fa071cf` (último despliegue satisfactorio; servicio en reposo al inspeccionarlo). MAIN está tres commits por delante. Las rutas `bookingTimeline.ts` y el guardia `bookingGapPolicy.ts` son idénticos en ambos commits; esos tres commits agregan principalmente el alta empresarial y cambios móviles. La API desplegada exige exactamente la versión `1` de ambas RPC, por lo que el SQL preparado coincide con su contrato. No se hizo una prueba extremo a extremo alojada porque las RPC aún no existen.

**Listo para solicitar autorización expresa de la migración concreta**, sujeto justo antes de aplicarla a: confirmar de nuevo la referencia de proyecto y la conexión efectiva de Railway; ejecutar la guardia contra el esquema actual sin omitirla; mantener disponible la copia restaurable ya verificada; acordar una ventana sin escrituras para una reversión inmediata. Si después de migrar se crea cualquier reserva con `phasePolicyVersion=1`, la reversión automática se bloquea y exige revisar compatibilidad de esos datos antes de cambiar funciones. El desplegado de Railway no se actualizó y las pruebas reales entre cuentas siguen pendientes.
