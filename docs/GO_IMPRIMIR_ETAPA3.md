# GO Imprimir — entrega local de etapa 3

Estado: **DEMOSTRACIÓN LOCAL FUNCIONAL**. **PILOTO REAL CON DOCUMENTOS DE CLIENTES: NO LISTO**.

Rama: `codex/go-imprimir-agent5`. Worktree: `C:\Users\Usuario\.codex\worktrees\go-imprimir-agent5\goapp-profile-logout`.
Objetivo presencial previsto: lunes 19 de octubre de 2026. No se ha hecho commit, push, merge, integración en main, despliegue, ni ninguna operación sobre bases de datos o buckets de producción.

## 1. Qué estaba terminado al reanudar

Las etapas 1 y 2 y sus archivos locales permanecían intactos. La etapa 3 ya tenía las pantallas públicas y privadas, contratos conectados y herramientas de demo. La dependencia nativa `@rollup/rollup-win32-x64-msvc` 4.62.3 ya estaba resuelta y la web compilaba. TypeScript de web y API pasaba. Habían pasado los dos nuevos casos de permisos/rechazo/concurrencia y las 46 pruebas de regresión del servidor. Faltaban terminar la prueba de navegador, revisar la fecha y documentar la entrega.

## 2. Qué se ha completado

- Pedido invitado conectado a la API real local, sin cuenta ni instalación; idioma ES/EN, catálogo activo de la imprenta, copias, fecha/hora solicitada, archivos y pago presencial.
- Seguimiento privado, respuesta a presupuestos y cancelación al rechazarlos; código independiente de recogida.
- Panel conectado con cuenta autorizada, cola reciente, capacidad calculada por el servidor, presupuesto, alternativa de fecha, transiciones y gavetas protegidas por las reglas existentes.
- Acciones de gestión suministradas por el servidor. El frontend no copia la máquina de estados, las reglas de capacidad ni los permisos.
- Errores y conflictos de versión con conservación del borrador al actualizar el pedido.
- QR generado localmente para la URL pública específica, sin servicios de QR externos.
- Demo temporal con PostgreSQL real local y almacenamiento privado en memoria; no se conecta a Supabase ni a ningún almacenamiento remoto.

## 3. Pantallas

| Ruta | Pantalla |
| --- | --- |
| `/imprimir/:slug` | Pedido público ES/EN: selección configurada, archivos, copias y fecha solicitada |
| La misma ruta, abierta con el fragmento privado original | Recepción, seguimiento, presupuesto, aceptar/rechazar, código y documentos |
| `/imprimir/:slug/panel` | Acceso del personal mediante la cuenta GO existente |
| La misma ruta, tras autorización | Cola, capacidad/gavetas, detalle, presupuestos, producción/recogida y conflictos |
| Dentro del panel | Enlace y QR del establecimiento |

La fecha solicitada y la confirmada son campos separados. Aceptar el presupuesto no confirma por sí solo la producción ni la recogida. Sin aceptación válida de la imprenta, la fecha confirmada permanece vacía.

Los textos operativos se traducen ES/EN. Los nombres de opciones proceden del catálogo y se conservan como los haya configurado el establecimiento.

## 4. API y funciones conectadas

Base: `/api/go-print`. Los siguientes endpoints reutilizan el servidor de la etapa 2:

