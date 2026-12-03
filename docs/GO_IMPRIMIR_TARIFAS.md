# GO Imprimir — tarifas automáticas y navegación orbital

## Recuperación

Se comprobó la rama `codex/go-imprimir-agent5`, HEAD `8151f07`, y se conservaron todos los archivos sin commit de las etapas anteriores. La entrega orbital de 113 pruebas estaba completa. En la última reanudación ya estaban escritos el motor, los contratos, la migración, la API, el editor profesional y gran parte del cliente. Se recuperaron los resultados del auxiliar: 23 pruebas del motor, 8 de esquema, 20 de API y 9 del editor. El cliente había quedado sin su archivo de pruebas y faltaba pasarle la activación del contexto desde `main.tsx`.

Se completaron esas conexiones y las pruebas del cliente, se verificaron de nuevo los resultados y se corrigió la presentación de cantidades por documento y del importe pendiente de recalcular. No se duplicaron tablas, migraciones, endpoints o componentes. El intento inicial anterior a esos avances no había llegado a escribir código de tarifas; esta recuperación conserva todo el trabajo posterior válido.

Esta entrega amplía la lógica de GO Imprimir y mantiene su estética orbital. La revisión visual del usuario sigue pendiente; no se solicita hoy.

## Arquitectura y persistencia

- `lib/api-zod/src/go-print/pricing.ts`: contratos Zod, cálculo puro compartido y representación del importe en céntimos.
- `pricing-commands.ts`: comandos estrictos de borrador normal/especial, selección por documento y confirmación explícita. No admite páginas o precios arbitrarios dentro de la selección.
- `PrintPricingStore`: persistencia y cálculo en servidor, hereda los servicios existentes; consulta páginas y opciones guardadas, valida permisos y realiza la confirmación dentro de una transacción.
- `20261015221344_go_print_pricing.sql`: migración aditiva generada mediante la CLI oficial. No aplicada en producción. Crea `public.print_tariff_books` y `go_print_private.order_pricing`; añade `pricing_mode` y `auto_price_confirmed` a los pedidos. No modifica las dos migraciones anteriores.

El libro de tarifas pertenece a un `business_id`, tiene versión para control de concurrencia y contiene modalidades explícitas. Las tablas nuevas tienen RLS forzado, revocan acceso directo a clientes y utilizan el rol acotado existente `go_print_backend`; las escrituras de tarifas requieren además el propietario verificado de ese negocio. No se amplían permisos globales.

Cada modalidad especifica A4/A3, papel ya configurado por la empresa, blanco y negro/color, una/dos caras, precio final EUR en céntimos, unidad de cobro (cara impresa u hoja física) y si se oferta. Guardar una modalidad activa configura su opción correspondiente en el catálogo de la empresa. No se activan servicios adicionales ni se precargan tarifas comerciales. Un libro no configurado tiene versión cero y no ofrece modalidades con precio válido.

La estructura JSON versionada permite evolucionar las modalidades y el snapshot mediante futuras migraciones. Por ahora no hay acabados, recargos, descuentos por volumen ni impuestos implícitos: el precio introducido es el importe final por unidad que decide la imprenta. La cantidad multiplica la unidad configurada; no se inventan escalas de descuentos.

## Fórmula exacta

Para cada documento `d`, con `P` páginas verificadas, `C` copias y tarifa `T` en céntimos:

```text
caras impresas = P × C
hojas físicas a una cara = P × C
hojas físicas a doble cara = techo(P / 2) × C
unidades facturadas = caras impresas u hojas físicas, según la tarifa
importe de la línea = unidades facturadas × T
total = suma de los importes de las líneas
```

Cada documento y cada copia empieza en una hoja nueva. Una cara sobrante de un documento impar no se comparte con otra copia ni con otro documento. Por ejemplo, un documento ficticio de tres páginas y diez copias a doble cara utiliza treinta caras y veinte hojas; el precio depende de la tarifa configurada para doble cara y de su unidad de cobro.

Los productos y las sumas se calculan con `BigInt`, se acotan y se serializan como enteros seguros. No hay redondeo intermedio. La entrada monetaria admite como máximo dos decimales, punto o coma decimal sin separador de miles; más decimales se rechazan en lugar de redondearse silenciosamente. Se rechazan importes negativos, exponentes y resultados fuera del intervalo seguro.

