# Aviso informativo transversal de GO IA

El aviso de limitaciones aparece durante dos segundos al abrir una entrada. La flecha en el encabezado lo vuelve a abrir con el texto completo y lo cierra desde el mismo control. Al abrirlo expresamente queda disponible hasta cerrarlo. El encabezado, el compositor y el panel de conversación conservan sus posiciones cuando el aviso aparece o desaparece. El texto se adapta al tamaño del sistema, informa del estado expandido y permite lectura asistida a petición.

## Entradas auditadas

| Entrada | Presentación del aviso |
| --- | --- |
| Cara dorada, Reservas, Comunicación, Calendario, ADMIN, Tableros, Espacios, accesos de herramientas | Presentación común de `GOChatScreen` y `BookingAssistantScreen`. Incluye los accesos de Espacios e incidentes y la alternativa de chat heredada. |
| Ayuda y Proponer mejora | Consulta de AYUDA en la misma presentación, con su borrador y confirmación originales. |
| Compras y Notas | Presentación común para el chat contextual. La consulta propia de Compras y el dictado directo del editor reutilizan el mismo aviso. |
| Empresa | La conversación de catálogo usa la presentación común. Los dos organizadores de catálogo usan el componente común junto a sus propios textos de autorización y revisión. |
| Editor de una propuesta antigua | El panel compacto de Landing reutiliza el aviso en su encabezado. La revisión de la propuesta conserva su confirmación. |
| Imprimir | Sin una pantalla ejecutable de GO IA en `origin/desarrollo` en la base `f5f1df4`. El PR #64 de Imprimir contiene la auditoría documental del Transfer Pack. |

Las nuevas entradas conversacionales deben usar una de las presentaciones comunes. Una pantalla con un encabezado propio puede reutilizar `GoAiLimitNotice` situando el control en la cabecera y el aviso en la parte superior de un contenedor existente. Los consentimientos, avisos de seguridad, textos legales y botones de confirmación siguen sus propios recorridos.

## Comprobación coordinada con PC1

La comprobación de solo lectura de `/status` en PC1:8090 no obtuvo conexión desde Cloud. El PR se publica sin reiniciar Metro, cambiar el checkout de PC1 ni intervenir en pilotos. En la copia de prueba ya asignada a 8090, comprobar primero la revisión que sirve y ejecutar estas verificaciones con datos sintéticos:

1. Abrir la cara dorada, Ayuda y Proponer mejora. Verificar los dos segundos, el cierre sin cambio de posición del compositor y la lectura voluntaria con la flecha.
2. Repetir en Espacios, Compras, Reservas, Empresa, Comunicación, Calendario y ADMIN. En catálogos verificar que los permisos y textos de autorización siguen presentes. Incluir Imprimir cuando la entrada esté disponible.
3. Repetir en vertical y horizontal, con teclado abierto y con el estado de voz visible. Alternar lateralidad, tema y tamaño de texto. En iPhone, usar VoiceOver para abrir, leer y cerrar el aviso.

TypeScript y las pruebas de componentes cubren el temporizador, sus reinicios, la navegación y los controles de consentimiento. En Chromium se comprobó el componente con React Native Web a 320×568, 390×844, 844×390 y 768×1024, con tema claro y oscuro, ambas lateralidades, ampliación de hasta el 150 % y un cambio simulado de altura por teclado. Esta prueba no sustituye la comprobación física de VoiceOver, teclado ni captura de voz. En la suite ampliada, los mismos 11 fallos se reprodujeron en la base `f5f1df4`.