| Método / ruta | Uso |
| --- | --- |
| `GET /shops/:slug` | Catálogo activo, límites y zona horaria de esa imprenta |
| `POST /businesses/:businessId/orders` | Registrar pedido y devolver credenciales privadas solo al creador |
| `PUT /businesses/:businessId/orders/:orderId/documents/:documentId` | Recepción de PDF/JPEG/PNG con inspección real de formato y cuarentena |
| `GET /businesses/:businessId/orders/:orderId` | Seguimiento autorizado de un solo pedido |
| `POST .../orders/:orderId/approve` | Aprobación del presupuesto vigente por el cliente |
| **`POST .../orders/:orderId/decline`** | **Nuevo: rechazar presupuesto y cancelar ese pedido, con versión y permiso de control** |
| `GET /businesses/:businessId/queue` | Últimos 100 pedidos del establecimiento, sin identidades de clientes |
| `GET /businesses/:businessId/configuration` | Franjas, capacidad disponible según hora del servidor y ocupación de gavetas |
| **`GET .../orders/:orderId/management`** | **Nuevo: detalle exclusivo del personal, documentos y acciones calculadas por el servidor** |
| `POST .../orders/:orderId/quote` | Presupuesto y posible fecha alternativa; revoca una aprobación anterior |
| `POST .../orders/:orderId/transitions` | Revisión, aceptación, alternativa, rechazo, producción, preparación y entrega |
| `POST /businesses/:businessId/pickup/lookup` | Buscar por código; admite espacios o guiones de presentación |
| `GET .../documents/:documentId/download` | Solo archivos validados, no caducados y con permiso; nunca cuarentena |
| `DELETE .../documents/:documentId` | Solicitar eliminación según las reglas existentes |

El panel reutiliza `/api/supabase/auth/login` y `/api/supabase/auth/refresh`. No se ha modificado la autenticación global. El permiso de personal actual es el propietario verificado que reconoce el servidor; no se han creado administradores globales ni un sistema nuevo de delegación de empleados.

Las claves de seguimiento y control se envían en cabeceras específicas, nunca en parámetros de API. El enlace privado las lleva en el fragmento; la aplicación lo retira de la barra de direcciones y conserva la sesión solo en memoria. No hay almacenamiento de estas claves en localStorage, sessionStorage, cookies ni analítica. El enlace debe guardarse antes de cerrar o recargar la página. La imprenta del enlace debe corresponder con la del pedido. El código de recogida no permite consultar ni modificar pedidos sin autorización del personal.

## 5. Archivos de esta etapa

### Creados

Todos los siguientes están bajo `artifacts/go-print-web/`:

1. `package.json`: paquete aislado y scripts.
2. `tsconfig.json`: TypeScript web.
3. `vite.config.ts`: compilación y desarrollo local con proxy `/api`.
4. `index.html`: entrada, idioma, sin referer ni indexación.
5. `src/api.ts`: cliente API, enlaces y cabeceras privadas.
6. `src/i18n.ts`: textos ES/EN y formatos de fecha/precio.
7. `src/main.tsx`: rutas propias y estructura de la web.
8. `src/public.tsx`: pedido, subida, confirmación y seguimiento.
9. `src/staff.tsx`: acceso y gestión privada.
10. `src/shared.tsx`: errores y conflictos.
11. `src/types.ts`: tipos derivados de los contratos existentes.
12. `src/qrcode.d.ts`: contrato de la biblioteca QR existente.
13. `src/styles.css`: estilos con paleta y radio de GO y reglas adaptables.
14. `tests/web.test.mjs`: cuatro pruebas de privacidad y representación segura.
15. `tools/demo.mjs`: demo exclusivamente local, fuera del bundle web y de la API de producción.

También se crea `docs/GO_IMPRIMIR_ETAPA3.md`, este informe.

### Modificados respecto de la etapa 2

- `lib/api-zod/src/go-print/rules.ts`: rechazo autorizado de presupuesto con control de versión.
- `artifacts/api-server/src/go-print/store.ts`: detalle de gestión, acciones del servidor, rechazo, capacidad disponible, ocupación y normalización de códigos.
- `artifacts/api-server/src/go-print/router.ts`: rutas de gestión y rechazo.
- `artifacts/api-server/src/go-print/index.ts`: exportación del analizador no disponible para reutilizarlo en la demo.
- `artifacts/api-server/supabase/tests/go-print-stage2.test.mjs`: permisos de gestión, rechazo, aprobación concurrente, búsqueda formateada y configuración.
- `artifacts/api-server/tests/go-print.test.mjs`: rechazo de presupuestos caducados, manteniendo permisos y control de versión.
- `pnpm-lock.yaml`: únicamente el nuevo importador `artifacts/go-print-web`; no se actualizan versiones de otros paquetes.

