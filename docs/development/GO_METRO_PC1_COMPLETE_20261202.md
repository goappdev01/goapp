# PC1: MAIN, GO Espacios y arranque de Metro

Continuación autorizada del 02/12/2026. Se reutilizan `tools/metro-sync/sync.cjs`, `build-info.cjs` y la tarea por usuario de PC2. No se crea otro motor de sincronización ni se publica en MAIN.

## Resolución de los dos bloqueos

- 8088: checkout MAIN limpio, avance exclusivamente fast-forward de `32b53a1e` a `9124a4d4d5590aca55bec65f0ce2870a053b0f19`. La dependencia que faltaba era `expo-video ~58.0.14`; el lockfile oficial ya contenía su versión exacta 58.0.14. `pnpm 10.17.1 install --frozen-lockfile --ignore-scripts` reutilizó un paquete y no alteró el lockfile, la política de scripts ni versiones generales. Resolución efectiva desde el checkout confirmada en 58.0.14.
- 8089: integración revisada de MAIN en `codex/go-spaces-guided-capture-20261201`, mediante merge `ca96a190`, sin conflictos. El commit anterior `8665beba` se conserva en la historia, remoto y respaldo. La comparación de `components/espacios`, captura nativa y configuración del modelo privado frente a esa versión no cambió su contenido. Se mantienen los desarrollos adicionales de la rama; no se ha convertido 8089 en otro checkout MAIN.

La tarea del watcher se detuvo durante la intervención para impedir concurrencia local. Se conservaron XML anterior, configuración, procedencia de la instalación y un nuevo bundle Git completo en `%LOCALAPPDATA%/GO-Sync-Recovery/20261202-084308-PC1-final-sync`. El respaldo previo de 128 worktrees/33 con cambios pendientes permanece intacto. Los otros worktrees no se actualizan por esta misión.

## Arranque mediante el mismo motor oficial

El helper oficial `start()` solicitaba `--use-system-ca` incondicionalmente. Node existente en PC1 es 22.14.0 y no admite ese argumento. Se adapta el mismo helper para comprobar `process.allowedNodeEnvironmentFlags`, conservando TLS y certificados. No se instala ni sustituye Node. El puerto se comunica explícitamente mediante `RCT_METRO_PORT`, necesario para activar sólo en 8089 el middleware de modelos privados.

La configuración local puede activar `startMissingMetros: true`. Sólo al comenzar `--watch`, el motor reutiliza `start()` para cada puerto configurado: si ya está ocupado no inicia otra copia ni detiene al proceso existente. No arranca fábricas, reconstrucciones, backend, tareas comerciales ni IA. El watcher continúa aplicando sus comprobaciones de repositorio, rama, datos pendientes, dependencias, fast-forward y prueba del código servido. No hace merges automáticos de ramas divergentes.

La primera prueba real de arranque detectó otra causa de servido antiguo: el helper oficial forzaba `CI=1` y Metro avisó explícitamente que su seguimiento de archivos y recargas estaban desactivados. Se elimina `CI` únicamente del entorno de sus procesos Metro; no se cambia el entorno global ni las pruebas CI. La regresión de arranque comprueba que el hijo no recibe esa variable. Ejecutar un servidor en segundo plano no requiere desactivar su vigilancia de archivos.

Estos cambios son una extensión optativa del motor común de PC2, conservada en la rama de Espacios para revisión de su responsable; no una publicación independiente en MAIN. La instalación local utiliza una copia identificada del código de esa rama, fuera de los worktrees, para que actualizar código móvil no cambie silenciosamente el proceso residente.

## Verificación

- TypeScript móvil de 8088 y 8089: correcto.
- 20 pruebas de captura acumulativa, evidencia de verde, orientación, voz, incidencias, calendario, persistencia, permisos del modelo, cámara y normales: correctas.
- Pruebas originales del sincronizador: correctas. Se añaden arranque real de un proceso con Node existente sin argumento incompatible, puerto/API explícitos y actualización desde una publicación en un upstream Git local aislado.
- La prueba de publicación utiliza Git real para fetch/fast-forward, archivos y checkpoints. Sólo el transporte al upstream local y las respuestas HTTP de comparación son fixtures; no crea un commit de prueba en MAIN oficial. Rechaza actualizaciones con cambios pendientes y conserva una rama de desarrollo divergente.
- La primera versión de esa prueba falló por la URL reescrita del fixture y después por comparar arrays de distintos contextos VM; se corrigieron exclusivamente esos límites del fixture. No se relajaron los controles del repositorio ni se modificó producción para pasarla.

La prueba operativa utiliza la misma tarea programada y acción de Windows que el disparador de inicio de sesión: se detienen exclusivamente los dos procesos Metro identificados de PC1 y la tarea arranca ambos desde sus checkouts, sin intervención del iPhone. Se conserva evidencia de PIDs, logs, manifiestos, bundles iOS, source maps, comparación de fuentes con Git y coincidencia de sello JS/servidor. No se cierra la sesión de Windows ni se reinicia el ordenador durante el trabajo de otros agentes: la confirmación después de un inicio de sesión real queda diferenciada de esta ejecución de la misma acción.

La prueba final y los SHA completos servidos están en `%LOCALAPPDATA%/GO-Metro-Sync/PC1-FINAL-PROOF.json` y el informe operativo local. No se sustituye esa evidencia por HTTP 200 ni por el SHA de un checkout que no corresponda al proceso.

## Límites permanentes

8088 sólo admite MAIN actualizado por fast-forward; 8089 mantiene una rama independiente. Si MAIN cambia posteriormente en paralelo a commits propios, el watcher registra `integration_required`: esa integración exige revisión, conserva ambas historias y nunca hace reset. Una nueva dependencia o fallo de prueba también bloquea la actualización hasta intervención controlada.

No se ha publicado una mejora ficticia en MAIN para afirmar una prueba entre ordenadores. La actualización con publicación nueva se comprueba en un upstream Git aislado y el watcher real verifica el MAIN oficial disponible. El primer avance futuro de MAIN durante una sesión real se puede contrastar en sus estados/proofs sin inventarlo.

La versión consultable sigue siendo el componente común **Ajustes → Versión de GO cargada**. Una aplicación con JavaScript anterior requiere recarga; no se reinstala Expo Go ni se borran preferencias/empresas. Los valores orbitales personales, la sesión, incidencias y adjuntos privados del dispositivo no se reemplazan por datos de otro equipo.

Los vídeos y modelos originales y derivados de COCINA/SALÓN se conservan. El resultado local del SALÓN sigue siendo parcial y sin calibración; sincronizar el código no publica sus archivos ni valida precisión métrica o calidad profesional. El código nativo candidato sigue sin compilarse y la migración de reintento continúa sin aplicar.

Pendientes físicos: recarga y comprobación de accesos/versión/captura en iPhone; comprobar el próximo inicio de sesión de Windows. No se han ejecutado migraciones, despliegues, gastos, cambios de permisos ni acciones en PC2 o PC3.
