# PC2 · Restaurantes 04 · Reserva por comensales y mesa

## Alcance y entorno

Rama `codex/pc2-restaurant-table-04-20261205`, nacida de `origin/desarrollo`
`82d8cae00c19d6e542418baf0b347585bd37590b`. PR exclusivamente a desarrollo.
MAIN y producción excluidos; sin datos reales, cobros ni IA de pago. PC1/PC3 no
intervenidos. Actualización 06/12: después del rechazo inicial y la revisión,
el propietario autorizó expresamente los dos cambios de reglas. La migración
revisada ya está aplicada y verificada exclusivamente en Supabase DEV. La revisión
segura y las comprobaciones de activación se detallan en
[GO_RESTAURANT_TABLE_MIGRATION_SAFETY_20261206.md](GO_RESTAURANT_TABLE_MIGRATION_SAFETY_20261206.md).

## Causa y reutilización

El flujo anterior exigía un servicio, ofrecía profesionales y asignaba la primera
mesa adecuada en SQL. `bookings.service_id` era obligatorio. El plano cliente
del editor no constituía un selector de mesas para la reserva canónica.

La ampliación reutiliza `public.bookings`, `business_settings.payload.floorPlan`,
los IDs del plano, `go_booking_timeline_private.create_booking`, sus claves
idempotentes, el bloqueo transaccional común por negocio/cliente, los recibos y
el mecanismo de propuestas. No hay otra tabla de reservas, catálogo ficticio,
calendario, profesional ni servicio creado para una mesa.

El componente existente `FloorElementView` se reutiliza sin cambiar su dibujo ni
sus gestos del editor. La vista de selección no modifica posiciones/dimensiones;
incluye una alternativa accesible en listado para planos extensos.
Tras incorporar la consolidación #112, también reutiliza `visualSurfaceLayout`
del motor GO VISUAL v1 para el ajuste del lienzo. No crea ofertas visuales ni un
documento comercial ficticio para representar las mesas ya configuradas.

## Contrato y migración para Nelson

Archivo generado con el CLI oficial Supabase 3.5.0, comando local `migration new`:
`artifacts/api-server/supabase/migrations/20261206003718_restaurant_table_selection_v1.sql`.
El archivo de revisión se creó inicialmente como `20261205225933_...`; después
de la aplicación autorizada se alinea con la versión `20261206003718` registrada
por el conector en DEV, sin cambiar sus bytes SQL. Nunca aplicado a producción.

Es una transacción autocontenida sobre las dependencias existentes; falla si no
están instaladas. Requiere las revisiones vigentes de timeline, fases, huecos,
calendario/excepciones, multi-service, capacidad de restaurante y membresías ADMIN.
Varias bases históricas de estos contratos aún figuran como drafts en el repo:
Se han contrastado las definiciones realmente instaladas en DEV y probado sus
cuerpos exactos en PostgreSQL nativo aislado. No se instalan drafts por separado.

Cambios estructurales:

- `service_id` admite NULL exclusivamente para la forma canónica de reserva por
  mesa, con condiciones verificadas por el compilador/trigger. Se conserva la
  restricción de servicios para otros sectores y el contenido de las filas previas.
- Se amplía la restricción de snapshot para una secuencia vacía real de servicios,
  importe desconocido y profesional nulo; nunca minutos/precios de platos ficticios.
- El compilador previo queda privado, sin permisos directos, y recibe intactas las
  peticiones con servicios. La nueva rama acepta únicamente un restaurante
  verificado, con reservas habilitadas y un actor ADMIN efectivo.
- Los recibos comunes usan LEFT JOIN para conservar las reservas sin servicio.
- La asignación antigua queda en un trigger privado separado para las filas con
  servicios. La mesa seleccionada se mantiene durante la negociación posterior.

Configuración interna opcional en el documento existente:

```json
{"restaurantBooking":{"version":1,"durationMinutes":105,"bufferMinutes":15,
  "shifts":[{"from":"14:00","to":"16:00"},{"from":"16:00","to":"18:00"}]}}
```

