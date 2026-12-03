# GO Imprimir — transformación orbital, primera versión para revisión

Continuación actual: [pedido inmediato, productos y agente local de impresión](GO_IMPRIMIR_PILOTO_AGENTE_LOCAL.md). La impresión física continúa bloqueada hasta completar sus dependencias técnicas y autorización.

Continuación funcional posterior: [tarifas automáticas, recuperación y validación conjunta](GO_IMPRIMIR_TARIFAS.md). El informe siguiente conserva el alcance y los resultados de la primera entrega orbital.

## Inventario y equivalencias antes de implementar

Se conserva la etapa 3 (91 pruebas), sus rutas y la lógica del servidor. Referencia consultada solo en lectura: `codex/go-v1-joint-integration-20261015`, worktree `C:\Users\Usuario\.codex\worktrees\go-v1-joint-integration-20261015\goapp-profile-logout`.

Patrones actuales: `artifacts/go-app-mobile/app/index.tsx` (PremiumOrbitBtn, geometría trigonométrica, navegación por categorías, núcleo IA), `components/landing/landingResponsiveLayout.ts`, `LandingContentViewport.tsx`, `components/ui/GoBreadcrumb.tsx` y `GO_LOCK_V1.md`. Se adaptan los patrones a botones, SVG y CSS de React DOM; no se copian componentes React Native. Ninguna modificación del GO principal o de Metro 8086.

Arquitectura: una instancia de núcleo IA dorado, satélites funcionales de color, sustitución del anillo por subopciones, una flecha para una capa real y dos para la raíz. Centro contextual con encabezado fijo y desplazamiento interior. La IA figura desconectada, conserva un borrador local y no envía información ni ejecuta operaciones. El modo manual es completo.

### Cliente

| Función existente                                  | Órbita y profundidad                               | Acción conservada                                               |
| -------------------------------------------------- | -------------------------------------------------- | --------------------------------------------------------------- |
| Añadir documentos, selección de archivos           | Documentos → Añadir / Seleccionados                | Archivos locales hasta envío                                    |
| Catálogo y blanco/negro o color                    | Opciones → Catálogo / modos realmente configurados | `GET /shops/:slug`, selección de `print_option_id` existente    |
| Cantidad                                           | Copias                                             | Entrada precisa central, contrato actual                        |
| Fecha/hora máxima                                  | Recogida                                           | Fecha solicitada y zona horaria, sin prometer confirmación      |
| Resumen, precio pendiente, pago en establecimiento | Revisar → Resumen / Enviar                         | `POST /businesses/:id/orders` tras confirmación explícita       |
| Seguimiento con enlace privado                     | Seguimiento                                        | Procesamiento local del enlace y `GET .../orders/:id`           |
| Estado y fechas                                    | Estado del pedido                                  | Solicitada y confirmada separadas                               |
| Presupuesto alternativo                            | Presupuesto → Condiciones / Aceptar / Rechazar     | `POST .../approve`, `POST .../decline`                          |
| Estado de documentos, reintento y eliminación      | Documentos → Estado / Reintentar / Eliminar        | `PUT` y `DELETE .../documents/:id` con permisos originales      |
| Código independiente                               | Recogida                                           | Solo localizar recogida; no concede acceso al pedido            |
| Enlace privado, copia                              | Enlace privado                                     | Fragmento y memoria, sin almacenamiento persistente             |
| Nuevo pedido/borrar sesión                         | Nuevo pedido                                       | Acción explícita en el centro, sin enviar ni borrar por navegar |
| Español/inglés                                     | Control persistente                                | Cambia textos sin reiniciar borradores                          |

El núcleo ya representa GO Imprimir. No existe una primera órbita redundante «Imprimir».

### Profesional

| Función existente                                          | Órbita y profundidad                                                    | Acción conservada                                                     |
| ---------------------------------------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Acceso autorizado                                          | Acceso en el centro                                                     | Login/refresh GO existentes; sin datos privados antes de autorización |
| Cola completa y pendientes                                 | Pedidos → Todos / Pendientes                                            | `GET /queue`, últimos 100, incluye recibido y revisión                |
| Presupuestos esperando respuesta                           | Pedidos → Presupuestos                                                  | Filtro de estados/quote_status existentes                             |
| Pedidos aceptados                                          | Pedidos → Aceptados                                                     | Estado `aceptado`                                                     |
| Preparación                                                | Preparación → Aceptados / En producción                                 | Estados existentes, sin forzarlos                                     |
| Recogidas y entregados                                     | Recogidas → Listos / Entregados                                         | `preparado`, `entregado`                                              |
| Rechazados y cancelados                                    | Pedidos → Cerrados                                                      | Ambos estados siguen accesibles                                       |
| Detalle de cualquier pedido                                | Lista central → Pedido → Resumen / Documentos / Presupuesto / Gestionar | `GET .../management`                                                  |
| Precio y fecha alternativa                                 | Pedido → Presupuesto                                                    | `POST .../quote` con versión                                          |
| Nota, aceptación/rechazo, producción, preparación, entrega | Pedido → Gestionar                                                      | Exclusivamente transiciones suministradas por el servidor             |
| Franja y gaveta para la transición                         | Pedido → Gestionar → campos contextuales                                | Configuración y transición existentes; exclusividad en servidor       |
| Capacidad                                                  | Capacidad                                                               | Disponibilidad calculada en servidor                                  |
| Gavetas                                                    | Gavetas                                                                 | Vista libre/ocupada; asignación solo al preparar                      |
| Búsqueda por código                                        | Buscar                                                                  | `POST /pickup/lookup`, código en cuerpo                               |
| Descarga autorizada                                        | Pedido → Documentos                                                     | Solo validado, subido y vigente; control final servidor               |
| Enlace y QR                                                | Imprenta → Enlace / QR                                                  | URL pública específica, QR local                                      |
| Actualizar y salir                                         | Controles persistentes                                                  | Consultas y cierre de sesión en memoria                               |

