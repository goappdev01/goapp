# Entrega local: alarmas y recordatorios

Parche preparado sobre el worktree asignado, cuyo HEAD inicial coincide con la referencia local `origin/main`. No se han realizado commits, publicaciones, cambios de servicios, migraciones ni escrituras en Trello.

## Comportamiento

- Landing, el editor de notas y el detalle del recordatorio muestran exclusivamente `Alarma activa` o `Alarma no activada` como estado de alarma. Se elimina el bloque amarillo y sus instrucciones técnicas.
- La activación exige lectura de la cola nativa con identificador, metadatos y programación vigentes. El estado no se persiste como prueba de activación: se reconstruye al abrir GO. Un resultado discreto confirmado también significa activación, sin prometer sonido o entrega futura.
- Se conserva la cola confirmada en el arranque, evitando la cancelación y recreación anterior. Los cambios de cuenta siguen limpiando los datos privados nativos.
- `RECUÉRDAME` antes solo guardaba el registro. Ahora persiste primero y solicita el flujo nativo para la hora exacta, respetando la campana discreta y evitando un segundo guardado simultáneo.
- Los recordatorios de finalización comprueban también la identidad y la versión del horario de la acción. Una edición no adopta una solicitud antigua aunque coincida la hora del siguiente aviso.
- Los errores transitorios reciben un reintento inmediato por reconciliación. Los siguientes intentos utilizan los eventos y la actualización periódica ya existentes. Se vuelve a leer la cola antes de programar; los identificadores son estables. Las denegaciones no abren bucles de permisos.

## Incidencia técnica para el comentario de esta tarjeta

SOPORTE: `lib/supportRequests.ts` mantiene `GO_SUPPORT_LIVE_ENABLED = false`. `data/supportGateway.ts` crea solicitudes visibles del usuario y no ofrece una ingesta privada de diagnósticos de alarmas. No se ha habilitado ese circuito ni reutilizado como telemetría. Los eventos NO se han enviado a Soporte.

Se conservan localmente en AsyncStorage, clave `go_alarm_incidents_v1`, con máximo de 80 registros: operación o causa técnica, plataforma, contexto live/demo, instantes de diagnóstico, número de intentos y afectados, estado de reintento y `support: local_only`. No se guardan nombres, notas, identificadores de tareas/cuentas, teléfonos, tokens, mensajes de excepciones ni fechas de las tareas. Un intento sin terminar queda reconocible al siguiente arranque. Si el almacenamiento del diario falla, se conserva en memoria y se registra una advertencia interna fija; se intenta persistir de nuevo después.

El coordinador debe trasladar este impedimento real al comentario de la tarjeta. La integración privada de diagnósticos requiere un contrato de Soporte habilitado y verificado; queda pendiente fuera de este parche. No se afirma recepción por Soporte.

## Verificación física pendiente

Las pruebas locales usan puertos nativos controlados; no son una prueba física de iPhone. Raúl debe validar la solicitud nativa de permisos, el estado tras volver a GO, la edición/cancelación y la ausencia de avisos duplicados. La autorización del parche exacto y la publicación pertenecen al coordinador.

## Comprobaciones locales observadas

- Batería ampliada: 301 casos aprobados, cero fallos, en los tres ficheros de Soporte aprobados y las pruebas de scheduler, runtime, adaptador, servicio nativo, tareas, notas, latencia, finalización e integración de Landing.
- Revisión final tras añadir la exclusión del segundo polling para alarmas nativas: `node --test --test-reporter=spec --test-reporter-destination=.alarm-final.log tests/landing-support.test.mjs tests/support-admin-panel.test.mjs tests/support-assistant.test.mjs`: 59 casos aprobados, cero fallos. Incluye 15 nuevos casos de alarmas y registro interno.
- Tras retirar también la explicación técnica del selector `RECORDATORIO`, se repitieron esos 59 casos y `node --test --test-reporter=spec --test-reporter-destination=.alarm-notes.log tests/go-note-functions.test.mjs tests/go-note-save-latency.test.mjs`: 51 casos aprobados, cero fallos.
- `pnpm --filter @workspace/go-app-mobile typecheck`: correcto.
- `git diff --check`: correcto.

Se actualizaron las expectativas de textos eliminados y los dobles de prueba para el nuevo diario. Se corrigieron dos fixtures previos: el asistente de Soporte no resolvía `GoToolRail` y la integración de listados extraía una variable que ya no existe. La prueba usa ahora `filteredListEntries`, la función vigente de listados. No se modificó el comportamiento de esas funciones de Soporte/listados.