Los cambios anteriores de etapas 1/2 siguen sin commit. No se han vuelto a implementar ni atribuido a esta etapa. No se han modificado Landing, Calendario, Comunicación ni autenticación global. No hay una migración nueva en etapa 3. Las salidas `dist`, dependencias, archivos `.tsbuildinfo`, cachés y capturas de pruebas son locales e ignorados por Git.

## 6. Pruebas y resultados

Resultados de la última ejecución correcta, según los contadores TAP:

| Conjunto | Resultado |
| --- | --- |
| Servidor: `tests/*.test.mjs`, ejecutado desde `artifacts/api-server` | **47 aprobadas; 0 fallos; 0 omitidas** |
| SQL etapa 1, en PostgreSQL 17 temporal de PGlite | **17 aprobadas** |
| HTTP/SQL etapas 2/3, en PostgreSQL 17.10 nativo temporal, múltiples conexiones | **23 aprobadas** |
| Web: enlaces privados, representación de archivos, conflictos y peticiones sin caché/cookies | **4 aprobadas** |
| Total reportado por TAP | **91 aprobadas; 0 fallos; 0 omitidas** |

Los contadores incluyen los grupos padre que contabiliza `node:test`. Las cuatro pruebas web se repitieron tras el último ajuste de privacidad y volvieron a pasar.

TypeScript pasó para `lib/api-zod`, `lib/db`, API y web. Compilación Vite de producción: correcta, 95 módulos. Compilación real de la API: correcta. `git diff --check`: correcto.

Las pruebas críticas cubren límites, formatos inválidos/activos, cuarentena, descargas denegadas, accesos cruzados entre empresas y pedidos, propietarios verificados, tokens de lectura frente a control, versiones, aprobación/rechazo concurrentes, capacidad concurrente, gavetas exclusivas, expiración y eliminación. Las pruebas de estados posteriores a la validación utilizan el doble explícito `TEST_DOUBLE_ONLY` que ya estaba aislado en las pruebas de etapa 2. Ese doble **no está en la demo ni en producción y no certifica ningún archivo real**.

Recorrido comprobado en navegador contra la API local:

1. Abrir enlace público y seleccionar el catálogo ficticio.
2. Subir un PDF generado exclusivamente para la prueba, elegir dos copias y fecha.
3. Recibir confirmación, enlace privado y código independiente.
4. Iniciar sesión con el operador local autorizado y revisar el pedido.
5. Ofrecer 3,75 EUR y otra fecha, y pasar a propuesta alternativa.
6. Actualizar el seguimiento y aceptar desde el cliente.
7. Intentar una modificación desde el panel con versión antigua: conflicto visible y borrador de 4,25 EUR conservado.
8. Actualizar, ofrecer de nuevo, rechazar desde el cliente: pedido cancelado.
9. Comprobar ES/EN y que la fecha confirmada sigue vacía.
10. Comprobar que aceptar para producir está deshabilitado y no hay controles de descarga en cuarentena.
11. Revisar la versión final del panel: cinco huecos de capacidad, tres gavetas libres y QR de la imprenta.

No se ha forzado una entrega ni asignado una gaveta al pedido en cuarentena. La revisión visual se ha realizado en escritorio. El navegador integrado no aplicó el cambio solicitado de viewport; no se presenta esa tentativa como una prueba móvil aprobada. Las reglas CSS adaptables están implementadas; la revisión en móviles reales sigue pendiente.

Evidencia local: `.cache/go-print-panel.png` y `.cache/go-print-web.png`. Informes de ejecución: `.cache/go-print-stage3-backend.log`, `.cache/go-print-stage3-final-sql-web.log`, `.cache/go-print-stage3-final-http.log` y `.cache/go-print-final-web.log`.

## 7. Incidencias encontradas y corregidas