Una solicitud automática puede tener diferentes modalidades y cantidades por documento. El circuito especial conserva las opciones y cantidad comunes de la etapa anterior, para mantener compatibles sus presupuestos y capacidad.

## Páginas y seguridad

El precio utiliza únicamente `print_documents.page_count` persistido por el servidor tras un resultado de análisis `validated`, con SHA-256 coincidente y fecha de validación válida. También exige recibo de subida completada, pertenencia al pedido, vigencia y un conjunto completo de documentos. No se ejecuta ningún parser de páginas desde el navegador ni desde el motor matemático.

El adaptador real sigue **no disponible** en runtime y demo. Por eso los archivos subidos continúan en cuarentena, sin descarga, apertura ni producción, y el pedido normal queda como borrador pendiente de análisis. No se atribuyen páginas ficticias a esos archivos ni se ofrece confirmar un precio cerrado. La ausencia de una tarifa válida produce un estado pendiente de tarifa y tampoco permite contratarla a precio cerrado.

Investigación para el componente pendiente: completar primero el análisis real autorizado; después contar páginas sobre los mismos bytes y hash en un trabajador aislado sin red ni secretos, con límites efectivos de CPU, memoria, salida y tiempo. Para PDF, `qpdf --show-npages` puede aportar el recuento, pero su comprobación estructural no certifica contenido seguro. Para imágenes se necesitaría decodificación completa y acotada, no solo leer dimensiones. No se han instalado ni conectado estos procesadores en esta entrega.

