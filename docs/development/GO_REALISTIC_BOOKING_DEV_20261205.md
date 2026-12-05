# Modo realista de reservas — alcance DEV y dependencias de Nelson

Esta rama parte de `origin/desarrollo` (f5f1df48abcc14bc4e3a83ab0489d1ec760074ee). No modifica esquema, backend, pilotos ni producción. No ejecuta reconstrucciones, cobros o contratos reales. La contratación local no concede permisos comerciales en el servidor.

## Reutilización y entrega

- Entrada en el paso Plano del asistente de ocho pasos. El plano habitual sigue disponible.
- Solo cuenta propietaria ADMIN, vista Empresa de prueba y negocio local de la cuenta actual. La presentación Empresa no elimina la comprobación de autorización ADMIN. No habilita el servicio para clientes registrados.
- Tarifas vacías configurables: superficie, reconstrucción, almacenamiento, mantenimiento y actualizaciones; totales mensuales/anuales explícitos. El desglose explica los totales, no se suma automáticamente.
- Contratación simulada con copia inmutable de las condiciones. Sin precios definitivos preinstalados.
- Referencias a modelos privados conservados: misma pasarela autorizada, URL temporal resuelta al abrir y nunca persistida. No se asigna automáticamente la demo privada a un negocio.
- Captura privada reutilizada; el acceso desde esta prueba bloquea nuevos envíos al motor de reconstrucción.
- Plantas/zonas y versiones independientes; puntos revisados sobre superficies con los IDs originales del plano.
- El visor compartido conserva las incidencias, navegación y selección anteriores por defecto. Los marcadores de recursos son independientes de los de incidencias.
- Publicación únicamente local DEV, tras confirmación y revisión de todos los recursos reservables. No hace públicos archivos ni modifica ACL.
- Plano y modo realista comparten selección, servicio, fecha, personas y el mismo repositorio de reservas. La geometría sintética opcional está identificada como prueba y no es evidencia de reconstrucción real ni calidad comercial.
- Retención, confirmación, disponibilidad, calendario y persistencia proceden del motor existente. Un recurso desconocido no aparece como disponible; no se sustituye por cualquier otro.
- No se transfieren incidencias ni sus coordenadas a otra versión.

## Filtro Nelson — cambios estructurales NO ejecutados

| Necesidad | Situación existente y alternativa reutilizada | Decisión pendiente |
|---|---|---|
| Espacio privado vinculado a empresa y lectura por clientes | La ruta `goSpaces.ts` exige ADMIN y las reconstrucciones actuales son privadas, de tipo demo y sin business_id. Se reutiliza solo para revisión privada del mismo ADMIN. | Nelson debe validar vínculo empresa/espacio, permisos de propietario/cliente, autorización revocable de cada versión, protección de zonas privadas y emisión de URLs temporales. Si el esquema vigente no lo permite, migración SQL autónoma versionada y autorización separada. |
| Reserva de cualquier recurso físico en empresas registradas | El repositorio registrado no tiene un contrato verificado de reserva por cualquier FloorElement.id. La extensión exacta se limita al repositorio local existente. El adaptador registrado responde desconocido y no llama a la API. | Contrato servidor que mapee el recurso original, compruebe horarios/capacidad/servicios/permisos y mantenga exclusión atómica entre distintos clientes. Evaluar primero las tablas y restricciones existentes; ninguna tabla nueva se presupone imprescindible. |
| Habilitación comercial y tarifas | El documento local DEV guarda el acuerdo simulado, nunca concede entitlement. No modifica contratos existentes. | Validar reutilización de contratación central, autorización ADMIN de tarifas y política de importes/impuestos antes de persistencia contractual del servidor o cobros. |
| Publicación y cambio de modelo | Las versiones y vinculaciones se conservan localmente con revisión optimista. Cambiar puntos invalida la autorización de esa versión. Las reservas existentes no se migran. | Contrato remoto de versión publicada y correspondencia validada; conservación de versiones e incidencias y revocación segura. |
| Varias estancias y plantas | Se reutiliza el tipo de zona configurable con modelo por versión. | Publicación conjunta de varias zonas y enlaces entre estancias requiere diseñar permisos y agrupación antes de activarla para clientes. No se promete recorrido conectado entre modelos independientes. |

Las necesidades anteriores quedan preparadas para revisión de Nelson. No se ejecutó SQL ni se aplicó ningún permiso, migración o cambio en datos remotos. La reserva multiusuario real y la publicación comercial siguen pendientes; la serialización local entre dos consumidores de la misma identidad no certifica concurrencia entre dispositivos.

## Prueba física en PC1 8089

1. Con la cuenta propietaria ADMIN, elegir la vista Empresa y una empresa de prueba local; acceder a Configuración → Plano → Modo realista 3D.
2. En Servicio, configurar importes de prueba y confirmar la contratación simulada. No hay cargos.
3. En Modelos, guardar una zona y escoger un modelo privado ya conservado. Abrir Captura GO Espacios permite usar su biblioteca, con nuevos procesamientos bloqueados. Para probar únicamente los recursos puede usarse la geometría sintética identificada.
4. En Recursos, seleccionar un recurso del plano y mantener pulsada su superficie; confirmar su correspondencia. Repetir para los recursos reservables.
5. Autorizar la versión para la vista de cliente DEV. No equivale a publicación pública.
6. En Vista cliente, alternar plano y realista, seleccionar servicio/recurso/fecha/hora, retener y confirmar una reserva de prueba. Consultarla en el calendario existente de esa misma empresa y comprobar persistencia al reabrir.
7. Incorporar otra versión exige revisar sus puntos nuevamente; las reservas y versiones anteriores deben conservarse.

No se considera validada la calidad comercial de un modelo ni la experiencia táctil hasta la comprobación física. Los datos de prueba no deben confundirse con reservas de un negocio real.


## Evidencia técnica

- 44 pruebas dirigidas correctas: store, adaptador, renderer/picking, selector de plano y recorrido React con pulsaciones reales de los componentes comunes. El recorrido usa contratos, persistencia y repositorio de reservas reales de desarrollo; los hosts nativos, WebGL y la pasarela privada se sustituyen explícitamente en estas pruebas. No certifica interacción física ni acceso remoto de clientes.
- 17 comprobaciones de protección y catálogo de cumplimiento correctas; evidencia técnica, sin certificación jurídica.
- TypeScript móvil correcto mediante la configuración del proyecto y las dependencias ya disponibles, sin instalaciones nuevas.
- Ninguna prueba llamó al servidor, inició reconstrucciones ni modificó datos remotos. La exclusión concurrente probada es local entre consumidores de la misma identidad aislada.
- Validación física en iPhone, calidad comercial del modelo y concurrencia multiusuario remota pendientes.
