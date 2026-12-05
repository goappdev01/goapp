# GO Espacios sectorial — incremento funcional de desarrollo

Fecha: 4/12/2026. Rama: `codex/pc1-spaces-sector-product-20261204`. Base integrada de `desarrollo`: `f5f1df48abcc14bc4e3a83ab0489d1ec760074ee`. Se conserva PR79 (`d0155b22`) y se incorpora GO VISUAL PR74 (`de3fc793`) exclusivamente en esta rama, sin integrar esas PR en el destino. Estudio de referencia: PR84.

## Disponible en PC1 8089

- Entrada sectorial orbital: GO central, nueve sectores con iconos/colores, búsqueda y 81 accesos desde una configuración única versionada. El componente orbital común se reutiliza en sectores y áreas con tantas acciones como corresponda.
- Promotoras: árbol de promociones, edificios, plantas, viviendas, estancias y elementos; navegación y alta de nodos sin reemplazar los existentes. Constructoras, tres oficios, dos agencias y compradores referencian los mismos datos del espacio de trabajo.
- Obra: creación de actuaciones independientes de incidencias, encargo, aceptación por el ejecutor, inicio, evidencia textual/fotográfica, resultado presentado, comprobación y rectificación. Terminar no confirma resolución ni certificación económica.
- Comercialización: consulta de unidades, propuesta de visita con fecha, solicitud/confirmación/retirada de reserva dentro del espacio de desarrollo. Exclusividad de confirmación validada en la transacción local y privacidad por canal. No contrato, venta, pago o reserva jurídica reales.
- Personalización: el canvas y catálogo GO VISUAL existentes seleccionan acabados sobre zonas; la elección se guarda, se propone, la promotora aprueba y genera un encargo; la constructora ejecuta y aporta evidencia; la promotora comprueba; el comprador consulta el resultado compartido. Catálogo e importes ficticios identificados.
- Inspección: checklist con conforme/revisar/no comprobado, presentación solo al completar controles, incidencias localizadas y resultado independiente de su cierre.
- Entrega: paquete documental versionado de prueba, comprobación de documentos requeridos, entrega registrada y recepción/observaciones del comprador. Los documentos ficticios no acreditan final de obra, ocupación o cumplimiento legal.
- Posventa: aviso localizado, encargo, ejecución, comprobación, confirmación y reapertura. El rechazo o apertura de ficha no vuelven verde una incidencia.
- Plano y modelo 3D ilustrativos reutilizan la geometría y los componentes existentes; selección de superficies mediante pulsación prolongada de 550 ms, puntos con estado y acceso a ficha. En plano se selecciona una estancia y su punto de referencia; no se anuncia selección arbitraria de píxeles ni precisión métrica. Los anclajes guardan cámara, superficie, coordenadas y versión; el contexto de vivienda no altera los originales.
- El acceso **Mis espacios guardados** abre el módulo anterior completo: modelos reales, vídeos, captura, incidencias y recursos permanecen en sus repositorios originales.
- Los ocho sectores restantes disponen de sus entradas propias y registros operativos relacionados con el ámbito mediante el mismo repositorio/validaciones. No se declaran completos sus procesos regulados ni integraciones empresariales específicas.

## Datos de prueba y arquitectura reutilizable

`horizonData.ts` contiene exclusivamente los datos ficticios. `spaceOperations.ts` contiene tipos, relaciones, consultas por perfil y transiciones puras; no ejecuta red ni llama a proveedores. `operationRepository.ts` recibe un adaptador de almacenamiento. `operationStore.ts` conecta actualmente AsyncStorage.

Clave aislada: prefijo `go_space_operations_dev_v1`, cuenta autenticada, organización de prueba y espacio de trabajo. No se lee ni modifica la base de producción/DEV ni se adopta una empresa real a partir de una etiqueta. El cambio entre participantes es exclusivamente una herramienta para el conjunto de prueba y no modifica roles o permisos reales. La entrada conserva la comprobación ADMIN existente. El nuevo recorrido se habilita con `__DEV__`; el build de producción mantiene el módulo anterior.

