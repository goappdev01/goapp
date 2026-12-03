# Entrega local: recuperación de alarmas

## Alcance y checkpoint

Se recuperó el parche del checkpoint local `9519daf0a1b884b33668664cecc06476db28cdfd`, identificado con esta misma tarjeta, sobre el estado inicial `0c40745991a6a1696148c83fea78530dc0b3736d`. La carpeta estaba limpia al comenzar. Se aplicó únicamente el cambio de ese checkpoint, conservando los cambios posteriores de notas, compras, reservas y detalles. La inserción del estado en el detalle de Landing se adaptó al control actual `renderEntryMicroActions(landingDetailsEntry,false,"detail")`.

La fase de programación y comprobación local está completa. El informe anterior del checkpoint se utilizó como antecedente, sin atribuirle una verificación actual.

## Error real del job: conciliación pendiente

No hay en esta carpeta registros de ejecución ni un identificador de job que permitan recuperar el error original asociado a `FACTORY_JOB_FAILED`. Se localizaron el checkpoint y su informe de entrega anterior; ese informe no contiene el error del job. No se atribuye la causa del fallo a permisos, backend, publicación ni a las pruebas por suposición. No se relanzó el job ni se modificó su coordinador. El coordinador necesita el registro saneado original para conciliarlo antes de un reintento.

En esta comprobación local se observó, por separado, una expectativa antigua: `unified-notes.test.mjs` exigía el texto técnico `sin programar` que el parche elimina. La primera batería dio 334/335 casos correctos. Se actualizó la prueba para exigir `Alarma no activada`, conservar la anticipación, mantener deshabilitadas las notificaciones de esa nota fuera del calendario y comprobar la ausencia de solicitudes nativas. Este resultado local no demuestra la causa del job anterior.

## Comportamiento del parche

- El estado muestra `Alarma activa` o `Alarma no activada`; se retira la explicación técnica amarilla de alarmas. Los errores de guardado de otras funciones conservan sus controles de error y reintento.
- La activación requiere lectura de la cola nativa y coincidencia de identificador, firma, tarea, anticipación y versión del horario de finalización. Los recibos permanecen en memoria y se reconstruyen al volver a abrir GO.
- Una regresión adicional reprodujo que cambiar el título o quitar el sonido permitía reutilizar la confirmación anterior antes de reconciliar. Se corrigió comparando también la firma confirmada con el título, zona horaria y opción discreta actuales. La prueba pasa y conserva una sola solicitud.
- El arranque conserva las solicitudes confirmadas; el cambio de cuenta sigue limpiando los datos privados nativos. Los errores transitorios tienen un reintento acotado que vuelve a leer la cola; la denegación no genera solicitudes repetidas de permiso.
- `RECUÉRDAME` espera al guardado y solicita la programación nativa para la hora elegida. El bloqueo de guardado evita duplicados por pulsaciones simultáneas. El polling anterior deja las alarmas nativas al sistema operativo.

## Trazabilidad interna y límite de Soporte

Se mantiene un diario local acotado en AsyncStorage (`go_alarm_incidents_v1`, máximo 80 registros), con operación técnica, plataforma, contexto live/demo, instantes de diagnóstico, intentos, afectados y estado de recuperación. Los intentos interrumpidos se reconocen al siguiente arranque. No registra nombres, contenido de notas, identificadores de personas o tareas, teléfonos, tokens, mensajes privados de excepciones ni fechas de tareas. Las firmas de confirmación permanecen solo en memoria y no se añaden al diario.

`GO_SUPPORT_LIVE_ENABLED` sigue siendo `false`; no existe en el cliente un contrato privado de ingesta de estos diagnósticos. El diario declara `support: local_only`. No se ha enviado nada a Soporte ni se ha modificado backend, manifiestos de permisos o servicios externos. Una futura ingesta de Soporte requiere una decisión y autorización separadas.

## Pruebas ejecutadas ahora

Desde `artifacts/go-app-mobile`:

```text
node --test --test-reporter=spec --test-reporter-destination=.alarm-recovery-tests.log tests/landing-support.test.mjs tests/support-admin-panel.test.mjs tests/support-assistant.test.mjs tests/native-reminder-scheduler.test.mjs tests/native-reminder-runtime.test.mjs tests/native-notification-adapter.test.mjs tests/native-reminder-service.test.mjs tests/task-reminders.test.mjs tests/go-note-functions.test.mjs tests/go-note-save-latency.test.mjs tests/unified-notes.test.mjs tests/action-completion.test.mjs tests/action-completion-integration.test.mjs tests/action-completion-fluency.test.mjs tests/go-entry-details.test.mjs tests/landing-proposal-actions.test.mjs
```

Resultado final: 385 casos correctos, cero fallos, cero omitidos; código de salida 0. Se incluyen notas, compras, permisos simulados, cola y lectura nativas controladas, cancelación, cambio de cuenta, finalización, detalles y propuestas de Landing.

Desde la raíz:

```text
pnpm.cmd --filter @workspace/go-app-mobile typecheck
```

Resultado final: correcto, código de salida 0.

Registros conservados: `.alarm-recovery-initial.log` (primera batería), `.alarm-metadata-tests.log` (regresiones concretas tras la corrección) y `.alarm-recovery-tests.log` (batería final). `git diff --check` también se ejecutó al cerrar la entrega.

## Fases posteriores

No se ha comprobado físicamente un iPhone ni se garantiza entrega o sonido del sistema operativo. La aprobación del parche exacto, GitHub, commit/push, Metro/8088 y Trello corresponden al coordinador. No se ha realizado ninguna de esas operaciones ni migraciones.
