# GO Espacios · ajustes finales y papelera

Base física aprobada: `a1d01aa3dfd7042b7442f98e8875d3a44f0ccd52`. Checkpoint recuperable: `codex/checkpoint-spaces-final-ergonomics-20261202`. Trabajo exclusivo de la rama `codex/go-spaces-guided-capture-20261201`, PC1 8089, mismo Metro PID 5788; sin reiniciarlo.

## Cambios realizados

- Un único tamaño tipográfico medido para las ocho órbitas. Todas comparten peso 800, estilo, color y altura de línea. La medida del conjunto se ajusta al ancho de su palabra más exigente; ninguna etiqueta cambia de tamaño por separado. Sin ajuste automático individual por palabra.
- GO, los ocho diámetros y el radio circular se conservan. Se eleva el conjunto 100 puntos para despejar Planos/Fotografías de los flotantes inferiores. No se mueve el componente común, su lateral, su clave persistente ni la posición personalizada.
- Acciones principales de Mis espacios, Vídeos, creación, Incidencias y Planos acercadas a la zona inferior. Los títulos siguen arriba; los listados cortos se apoyan abajo y los largos permiten desplazamiento. Gestión pasa a la zona inferior del Landing interno.
- Estado/Orden comparten fila cuando cabe. Responsable/Estado y las fechas del formulario usan filas adaptables; el calendario de selección se amplía al abrirse. Los campos de descripción y texto largo conservan su anchura útil. El nombre del espacio deja de estirarse verticalmente para rellenar la pantalla.
- Las acciones inferiores reservan su lateral para convivir con Atrás/Cerrar. Papelera a la derecha para diestros, a la izquierda para zurdos, según la preferencia común de GO.
- La norma «Información arriba, acciones abajo, formularios ajustados a su función» queda incorporada en AGENTS.md para futuras intervenciones.

## Eliminación segura y recuperación

Se reutilizan `SwipeableRow`, `GoPressable` y el almacén persistente de selección/contexto de GO Espacios. Deslizar hacia la izquierda **solo revela** Eliminar. El icono de papelera y la acción revelada recorren la misma comprobación y confirmación; deslizar nunca elimina. Los controles devuelven su promesa, bloquean duplicados, muestran actividad y restablecen su estado al terminar.

Antes de confirmar y de nuevo al aceptar se consultan mediante las API autorizadas: catálogo, vídeos, cola local, expedientes de reconstrucción, modelos locales, incidencias, referencias privadas, borradores de fotos/documentos/planos y calendario común. Cualquier fallo de consulta bloquea la acción. Los borradores ilegibles no se interpretan como ausencia de datos.

Un espacio con grabaciones, modelos, incidencias, planos, documentos, fotografías o calendario no puede retirarse en cascada. Un vídeo vinculado a un expediente se conserva incluso si aquel falló. Los modelos locales no exponen todavía todas sus fuentes al catálogo móvil: por ello se bloquea conservadoramente la retirada de vídeos de un espacio que tenga esos modelos. Los avisos explican brevemente qué lo vincula.

**Alcance real de esta entrega:** papelera local recuperable, por cuenta y dispositivo, dentro del almacén existente. No borra filas ni archivos del servidor, no libera almacenamiento privado y no se sincroniza como eliminación global entre dispositivos. La confirmación informa expresamente de este alcance. El elemento retirado puede recuperarse desde «Papelera»; al restaurar se revalida el acceso al espacio. El contenido original no se mueve ni se recrea. Una captura pendiente en papelera queda excluida de «Reintentar carga», manteniendo su cola y su archivo para recuperación.

El backend actual solo ofrece borrado definitivo de medios, sin papelera de espacios compatible. Ese DELETE no se utiliza en este flujo. Una papelera global necesita ampliar el contrato/servicio en una intervención autorizada; no se ha desplegado infraestructura ni inventado confirmaciones del servidor para simularla.

## Verificaciones

- 54 pruebas dirigidas, incluyendo la prueba adicional de conservación de promesas del swipe común. Suite principal de 53 superada; prueba nueva y sus cinco regresiones del swipe superadas después. Las dos pruebas de fila y ciclo de vida se repitieron al adaptar lateralidad, sin fallos.
- Uniformidad real de estilos tras medidas de texto; forma circular y ocho radios iguales; separación de flotantes en los dos laterales a 280/320/390/430 píxeles, diferentes alturas; navegación y anclajes versionados conservados.
- Confirmación/cancelación, doble verificación, cambio de cuenta, fallo de consulta, nuevos vínculos mientras se confirma, persistencia al reabrir, recuperación y borradores ilegibles. Se han usado exclusivamente fixtures y almacenamiento en memoria para las pruebas de eliminación: ningún dato real ha sido eliminado.
- TypeScript móvil sin errores (`pnpm exec tsc -p tsconfig.json --noEmit`).
- Inspección visual del componente real con datos ficticios a 320/390/430 píxeles, en modo diestro y zurdo. Estado/Orden comprobados juntos en el panel inferior. El preview sustituye sensores, backend y reconocedor de swipe; no representa pruebas físicas de cámara o gestos en iPhone.
- No se ha alterado `SpaceModelReview.dom.tsx`, `SpaceSplatReview.dom.tsx` ni `SpaceFloatingNavigation.tsx`: visor, zoom, arrastre horizontal, pulsación prolongada y preferencia de navegación mantienen sus implementaciones aprobadas.

Evidencias locales: `%LOCALAPPDATA%\GO Espacios\final-ergonomics-20261202\` contiene capturas `right-320-390-430.png`, `left-320-390-430.png`, `compact-incidents.png` y la comprobación final `served-proof.json` del SHA incluido en el JavaScript de 8089. Log de pruebas: `%TEMP%\go-spaces-final-ergonomics-tests.log`.

## Publicación y revisión física

Checkpoint publicado únicamente en la rama aislada. MAIN, 8088, PC2/PC3, pilotos, datos privados y servicios productivos no se modifican. Sin reconstrucciones, envíos de vídeos ni consumo externo. El SALÓN y sus once grabaciones se conservan; no se ha importado ni procesado el nuevo vídeo pendiente.

Acceso: `exp://100.105.48.111:8089` → GO Espacios. Revisar tamaño uniforme, Planos despejado, Mis espacios/Vídeos con papelera, Incidencias con selectores juntos y controles inferiores en ambas lateralidades. Para revisar la confirmación basta abrir la papelera y cancelar sobre un elemento sin dependencias; los elementos vinculados deben mostrar el aviso de conservación. No es necesario eliminar ningún espacio o vídeo real.

Pendiente exclusivamente la aprobación física de estos ajustes y, como capacidad no incluida en el servicio actual, una papelera global entre dispositivos. No se declara implementada esa sincronización ni una eliminación física del almacenamiento.
