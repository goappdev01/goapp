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
