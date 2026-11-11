# GO Puente V2 aislado

La cabina V2 se publica como entrada optativa `/v2` en el panel local y
`/remote/v2` tras Tailscale Serve. No sustituye `/` ni `/remote`, ni arranca la
fábrica. El código del repositorio no cambia por sí mismo el proceso 8765 que
está en ejecución en Windows; su despliegue requiere una transición controlada.

`orbit_v2.py` guarda únicamente la distribución y los nombres visibles en la
SQLite local del puente, bajo la identidad firmada del propietario. Las
operaciones de Fábrica y Trello siguen sujetas a las autorizaciones de V1.
Mover, añadir o quitar un acceso no ejecuta trabajos ni concede permisos.

El panel de Fábrica en V2 reutiliza la revisión de lote y el ticket de
confirmación de V1. PLAY solo presenta primero el plan, las omisiones y las
renovaciones; la ejecución requiere la confirmación expresa del propietario.
PAUSE y STOP conservan sus causas distintas y exigen confirmación. La
distribución orbital no modifica estas autorizaciones.

El módulo Expo distingue 8088 principal de 8089 fijado. Los enlaces usan las
comprobaciones actuales del puente y caducan. «Comprobar código servido» ejecuta
una comparación de solo lectura entre el bundle iOS y el commit esperado. El
resultado no equivale a una apertura física en iPhone. Si Metro no escucha,
V2 presenta el fallo; no intenta iniciar procesos Windows.

La guía del núcleo GO es local y determinista: consulta el mapa vigente, da
órbita y posición y remite a la revisión de Fábrica para operaciones con efectos. No envía
datos ni preguntas a modelos. Un copiloto conversacional con ejecución de
acciones necesitaría un contrato separado de permisos y privacidad.

La transición a 8765 debe realizarse cuando no interfiera con la recuperación
manual de Metro. Hasta entonces V1 sigue siendo la interfaz efectiva.
