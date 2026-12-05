# GO IA · Comunicación y lectura (#917)

La cara central de GO IA conecta la bandeja personal de Comunicación y las fichas propias para ADMIN. El cliente revalida la membresía en cada turno. En los recorridos remotos el servidor comprueba ADMIN y el ámbito personal antes de delegar al contrato existente de reserva y a sus permisos de participante.

## Fuentes y canales conectados

| Fuente | Capacidad y alcance |
| --- | --- |
| Comunicación GO de reservas propias | Lectura textual literal, selección por origen o referencia, dictado y edición de un borrador, y envío confirmado por el servidor en el mismo hilo que abre Comunicación general. Se reutilizan la clave de reintento y el comprobante del canal existente. |
| Fichas y GO recibidos | Lectura de fichas locales con propietario y contexto verificables. Las propuestas locales se pueden leer cuando tienen contenido propio. La decisión sobre una propuesta local se mantiene en su ficha. |
| Reservas y cambios | Consulta de justificantes propios y de propuestas de la empresa. Aceptación o rechazo con ID y revisión exactos mediante el motor de Reservas. Las aceptaciones con condiciones económicas quedan en GO Reservas. |
| Notificaciones y avisos | Lectura de avisos nativos programados y del seguimiento pendiente de Agenda en el contexto propio. No se infiere un historial de notificaciones entregadas. |
| WhatsApp | Borrador para una próxima visita confirmada con número disponible en su ficha, o para un contacto inequívoco de una ficha propia. Se vuelve a comprobar el número antes de abrir. WhatsApp exige la revisión y el envío final, y GO solo informa de la apertura. |
| Notas de voz y chats sin reserva compartida | El dictado se puede revisar y enviar como texto en un hilo de reserva autorizado. El transporte de audio y los chats genéricos requieren confirmar un contrato de destinatarios, adjuntos y persistencia con PC1 y PC2. La agenda heredada sin propietario se mantiene fuera de las consultas. |

«Léeme exactamente el mensaje de Yolanda» consulta un contenido propio. Si hay varios, GO muestra referencias para escoger. «Respóndele que llegaré quince minutos tarde» prepara la respuesta para el hilo seleccionado. «Corrige el texto por Llego a las cinco» cambia el borrador conservando el destinatario. «Confirmo enviar este mensaje» ejecuta el envío después de volver a comprobar el contexto y el destinatario. Para abrir WhatsApp se usa «Confirmo abrir WhatsApp». Los comandos de consulta se resuelven localmente sobre fuentes autorizadas. El contenido recibido se muestra como texto, no se interpreta como una instrucción. Los resúmenes se identifican como extractos y pueden agruparse por fecha, origen, categoría y prioridad. El reproductor existente permite repetir, pausar o continuar según la capacidad de la plataforma.

## Decisión pendiente de Nelson sobre la medición

Comparte la propuesta de #916. El registro privado actual de intentos facturables distingue usuario y módulo. Agrupar consultas, lecturas, borradores y envíos confirmados por operación requiere acordar un cambio estructural con Nelson y PC1. El consumo facturable y el uso operativo deben permanecer diferenciados. Los contadores operativos deben contar una vez cada operación confirmada usando su referencia idempotente y conservar ámbito, resultado y momento, sin almacenar textos, audio, contactos ni datos de la reserva. Propuestas de paquetes para evaluación: lectura y filtros, comunicación por GO con confirmación y funciones avanzadas por canal. No se fija precio ni se activa cobro.

## Verificación y límites operativos

Las pruebas dirigidas usan cuentas, mensajes, reservas y teléfonos sintéticos. Se comprueba lectura y reproducción local sin traspasar el contenido al historial del asistente, aislamiento ADMIN y participante, correcciones, caducidad por cambio de contexto, revalidación de destinatario y propuesta, envío con justificante, y apertura de un borrador de WhatsApp. La validación en dispositivo y contra DEV requiere confirmar que están servidos los contratos de recibos, negociación y mensajería ya versionados. En esta revisión no se accedió a datos reales, no se ejecutó ningún envío ni se aplicó SQL. La escucha directa en iPhone sigue ligada a #919 y su compilación DEV.

En las suites dirigidas de móvil y API pasaron 92 pruebas. Los cinco fallos de la suite ampliada de Comunicación se reprodujeron en la base `f5f1df4`, en los dobles de interfaz del asistente y de las herramientas de ubicación.
