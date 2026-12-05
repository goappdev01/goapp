# GO IA · Filtro de instrucciones operativas (#924)

La ficha de desarrollo de GO Tableros conserva cada versión y su copia original.
Junto a ella, un ADMIN autorizado de la cuenta titular puede pulsar **Revisar
instrucciones para copiar** y ver el resultado antes de copiarlo. El recorrido
termina en el portapapeles. La vista previa se descarta al cambiar de versión o
de sesión y la copia comprueba de nuevo el acceso ADMIN.

El servicio central `POST /api/central-assistant/instructions/review` recibe
solo el texto seleccionado. Reutiliza la comprobación de identidad y membresía
ADMIN de GO, rechaza campos adicionales y devuelve una respuesta no cacheable.
Opera en memoria sobre un máximo de 12.000 caracteres. No carga el historial,
consulta herramientas, llama a un proveedor de IA, guarda el texto ni accede a
integraciones externas.

## Decisiones del filtro

- Conserva las frases originales, el orden, la puntuación y los finales de línea
  de los fragmentos que quedan. El algoritmo solo elimina fragmentos completos.
- Reconoce algunas frases autónomas de presentación, notas personales de uso
  y menciones de Trello sin referencia operativa. Suprime duplicados inequívocos
  de metadatos o prohibiciones dentro del mismo tramo.
- Puede retirar un correo o teléfono personal explícitamente marcado en un
  párrafo independiente como «Dato privado ajeno a la tarea». Si la necesidad
  de un dato es ambigua, el texto queda para revisión.
- Mantiene las referencias de Trello con identificadores, las autorizaciones
  A–D, las excepciones, los procedimientos de publicación, las validaciones,
  los pasos repetibles, el código delimitado y las citas.
- Informa de contactos reconocibles para que el autor compruebe su necesidad
  antes de copiar. Si detecta una posible credencial, bloquea la copia
  revisada. La detección es deliberadamente limitada y la vista previa sigue
  siendo el punto de revisión del texto libre.
- La interfaz indica caracteres ahorrados. La prueba usa datos ficticios y no
  mide tokens de un modelo ni un ahorro de facturación.

## Integración con preferencias y entorno

El motor de preferencias operativas #922 aún no ofrece en `desarrollo` un
contrato que pueda consumir el filtro. El adaptador
`reviewWithApprovedInstructionPreference` recibe un resolvedor de reglas
aprobadas. El futuro motor resuelve la rama pertinente para la cuenta, el
módulo y el destino. El adaptador comprueba activación, aprobación, fuerza
11–99 sin múltiplos de diez y vigencia. Si falta una regla válida, devuelve
ausencia de revisión automática. Si falla la consulta, el error queda en manos
del módulo llamante. La edición y la aprobación persistente pertenecen al
motor central de preferencias.

La revisión manual puede ejercitarse sin esa dependencia. La variable de
servidor `GO_AI_INSTRUCTION_REVIEW_ENABLED` queda desactivada por defecto.
Su habilitación se reserva al servidor DEV autorizado. La revisión manual
usa la API de GO existente con URL por entorno. La entrega de esta tarjeta
es de código y pruebas, sin migraciones SQL ni cambios de datos.

Para la comprobación física queda abrir una ficha propia con una versión
sintética en DEV, comparar el original y la vista previa, comprobar la copia
explícita, el bloqueo de credenciales y la retirada del acceso al cambiar a
otra cuenta. La versión servida y la prueba en iPhone quedan pendientes de
una publicación DEV autorizada.