Cada comando lleva ID, actor, revisión esperada, fecha y payload validado. La cola serializa escrituras; la revisión evita sobrescrituras; el ID hace idempotente el reintento. El botón conserva el ID pendiente ante fallo. La interfaz solo publica después de guardar o verificar mediante lectura el recibo de una escritura incierta. Un JSON incompatible o un árbol inconsistente se conserva y bloquea la apertura; no se reemplaza por los datos iniciales.

No se borra ninguna clave anterior, archivo, modelo, vídeo o incidencia. Las fotografías elegidas se copian con el almacenamiento privado por cuenta ya existente; no se persisten URLs temporales de Fotos ni se elimina el original. Una selección tardía de foto no se adjunta a un formulario distinto.

Los estados y colores reutilizan `incidentWorkflow` e `incidentPresentation`, no otro motor de incidencias. Crear/abrir/asignar no cambia el rojo; aceptar una actuación concreta inicia gestión; la resolución exige comprobación y confirmación. Reabrir conserva historial y no permite reutilizar la comprobación de la reparación anterior para cerrar de nuevo.

## Motores reutilizados y límites explícitos

| Motor                          | Conexión disponible                                                                                                                                                                   | Límite pendiente                                                                                                                            |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| GO                             | Compositor común con vínculo de incidencia/versión y contexto mínimo; las pruebas se identifican como tales                                                                           | Preparar no equivale a enviar, contratar o recibir respuesta; sin destinatarios reales automáticos                                          |
| GO VISUAL                      | Canvas, grupos, catálogo y reglas de selección comunes de PR74                                                                                                                        | Oferta/stock y aceptación contractual del catálogo de obra no conectados                                                                    |
| GO IA                          | Abre la conversación central existente                                                                                                                                                | No se ejecutan inferencias de pago ni se promete un asistente sectorial estructurado ya conectado                                           |
| Compras/servicios/comunicación | Se conserva su acceso y lógica en el GO y módulo anterior                                                                                                                             | No hay compras, cotizaciones o envíos externos automáticos desde los datos ficticios                                                        |
| Calendario                     | Acción explícita de añadir una actuación fechada como tarea privada del calendario GO mediante `updateGoLog`; ID estable, reprogramación y comprobación actualizan la tarea vinculada | No hay segunda agenda. Editar la tarea desde el calendario no reescribe automáticamente el expediente sectorial; esta vuelta está pendiente |
| Avisos                         | Se conservan el sistema común y sus permisos/preferencias                                                                                                                             | No se han creado recordatorios ficticios en lote ni un runtime de notificaciones sectorial independiente                                    |
| Archivos/visores               | Componentes originales y almacenamiento privado por cuenta                                                                                                                            | Compartición multiempresa de servidor y validación de correspondencias entre modelos reales requieren sus contratos propios                 |

## Rendimiento e instrumentación

La entrada no importa de forma inmediata el módulo anterior, GO VISUAL ni el visor 3D. El área de trabajo se precarga después de la interfaz, sin bloquearla; acabados y 3D se importan al abrirlos. Los datos se leen una vez por ámbito y se actualizan por revisión y suscripción; las consultas por perfil se memoizan. Los contenedores del visor conservan dimensiones reales y callbacks estables; no se carga un modelo para mostrar el selector sectorial.

Las métricas de sesión se consultan en **Actividad → Mediciones de navegación**: entrada útil, apertura de datos, navegación interna, plano y modelo. Se distinguen primera entrada de sesión y reapertura caliente. Se reinician al cambiar de cuenta. Son intervalos locales desde el código del módulo/layout o aviso de visor listo; no incluyen automáticamente el arranque completo de Expo Go ni la descarga previa de JavaScript. No se envían a ningún servicio.

Medición técnica desde PC1 hacia su propio acceso Tailscale, **no iPhone**. Endpoint comparable de bundle de ruta iOS, sin minificar:

