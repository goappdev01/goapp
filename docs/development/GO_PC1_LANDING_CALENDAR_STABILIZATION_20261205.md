# Estabilización PC1: reserva, Calendario y PRÓXIMA VISITA

## Punto de partida real

La rama parte exactamente del checkout servido por PC1 8089, 18daba4d6be55e4d8e4edae56509b4704df67b8a, incorporando GO Espacios, Landing y las correcciones anteriores. No parte de un desarrollo antiguo que omita el Landing integrado. El checkout 8088 queda intacto durante esta intervención. No se modifican PC2, MAIN, desarrollo remoto, producción ni base de datos.

## Datos: una fuente de lectura para las tres superficies

El agregado de reservas actualiza empresas locales y registradas. Su getMyBookings usa Promise.all: un error al consultar una empresa registrada aborta la lectura completa, aunque otra empresa tenga una reserva confirmada y ya persistida. Antes el hook no publicaba nada hasta que finalizara ese agregado. Esto dejaba PRÓXIMA VISITA sin fichas mientras Calendario podía consultar directamente el documento conservado. Las pruebas anteriores de elegibilidad de una ficha añadida a memoria no cubrían este recorrido.

Ahora cada repositorio expone una lectura sin escrituras de sus reservas ya persistidas. El hook central verifica dos veces la identidad y publica esa proyección, con ID, servicio, establecimiento, profesional, fecha, hora y estado originales, antes de actualizar la red. Una actualización fallida no borra lo guardado ni fabrica datos. Calendario y Landing consumen las mismas entries de ese hook. Se mantiene la lectura de servidor, la invalidación por sesión/contexto y la autoridad exclusiva del motor de disponibilidad para comprometer una reserva.

El último estado guardado no se presenta como una comprobación nueva de disponibilidad. Si falla la actualización, Calendario muestra un aviso funcional breve indicando que se muestran las reservas guardadas. Se conserva el error de lectura y se puede reintentar mediante los mecanismos existentes. No se confirma ni se duplica una reserva por leerla. Pendientes, canceladas, eliminadas o pasadas no se convierten artificialmente en PRÓXIMA VISITA.

## Geometría: seguir la campana que se pinta

Se reproducen dos separaciones reales omitidas por las pruebas anteriores:

1. La traslación orbital guardada o arrastrada movía la campana pero no su referencia para paneles.
2. Al existir una fila adicional de acciones, el contenedor medía 100 puntos y los tres botones primarios se dibujaban en su fila superior, dejando otra fila entre ellos y la campana.

Se utiliza el borde pintado del control reminder, incluido su centrado visual dentro de la superficie táctil y su posición orbital real. La clave bell corresponde a NOTA y no se utiliza como sustituto de la campana. Los tres botones primarios ocupan la fila inferior; las acciones complementarias se sitúan por encima cuando necesitan otra fila. El borde inferior de los tres botones queda a 6 puntos del borde superior de la campana. No se sube la campana.

El hook orbital comunica su posición restaurada/final y los paneles siguen el movimiento vertical en la UI sin reconstruir todo el Landing en cada fotograma. Se conserva la transformación original del contenedor y toda su superficie táctil. Las fichas conservan el origen inferior y el desplazamiento solo cuando exceden el espacio disponible. El cálculo de controles fijos mantiene su referencia anterior para que ADMIN, QR, HUMANITY y navegación no se recoloquen al cambiar los paneles.

## Evidencia visual

![Comparación técnica de componentes reales](evidence/landing-stabilization-render.png)

Render local de los componentes reales de botones, con una misma campana en las mismas coordenadas y una posición guardada de ejemplo. No es una captura del iPhone ni una validación física. Compara el código anterior publicado con el corregido, con la fila adicional de acciones. No contiene datos de usuarios.

## Verificaciones

