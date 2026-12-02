# Simplificación tras revisión física

Punto recuperable publicado: `6c07d2711c5ec2d45ab27767556bbccb6e67bf03`. Rama de checkpoint local `codex/checkpoint-spaces-physical-review-20261202`. Worktree limpio al empezar; Metro 8089 PID 5788. MAIN y 8088 protegidos.

## Cambios de flujo implementados

- Capturar: solo guía y cámara; tras guardar, continuar o finalizar. Importación, revisión, procesamiento e historial quedan en Vídeos.
- Visitar: elegir versión si hace falta y visitar, sin duplicar la cabecera del espacio. Visor amplio sin listados ni accesos a otras secciones. Una selección abre únicamente su formulario contextual y Atrás vuelve al visor.
- Incidencias: consultar, filtrar/ordenar, editar/resolver y abrir su ubicación sin obligar a pasar antes por el visor.
- Planos: planos privados y accesos explícitos al DEMO 2D/3D original, con sus motores y anclajes intactos.
- Calendario: dos vistas del mismo motor y los mismos registros; personal integrado o solo GO Espacios, con color fijo. Sin copias de eventos.
- Órbitas: distribución estrictamente circular, líneas naturales y palabras indivisibles; controles cerca del pulgar. El diámetro se calcula a partir de la distancia entre ocho círculos para mantener separación. No se estira la órbita en ningún eje. Flotantes comunes sin cambios de posición.

No se ejecutan reconstrucciones ni se modifican vídeos, modelos, anclajes, permisos, servicios o infraestructura.

## Resultado funcional

- Calendario conserva los mismos eventos y sus identificadores. Se puede alternar entre «Personal + Espacios» y «Solo GO Espacios», con filtro buscable por los espacios autorizados. Los eventos del módulo conservan el color violeta `#6554C0`. La vista independiente excluye entradas personales; no crea copias ni utiliza otro motor.
- Incidencias admite búsqueda, estado y orden por actualización, actuación prevista o prioridad. «Ver y editar» no descarga el modelo. «Ir al punto» conserva la versión y el anclaje existentes. El formulario contextual vuelve al visor o al listado de procedencia.
- La selección del visor abre un formulario separado. El visor conserva sus medidas explícitas de WebView, los gestos y la pulsación prolongada; no contiene un listado general ni accesos a otras funciones. Ayuda y precisión métrica están disponibles bajo demanda y en el formulario de ubicación.
- Planos permite abrir los motores existentes de Casa DEMO 88 m² en 2D o 3D y sus seis dependencias. Se identifica expresamente su carácter demostrativo. No se relacionan artificialmente sus coordenadas con las reconstrucciones privadas.
- Capturar presenta únicamente guía y cámara. El guardado original conserva su cola y sus errores; permite continuar o finalizar. Vídeos centraliza importación, reproducción, compartir, revisión, consentimiento, reconstrucciones y versiones anteriores. Se conserva el consentimiento específico antes de cualquier envío externo.
- El historial muestra la relación con el vídeo cuando el expediente tiene `source_media_id`. Las versiones locales siguen conservando sus metadatos de procedencia originales.

## Verificaciones técnicas

- 37 pruebas dirigidas superadas: rutas y Atrás, aislamiento de cuenta y espacio, apertura de vídeo distinta de compartir, edición/resolución sin abrir el modelo, selección espacial y regreso al visor, conservación de versión y anclaje, selección de los motores DEMO desde Planos, calendario sin copias, conexión de GO IA, captura guiada y preservación de originales.
- TypeScript móvil: `pnpm exec tsc -p tsconfig.json --noEmit`, superado.
- Prueba geométrica a 280, 320, 390, 430 y 768 píxeles: todos los centros orbitales tienen el mismo radio, los diámetros horizontal y vertical coinciden y no hay transformaciones que creen óvalos. Separación de los ocho controles y presencia del GO comprobadas en los anchos móviles.
- Inspección visual del componente real con datos ficticios y sin servicios externos a 320/390/430 píxeles: palabras completas y composición circular. La medida del texto se ajusta al ancho real de las palabras, sin partirlas.
- Los datos de pruebas de interfaz/API son fixtures explícitos: no constituyen una prueba de nuevas reconstrucciones, cargas privadas o modificaciones de datos productivos.
- No se ha ejecutado una batería general ajena al cambio ni se han reinstalado dependencias.

Evidencias locales (fuera de Git, sin subir archivos privados):

- `%LOCALAPPDATA%\GO Espacios\simplification-20261202\circular-320-390-430.png`.
- `%LOCALAPPDATA%\GO Espacios\simplification-20261202\served-proof.json`: comprobación final del manifiesto, raíz, commit incluido en JavaScript y fuentes realmente servidas por 8089. El SHA publicado se informa con esta entrega; el registro debe coincidir con él.
- `%TEMP%\go-spaces-simplification-tests.log`.

## Límites y pendientes

- La API de calendario utilizada proyecta las actuaciones y vencimientos existentes de incidencias. No se ha fabricado una entidad nueva para citas/tareas autónomas de GO Espacios. Su vista independiente no ofrece botones que creen inadvertidamente tareas personales ocultas. La creación personal permanece disponible en la vista integrada del calendario común.
- El catálogo móvil de modelos locales aún no expone la lista completa de hashes de vídeos que consta en el manifiesto privado de COLMAP. Se conserva esa procedencia; no se inventan asociaciones con vídeos. Su exposición completa en la interfaz requiere ampliar ese contrato, fuera de esta simplificación.
- La precisión métrica de las reconstrucciones sigue sin calibrarse. No se modifica la geometría ni se afirma calidad comercial nueva.
- Pendiente la revisión física de esta interfaz en iPhone: etiquetas circulares, captura/continuar/finalizar, importación en Vídeos, visor limpio y formulario, edición desde Incidencias, Casa DEMO 2D/3D y las dos vistas del calendario. La inspección web con fixtures no sustituye esta aprobación.

## Alcance de publicación

Publicación de checkpoint exclusivamente en `codex/go-spaces-guided-capture-20261201`. Sin integración en MAIN, despliegue, migraciones, cambios en 8088, PC2/PC3 o consumo de reconstrucción. PC1 8089 continúa utilizando el worktree existente y no requiere reiniciar un Metro que sirve correctamente las fuentes.