Es un ejemplo exclusivamente de prueba, no una configuración aplicada a negocios.
La duración se introduce explícitamente desde Política de reservas del asistente
existente (ADMIN, Restaurante). No se deduce de nombres Comida/Cena ni se inventa.
Los turnos son reglas internas opcionales, nunca servicios elegibles. La misión
03 puede ampliar la edición de estas reglas sobre el mismo contrato. Una empresa
sin turnos utiliza su duración y horarios existentes. Sin duración configurada se
informa del requisito, sin reservar ni crear servicios.

Los términos aceptados se conservan en `timing_snapshot.restaurantTerms`. Los
cambios de fecha reutilizan la negociación y no reescriben el horario anterior
hasta su aceptación. El buffer ocupa la mesa entre reservas; la salida mostrada
nunca excede el fin de ocupación confirmado. No se combinan varias mesas por
reserva: se conserva el contrato existente de una mesa y su ID.

Rutas autenticadas, con `requireAdmin` real y comprobación SQL independiente:

- `GET /api/supabase/restaurant-tables`: comensales + día; con instante devuelve
  geometría pública mínima y estados para esa franja, sin datos de otros clientes.
- `POST /api/supabase/bookings/restaurant-table`: ID de mesa, comensales, instante,
  snapshot revisado y clave de petición. Vuelve a compilar dentro de la transacción.
  No acepta profesional, servicios, otro cliente, precio ni capacidades del móvil.

Las modalidades económicas no habilitadas se rechazan sin cobros. La política de
aprobación manual guarda `PENDING`; la automática guarda `CONFIRMED`. El cliente
solo muestra éxito tras validar el recibo persistido.

## Privacidad, compatibilidad y recuperación

No se cambian roles ni RLS existentes. La API y SQL consultan membresías ADMIN
servidor, sin emails, nombres ni metadata editable. El acceso normal a peluquería
y a sus servicios permanece en el camino previo.

El móvil conserva una clave de reintento por cuenta/negocio/mesa/instante/comensales
en el almacenamiento existente, sin guardar una segunda reserva. Un Reload o una
respuesta perdida no cambia esa clave. Se libera tras verificar el recibo para
permitir una nueva reserva legítima después de cancelar. Un error de red no produce éxito local.
Los registros canónicos siguen llegando a la proyección común por su ID y a la
agenda del negocio; no se escriben notas/eventos duplicados.

Recuperación sin pérdida: detener únicamente las nuevas entradas de esta función
desde la publicación correspondiente y conservar esquema, recibos y reservas ya
creadas. No ejecutar `SET NOT NULL`, borrar filas ni restaurar una copia antigua
si existen reservas por mesa. Se guardó una copia específica privada de las
definiciones, ACL, triggers y constraints DEV antes de solicitar la activación.
El compilador previo queda privado; la función guard original permanece intacta.
La recuperación completa exige ausencia de reservas sin servicio y coincidencia
de funciones, triggers y constraints; de lo contrario solo se contiene la nueva
entrada y se preservan los registros. No se ha restaurado ni modificado DEV.

## Validación y límites

Pruebas PostgreSQL aislado PGlite con SQL real: geometría original, mesa elegida,
capacidad, ocupación, reintento, claves reutilizadas, reglas internas, aprobación,
pagos bloqueados, recibos, aislamiento, cancelación, propuesta/aceptación y
regresión de peluquería. Sin conexión a cuentas/empresas reales.

Pruebas HTTP locales con Express y middleware ADMIN real; transporte Supabase
sustituido. Pruebas React del recorrido y controles comunes con hardware nativo
sustituido: elección, revisión, Atrás/X, cancelación sin escritura, doble pulsación,
error/reintento y cambio de criterios. No equivalen a interacción física en Expo.