| Momento                                    | Respuesta | Tiempo total | Bytes      |
| ------------------------------------------ | --------- | ------------ | ---------- |
| Anterior, primera transformación observada | 200       | 39.608 ms    | 13.839.928 |
| Anterior, repetición caliente              | 200       | 2.226 ms     | 13.839.928 |
| Nuevo, con transformaciones ya disponibles | 200       | 816 ms       | 14.196.672 |
| Nuevo, repetición caliente                 | 200       | 540 ms       | 14.196.672 |
| Nuevo, modo diferido                       | 200       | 1.280 ms     | 11.131.837 |

No son muestras suficientes para atribuir una mejora causal ni certificar el objetivo comercial. Las cachés y el trabajo previo de Metro son distintos. El bundle sin carga diferida aumenta ligeramente al contener también las nuevas funcionalidades; el diferido excluye el flujo pesado y GO VISUAL, verificado por contenido. El primer intento incremental nuevo devolvió un error interno 500 de Metro; las verificaciones posteriores del módulo y sus tres chunks fueron correctas, sin reinicio. No se adjudica una causa interna concreta sin una traza completa.

**Pendiente de dispositivo:** medir al menos tres aperturas con Expo Go cerrado, tres con la app abierta y tres navegaciones repetidas, anotando red y caché. Separar carga de Expo/JS, comprobación de permisos, layout útil y modelo. El objetivo <1 s sigue pendiente de comprobación física; no se da por conseguido con HTTP o pruebas Node. No se dispone de una medición física anterior cuantificada para comparar; no se inventa una línea base.

## Comprobaciones realizadas

- TypeScript móvil sin errores.
- 52 pruebas dirigidas de transiciones, permisos de perfiles de prueba, guardado/reapertura, escritura incierta, actores, aislamiento, fechas, selección visual y pantallas renderizadas; incluyen regresiones de incidencias antiguas y canvas común.
- Control `scripts/check-go-compliance.mjs` correcto y 17 pruebas de privacidad/control humano correctas.
- Bundle iOS del módulo y chunks diferidos de trabajo, acabados y visor compilados por el Metro real. Se comprueba contenido y versión, además de HTTP.
- No se ejecuta una compilación nativa firmada, llamadas a proveedores, migraciones o despliegues. La prueba física y el renderizado táctil/WebGL en iPhone siguen pendientes.

## Recorrido de aceptación en iPhone

1. Abrir **PC1 8089 → GO Espacios → Promotoras**. **Mis espacios guardados** mantiene la navegación anterior.
2. En **Promociones**, entrar por edificio/planta/vivienda; abrir plano o modelo. Pulsación prolongada sobre una superficie 3D abre la incidencia; guardarla la mantiene roja.
3. Elegir perfil **Comprador**, vivienda A01, **Personalizaciones**. Seleccionar una zona, acabado y revisión/envío de selección. Se guarda una solicitud, sin compra.
4. Perfil **Promotora**, misma vivienda/Personalizaciones: elegir responsable, **Aprobar y encargar**.
5. Perfil **Constructora** u oficio asignado, **Obra y avance**: aceptar, iniciar, aportar resultado y opcionalmente foto. Perfil Promotora: comprobar o pedir rectificación. El Comprador consulta el estado de la misma elección.
6. **Inspecciones**: crear, revisar cada elemento, presentar; localizar/gestionar incidencias. Encargar revisión no las soluciona. La aceptación del ejecutor cambia a amarillo; comprobación y confirmación explícita permiten verde; reabrir conserva historial.
7. **Comercialización**: dos agencias pueden solicitar la misma vivienda; la promotora solo puede confirmar una reserva activa. Visita requiere fecha. Todo permanece de prueba, sin compromisos jurídicos.
8. **Entregas**: preparar paquete y consultar documentos; registrar entrega; cambiar a Comprador para confirmar recepción/observaciones. **Posventa** permite registrar y seguir un problema en la vivienda entregada con el mismo circuito.
9. Consultar **Actividad → Mediciones de navegación**. Verificar lateralidad, teclado, legibilidad y selección 3D. Informar tiempos físicos separados de los de Metro.

## Estructura futura, sin ejecutar ni bloquear este incremento

