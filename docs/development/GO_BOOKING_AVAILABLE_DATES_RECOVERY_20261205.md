# Reservas: contrato de fechas por empresa

## Causa reproducida

El catálogo mixto exponía getAvailableDates según el repositorio de la empresa seleccionada al construirlo, pero despachaba la llamada al repositorio de la empresa que el cliente iba a reservar. El repositorio local lo declaraba undefined. Si la empresa seleccionada utilizaba servidor y el destino era local, el delegado ejecutaba una función inexistente. En el caso inverso ocultaba la consulta de servidor. La aserción no nula de TypeScript no hace una comprobación en ejecución.

La prueba añadida reproduce literalmente forBusiness(...).getAvailableDates is not a function con el código anterior. El mismo archivo estaba presente en ambos Metros. Los archivos de repositorio coinciden con origin/desarrollo f5f1df48; no se atribuye el fallo a una publicación nueva de PC2 ni al cambio geométrico del Landing.

## Corrección

- Todos los repositorios implementan getAvailableDates. El local reutiliza slotsFor, incluidos servicios, profesional, recursos, turnos, ocupación, caducidad y aforo. Devuelve únicamente fechas con horas realmente disponibles según ese documento aislado. No genera disponibilidad ficticia.
- El agregado despacha siempre por ID de la empresa destinataria. La autoridad servidor/local que utiliza BookingSearch también se consulta por empresa destinataria, para no heredar caducidades, huso o aforo de la seleccionada en otro contexto.
- El adaptador registrado conserva getTimelineAvailability como única autoridad: errores de permisos, red o backend no sustituyen fechas de servidor por fechas locales.
- El efecto de BookingSearch captura también excepciones síncronas; conserva el aviso en contexto y descarta respuestas tardías. Se conserva la interacción existente de selección de días y la validación real de las horas.
- No se cambia el motor de confirmación, su idempotencia, importes, datos de usuarios, API ni esquema. Sin migraciones, despliegues o operaciones sobre PC2/producción. Se mantienen los presentadores comunes de la PR #87 y todos los avances de Landing y GO Espacios.

## Comprobaciones

1. Regresión antes/después en catálogo mixto en ambos sentidos, cambio de selección, empresa ajena, servicios/profesionales inválidos, días cerrados, fechas inválidas, capacidad y errores síncronos/respuestas tardías.
2. Recorrido de repositorio con almacenamiento en memoria: servicio → profesional → disponibilidad → hora → HOLD → confirmación repetida → una reserva y una entrada de Calendario → recarga del documento sin duplicados. HOLD no se presenta como cita confirmada y el horario ocupado deja de estar disponible.
3. Buscador real ejecutado con componentes nativos y transporte de prueba: selección de servicio → Guardar → profesional → hora → confirmación → apertura del calendario aislado. También cierre de HOLD y Mis reservas. Ninguna llamada a servicios reales.
4. Cuatro suites ampliadas: 100 casos ejecutados; tras corregir los dos mensajes de disponibilidad afectados por el nuevo orden asíncrono, 95 casos superados y cinco fallos heredados. Los cinco se reprodujeron también con los dos archivos de producto anteriores (d724d70d) mediante un lector temporal, sin sobrescribir las fuentes: filtrado del Landing, dos fixtures de categorías sin hairSalonBaseCatalog, un texto de resumen multiselección y comparación entre contextos VM de una propuesta. No se alteran aserciones para hacerlos pasar ni se presenta la suite como verde.
5. TypeScript móvil correcto. Los fixtures existentes se actualizan únicamente con sus imports faltantes y los presentadores comunes, sin quitar aserciones.

Los datos de las pruebas, las fechas de 2030 y las respuestas de transporte son fixtures explícitos, no una reserva real ni disponibilidad atribuida a una empresa real. No se realizan escrituras de desarrollo remoto ni de producción.

## Pendiente física

Recargar Expo Go PC1 8089 y recorrer Calendario → Reservas → seleccionar servicio → Guardar → profesional o sin preferencia → fecha/hora disponible → confirmar con datos ficticios → consultar Calendario. Comprobar una sola reserva tras volver y reabrir. Repetir en 8088. No se afirma que la validación nativa del iPhone ya esté completada.