- La primera ejecución de regresión desde la raíz falló por rutas relativas de pruebas existentes. Se ejecutó de nuevo desde `artifacts/api-server`: 46/46. No se modificaron esos módulos para acomodar el error de ejecución.
- La dependencia nativa de Rollup para Windows estaba ausente en las copias locales: quedó resuelta con su versión exacta antes de la reanudación.
- El control nativo de fecha no sincronizaba su valor con React en el navegador integrado. Se añadió soporte de `input`, además de `change`, en fecha solicitada y alternativa; el recorrido real pasó después.
- La demo esperaba el evento de escucha después de poder haberse producido. Se corrigió el orden de arranque y permite revisar nuevas compilaciones.
- La búsqueda no admitía los espacios del código mostrado: normalización en servidor y prueba añadida.
- Se trasladó el cálculo de disponibilidad al servidor para conservar una referencia temporal y reglas comunes.
- Se eliminó la impresión en consola del enlace privado del ejemplo. Los registros operativos no contienen claves privadas.
- Se separó el rechazo de la aprobación de presupuestos: un presupuesto caducado sigue pudiendo rechazarse, sin permitir su aprobación.

## 8. Seguridad y límites reales

**No existe todavía un analizador fiable conectado.** En producción el runtime continúa usando `unavailablePrintAnalyzer`; la demo reutiliza exactamente ese componente. La inspección inicial de bytes y estructura no equivale a antivirus, decodificación segura completa ni certificación de seguridad.

Los archivos recibidos permanecen en cuarentena. No pueden abrirse, descargarse ni imprimirse. El servidor deniega la descarga y la aceptación/producción; la interfaz muestra el bloqueo. No hay visor de documentos ni impresión automática. Los botones de descarga solo aparecen para archivos con estado validado, subidos y no caducados; el servidor vuelve a comprobar permisos, estado, caducidad e integridad.

La demo contiene únicamente configuración sintética y un PDF generado. No representa las tarifas, capacidad ni características verificadas de la imprenta real. Su almacenamiento es privado, en memoria y temporal. La base local se destruye al cerrar correctamente la demo. No sirve como infraestructura del piloto.

El seguimiento se actualiza manualmente con el botón correspondiente; no se han añadido correos, SMS ni notificaciones. La cola muestra los últimos 100 pedidos; la búsqueda autorizada por código consulta el pedido directamente. Las acciones de borrado usan el mecanismo preparado en etapa 2; todavía falta programar y vigilar el trabajador de eliminación en la infraestructura real.

## 9. Abrir la demostración

En **este worktree** las dependencias locales necesarias ya están preparadas. No hace falta reinstalar Rollup ni tocar producción.

La demo usada para verificar esta entrega se detuvo al terminar. Los comandos siguientes vuelven a iniciarla con datos ficticios nuevos.

PowerShell, desde la raíz indicada:

```powershell
Set-Location 'C:\Users\Usuario\.codex\worktrees\go-imprimir-agent5\goapp-profile-logout'
node node_modules/vite/bin/vite.js build --config artifacts/go-print-web/vite.config.ts
node artifacts/go-print-web/tools/demo.mjs
```

Mantener abierta esa terminal mientras se usa la demo. Abrir:

- Web: `http://127.0.0.1:5185/imprimir/demo-gregorio`
- Panel: `http://127.0.0.1:5185/imprimir/demo-gregorio/panel`
- Credenciales **solo de la demo local**: `operador@demo.invalid` / `Demo-local-2026!`.

El panel comienza con un ejemplo en revisión, un presupuesto ficticio y un PDF en cuarentena. Para probar la respuesta del cliente, crear otro pedido desde la web y conservar su enlace privado. Usar únicamente archivos ficticios. Actualizar cada pantalla tras los cambios realizados desde la otra.

El QR de localhost solo funciona en este ordenador; no se anuncia como acceso desde el móvil de Gregorio. Para ello hará falta una URL HTTPS accesible y autorizada.

Detener desde otra terminal en la misma raíz:

```powershell
node artifacts/go-print-web/tools/demo.mjs --stop
```

También puede cerrarse con Ctrl+C. No terminar a la fuerza procesos ajenos. El cierre normal detiene únicamente el PostgreSQL temporal de la demo y limpia sus datos temporales.

En un checkout nuevo, primero deben instalarse las dependencias del workspace con pnpm y preparar los auxiliares locales de pruebas ya documentados en etapa 2. La demo usa `.cache/go-print-native/node_modules/pg` y los binarios de `@embedded-postgres/<plataforma>-<arquitectura>` allí instalados; no instala servicios del sistema. PGlite solo es necesario para la prueba SQL de etapa 1. La demo no es un servidor para documentos reales.

