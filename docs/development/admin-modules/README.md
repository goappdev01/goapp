# ADMIN GO — progreso de módulos empresariales

Revisión inicial: 28/11/2026. El panel existente conserva su catálogo único de 24 módulos, contenidos, metadatos comerciales y submódulos. Véanse [inventario legible](inventory.md) e [inventario estructurado](inventory.v1.json).

## Evaluación y presentación

Los cinco criterios son alcance acordado, implementación, integración, pruebas y aceptación humana. Cada criterio acreditado o fallido requiere fuente y explicación. No se asignan pesos universales ficticios. Una estimación numérica debe identificarse como estimación y justificar su alcance. Una evaluación verificada exige criterios acreditados; un cierre verificado exige los cinco. La revisión inicial no dispone de denominadores/aceptación integrales: conserva todos los porcentajes desconocidos, no inventa 7% ni 100%.

El contorno usa la longitud real del rectángulo redondeado, comienza en el centro superior y avanza en sentido horario. 0% no dibuja línea de color; 100% cierra el recorrido; desconocido mantiene contorno neutro y «Por evaluar». La insignia reserva espacio propio; el SVG decorativo no recibe pulsaciones. Orden global descendente por porcentaje, estado y nombre; dependencia crítica conserva advertencia textual.

Desarrollo, visibilidad, autorización y publicación comercial son conceptos separados. Abrir una tarjeta utiliza solo destinos existentes y autorizados. Reservas de configuración y deporte se identifican como DEMO; documentación, backend y diseño no se presentan como producción terminada. Abrir IA no inicia escucha ni inferencias. Soporte mantiene su interruptor operativo existente.

## Persistencia y permisos

Migración oficial: `20261128202512_go_admin_module_progress_v1.sql`, proyecto GO `xiyxziyjpgnqfecbhmqn`. Solo añade dos tablas de metadatos, funciones de validación/guardado y políticas RLS. No cambia empresas, reservas, membresías, permisos concedidos ni banderas comerciales.

Lectura: membresía administrativa activa (`owner`, o `technical` con `admin.access`). Edición: propietario, o administrador técnico con los permisos existentes `admin.access` y `development`. Se verifica JWT en la API y membresía vigente en la base; el bloqueo compartido con gestión de membresías evita carreras con revocaciones. No se concede escritura directa a las tablas. No hay fallback de guardado local.

API existente `/api/supabase/admin`: `GET /module-progress`, `GET /module-progress/:key/history`, `PUT /module-progress/:key`. Escritura con revisión esperada, UUID idempotente, validación estricta y actualización/historial atómicos. Un conflicto no pisa otra revisión. Un fallo de conexión conserva el borrador y la referencia de reintento. El historial muestra las últimas 100 revisiones; no elimina las anteriores. Los datos son metadatos administrativos globales, nunca datos empresariales ni conversaciones.

Se preservó una [copia lógica del ámbito previo](pre-migration-scope.json): los objetos nuevos no existían; se registró el esquema/políticas de la dependencia de membresías sin copiar identidades personales. **No es una copia completa de la base**. No se sobrescribieron respaldos existentes ni datos ajenos. La migración es aditiva y versionada.

## Validación

- PostgreSQL local real (PGlite): 0/7/50/100, desconocido, evidencia, historial, idempotencia, conflictos, RLS, lectura denegada, escritura directa denegada y revocación. Cuentas sintéticas únicamente en la base efímera local.
- Rutas reales ejecutadas con transporte HTTP de prueba y respuestas de autenticación/Supabase controladas: JWT ausente/caducado, membresía real consultada por el middleware, permisos de desarrollo, entradas inválidas, errores, conflictos y ausencia de falsos éxitos. Esto no equivale a una sesión autenticada de producción.
- Cliente renderizado con React: leyenda primero, 24 tarjetas, orden, destinos reales/información, revocación/cambio de cuenta, editor de solo lectura, conservación del borrador, reintento y actualización solo con respuesta confirmada.
- Regresión del catálogo contra el MAIN base: textos, submódulos y metadatos idénticos. Regresión del acceso ADMIN y navegación financiera.
- TypeScript móvil completo y TypeScript de las rutas/dependencias afectadas; `git diff --check`. Detalles operativos y evidencias de publicación en `delivery.md`.

Las pruebas sintéticas y el renderizado web no acreditan interacción física iPhone/Android. Queda al propietario comprobar tamaños de letra, lateralidad, flotantes, destinos, retorno, edición e historial con su sesión real. No se crearon cuentas de producción para pruebas ni se realizaron reservas.

## Sistemas preservados

Sin cambios en autenticación, credenciales, roles asignados, GO IA/presupuesto, módulos comerciales, PC1, Tailscale ni fábrica. No se activan otras tarjetas. Metro 8088 y 8089 se sincronizan con el MAIN publicado conforme a la autorización actual del propietario, preservando la configuración efectiva de API.