Fuentes primarias: [qpdf, inspección y estados de salida](https://qpdf.readthedocs.io/en/stable/cli.html#pdf-inspection), [libvips, carga PNG](https://www.libvips.org/API/current/ctor.Image.pngload.html), [OWASP, subida de archivos](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html), [ClamAV, límites de escaneo](https://docs.clamav.net/manual/Usage/Scanning.html). Un límite excedido o escaneo incompleto debe mantener cuarentena; el futuro adaptador también debe cancelar sus procesos al vencer el tiempo, no limitarse a dejar de esperar la promesa.

## Confirmación, cambios de tarifa y capacidad

El servidor devuelve el desglose candidato, la versión de tarifa, la disponibilidad de la acción (`can_confirm`) y un hash que incluye el cálculo y la evidencia documental. Confirmar exige permiso de control del pedido, versiones de pedido/selección/tarifa, hash y el importe expresamente mostrado. El servidor recalcula con sus propios datos dentro de la transacción; el importe del navegador solo sirve para comprobar que el usuario acepta ese mismo resultado.

Cambiar la selección invalida el candidato. Si otra persona cambia la tarifa, incluso conservando el mismo importe, la confirmación anterior se rechaza: hay que actualizar y confirmar de nuevo. Un plazo solicitado ya vencido también impide la primera confirmación. La repetición simultánea de una confirmación idéntica es idempotente.

El snapshot aceptado guarda modalidades, tarifas, páginas, copias, caras, hojas, unidades, totales, versión y momento de aceptación. SQL impide modificarlo posteriormente. El precio confirmado no cambia al editar el tarifario. Los documentos de ese precio tampoco pueden sustituirse después; se conserva su eliminación en situaciones terminales o por caducidad, conforme a las reglas de retención.

Un pedido automático ya confirmado no admite retarificación unilateral ni presupuesto manual que sobrescriba ese importe. Si cambia el alcance del trabajo, debe prepararse una nueva solicitud/propuesta y obtener otra aceptación expresa; el acuerdo anterior se conserva.

El precio aceptado no reserva capacidad ni confirma la recogida. El profesional sigue aceptando el plazo solicitado con una franja disponible. La capacidad utiliza caras impresas por documento y su cantidad, conservando los límites y las gavetas existentes. Fecha solicitada y confirmada siguen separadas.

## API

Prefijo `/api/go-print`:

| Método y ruta                                         | Función                                                           |
| ----------------------------------------------------- | ----------------------------------------------------------------- |
| `GET /shops/:slug/tariffs`                            | Tarifas activas públicas de esa imprenta                          |
| `GET /businesses/:id/tariffs`                         | Libro completo para personal autorizado                           |
| `PUT /businesses/:id/tariffs`                         | Guardado con `expected_version`                                   |
| `POST /businesses/:id/pricing/orders`                 | Borrador normal o solicitud especial, con selección por documento |
| `GET /businesses/:id/orders/:order/pricing`           | Estado, selección y desglose calculado o aceptado                 |
| `PUT /businesses/:id/orders/:order/pricing/selection` | Edición de selección antes de confirmar, con versiones            |
| `POST /businesses/:id/orders/:order/pricing/confirm`  | Recalcular y aceptar explícitamente el mismo importe              |

Se conservan los endpoints anteriores. Los presupuestos y contrapropuestas siguen funcionando para solicitudes especiales y pedidos antiguos. En pedidos automáticos se bloquea la sustitución por un presupuesto manual: no se pide una segunda aceptación del mismo precio.

## Navegación orbital

Profesional: **Configuración → Tarifas** abre directamente una tabla única con las ocho combinaciones A4/A3 × blanco y negro/color × una/dos caras por cada papel realmente configurado. Cada fila permite editar precio exacto, unidad de cobro y disponibilidad. El libro vigente y los borradores se consultan en la misma tabla, con guardado conjunto. Un conflicto conserva los borradores y permite recargar y reaplicar conscientemente las combinaciones editadas.

Cliente: **Documentos → Por documento** permite diferentes selecciones y cantidades en el pedido normal. **Revisar → Normal/especial** distingue los circuitos. El primer envío normal registra un borrador para análisis. Después, **Precio → Desglose / Modalidades / Confirmar importe** utiliza el resultado del servidor y conserva los borradores. El precio definitivo solo puede aceptarse cuando los documentos y tarifas sean suficientes y seguros; el pago sigue siendo en establecimiento.

Las rutas de seguimiento privado, documentos, código de recogida, presupuestos especiales, capacidad y gavetas se conservan. No hay IA operativa, pasarela de pago, impresión automática ni conexión a impresoras.

## Demo local

Desde este worktree:

```powershell
node node_modules/vite/bin/vite.js build --config artifacts/go-print-web/vite.config.ts
node artifacts/go-print-web/tools/demo.mjs
```

- Cliente: <http://127.0.0.1:5185/imprimir/demo-gregorio>
- Profesional: <http://127.0.0.1:5185/imprimir/demo-gregorio/panel>
- Acceso ficticio: `operador@demo.invalid` / `Demo-local-2026!`.
- Comprobador matemático exclusivo de esta demo: <http://127.0.0.1:5185/__demo/pricing>.

El libro comienza vacío. Configurar desde el profesional tarifas de prueba expresamente ficticias, sin considerarlas precios reales de Gregorio. El comprobador toma esas tarifas guardadas y calcula metadatos sintéticos de dos documentos de tres y cinco páginas; permite comprobar cantidades 1, 17 y 100. No tiene archivos ni crea pedidos, resultados de análisis o contrataciones. La prueba automática de integración sí verifica el recorrido hasta entrega con un doble exclusivo del test que reconoce por hash un PDF ficticio de una página; ese doble no está presente en la demo ni en producción.

Para probar los archivos en la demo, usar únicamente los ficticios: se verá el borrador pendiente de análisis y la confirmación bloqueada. La vía especial permite recorrer el presupuesto y su respuesta manteniendo también la cuarentena y el bloqueo de producción.

Cada arranque crea una base temporal nueva; las tarifas introducidas se conservan durante esa ejecución. Este comportamiento de demostración no sustituye la persistencia PostgreSQL del entorno definitivo. Cerrar normalmente con:

```powershell
node artifacts/go-print-web/tools/demo.mjs --stop
```

No se utiliza Metro 8086.

Al finalizar la validación se detiene la demo; estos comandos la vuelven a iniciar para la revisión local, con datos ficticios nuevos y tarifas inicialmente vacías.

## Validación y archivos

Resultado final: **186 pruebas aprobadas, cero fallos y cero omitidas**. Se conservan las 113 anteriores y se añaden 73: motor 23, esquema 8, API de tarifas 20, editor 9 y cliente 13. Reparto de la ejecución completa: reglas/API/permisos/archivos/motor 70, SQL previo y nuevo 48, API PostgreSQL de tarifas 20, web 48.

TypeScript de contratos/DB/API/web y compilaciones web/API correctos. PostgreSQL de prueba: 17.10 temporal local. La web conserva su CSS orbital, sin dependencias nuevas del producto. Comandos reproducibles:

```powershell
node node_modules/typescript/bin/tsc -b lib/api-zod lib/db
node node_modules/typescript/bin/tsc -p artifacts/api-server/tsconfig.json --noEmit
node node_modules/typescript/bin/tsc -p artifacts/go-print-web/tsconfig.json --noEmit
node node_modules/vite/bin/vite.js build --config artifacts/go-print-web/vite.config.ts
node artifacts/api-server/build.mjs
node --test artifacts/go-print-web/tests/*.test.mjs
node --test artifacts/api-server/supabase/tests/go-print-stage1.test.mjs artifacts/api-server/supabase/tests/go-print-stage2.test.mjs artifacts/api-server/supabase/tests/go-print-pricing-schema.test.mjs artifacts/api-server/supabase/tests/go-print-pricing-api.test.mjs
```

Además, `node --test tests/*.test.mjs` desde `artifacts/api-server`.

Arranque limpio del código final comprobado: web HTTP 200, libro de tarifas v0 con cero modalidades, analizador `unavailable`, impresión automática desactivada y ejemplo matemático sin importe hasta configurar una tarifa de prueba. Se detuvo de nuevo el proceso propio al finalizar.

Recorrido de navegador comprobado con datos ficticios: libro inicialmente vacío; alta de A4 blanco/negro una cara, A4 blanco/negro doble cara por hoja y A3 color; conservación del borrador al retroceder; guardado de versiones 1–3; regreso al cliente con modalidades actualizadas; envío real de un PDF ficticio como borrador normal; cambio de 17 a 100 copias por documento con conservación al cambiar de profundidad; confirmación económica bloqueada por cuarentena y fechas solicitada/confirmada separadas. En el comprobador sintético se verificaron 1, 17 y 100 copias con las tarifas guardadas. Las cifras utilizadas solo pertenecen a la base temporal de demostración.

La prueba HTTP/PostgreSQL verifica además confirmación válida explícita, dos confirmaciones simultáneas con una sola operación registrada, cambios de tarifa incluso con igual importe, conservación del snapshot aceptado y circuito completo de producción/capacidad/gaveta/entrega mediante el doble exclusivo del test. Los presupuestos especiales y sus endpoints se mantienen y están incluidos en la regresión. Las capturas funcionales locales son `.cache/go-print-tariffs-professional.png` y `.cache/go-print-tariffs-client-pending.png`.

Archivos nuevos: `lib/api-zod/src/go-print/pricing.ts`, `pricing-commands.ts`; `artifacts/api-server/src/go-print/pricing-store.ts`; la migración y sus pruebas `go-print-pricing-schema.test.mjs` / `go-print-pricing-api.test.mjs`; `artifacts/api-server/tests/go-print-pricing.test.mjs`; `artifacts/go-print-web/src/tariffs.tsx`, `client-pricing.tsx` y sus pruebas; este informe.

Archivos ampliados: índice de contratos y `rules.ts`; `store.ts`, `router.ts` e índice de GO Imprimir; `main.tsx`, `public.tsx`, `staff.tsx`, `shared.tsx`, `orbit-model.ts` y `tools/demo.mjs`. El detalle del cliente y del profesional muestra las cantidades de cada documento; la cola identifica el circuito automático para no confundirlas con la cantidad común inicial. No se cambia la estética ni la autenticación global.

Los auxiliares completaron el motor y sus pruebas, el editor profesional, la mayor parte del cliente, la migración y las pruebas de integración, además de revisar el aislamiento. El agente principal integró API y transacciones, completó el cliente y sus pruebas, conservó la capacidad por documento y cerró demo y validación conjunta. No se requirió una nueva ejecución auxiliar en la última recuperación.

## Dependencias para el piloto real

El bloqueo principal sigue siendo el análisis fiable de archivos y el recuento seguro ligado a su hash. También siguen vigentes los requisitos del apartado 10 de `GO_IMPRIMIR_ETAPA3.md`: infraestructura persistente y privada autorizada, migraciones revisadas, configuración real ya recopilada de Gregorio, URL HTTPS/QR, retención/borrado y prueba integral presencial. La migración de tarifas se añade a esa preparación; nada se ha ejecutado en producción.

La demo no acredita preparación para documentos reales. Sin commits, merge, push, despliegue, cambios en GO principal ni uso de documentos personales.

## Simplificación de tarifas antes del piloto (17 de octubre)

Se mantiene la arquitectura orbital general. Tarifas es ahora una acción de Configuración, sin profundidades de modalidad. La tabla central contiene servicio a la izquierda y precio EUR a la derecha, unidad explícita por cara/hoja y disponibilidad independiente. No hay precios ni unidades por defecto. Una combinación nueva vacía y no ofertada no crea tarifa; un cero requiere entrada explícita. Desactivar una tarifa conserva su importe configurado, pero el cliente normal deja de verla tras actualizar modalidades. Los papeles proceden exclusivamente del catálogo o libro existente. Se conservan la API, CAS/versiones, permisos, aritmética y persistencia sin cambios ni migraciones nuevas.

Los controles permiten guardar al principio y al final; no flotan sobre los campos. La tabla usa el desplazamiento interno del espacio de trabajo. Recargar tarifas y regresar entre profundidades conserva los borradores. Los conflictos siguen bloqueando el guardado hasta revisión y reaplicación explícita.

La zona de fotografía/PDF está identificada como **importación pendiente**. Solo selecciona y muestra el nombre de una referencia local; no retiene sus bytes, no transmite, no abre, no previsualiza ni extrae tarifas. No existe un extractor seguro funcional conectado. Una futura importación necesitará análisis real, extracción acotada y revisión/confirmación del empresario antes de guardar; no se ha añadido IA externa ni un escáner ficticio. Los documentos de pedidos continúan en cuarentena y con sus acciones bloqueadas.

Validación: **192 pruebas aprobadas, cero fallos y cero omitidas**: 54 web (48 anteriores y 6 nuevas), 70 API/reglas/permisos/archivos/motor, 68 PostgreSQL/esquema/API. Se actualiza la prueba del antiguo recorrido de seis profundidades para comprobar que las ocho combinaciones están presentes en el editor accesible a dos profundidades; conserva la vuelta al núcleo y el bloqueo sin autorización. TypeScript web y compilación Vite correctos. Las bases de regresión son temporales locales.

Recorrido real de navegador: edición conjunta de dos tarifas ficticias con unidades distintas; regreso y recarga conservando ambos borradores; guardado v1; recuperación de importes desde servidor; modificación y guardado v2; retirada de una modalidad en v3 conservando su importe; cliente actualizado que excluye la modalidad retirada y las seis sin configurar. No se utilizan tarifas comerciales reales ni documentos personales. Se corrigió una superposición de la barra de guardado detectada durante esta comprobación.

Archivos de esta simplificación: `src/tariffs.tsx`, `src/orbit-model.ts`, `src/styles.css`, `tests/tariffs.test.mjs`, `tests/orbit.test.mjs`, `tests/client-pricing.test.mjs` dentro de `artifacts/go-print-web`, y este documento. No se modifica backend, contratos, migraciones ni otras pantallas.

La demo existente sigue en el puerto 5185. Abrir el panel y seguir **Configuración → Tarifas**. Cuenta ficticia: `operador@demo.invalid` / `Demo-local-2026!`. En esta ejecución hay dos importes de prueba guardados, de los cuales solo uno está ofertado; no representan los precios de Gregorio. Al detener y volver a iniciar la demo se crea una base temporal nueva, con tarifas inicialmente vacías. Si fuese necesario arrancarla:

```powershell
node artifacts/go-print-web/tools/demo.mjs
```

Cliente: <http://127.0.0.1:5185/imprimir/demo-gregorio>. Profesional: <http://127.0.0.1:5185/imprimir/demo-gregorio/panel>. Sigue sin ser un piloto productivo para documentos reales. Sin commit, merge, push ni despliegue.
