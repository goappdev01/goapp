# GO Tableros → GO Espacios · preparación dependiente del contrato PC1

Base inspeccionada: `origin/main` `5f9f86efb44803dbb57affdaf43d8736f0146ac0`, 29-11-2026. Trabajo aislado en `codex/boards-espacios-pending-20261129`. No se interviene en PC1.

## Estado de la dependencia

**Integración real de programación pendiente; no se declara terminada.** La instrucción exige consumir primero el contrato versionado de PC1 publicado en MAIN. Ese contrato aún no está presente en esta base:

- `components/espacios/spatialTypes.ts` define `SpaceIncident` y anclaje con `modelVersion`, pero no un contrato transversal versionado que incluya propietario/organización y responsable real autorizado. El responsable actual pertenece a un catálogo DEMO.
- `incidentWorkflow.updateIncident` admite modificar `detectedOn`; la función SQL existente `go_space_incident_put` también actualiza `detected_on`. Por tanto, no puede darse por garantizada la detección inmutable solicitada.
- La API existente `/supabase/admin/spaces/calendar` proyecta eventos desde la misma incidencia, con IDs estables de actuación/límite. Es la proyección que deberá seguir utilizándose. `AgendaOperativa` recibe esos eventos como **solo lectura**, excluidos del arrastre/mutación de `goLog`.
- El API actual está protegido por `requireAdmin`/`admin.access` y RLS. Esta preparación conserva ese ámbito; no habilita empresas ni otros perfiles.

No se crea otro contrato de red, endpoint, tabla ni calendario para suplir esta dependencia. `SpaceBoardItem` y `SpaceBoardSource` son exclusivamente tipos de presentación/inyección para preparar la UI y sus pruebas, **no** el contrato que PC1 debe implementar ni una API ya conectada. No hay implementación productiva de `SpaceBoardSource`.

## Cambios publicables independientes

- Acceso «GO Espacios» junto al filtro «Archivados» de GO Tableros. Esta base no contiene accesos «Eliminados» o «Dependientes» en ese grupo: no se inventan ni se cambian sus otros recorridos.
- Revalidación ADMIN antes de entrar y antes de abrir la ruta original `/espacios`, guardas de cambio de sesión/contexto, montaje y pulsaciones repetidas. Retroceso vuelve a Tableros y conserva su estado. La ruta original mantiene su propio control.
- Sin adaptador productivo, el panel informa que la programación no está disponible y ofrece abrir GO Espacios. No presenta una lista vacía como prueba de que no existen incidencias; tampoco consulta/escribe el contrato antiguo por su cuenta.
- Vista preparada: detección ascendente, desempate por ID y espacio; ficha compacta con fecha, título/descripción, espacio, prioridad y Programar. Vistas separadas Sin programar / Programadas / Solucionadas, teniendo en cuenta `resolvedAt` real además del estado.
- Selector reutilizado `GoNoteDatePicker`, sin hora; cancelar no escribe. Los cambios solo se presentan como guardados al recibir una confirmación válida del adaptador. Se conserva la selección ante error y se bloquea un doble envío en curso.
- La confirmación no puede sustituir el ID, detección, anclaje, resolución, descripción, responsable ni historial anterior. Se rechazan registros duplicados y ámbitos ajenos; las respuestas tardías no se muestran después de un cambio de identidad.

## Conexión pendiente tras publicar PC1

Revisar el contrato real, sus versiones y autorizaciones antes de escribir un adaptador. Debe aportar identidad canónica y anclaje versionado, ámbito propietario/organización, responsable opcional autorizado, detección inmutable, fecha prevista opcional, estado/resolución e historial. Usar exclusivamente las operaciones reales de esa incidencia con revisión/concurrencia e idempotencia de servidor; no convertirla en `GoEntry` editable de Tableros.

Conectar el listado completo/paginado autorizado y la actualización de fecha, y refrescar la proyección del calendario desde su fuente única. Programar/reprogramar debe actualizar el mismo evento de actuación; retirar fecha lo elimina de la proyección, sin borrar incidencia/historial ni confundirlo con una resolución. Un límite independiente (`dueOn`) sigue siendo un concepto distinto. El arrastre de eventos externos no está autorizado por el calendario actual: no se reutiliza el arrastre de reservas como sustituto. Añadirlo solo si el contrato y calendario ofrecen ese recorrido de forma compatible; el selector es la alternativa accesible preparada.

## Verificación y límites

Las pruebas de `board-space-incidents.test.mjs` usan un adaptador **aislado, solo en el archivo de pruebas**, sin red, cuentas reales ni almacenamiento definitivo. Cubren orden, ámbito, duplicados, detección/historial, proyección real de IDs del calendario, selector, programación/reprogramación/retirada, cancelación, conflicto, doble pulsación, revocación, respuesta tardía y reapertura del adaptador. No prueban persistencia oficial ni sincronización real entre dispositivos o ambas vistas productivas.

`go-boards-ui.test.mjs` comprueba el acceso nuevo y la revalidación, junto con las regresiones de Tableros existentes. El indicador de sincronización de Tableros no se presenta como si confirmara esta integración pendiente. Resultado: 77 pruebas únicas superadas (69 de incidencias/Tableros/modelo/hook/extensiones y 8 de permisos ADMIN), TypeScript móvil sin errores y `git diff --check` correcto. Las pruebas afectadas por el último ajuste visual se repiten antes del commit. El SHA se comunica en la entrega.

Sin cambios de backend, esquema, RLS, roles, credenciales, datos ni proveedores; no corresponde migración ni despliegue backend por estos componentes. No inferencias de pago, generación de datos ni activación de fábrica. Supabase changelog oficial consultado el 29-11-2026: <https://supabase.com/changelog.md>; no se actualizan librerías ni se usan funciones nuevas de Supabase.

Pendiente físico: iPhone/Android/web autenticados, legibilidad ampliada, lateralidad, retorno y alcance táctil. Pendiente de integración: autorización real del contrato PC1, persistencia oficial, cambios desde ambas vistas y arrastre si procede. No presentar las pruebas aisladas como verificación de esos recorridos.