Raíz profesional: Pedidos, Preparación, Recogidas, Capacidad, Gavetas, Buscar e Imprenta. Las listas/tablas viven únicamente en el espacio de trabajo. Los borradores se conservan por `orderId` al cambiar de profundidad, de pedido y al refrescar tras un conflicto.

## Límites de esta transformación

Solo interfaz y navegación del paquete `artifacts/go-print-web`, pruebas de interfaz y documentación. Sin cambios de contratos, backend, permisos, migraciones, autenticación global, servicios externos de IA ni impresoras físicas. Cuarentena continúa bloqueando descarga/apertura/producción. La demo usa datos ficticios y no acredita preparación para documentos de clientes.

## Validación y entrega

Primera versión funcional de las dos experiencias, pendiente de revisión visual del usuario. No es el diseño definitivo. No se han añadido dependencias ni alterado contratos o reglas de negocio.

### Archivos de esta transformación

Creado:

- `src/orbit-model.ts`: árbol de acciones de cliente y profesional, navegación por profundidades y paginación orbital en paisaje compacto.
- `src/orbital.tsx`: núcleo IA, órbitas, migas de profundidad, regreso, espacio contextual, teclado y foco.
- `src/staff-state.ts`: conservación de borradores por pedido y agrupaciones de estados reales.
- `tests/orbit.test.mjs`: pruebas de alcanzabilidad, permisos de navegación, regreso, borradores, IA desconectada y adaptación compacta.
- `tests/staff-session.test.mjs`: nueve pruebas de renovación concurrente, respuestas tardías, cierre/cambio de sesión, errores de negocio y autorización inicial.
- Este documento de inventario y entrega.

Modificado dentro de `artifacts/go-print-web`:

- `src/main.tsx`: ambos contextos permanecen montados; alternar cliente/profesional o idioma conserva el trabajo.
- `src/public.tsx`: operaciones del cliente mediante órbitas y espacio de trabajo, con los handlers de API existentes.
- `src/staff.tsx`: gestión orbital de pedidos, presupuestos, recursos, búsqueda y documentos; renovación compartida de sesión y descarte de respuestas tardías tras salir, sin cambios en la autenticación global.
- `src/styles.css`: identidad GO, núcleo dorado, satélites, profundidad y adaptación escritorio/móvil/paisaje; scroll limitado al contenido.
- `tools/demo.mjs`: marco de revisión responsive exclusivo de la demo local. Solo las rutas locales expresamente marcadas admiten un iframe del mismo origen; la protección general contra marcos externos se conserva.

Las rutas de los archivos nuevos, salvo este documento, también parten de `artifacts/go-print-web`. Los archivos de las etapas 1–3 que ya estaban sin commit no forman parte del rediseño. La API, los contratos y las migraciones se han comparado con su estado anterior y permanecen sin cambios.

### Pruebas automáticas

Resultado: **113 pruebas aprobadas, cero fallos y cero omitidas**: 47 de API/reglas/permisos/archivos, 40 de SQL y concurrencia, 26 de web (las 4 existentes, 13 orbitales nuevas y 9 de sesión concurrente).

Se han ejecutado:

```powershell
node node_modules/typescript/bin/tsc -b lib/api-zod lib/db
node node_modules/typescript/bin/tsc -p artifacts/api-server/tsconfig.json --noEmit
node node_modules/typescript/bin/tsc -p artifacts/go-print-web/tsconfig.json --noEmit
node node_modules/vite/bin/vite.js build --config artifacts/go-print-web/vite.config.ts
node artifacts/api-server/build.mjs
node --test artifacts/go-print-web/tests/*.test.mjs
node --test artifacts/api-server/supabase/tests/go-print-stage1.test.mjs artifacts/api-server/supabase/tests/go-print-stage2.test.mjs
```

Además, `node --test tests/*.test.mjs` desde `artifacts/api-server`. SQL se prueba en PostgreSQL temporal local, sin conexión a producción. TypeScript de contratos/DB/API/web y las compilaciones web/API han terminado correctamente.

