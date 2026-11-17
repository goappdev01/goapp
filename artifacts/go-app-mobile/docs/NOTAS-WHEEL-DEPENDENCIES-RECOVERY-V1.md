# Recuperación local de Notas — WHEEL_DEPENDENCIES V1

## Estado conciliado

La carpeta asignada comenzó sin cambios locales, en
`0c40745991a6a1696148c83fea78530dc0b3736d`. No se ha localizado un checkpoint,
parche parcial o especificación de `WHEEL_DEPENDENCIES` dentro del alcance
autorizado. La referencia local del primer intento,
`codex/factory-a4-6af98c2d120d-1-86b96a`, apunta a `b49adf49`; su comparación
con el ancestro común no aporta un parche de la tarea en las rutas aprobadas.
No se han abierto otros worktrees ni el estado privado del puente.

Las dependencias locales permiten ejecutar las pruebas existentes: Node
22.14.0, pnpm 10.17.1, React y React DOM 19.3.0, TypeScript 6.0.3 y
expo-notifications 58.1.6. No se han instalado paquetes ni modificado los
manifiestos o el lockfile.

El editor actual ofrece `RECORDATORIO` mediante `GoNoteReminderPicker`, que
presenta `AVISARME ANTES` y conserva un intervalo respecto de la fecha/hora de
la nota. No se ha localizado el control `AVÍSAME EN` en las rutas autorizadas.
El modelo conserva `GoEntry.createdAt` y `note.revision`, pero no contiene una
fecha de última edición de la nota. Sin el checkpoint o la especificación
anterior no se puede determinar qué implementación se debe recuperar. No se
ha sustituido el alcance aprobado por una interpretación nueva, ni se han
añadido fechas a notas antiguas.

## Pruebas locales observadas

Ejecutadas desde `artifacts/go-app-mobile/`:

- `node --test --test-reporter=spec tests/go-note-tool-lifecycle.test.mjs tests/unified-notes.test.mjs`: 61 pruebas aprobadas, 0 fallos.
- `node --test --test-reporter=spec tests/native-reminder-scheduler.test.mjs tests/native-reminder-runtime.test.mjs tests/go-note-save-latency.test.mjs`: 55 pruebas aprobadas, 0 fallos.
- `pnpm run typecheck`: terminó con código 0, sin errores de TypeScript.

Estas pruebas cubren la implementación existente: conservación de ID y
contenido al editar, persistencia y reintento tras fallos, conflictos, cambio
de cuenta, reconciliación de la cola nativa sin duplicados, cancelación y
fechas/horas inválidas. No acreditan la recuperación del intento ausente ni
una comprobación física en iPhone.

## Pregunta necesaria para continuar

¿En qué ruta dentro de esta carpeta se puede consultar el checkpoint o parche
del intento bloqueado `WHEEL_DEPENDENCIES`, junto con la especificación aprobada
de `RECORDATORIO`, `AVÍSAME EN` y los metadatos de creación/edición de Notas? Si
no se conservó, hace falta esa especificación para reconstruir el parche.

El coordinador puede llevar esta pregunta a `COMPROBAR V1`. Este agente no ha
escrito en Trello, publicado, migrado ni realizado commits. No se entrega un
parche funcional recuperado; únicamente este diagnóstico local. La revisión
física en iPhone debe definirse cuando exista el parche correspondiente.
