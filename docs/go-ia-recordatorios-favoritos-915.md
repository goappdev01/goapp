# GO IA · Recordatorios y Favoritos (#915)

## Qué comparte con GO

| Operación | Implementación reutilizada |
| --- | --- |
| Crear un recordatorio puntual | Registro GO y mismo guardado que RECUÉRDAME. Un aviso se programa a la hora indicada o con la anticipación acordada. |
| Consultar, cambiar la anticipación, aplazar o cancelar | Avisos del registro GO, misma identidad de ficha y misma cola del sistema operativo. Los cambios sobre notas de Calendario pasan por Notas Unificadas. |
| Completar un recordatorio vencido | Registro de resolución de Agenda. |
| Guardar, consultar y organizar listas | Modelo de Compras, sincronización por cuenta, contexto y revisión, y catálogo existente. Eliminar un producto de la compra activa conserva su ficha de catálogo. |
| Guardar listas y productos en Favoritos | Favoritos de producto existentes y marca opcional en el documento de cada lista. Mis listas indica los favoritos de ADMIN. |
| Separar compra activa, deseo e idea | La selección activa sigue significando que el producto está en la lista de compra. El deseo y la consideración quedan fuera de esa selección. |
| Priorizar y presupuestar | Orden existente dentro de cada categoría. El presupuesto guarda el importe y su moneda. La estimación consulta precios guardados y cuenta los productos sin precio. |

El asistente muestra cada cambio y espera «Confirmo este cambio». «Cancela» descarta la propuesta. Puede pedir los datos que faltan o una hora inequívoca. Por ejemplo, después de «Recuérdame mañana a las cinco llamar a Gregorio y avísame media hora antes», se puede responder «17:00» antes de confirmar. Las búsquedas y el borrador de compra no crean listas ni escriben antes de la confirmación.

El servidor verifica la pertenencia ADMIN activa mediante el contrato existente y el cliente conserva el contexto real de la cuenta. Las mutaciones de Compras usan su endpoint autenticado y verifican la revisión. Los recordatorios quedan en el registro local y el sistema decide si permite programar el aviso según permisos, zona horaria, horario silencioso y preferencias. Las listas usan la sincronización privada ya existente. Los deseos, el presupuesto y los recordatorios no se envían a proveedores de IA ni generan pedidos. La ficha de Compra mantiene intacto el flujo explícito de compartir.

## Límites y compatibilidad

- El programador actual de GO crea solicitudes puntuales. La recurrencia personal requiere acordar por separado su persistencia, límites y edición de series. La petición recurrente devuelve el límite y permite solicitar el próximo aviso individual.
- Las reservas, Tableros y fichas compartidas siguen en sus flujos. Para reprogramar una tarea con horario complejo se conserva su edición en Agenda. #916 sigue en su PR independiente y ambos recorridos comparten las fichas del registro GO.
- No se requiere migración SQL para el alcance entregado. Los metadatos de Compras son opcionales en el JSON privado v1. El control de ADMIN de la API reutiliza la membresía existente. La política de Supabase conserva el aislamiento por propietario. Una exigencia futura de comprobar la membresía dentro del RPC directo requeriría que Nelson revise un cambio de política.
- Expo Go admite el recorrido escrito, la síntesis disponible y las notificaciones **locales** de `expo-notifications` con sus permisos. La compilación de Expo Go excluye el reconocimiento directo de voz que comprueba GO. Una compilación de desarrollo iOS con el reconocedor y el idioma del sistema habilita esa vía cuando el dispositivo los admite. La conversación continua se valida por separado en #919 y su PR #81.

## Verificación física pendiente

Las pruebas sintéticas verifican el guardado, el cálculo de las anticipaciones, el registro y retiro en la cola simulada, el rechazo de permisos y la revisión de Compras. La confirmación del registro por la API nativa indica **programación**, no una entrega. En un teléfono de prueba hay que verificar un aviso cercano con permiso concedido y otro con permiso denegado, cerrar la app, comprobar la recepción y repetir con horario silencioso, aplazamiento y cancelación. Para la vía oral, usar el mismo caso en la compilación DEV de #919 y comprobar que el texto reconocido genera la misma propuesta.

En las suites ampliadas se reprodujeron los mismos 21 fallos de `landing-support.test.mjs` en la base `f5f1df4`. Los fallos incluyen la ausencia del doble de almacenamiento seguro en el simulador de alarmas y expectativas antiguas de AYUDA. La verificación dirigida usa el programador real con una cola del sistema simulada.