Persistencia compartida multiusuario/empresa, concesiones revocables de archivos, facultades servidor para aprobaciones, reservas inmobiliarias transaccionales entre dispositivos, documentos firmados y contratos requieren las ampliaciones C de PR84. No se sustituyen con un permiso local o ADMIN global. La implementación actual aporta lógica validada, adaptador de persistencia, estado y componentes reutilizables para conectar esas autoridades cuando se autoricen; no declara que ya existan.

No SQL, migraciones, cambios de API, producción, pilotos, puertos ajenos ni consumos externos en esta entrega. Rama publicada para revisión funcional; integración coordinada pendiente y sin merge automático.

## Continuación visual: órbitas y pantalla completa

- Sectores y nueve áreas de cada sector usan `SpaceOrbitWheel`, ampliado con una variante por cantidad de acciones. `SectorOrbit` solo adapta la configuración y el espacio disponible; no es otro motor de navegación.
- Cada área abre un menú orbital de sus acciones reales. Consulta, altas, inspecciones, entregas, planos, modelos y elecciones reutilizan los mismos callbacks y registros.
- Se elimina el panel permanente de perfil/vivienda/responsable y utilidades. Permanece una fila compacta de 52 px; «Contexto» abre los selectores y elegir los cierra. La promoción, vivienda, perfil y pantalla autorizados se mantienen.
- Las utilidades se reúnen en un menú GO orbital: espacios, calendario, actividad y contexto. Los formularios conservan solo sus controles necesarios y el Guardar; Atrás/Cerrar siguen siendo los flotantes comunes.
- Distribución circular adaptable con círculos de al menos 48 px; comprobadas 300 combinaciones de anchura, altura, cantidad y lateralidad. Se evita la zona predeterminada de flotantes mediante la geometría del contenido, sin mover los controles ni reservar una franja horizontal. Una posición arrastrada manualmente requiere revisión física en su ubicación concreta.
- Nombres por palabras completas y conjunciones agrupadas, tipografía uniforme por rueda, iconos proporcionados y áreas seguras. Las alturas cortas permiten desplazamiento del conjunto sin convertirlo en óvalo.
- Sin diferencias en `spaceOperations`, `operationRepository`, `operationStore` ni `horizonData`: motores y datos conservados. Se mantienen los imports diferidos, precarga y caché.
- Verificación actual: TypeScript móvil y 67 pruebas dirigidas correctas, con navegación renderizada, cambio de contexto, guardado, GO VISUAL, incidencias antiguas y órbitas anteriores. Se corrigió una expectativa histórica de diez renglones: los rótulos ya aprobados contienen once, incluido «Incidencias / Soluciones».
- La prueba física en iPhone de esta nueva distribución sigue pendiente. Las medidas HTTP anteriores son históricas del incremento previo; no certifican esta interfaz ni sustituyen mediciones del dispositivo.

## Continuación 05/12: transiciones, lectura orbital y cambio de representación

- La carga de sectores, repositorio, pantallas diferidas y visor reutiliza exactamente SpaceLoadingState y GoRotatingGlobe. Las actualizaciones de navegación usan transiciones React; el planeta sigue la espera real, sin temporizadores mínimos. Las pantallas ya disponibles no esperan a que termine una animación.
- Icono superior pequeño y más superficie para el nombre. Tipografía común medida, palabras completas y círculo centrado en el área útil, en lugar de pegado al borde inferior. No se mueve el lateral ni la posición guardada de los flotantes.
- Causa de la regresión: SectorSpatialView conectaba onRoom del plano con la creación de incidencia; la pantalla anterior lo conectaba a entrar en esa estancia del visor. Se restaura ese recorrido y se reutiliza un selector 2D/3D en la barra compacta y en la entrada anterior.
- El visor se conserva montado, oculto y pausado mientras se muestra el plano; se retienen cámara, vivienda, estancia e incidencias al volver a 3D. La estancia actual viaja como contexto por el mismo puente, sin crear anclajes nuevos ni cambiar los existentes.
- Pruebas renderizadas incluyen espera diferida real mediante fixture, desaparición inmediata del planeta al resolver, cambio 2D→3D→2D, visor sin remontaje y eventos de selección de superficie/incidencia. El fixture no se presenta como renderizado WebGL físico.
- Pendiente de comprobación en iPhone: lectura de los nueve nombres en cada tamaño, fluidez de las transiciones y conservación de la cámara real del WebView. No se afirma medición física ni precisión métrica.