- Prueba integrada con repositorio real y almacenamiento ficticio, sin crear una ficha de antemano: servicio → profesional → disponibilidad → hora → HOLD → confirmación persistida → callback real → hook común → misma ficha en Calendario y PRÓXIMA VISITA. Una empresa registrada del mismo catálogo falla de forma explícita durante la actualización. Se conservan una reserva y una ficha; las identidades y coordenadas temporales coinciden. Al cambiar de cuenta desaparecen de ambas superficies.
- Pruebas del buscador real desde selección/Guardar hasta confirmación, navegación y reapertura; no confirmación automática con pendiente, error o ausencia de ficha guardada.
- Pruebas originales de centrado, fechas/horas, pulso/glow y aparición tardía de fichas; no se modifica AgendaOperativa ni se crea una animación nueva.
- Matriz de botones efectivamente dibujados, no solo contenedores: iPhone pequeño/grande, ambas lateralidades, traslación restaurada y fila adicional. Gestos, preferencias por tamaño, cancelación y recuperación sin reescribir posiciones.
- 60 combinaciones del estado anterior comparadas por huellas: geometría orbital/campana, navegación, HUMANITY, ADMIN y QR permanecen idénticos, también con traslación restaurada. La referencia se obtiene del código de 18daba4d, no de valores inventados.
- TypeScript móvil contra los contratos de esta rama. El worktree de pruebas reutilizaba dependencias enlazadas del 8088: para verificar GO VISUAL se utiliza temporalmente su contrato api-zod propio y las dependencias ya instaladas de 8089; no se reinstala ni se cambia la configuración de los Metros.
- La suite histórica landing-panel-commands conserva cuatro aserciones/fixtures antiguos que también fallan contra 18daba4d: comparación textual CRLF del wrapper de autenticación, ubicación histórica de HUMANITY, transporte que esperaba un toast en vez de acción y un fixture sin supportLayoutRect. Se contrastaron sin sobrescribir fuentes ni cambiar esas aserciones. No se presenta la batería global histórica como completamente verde.

Las reservas y datos de pruebas son ficticios; no se realizan reservas reales ni llamadas de pago. No se alteran vídeos, modelos, incidencias, almacenamiento ni permisos. Las dependencias publicadas de PR #85–#89 se conservan; esta rama integrada va hacia desarrollo sin merge automático.

## Criterio de entrega pendiente

Publicar y comprobar el SHA y las fuentes efectivas de 8089, incluyendo el hook común, repositorio, comandos y viewport; mantener la configuración DEV y los procesos actuales. El propietario debe confirmar en iPhone: reserva ficticia → animación/ficha de Calendario → Landing/PRÓXIMA VISITA → cerrar/abrir GO; botones inmediatamente sobre la campana; apertura/cierre y desplazamiento. No declarar cierre ni continuar otras tarjetas hasta su aprobación física expresa.

## Ajuste superior tras la aprobación física de 68817762

El propietario confirma que PRÓXIMA VISITA aparece y el anclaje inferior es correcto. Este ajuste posterior es exclusivamente geométrico; no vuelve a modificar reservas, Calendario ni persistencia.

La lectura del espacio disponible conservaba panel.y como techo aunque ese valor ya incorporaba una reserva de todo el ancho para controles laterales. El renderer acotado ignoraba los obstáculos laterales de adaptiveBody. Ahora el techo se obtiene del límite seguro real, el título y el teclado/contexto existente; no del alto del marco virtual ni del techo histórico de la ficha. El anclaje inferior sigue siendo exactamente el mismo.

La cabecera se mide separadamente y puede ocupar la franja libre junto a HUMANITY y Ajustes, con márgenes laterales calculados solo cuando se solapan sus intervalos verticales. El cuerpo de ancho completo y todas sus operaciones quedan debajo de las huellas superiores protegidas. Se conserva el espacio del accesorio azul sin moverlo. No se estrecha ni desplaza el sistema orbital. Las reservas históricas del QR superior no entran en esta nueva medición: se utilizan las huellas pintadas de HUMANITY, navegación y la protección del accesorio superior en coordenadas de la superficie actual, evitando reservar dos veces la zona segura. La ficha conserva su alto natural cuando cabe; si no cabe en la zona realmente libre, un único scroller de cuerpo y operaciones permite acceder a todo el contenido, con cabecera visible. No se ocultan botones para aparentar que cabe.

