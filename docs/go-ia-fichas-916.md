# GO IA · Fichas y notas (#916)

La cara central de GO recibe la misma instrucción por voz o teclado. En la vista ADMIN, las operaciones personales se resuelven localmente sobre el registro GO que usa Agenda. Cada turno operativo comprueba el permiso ADMIN en el servidor con el contrato existente y la autorización debe seguir vigente al confirmar. Los títulos, notas y fichas de este recorrido permanecen en el dispositivo.

| Operación personal | Flujo reutilizado |
| --- | --- |
| Crear GO para uno mismo o tarea personal | Registro GO y guardado transaccional de acciones personales |
| Crear o modificar una nota interna, cambiar su destino u horario | Nota unificada y sincronización existente de avisos |
| Consultar fichas y notas por día, consultar pendientes o vencidas | Registro GO y estado de resolución de Agenda |
| Cambiar fecha, hora, título o estado de una ficha | Gestión de tareas del registro GO, con los estados existentes |
| Resolver una vencida como realizada, mantenerla pendiente o reprogramarla | Resolución de Agenda o cambio de fecha de la ficha original |
| Eliminar una ficha o nota propia | Eliminación lógica del registro GO |

Ejemplos de entrada: «Crea un GO para mí mañana para recoger el coche», «Léeme las pendientes de ayer», «Marca la primera como realizada» y «Pasa la nota Repuestos al viernes». El asistente describe una acción y espera «Confirmo este cambio». «Cancela» descarta la propuesta. Una nueva instrucción completa sustituye la anterior. Para varias fichas, se revisa y confirma cada una. Si cambia un registro después de revisarlo, se solicita volver a seleccionarlo. La duración, participantes y vínculos existentes se conservan al editar una ficha.

## Contratos pendientes de coordinación

- PC1. Confirmar el contrato para resolver destinatarios de GO de forma inequívoca y la autorización para crear, aceptar, rechazar o proponer cambios en nombre del participante correcto. El flujo manual de GO Externo puede abrir el canal de envío. La apertura del canal no acredita una entrega.
- PC2. Confirmar qué contrato de Comunicación expone notas externas y sincronización de mensajes con el canal general por ficha. El chat compartido verificable en la base revisada está asociado a participantes de una reserva. Los envíos, las propuestas compartidas y las notas externas se derivan al flujo existente mientras se confirma el contrato.
- Los Tableros mantienen su propio acceso contextual y su contrato de preparación y confirmación de acciones. La consulta general de esta tarjeta se limita a registros personales, sin incorporar fichas de Tableros ni reservas.
- La voz usa el mecanismo ya presente en GO IA. La continuidad del diálogo nativo y la validación física en iPhone corresponden a #919 y su PR #81.

## Decisión pendiente de Nelson sobre la medición por operación

El control de consumo existente registra intentos facturables por usuario autenticado y módulo en `go_ai_private.usage_attempts`. La migración `20261202060754_go_ai_usage_v1.sql` restringe los módulos y el reporte actual agrega por módulo. Las operaciones locales de #916 no generan solicitudes de inferencia ni intentos facturables. Por tanto, el reporte existente no cuenta cada operación de fichas o notas.

Para medirlas de forma duradera, Nelson debe aprobar de mutuo acuerdo con PC1 un cambio estructural. Mantener el registro actual de intentos y evaluar un contrato de uso operativo con un catálogo cerrado de operaciones, la identidad validada por el servidor, un identificador idempotente por operación lógica, su resultado, fecha y ámbito. Para operaciones locales, definir un límite claro de confianza de los eventos originados en el dispositivo. Para operaciones remotas, registrar únicamente el resultado que conoce el servidor y vincular intentos facturables solo cuando realmente ocurran. Mantener el historial previo con granularidad de módulo. No guardar voz, textos, destinatarios ni datos de fichas en el registro de consumo. La propuesta requiere acordar retención, permisos y agregación por usuario y operación antes de diseñar una migración.

Paquetes candidatos para evaluación comercial: consultas, gestión personal y gestión compartida. Las unidades propuestas son consultas completadas y mutaciones confirmadas con éxito, con los intentos facturables reportados aparte. El paquete compartido depende de los contratos de destinatarios y Comunicación. Los paquetes son hipótesis para revisión, sin precios ni cobros configurados.

## Verificación

Las pruebas dirigidas usan fichas, usuarios y fechas sintéticas. Cubren autorización ADMIN y aislamiento por vista y propietario, propuestas sin escritura, confirmación individual, correcciones, cancelación, resolución de vencidas, y rechazo de confirmaciones cuando cambia la ficha o se revoca ADMIN. En las suites ampliadas se reprodujeron en `origin/desarrollo` los mismos cuatro fallos de presentación de Agenda y diecisiete de Compras.