Las pruebas orbitales cubren todos los destinos manuales, opciones comerciales realmente configuradas, acceso privado inaccesible antes de autorización, selección previa de pedido, capas reales de regreso, ausencia de ejecución de acciones por navegar, botones accesibles ES/EN, borrador de IA sin llamadas externas, borradores independientes por pedido y estados cerrados. Las pruebas anteriores mantienen la cobertura de permisos por negocio/pedido, límites y archivos inválidos, cuarentena, versiones, capacidad y gavetas.

### Revisión funcional y visual local

Con datos ficticios se ha recorrido en navegador:

- Cliente: documentos → copias → fecha → opciones → revisión → creación y subida; borrador conservado al volver entre profundidades y al alternar contexto/idioma.
- Profesional: acceso, cola, detalle, revisión, propuesta de presupuesto y fecha alternativa; cambio de pedido A → B → A conserva los borradores separados.
- Cliente y profesional sobre el mismo pedido: aprobación de presupuesto, conflicto real de versión con borrador conservado, actualización, nuevo presupuesto y rechazo; el pedido queda cancelado conforme a las reglas del servidor.
- Búsqueda profesional por código de recogida; documento en cuarentena visible sin botones de descarga y transición de producción bloqueada por el servidor.
- Núcleo IA: borrador local, envío deshabilitado, regreso manual y Escape con foco devuelto al núcleo. Cerrar sesión o limpiar la sesión del pedido reinicia este borrador.
- Tamaños reales de contenido 390×844 y 844×390: sin scroll global ni solapamientos entre órbitas y panel; desplazamiento interior disponible. En paisaje, «Más» recorre todas las órbitas y mantiene el borrador. Cliente y profesional revisados en móvil; navegación manual por teclado revisada.

Las capturas locales están en `.cache/go-print-orbital-client.png`, `.cache/go-print-orbital-professional-root.png`, `.cache/go-print-orbital-professional.png`, `.cache/go-print-orbital-mobile.png`, `.cache/go-print-orbital-landscape.png` y `.cache/go-print-orbital-professional-mobile.png`. La revisión con marcos de navegador no sustituye una prueba posterior en un teléfono físico.

### Ejecutar la única demo local

Desde el worktree del Agente 5:

```powershell
node node_modules/vite/bin/vite.js build --config artifacts/go-print-web/vite.config.ts
node artifacts/go-print-web/tools/demo.mjs
```

- Cliente: <http://127.0.0.1:5185/imprimir/demo-gregorio>
- Profesional: <http://127.0.0.1:5185/imprimir/demo-gregorio/panel>
- Acceso ficticio, exclusivo de esta demo: `operador@demo.invalid` / `Demo-local-2026!`.
- Revisión móvil: <http://127.0.0.1:5185/__demo/review?mode=phone&audience=client>; cambiar a profesional desde el marco.
- Revisión paisaje: <http://127.0.0.1:5185/__demo/review?mode=landscape&audience=client>.

La demo sirve el frontend compilado y utiliza la API real con PostgreSQL temporal, almacenamiento privado en memoria y un pedido ficticio inicial. Cada arranque crea datos nuevos. Para detenerla desde otra terminal del mismo worktree:

```powershell
node artifacts/go-print-web/tools/demo.mjs --stop
```

Al entregar se detiene el proceso de revisión. Los comandos anteriores permiten reproducirla. No utiliza Metro 8086. Los enlaces privados y las sesiones se conservan solo en memoria del navegador: hay que guardar el enlace privado antes de recargar o iniciar otro pedido.

### Seguridad pendiente y preparación del piloto

El analizador real sigue **no disponible**. Verificar firma/formato no convierte un documento en seguro: las subidas permanecen en cuarentena y no pueden abrirse, descargarse ni pasar a producción. No hay un analizador ficticio ni una vía de desbloqueo en la demo. Se conserva el aislamiento por `business_id`, los permisos por pedido, las versiones y los límites de 5 archivos, 20 MiB/archivo y 50 MiB/pedido.

Para el piloto presencial del 19 de octubre faltan: revisión visual de esta propuesta; conectar y verificar un analizador real aislado; preparar con autorización el entorno persistente y privado de prueba (migraciones y almacenamiento); cargar la configuración verificada de Gregorio y probar el circuito completo con documentos ficticios ya analizados, incluidos producción, gavetas y entrega. Sin tarifas verificadas, el precio continúa pendiente de confirmación y el pago se realiza en el establecimiento. La IA central puede seguir desconectada: el circuito manual no depende de ella.

Siguen vigentes los requisitos de `GO_IMPRIMIR_ETAPA3.md`, apartado 10: URL HTTPS accesible con rutas SPA/proxy de API y QR definitivo; trabajador de eliminación y política de retención, con observación de fallos; prueba presencial en el teléfono y los equipos reales. Esta entrega visual no implica autorización para publicar ni para activar esos recursos.

No se han realizado commits, push, merge, despliegues ni cambios productivos. La rama de integración conjunta y su Metro no se han modificado.
