# Ensayo local de fases y huecos — 15/11/2026

Base: origin/main 3f65d58c86bb90e00949f153b8c21fc0b280af0e, sin avances remotos posteriores al cerrar el ensayo. No se publicó ni se escribió en producción.

## Artefactos

- Migración atómica generada con `artifacts/api-server/scripts/render-booking-phase-upgrade.mjs`: `artifacts/api-server/supabase/drafts/booking_phase_gap_goapp_local_review.sql`.
- Copia privada idéntica: `C:\Users\Usuario\GO-Backups-Privado\Supabase-goapp-2026-11-14\booking_phase_gap_goapp_local_review.sql`.
- SHA-256: `273799E4126F19FBEEE141ECA344F442F3846A0DDA77F4DAC8D2AC665C0FA0F5`.
- Reversión probada SOLO para la base local `goapp_phase_rollback_test_20261115`: `C:\Users\Usuario\GO-Backups-Privado\Supabase-goapp-2026-11-14\booking_phase_gap_local_rollback_proof.sql`; SHA-256 `33D3E8CC4D9FB126BC88BB6E907DA3DBC2E9AE127AE19F8D059BAEA5CA1FBA0A`.

Las dos RPC públicas de versión devuelven `1` bajo `authenticated`; `anon` no puede ejecutarlas. La API exige exactamente `1` para ambas antes de escrituras de reservas. La migración crea helpers privados y públicos, sustituye cuatro funciones canónicas (`plan`, `availability`, `shift`, `lock_configuration`) y no altera tablas. Usa una transacción única. Las funciones de reserva existentes permanecen con sus definiciones originales.

## Ensayo aislado

Contenedor PostgreSQL local sin red ni puertos publicados. Base de ensayo restaurada solo con estructura y cuatro usuarios sintéticos `example.invalid`, una empresa sintética y servicios/profesional/horarios sintéticos. La base restaurada con datos del respaldo se utilizó exclusivamente para consultar definiciones originales, nunca para las pruebas funcionales.

- Aplicación de migración: COMMIT, salida 0.
- Fases: servicio de 60 minutos con 15 trabajo + 30 espera liberada + 15 trabajo; snapshot confirma 30 minutos de trabajo y 30 de espera liberada. Duración de fases inválida rechazada con `PT422`.
- Huecos: un segundo servicio de 20 minutos pudo reservarse en la espera 10:15–10:35; `releasedWaitUsed=true`. Se conservó la capacidad restante 10:35–10:45. Hueco ordinario de 10 minutos rechazado para servicio mínimo de 20; huecos de 20 y 40 aceptados.
- Disponibilidad: 10:15 apareció como hueco ofertable. Una reserva incompatible en el mismo tramo fue rechazada con `23P01`.
- Seguridad: lectura de capacidad desde una cuenta ajena rechazada con `42501`; RPC de versión accesibles para authenticated, denegadas para anon.
- Idempotencia: repetir la misma clave devolvió el mismo UUID, sin reserva duplicada.
- Regresión: reserva simple continua y `go_create_service_booking` funcionaron; nueve RPC públicas de reservas existentes mantienen definiciones idénticas entre copia base y ensayo.
- Primer ensayo de fixture: fallo por propietario local `supabase_admin` distinto de `postgres`; se recreó la base de prueba con propietario `postgres` y todas las pruebas funcionales pasaron. No se detectó fallo funcional restante.
- Ensayo de reversión en segunda base local: aplicación salida 0 y reversión salida 0. Las cuatro funciones canónicas recuperaron sus MD5 originales y ambas RPC de versión quedaron ausentes. No se usó `CASCADE`.

## Riesgos y condición previa a producción

No aplicar la reversión local directamente a producción: su guardia exige el nombre de la base de prueba. Preparar allí un script específico con guardias de proyecto, funciones y huellas, copia de las cuatro definiciones originales, `DROP FUNCTION ... RESTRICT` de las funciones nuevas, y una ventana sin escrituras. Si ya se generaron reservas con snapshots de fases, evaluar su compatibilidad antes de retroceder código; la reversión de funciones por sí sola no revierte datos escritos después.

Antes de solicitar autorización productiva: confirmar el proyecto efectivo al que apunta Railway, comparar esquema, firmas, propietarios y huellas de las cuatro funciones contra este ensayo; comprobar que no surgieron cambios desde el respaldo; verificar la copia restaurable vigente; ensayar la migración final y su reversión con los roles/ACL reales; revisar los permisos de ejecución de cada RPC y programar ventana de despliegue con rollback. Solicitar autorización explícita para la migración concreta. La prueba entre cuentas/dispositivos reales y el despliegue de API siguen pendientes.
