# GO App: respuesta a las acciones

Toda acción interactiva de GO debe confirmar visualmente la pulsación de inmediato. Si tarda, el mismo control debe mostrar actividad desde el primer instante, impedir una segunda ejecución mientras siga pendiente y recuperar su estado al terminar. Los errores deben explicarse en el contexto de la acción y permitir un reintento seguro; nunca se debe comunicar éxito antes de confirmarlo.

En React Native, usar el componente común `artifacts/go-app-mobile/components/ui/GoPressable.tsx` para controles nuevos y para los que se adapten. Devolver la promesa desde `onPress` para que el componente pueda bloquear duplicados y mostrar actividad. Si la operación gestiona su propio estado, conectar ese estado a `busy` y conservar sus mensajes de error específicos. Mantener el efecto de pulsación sin cambiar las dimensiones ni la posición del botón.

Extender esta regla a otros módulos al intervenir en ellos, respetando sus flujos y el trabajo concurrente. La aplicación inicial en GO Espacios no autoriza cambios indiscriminados en los demás módulos.

# Ergonomía GO y TESO SYSTEM

Información arriba, acciones abajo y controles cerca del pulgar, respetando la lateralidad configurada. Formularios ajustados a su función: agrupar selectores compactos cuando haya anchura, conservar campos amplios para textos largos y permitir desplazamiento. Mantener la geometría circular del sistema orbital y una tipografía uniforme dentro de cada nivel. Los flotantes comunes mantienen Atrás encima de Cerrar en su lateral; desplazar el contenido si necesita separación, nunca cambiar automáticamente el lateral ni la posición personalizada.

Los flotantes ocupan únicamente una zona lateral semitransparente, nunca una franja horizontal de exclusión. Aprovechar el espacio inferior contiguo en ambos modos de lateralidad; no elevar todo el conjunto orbital para evitar un solapamiento periférico leve autorizado, siempre que el texto continúe legible y quede superficie suficiente para pulsar la órbita. Las fichas se desplazan por encima de los filtros inferiores, que deben seguir accesibles.

Los listados interactivos cortos se agrupan desde abajo, inmediatamente encima de sus controles, y crecen hacia arriba al añadir elementos. Mantener el título arriba y permitir desplazamiento cuando no quepan. No invertir los datos ni el criterio de ordenación para cambiar el origen visual del listado.

# Fidelidad espacial de GO Espacios

Se pueden estimar superficies incompletas, identificándolas como estimadas y sin atribuirles precisión métrica. No alterar la distribución observada, la posición u orientación del mobiliario, puertas ni ventanas. Vincular cualquier elemento modelado a evidencia visual localizada; si la ubicación no está comprobada, conservarla pendiente en vez de inventarla. Las versiones retiradas de la presentación se ocultan de forma recuperable: conservar sus originales, modelos, datos técnicos e incidencias y el acceso a la versión exacta desde una incidencia.

# Navegación orbital y pantalla completa de GO Espacios

La entrada sectorial, los sectores y las áreas funcionales utilizan GO central y satélites configurables mediante el componente orbital común existente. Adaptar el número de satélites a las acciones reales; conservar los círculos sin deformaciones, los nombres completos y la tipografía uniforme. No sustituir esta navegación por cuadrículas o menús administrativos salvo instrucción expresa del propietario.

Trabajar a pantalla completa. Perfil, promoción, vivienda y otros selectores de contexto se abren bajo demanda y se cierran tras elegir, conservando el contexto autorizado. No reservar paneles inferiores permanentes para selectores. GO IA, espacios guardados, calendario y actividad se integran en navegación compacta. Los formularios se reservan para introducir o editar información. Mantener las optimizaciones de carga y los motores existentes.

# Cierre común por degradado

Las ventanas que incorporen el degradado de cierre deben reutilizar GoScreenCloseSurface y GoScreenCloseGuide. Calendario utiliza el mismo createScreenCloseGesture como padre. No crear umbrales, reconocedores ni zonas táctiles independientes. Las ventanas susceptibles de cierre heredan el sistema mediante GoScreenModal/OwnerContextModal; sus áreas a pantalla completa utilizan GoScreenCloseSurface y sus herramientas GoToolPanel. Conservar su diseño y los botones de navegación.

El gesto comienza en toda la extensión medida del degradado y requiere un deslizamiento deliberado hacia abajo: screenCloseDistance calcula el 25 % de la altura de la ventana, entre 180 y 260 puntos. No exigir velocidad. Un contacto cierra una sola ventana; cancelar eventos antiguos, multitáctiles o interrumpidos y devolver el control al scroll cuando corresponda. Conservar explícitamente touchHistory al adaptar eventos nativos.


# Norma transversal de ventanas — PC1, PC2 y PC3

Toda ventana nueva utiliza GoScreenModal y un onRequestClose contextual. El degradado y el gesto de Calendario se incorporan automáticamente; no importar Modal de react-native fuera del presentador común, el adaptador original de Calendario o la recuperación de errores documentada. No copiar PanResponder ni umbrales por pantalla. Las páginas sin Modal usan GoScreenCloseSurface automatic; las herramientas usan GoToolPanel con onGradientClose y closeGestureEnabled. Conservar exactamente el reconocedor, el degradado y el umbral aprobados de Calendario.

El gesto solo actúa en la ventana superior. Debe llamar a la misma acción de retroceso que la flecha, conservando confirmaciones y borradores. Deshabilitarlo durante una escritura o captura crítica mediante closeGestureEnabled; no usarlo como cancelación implícita de una operación económica. Un teclado o confirmación que mantenga abierta la ventana no puede bloquear futuros gestos. Remedir al finalizar la presentación nativa, sin demoras artificiales. No mover controles ni alterar geometrías para resolver el gesto.

Antes de publicar: node scripts/check-go-window-close.mjs y las regresiones de cierre. Generar el inventario con --write cuando cambien ventanas. Las excepciones técnicas y los gestos de navegación horizontal/colapso interno aprobados se documentan en el inventario; no autorizan reconocedores verticales nuevos. CI rechaza ventanas incompatibles. La validación técnica no sustituye la comprobación física en iPhone.
