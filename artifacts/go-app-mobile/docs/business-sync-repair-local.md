# Reparación local de empresa, horarios y reservas — 12/11/2026

Entrega para revisión del coordinador. No se han hecho commits, push, despliegues,
migraciones, cambios de Metro ni escrituras en Trello. Al empezar, HEAD y el
origin/main local coincidían en `52cb206a`; el árbol estaba limpio. No se ha
consultado ni actualizado la referencia remota.

## Causa y reparación

- El mensaje reproducido procede de `GET /supabase/booking-calendar-business`:
  los errores `PGRST202`, `42883` y `42P01` de la RPC de enlace se convertían
  directamente en 501. La lectura no aprovechaba los registros existentes
  autenticados. Ahora conserva la RPC compatible y, cuando falta ese contrato,
  consulta la empresa verificada del propietario mediante su JWT. Un ID local
  solo se resuelve si `business_settings.payload.businessId` acredita exactamente
  el enlace. No se asocia por nombre ni por posición de la empresa.
- La configuración elegía el último `business_settings` editado entre todas las
  empresas de la cuenta. Ahora cliente y API limitan la lectura al UUID
  seleccionado; conservan el contrato anterior para clientes sin ese parámetro.
  El contexto comprueba cuenta, empresa, permisos y generación de la solicitud.
- La zona IANA se toma del registro de empresa. Sin documento de configuración,
  se recuperan servicios, profesionales y disponibilidad existentes, sin
  sembrar datos. Los borradores anteriores se recuperan solo cuando su empresa
  coincide exactamente. La caché nueva incluye cuenta y empresa.
- Una carga incompleta no habilita un formulario con valores por defecto. Hay
  estados de carga y reintento; la ausencia de empresa no queda cargando
  indefinidamente. Una lectura tardía no sustituye una zona recién elegida.
- Las reservas registradas se consultan aunque la caché esté vacía. Se reutiliza
  `serverBookingId` para evitar duplicados. Un fallo temporal conserva las
  reservas confirmadas; una sesión nueva invalida las acciones retenidas.
  Las respuestas de otra empresa se rechazan.
- Al guardar profesionales, sus IDs persistidos tienen prioridad sobre el
  nombre. Se conservan profesionales distintos con nombres iguales y su estado
  inactivo, protegiendo las reservas vinculadas.

## Pruebas locales observadas

Desde `artifacts/go-app-mobile`:

- `node --test tests/business-booking-source.test.mjs tests/booking-assistant.test.mjs tests/booking-cards-qr.test.mjs`: **57/57**.
- `node --test tests/calendar-exceptions.test.mjs tests/business-access.test.mjs tests/booking-server-compat.test.mjs`: **32/32**.
- `node node_modules/typescript/bin/tsc -p tsconfig.json --noEmit`: correcto.

Desde `artifacts/api-server`:

- `node --test tests/booking-calendar.test.mjs`: **9/9**.
- `node ../../node_modules/typescript/bin/tsc -p tsconfig.json --noEmit`: correcto.

Se compiló previamente la dependencia autorizada con
`node node_modules/typescript/bin/tsc --build lib/api-zod` desde la raíz.
`git diff --check` no detectó errores de espacios.

La prueba enfocada incluye el recorrido visual de los ocho pasos, recarga,
horario habitual, reintento y carreras de zona horaria, identidad, permisos,
aislamiento de empresas, contratos de API y recuperación de reservas.
Reutiliza el harness existente del asistente y añade dentro de esta prueba el
mock de su componente de descuentos que faltaba. Son pruebas con fixtures
locales, no reservas realizadas en servicios externos.

La ejecución adicional de `business-demo.test.mjs` junto a las otras tres suites
de regresión terminó con **42 fallos preexistentes del harness**, por imports sin
mock de `./BookingDiscountSection`, `./catalogAssociations` y `expo-web-browser`.
La comparación con las fuentes HEAD, cargadas en memoria sin cambiar archivos,
reprodujo esos mismos 42 fallos en la suite DEMO. No se han modificado sus
pruebas ni los módulos ajenos a esta reparación para ocultarlos.

## Límites que debe conservar la revisión

No se ha ejercitado una sesión privada contra servicios reales: no había un
servidor local de integración disponible y el protocolo limita esta fase a
pruebas locales. No se afirma comprobación física de iPhone ni restauración
confirmada del entorno 8089. La revisión de publicación corresponde al
coordinador y requiere la aprobación posterior del parche exacto.

Un vínculo guardado exclusivamente en las tablas privadas de la RPC no se puede
reconstruir mediante lecturas REST públicas. Si tampoco existe el enlace exacto
en los ajustes, se comunica indisponibilidad: no se crea una empresa ni se
inventa su correspondencia. Los enlaces históricos incompletos se marcan como
tales y se conserva su contenido sin duplicarlo. La recuperación de ese
contrato en el servidor sigue siendo necesaria para ese caso; no se ha
ejecutado SQL. Cambiar la zona de una empresa sigue usando la RPC existente
que protege reservas y excepciones; no se sustituye por una escritura directa.