La carrera de dos conexiones independientes está superada en PostgreSQL nativo
17.12 con las definiciones exactas de DEV 17.6: bloqueo real observado, ganador,
rechazo de competidor, reintento al mismo ID, rollback y cambio concurrente de
configuración. También se conserva una reserva de peluquería anterior a la
migración, sus IDs, OID/ACL del guard, contratos compartidos, RLS, claves e índices.
La autorización específica de CHECK/NOT NULL y la aplicación/verificación en DEV
están completadas. Integración y despliegue se siguen en la PR #113 hacia
desarrollo. Pendientes: prueba autenticada entre dispositivos y QA física de
gestos, escala/legibilidad y lateralidad; no se sustituyen por HTTP 200.

## Protocolo físico posterior a activación DEV

1. ADMIN → Empresa → restaurante de prueba autorizado → Configuración → Política
   de reservas: fijar duración y margen; conservar el plano y guardar.
2. Reservas → Restauración → Restaurante → mismo establecimiento.
3. Indicar comensales y elegir fecha → Ver horas disponibles → elegir hora.
4. Elegir una mesa disponible en el plano o en su alternativa accesible. Revisar
   mesa, comensales, hora de entrada/salida y necesidad de aceptación.
5. Atrás debe permitir corregir sin escritura; Cerrar sale sin confirmar.
6. Confirmar una vez. Verificar ID/estado en Mis reservas, agenda de empresa y
   calendario común; cerrar sesión y recuperar el mismo registro.
7. Con otra sesión de prueba autorizada, intentar ocupar la misma mesa/franja;
   comprobar rechazo y alternativas. No probar con negocios o clientes ajenos.

No se declara validación física ni disponibilidad central antes de estos pasos.

## Evidencia técnica de la rama

- 27 comprobaciones API/SQL dirigidas: las dos suites de restaurantes, rutas HTTP
  de mesas y protecciones de huecos/fases. SQL real dentro de PostgreSQL PGlite.
- 58 pruebas móviles: recorrido de mesa con React real, entrada desde el overlay
  real, regresiones de reservas y proyección común. Incluyen reintento tras perder
  respuesta y recrear el módulo, con la misma clave durable y un solo registro.
- Una prueba adicional de configuración compartida/reapertura conserva duración,
  margen y turnos, y verifica aislamiento de otra identidad sintética.
- TypeScript móvil y API, referencias api-zod/db y `git diff --check` correctos.

La ejecución amplia de `business-demo.test.mjs` detectó 12 fallos históricos. Se
reprodujeron sus mismos nombres sobre los archivos de `82d8cae...`: dependencias
de fixture (BookingDesignPhotos), navegación/mediciones y expectativas antiguas
de tema. `customer-booking.test.mjs` también falla sus 11 casos sobre esa base por
un import nativo no soportado por su fixture. No se alteró autenticación ni se
repararon otras misiones para ocultarlos. Las suites vigentes de timeline,
customer-booking-source y los casos nuevos pasan. No se afirma que toda la
batería histórica esté verde ni se solicita integrar automáticamente esta PR.

## Compatibilidad con la consolidación #112

Durante la publicación, desarrollo avanzó a
`29eaf7f878bb47193eadd16c86dbd7cd8e2a039f`. Se incorpora esa base completa en
la misma rama, conservando el acceso de recogida, BookingScreenBoundary, el
anfitrión modal compartido, recuperación de reservas persistidas y motores GO
VISUAL/GO Espacios de PC1. Se combinan los cinco conflictos puntuales sin
reemplazar archivos compartidos por versiones anteriores.

Sobre la base consolidada: 27 comprobaciones API/SQL y 74 móviles (incluido el
lienzo GO VISUAL) correctas, TypeScript móvil/API correcto. La selección de
regresiones empresariales mantiene un fallo de expectativa de navegación
`restaurant capacities: invalid numbers...`; se reproduce también sobre los
archivos exactos de `29eaf7f...`. Las nuevas condiciones sobreviven a la reapertura.
No se declara verde la batería histórica ni se aplica SQL central por esta
incorporación de compatibilidad.
