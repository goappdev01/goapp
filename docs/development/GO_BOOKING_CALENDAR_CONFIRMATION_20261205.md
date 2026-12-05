# Confirmación de reservas y revelado en Calendario

## Causa verificable

En ADMIN se ofrece el repositorio de reservas del propietario, pero useCustomerBookings solo se habilitaba en USER. La pantalla cliente recibía explícitamente customerBookings.entries (vacío), sustituyendo con ese array vacío la lectura de las reservas que DemoCustomerCalendar ya conserva y observa desde el repositorio. La ficha y su resaltado no podían aparecer, aunque la reserva estuviera persistida. Además, el callback tras confirmar se omitía al utilizar un repositorio inyectado; la navegación a la ficha dependía exclusivamente del botón OK posterior.

La llamada de useCustomerBookings con esta restricción procede del historial previo de reservas (aa5c1379); los cambios recientes de presentador/fechas no editaron esa condición. Ambos Metros contenían la misma conexión. No se atribuye el fallo a la geometría del Landing ni se afirma haber inspeccionado reservas privadas reales del teléfono.

## Recuperación de lo existente

- ADMIN únicamente habilita la proyección del repositorio del propietario ya autorizado, cargado y de su misma identidad. USER conserva su vía actual; BUSINESS y otros propietarios no obtienen acceso nuevo. Las verificaciones de identidad del hook no cambian.
- DemoCustomerCalendar vuelve a leer y observar su propio repositorio persistido, sin sustituir sus fichas por un array vacío de otra proyección deshabilitada. No se duplica almacenamiento, calendario ni motor.
- El acceso de reservas del Landing/Calendario activa openCalendarOnConfirmation: tras la respuesta autoritativa confirmada y su guardado se reutiliza el mismo destino que utilizaba OK. El callback refresca la fuente transversal y la navegación utiliza el ID exacto, fecha y hora de la ficha existente. No se crea otra reserva ni una tarea sustitutiva.
- La acción OK queda como reintento de navegación con GoPressable, bloqueo de pulsaciones y error contextual. Si falta la ficha local guardada no se fabrica una a partir de la selección. Los estados pendientes conservan su identificación y no disparan la transición automática de éxito.
- Los usos del buscador que no activan esta opción conservan su resumen y confirmación existentes. No se toca el funcionamiento de otros pilotos.

## Animación exacta recuperada

El historial publicado 946d1968 ya contiene el glow y pulso de borde de AgendaOperativa. 66d9deaf conserva esos parámetros y vincula su inicio a la ficha exacta y sus medidas nativas. Se reutiliza directamente ese mismo código actual; AgendaOperativa.tsx no se modifica.

Glow: subida 350 ms, permanencia 800 ms, bajada 700 ms. Borde: subida 200 ms, permanencia 200 ms, bajada 200 ms. Se conserva el desplazamiento animado al registro medido. No se introduce una animación, un temporizador de espera o un efecto de éxito nuevo. Sin registro visible/medible no empieza el resaltado. La prueba registra las llamadas reales del componente y exige estos mismos parámetros y una única ejecución.

## Pruebas y alcance

- Buscador real con controles nativos y almacenamiento ficticios: servicio, Guardar, profesional, hora, confirmación doble, navegación automática al ID persistido y cierre/reapertura del documento. Una reserva, una ficha y una transición. Se verifican servicio, establecimiento, profesional, fecha, hora y estado.
- Fallo de confirmación, resultado pendiente y ausencia de ficha persistida: ninguna apertura automática ni éxito ficticio; incidencia visible y recuperación de navegación sin repetir la reserva.
- Matriz USER/ADMIN/BUSINESS, propietario ajeno, autorización pendiente y repositorio ausente; lectura y mutaciones del hook mantienen aislamiento por identidad.
- Proyección inmediata elegible para PRÓXIMA VISITA. Calendario diario/semanal/mensual, ficha que llega tarde, medidas cero, cancelación por navegación manual y glow histórico único.
- Persistencia y recarga del repositorio y calendario; las pruebas no escriben datos privados ni generan reservas reales.
- TypeScript móvil y pruebas dirigidas; no se presenta la batería global histórica como completamente verde (fallos heredados documentados en la corrección anterior).

Sin cambios de esquema, API, producción, PC2, MAIN, vídeos, modelos o incidencias. Rama y PR hacia desarrollo, sin integración automática. Pendiente comprobación física nativa en iPhone: confirmar una reserva ficticia en PC1 8089, observar su ficha y resaltado en Calendario, volver al Landing y revisar PRÓXIMA VISITA cuando la fecha sea futura; cerrar y reabrir Expo Go para comprobar que se conserva. Verificar también 8088.