PRÓXIMA VISITA, PRÓXIMA TAREA y CAMBIOS PROPUESTOS comparten esa medición. ACCIONES utiliza la misma capacidad geométrica para el cuerpo completo: se retira el sublímite fijo de 80 puntos en sus detalles, y su desplazamiento solo se habilita cuando la altura medida supera el marco seguro. No cambian los handlers ni estados de las actuaciones.

Validación dirigida: 91 pruebas correctas (landing-upper-capacity, landing-bell-anchor, landing-stabilization-render, landing-adaptive-next-card y landing-adaptive-panels). El nuevo caso reproduce una ficha completa de 386 puntos que antes heredaba un límite de 280 pese a existir 450 puntos hasta el límite seguro; conserva todas sus operaciones sin scroll cuando cabe. Se comprueban espacios globales/virtuales, traslación guardada, iPhone y tablet, ambas lateralidades, cabecera junto a controles, contenido largo, cambio de tamaño, cancelación de pulsación tras arrastre y ACCIONES con escalado de texto. La matriz de 60 geometrías aprobadas sigue idéntica. Medidas nativas inyectadas en harness: estas pruebas no sustituyen una captura física ni la tipografía/Yoga de iOS.

Los fixtures heredados se actualizan para resolver los imports actuales, el contexto nextPanelKind y medir el cuerpo excluyendo la cabecera ahora fija. No se cambian los criterios funcionales. Se mantiene la limitación ya documentada de la batería global histórica: durante esta comprobación las aserciones antiguas de landing-completion-anchor sobre el texto de feedback también resultan incompatibles con la implementación previa, y su fixture completo no resuelve landingResponsiveLayout. No se modifica esa lógica ni se declara toda la suite histórica verde; ACCIONES tiene una regresión nueva aislada en landing-upper-capacity.

Pendiente: comprobar físicamente en PC1 8089 los cuatro paneles con una ficha corta y otra extensa, confirmar el aprovechamiento superior y que Ajustes no tape información. No continuar tarjetas hasta aprobación expresa. 8088, GO Espacios, producción, base de datos y PC2 quedan intactos.

## Corrección de la captura física posterior a 9b81dabf

La captura del propietario muestra una ficha con acciones recortadas y espacio superior libre: la validación técnica anterior no bastaba para considerar resuelta la geometría física.

Se detecta que landingUpperPanelControls reservaba siempre HUMANITY, mientras su JSX solo lo dibujaba bajo fullLandingArchitecture y otras condiciones. Un usuario autorizado puede ver ADMIN sin estar en esa vista, por lo que ambos hechos no son equivalentes. Ahora una misma variable landingHumanityVisible gobierna el render y su reserva. Se retira también el rectángulo hipotético del accesorio de configuración: no se reserva una posición que no se ha medido ni se mueve el botón azul de Expo Go.

El desplazable medía mediante onContentSizeChange y tenía solo maxHeight. Ahora se mide además el grupo intrínseco completo, incluyendo todas las operaciones, mediante onLayout de un View sin contracción. Se asigna al viewport la altura explícita mínima entre ese contenido medido y el espacio realmente disponible. La ficha desbordada alcanza así el techo seguro sin depender de que el padre absoluto le conceda un alto intrínseco. Al reducir contenido o ampliar pantalla recupera su alto natural y desactiva scroll. No se elimina ninguna operación ni se estira ficticiamente su contenido.

93 pruebas dirigidas correctas y TypeScript móvil correcto. Dos regresiones añadidas: modo sin HUMANITY visible aunque la cuenta esté autorizada; y medición del grupo completo que fuerza al viewport a ocupar exactamente la capacidad hasta el límite seguro, reajustándose cuando cambia pantalla o contenido. Las medidas siguen inyectadas en harness; no se presentan como una ejecución de Yoga/iPhone. Campana, órbitas y botones inferiores mantienen sus posiciones y las 60 geometrías aprobadas permanecen iguales. Reservas, Calendario, persistencia y GO Espacios no cambian.

Pendiente validación física del resultado actualizado. El control flotante nativo de Expo Go no se reposiciona; su posición arrastrable no se considera un rectángulo conocido de GO.
