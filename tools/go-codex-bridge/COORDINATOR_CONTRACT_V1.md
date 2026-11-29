# go-factory-missions/1

Contrato **interno** de `factory_missions.py`, alojado en el coordinador original.
No es un endpoint público nuevo ni permiso para que un worker abra SQLite por red.
El adaptador autenticado debe preservar estas precondiciones. Los perfiles y
adaptadores productivos de F02 no están provisionados en la misión 01.

## Identidad y autorización

Perfil confiable por `factory_id`: F01→PC1; F02→PC2. Se exige `enabled`,
`account_sha256` firmado (64 hex), `board_id`, `list_id`, `trello_owner_id`,
`allowed_cards` (ID→versión autorizada), `max_attempts` (1–3), `max_seconds`
(5–7200). La etiqueta TESO SYSTEM no concede permiso. Rutas, puertos y
ejecutables proceden de configuración local, nunca del comentario.

El coordinador debe obtener tarjeta/comentario directamente de Trello con su
API oficial y credencial propia; no aceptar esos campos como hechos probados
porque los envíe un modelo. Descripción vacía, tarjeta abierta, ubicación exacta,
un comentario del propietario y versión exacta. La huella SHA-256 es JSON
canónico UTF-8 con `card, board, list, comment, author, text, date`.

La identidad del worker autenticado y la cuota disponible deben proceder de
la comprobación Codex emparejada. El transporte existente de PC2 verifica
Tailscale, propietario, HMAC, timestamp y nonce; no copiar credenciales PC1.

## Lease y estados

`MissionLease = {key: hex64, factory_id: F01|F02, run_id: uuid4hex, fence: int}`.
`key = SHA256(cardId + ':' + version)`; identidad firmada, reloj, intentos y
plazo quedan persistidos en el registro del coordinador. Cambiar la vinculación
de cuenta invalida el trabajo activo sin borrar su checkpoint.

Estados: pendiente (`pending`), asignada (`assigned`), ejecución (`execution`),
pruebas (`tests`), publicación (`publication`), comprobar (`check`), completada
(`completed`) y bloqueada (`blocked`). El último estado exige aceptación humana;
un cambio de columna en Trello nunca ejecuta código ni constituye QA física.

Todas las mutaciones usan transacción SQLite `BEGIN IMMEDIATE`. Nunca compartir
el archivo SQLite directamente entre equipos. El coordinador controla su reloj;
un salto hacia atrás o vencimiento impide emitir permisos. El TTL es 5–120 s,
independiente del plazo máximo total. Se renueva por heartbeat; la ausencia de
PID o expiración no permite apropiarse automáticamente de una ejecución.

## Operaciones

| Operación | Precondiciones y efecto |
|---|---|
| `claim(factory, account, quota, card, comments)` | Perfiles/cola/versión aprobados, cuotas, pausas, clave libre y límite de intentos. Admisión atómica; devuelve lease. |
| `heartbeat(lease)` | Misma ejecución/fence/cuenta, lease y plazo vigentes; renueva sin volver a ejecutar. |
| `resources(lease, names)` | Adquisición conjunta, sin robar recursos expirados. MAIN, migraciones y despliegue tienen nombres separados. |
| `transition(lease, phase, ...)` | Solo siguiente fase; publicar exige pruebas, revisión y recursos; comprobar exige ausencia de efectos inciertos. |
| `effect(lease, name, fingerprint)` | Persiste incertidumbre antes del efecto; rechaza cambiar payload y repetir un resultado ambiguo; un efecto verificado devuelve false. |
| `reconcile_effect(lease, name, authoritative_read)` | El coordinador, no el modelo, acredita `verified` o `absent`; unknown conserva bloqueo. |
| `pause(factory_id?, paused, authorize?)` | Pausa global/individual; reactivar exige autorización nueva del propietario. No cambia la cuenta. |
| `recover(lease, verify_stopped, authorize)` | Identidad exacta, parada acreditada y cero efectos inciertos. Devuelve pendiente sin activar producción. |
| `recover_on_startup()` | Pausa global y conserva ejecuciones por revisar. No limpia trabajos ni locks. |
| `status()` | Vista sanitizada de protocolo, pausa y referencias de misiones. |

Recursos compartidos: `git:goapp:main`, `supabase:goapp:migrations`,
`railway:goapp:production`. El adaptador solo debe desplegar/migrar cuando
aplique y esté autorizado. Sus CAS, permisos y verificaciones no se sustituyen
por tener un lock local. Los efectos de terceros siguen requiriendo conciliación.

## Ciclo y recuperación

`MissionRunner` requiere adaptadores confiables `prepare, execute, tests, review,
plan, perform, verify, cancel, checkpoint`. Sin ellos falla antes de reclamar.
`execute` conserva el sandbox y aprobaciones oficiales; `cancel` usa la prueba
del Job Object del worker; `checkpoint` guarda evidencia sanitizada en el journal
existente. Un resultado "completed" del modelo no reemplaza pruebas independientes.

La publicación se reserva por efecto: integrar, desplegar si aplica, verificar
entorno, comentar, mover. Ante red caída, rechazo, cuota o conflicto: detener el
árbol propio, conservar journal/parche y no repetir efectos. Reconciliar y
reanudar solo tras autorización y pruebas. No usar movimientos Trello como mutex.
Los errores retornan códigos acotados, sin respuesta cruda del proveedor ni secretos.

La simulación F01/F02 utiliza un único SQLite temporal. No acredita una instalación
real de PC1, acceso Trello, un Codex turn real o un despliegue productivo. Véase
[MISSION_01_F02.md](MISSION_01_F02.md) para bloqueos y comandos.

La reserva anterior y este protocolo se excluyen mutuamente bajo la misma transacción: `MISSION_ACTIVE` / `MISSION_LEGACY_ACTIVE_OR_RECOVERY`. Una caducidad o un reinicio no libera esta exclusión; primero se concilia la ejecución. Los perfiles F01/F02 del protocolo nuevo sí admiten misiones independientes, con los recursos compartidos serializados.