Verificación dirigida de esta continuación: TypeScript móvil correcto y 79 pruebas correctas (incluidas las 300 combinaciones geométricas), sin migraciones, consumos externos ni cambios en los motores o datos del repositorio. La aceptación táctil/WebGL y la lectura física en iPhone permanecen pendientes.

## Continuación 05/12: opción simple y avanzada

- Referencia original comprobada: antes de 48915f89 la ruta app/espacios.tsx abría directamente GoEspaciosScreen. La base funcional d0155b22 incluye soluciones, GO, estados y compatibilidad antigua; SpaceCapturePanel y sus registros no han cambiado durante la ampliación sectorial. La opción simple reutiliza ese mismo componente y el flujo privado existente, sin clonarlos ni reinterpretarlos. La disposición inferior original de sus ocho satélites queda contrastada con una referencia extraída de ese commit.
- Promotoras presenta OPCIÓN SIMPLE y OPCIÓN AVANZADA. La avanzada mantiene SectorWorkspace, las nueve áreas, todos los flujos y sus datos de desarrollo. Se valida la misma cuenta administrativa; una revalidación, indisponibilidad o revocación impide mostrar su contenido. No se habilita acceso comercial de clientes.
- Los satélites de todas las ruedas comunes quedan sin iconos y con texto centrado. GO IA central y controles generales conservan sus iconos. Se mantienen planeta, carga diferida y cambio directo 2D/3D.
- Un producto y una identidad: cambiar de nivel no crea, copia, importa ni migra espacios o incidencias. Mis espacios en la avanzada abre exactamente la misma pantalla original, catálogo privado, selección guardada, modelos y repositorios que la simple. El retorno recupera el nivel avanzado y su contexto guardado. No se introducen nuevos almacenes, claves de datos o versiones de los registros reales.
- El grafo ficticio Residencial Horizonte ya existente se conserva aislado: no se mezcla silenciosamente con espacios privados ni se declara que los permisos/operaciones compartidos entre empresas estén desplegados. La conexión de esos flujos avanzados a la persistencia empresarial autorizada sigue siendo la dependencia estructural del estudio; no se ejecuta en esta entrega. Los espacios reales siguen gestionándose con los motores y accesos canónicos existentes desde cualquiera de los niveles.
- spaceExperiences.ts versiona la configuración de los dos niveles y declara la audiencia ADMIN de la avanzada. Su futura publicación para clientes debe pasar por el registro central de módulos y permisos servidor; no hay una bandera local que amplíe permisos, editor de tarifas ni cobros.

Verificación de las dos modalidades: TypeScript móvil y 80 pruebas dirigidas correctas. Incluyen 300 combinaciones geométricas, nueve casos iguales al commit original, selección de nivel, retorno desde los espacios compartidos y denegación/revalidación ADMIN. No se ejecutan reconstrucciones, migraciones ni escrituras sobre datos reales.

## Recuperación de Metro 8089 · 05/12

El proceso volvió a terminar con EMFILE al abrir three.module.js; otro intento anterior falló en el formateador de errores de HMR. La versión instalada lee fuentes y entradas BinaryFileStore mediante fs.promises, y recorre dependencias con Promise.all. Se acota la concurrencia de readFile/writeFile a 16 operaciones completas dentro del proceso Windows con RCT_METRO_PORT=8089. La instalación es idempotente, preserva argumentos y errores y no reintenta ni oculta fallos de disco. No cambia límites del sistema, permisos, dependencias, la API ni los demás Metros. Cuatro pruebas comprueban ráfagas de 1.000 operaciones, propagación de errores, identidad de buffers y exclusión de 8088/8090 y otras plataformas. La recuperación utiliza el arranque oficial, conservando rama y datos.