Comandos de comprobación utilizados:

```powershell
node node_modules/typescript/bin/tsc -b lib/api-zod lib/db
node node_modules/typescript/bin/tsc -p artifacts/api-server/tsconfig.json --noEmit
node node_modules/typescript/bin/tsc -p artifacts/go-print-web/tsconfig.json --noEmit
node node_modules/vite/bin/vite.js build --config artifacts/go-print-web/vite.config.ts
node artifacts/api-server/build.mjs
node --test artifacts/api-server/supabase/tests/go-print-stage1.test.mjs artifacts/api-server/supabase/tests/go-print-stage2.test.mjs artifacts/go-print-web/tests/web.test.mjs
Push-Location artifacts/api-server
node --test tests/*.test.mjs
Pop-Location
git diff --check
```

## 10. Requisitos pendientes para el piloto real del lunes 19

1. **Análisis fiable de archivos**: implementar y revisar un adaptador real; procesar PDF/JPEG/PNG en un entorno aislado con límites y plazos; obtener resultado ligado al hash y recuento real de páginas. Probar documentos peligrosos, inválidos, cifrados, grandes y fallos del analizador. La falta, error o demora del analizador debe mantener la cuarentena. Es el bloqueo principal para producir documentos de clientes.
2. **Autorización expresa de infraestructura e integración**: revisión de esta rama y autorización independiente antes de aplicar migraciones, provisionar almacenamiento, integrar o desplegar. Nada de ello está autorizado por esta entrega.
3. **Persistencia y almacenamiento reales**: aplicar y comprobar las dos migraciones en un entorno autorizado, crear/verificar el bucket privado, configurar la identidad de base de datos y su permiso para usar `go_print_backend`, aislar los secretos del servidor y probar RLS con las credenciales efectivas. No usar la base temporal ni el almacenamiento en memoria de la demo.
4. **Conectar el runtime real**: `GO_PRINT_ENABLED`, `GO_PRINT_DATABASE_URL`, `SUPABASE_URL`, `GO_PRINT_STORAGE_SERVICE_KEY` y la configuración pública de Auth existente, además del adaptador real del analizador. Configurar secretos fuera del frontend y habilitar el circuito solo tras las comprobaciones. No existe un interruptor que simule análisis exitosos.
5. **Publicación web HTTPS y API**: alojamiento de `artifacts/go-print-web/dist`, rutas SPA y proxy del mismo origen para `/api`; verificar cabeceras de seguridad, TLS, límites/tiempos de subida y ausencia de claves en logs del proxy. La autenticación de personal reutiliza GO. Generar el QR definitivo para esa URL, no para localhost.
6. **Configuración real de Gregorio**: cargar las opciones, zona horaria, plazos, capacidad, gavetas y condiciones ya recopiladas y verificadas. Mantener precio pendiente cuando no existan tarifas verificadas. Vincular el propietario verificado correcto; no crear permisos globales ni volver a solicitar datos ya recopilados.
7. **Eliminación y operación**: programar el trabajador de borrado preparado en etapa 2, verificar retención efectiva y reintentos, y habilitar observación de fallos y procedimientos de recuperación sin registrar documentos ni enlaces privados.
8. **Prueba integral del entorno definitivo**: con documentos de prueba, completar recepción, análisis real, propuesta/aprobación, capacidad, producción manual, gaveta, búsqueda, entrega y borrado; repetir concurrencia y aislamiento con las cuentas y servicios efectivos. Probar cierre/caducidad de sesión y recuperación mediante enlace guardado.
9. **Prueba presencial en equipos reales**: móvil ES/EN, cámara y QR HTTPS, navegador del establecimiento, subida desde archivos/fotos, zonas horarias y tamaños máximos. Verificar el procedimiento manual de impresión únicamente después de la validación y la preparación/entrega sin duplicidades. No hay integración de impresoras físicas ni impresión automática en esta etapa.

Hasta completar estos requisitos, la entrega permite una demostración local funcional y segura con datos ficticios, pero **no autoriza ni acredita el uso con documentos reales de clientes**.
