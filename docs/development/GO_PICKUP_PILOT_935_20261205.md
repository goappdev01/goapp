# PC2 · #935 · Encargos de alimentación · 05/12/2026

Base auditada: origin/desarrollo f5f1df48abcc14bc4e3a83ab0489d1ec760074ee.
Rama: codex/pc2-food-pickup-935-20261205. Destino: PR a desarrollo, sin MAIN ni despliegue.
Orden expresa de ejecución del propietario: sustituye la restricción anterior de mero traslado.

## Implementado y conectado

- Nueva reserva: décima categoría Supermercados y alimentación, con las 13 secciones de #935, desde el catálogo sectorial común. Los nueve sectores mantienen IDs, orden y reglas. Las filas conservan tres celdas también en la última fila.
- Piloto visible únicamente con la comprobación administrativa interna existente. El servidor revalida JWT, membresía activa y permiso development mediante el middleware común; la visibilidad no concede acceso.
- Recorrido cliente: sección, comercio/sucursal, catálogo opcional o texto libre, cantidades/medidas aproximadas, preparación, observaciones, fecha/franja en la zona del comercio, presupuesto opcional, revisión y confirmación. Sin mesa, profesional, comensales ni duración ficticios.
- Empresa: misma identidad, catálogo y asistente. Preparación/recogida en el paso de espacios, sin otro asistente, sin plano obligatorio ni servicios obligatorios. Franjas, capacidad, antelación, categorías, texto libre y activación editable. Las actividades existentes conservan sus requisitos.
- Estados, consultas, faltas de existencias y propuestas de productos/franja/importe; el cliente acepta o rechaza los términos concretos, sin modificar silenciosamente el acuerdo anterior. Presupuesto superado: aceptación expresa del importe exacto. Pago presencial, sin cobros.
- Mis encargos, guardar habitual y repetir con cantidades editables y nueva fecha obligatoria; repetir no envía ni paga automáticamente.
- La referencia de encargo alimenta una proyección por ID/revisión para los adaptadores existentes de Calendario, Listados y avisos. No se crea un calendario ni una reserva de servicios alternativos.
- Borrador **local explícito**, aislado por cuenta/comercio/sucursal. No se presenta como sincronización central. Antes del envío se conserva la operación exacta y su clave; perder la respuesta no habilita una segunda operación con otras condiciones. Reintento explícito, sin bucles automáticos.
- Controles nuevos GoPressable: feedback, bloqueo durante la promesa y errores contextuales. Navegación flotante común, Atrás encima de Cerrar y lateralidad existente.

## Dependencia externa aislada, no simulada

No se ha localizado en desarrollo el contrato operativo de recogida #932 ni un adaptador de persistencia aprobado por Nelson. Sí existen el canal de catálogo pickup y la referencia de borrador de Compras; ninguno acredita un sistema de pedidos persistente. Se solicitó referencia publicada a PC1 en el comentario único de coordinación #938.

lib/api-zod/src/pickup.ts es el **contrato candidato común**; artifacts/api-server/src/lib/pickupService.ts implementa el controlador transaccional sobre PickupRepository. No se ha creado un segundo almacenamiento por sector. Si PC1 aporta una implementación publicada, se adapta esta misma frontera en lugar de duplicarla.

La ruta /api/supabase/pickup/capabilities responde available:false al ADMIN autorizado. Sin repositorio común, las operaciones responden 503 PICKUP_PERSISTENCE_PENDING. La aplicación no muestra negocios ficticios ni éxito de envío. Ninguna variable de entorno puede activar un almacén temporal. El repositorio en memoria está exclusivamente en tests.

**No completado:** persistencia PostgreSQL real, RLS de encargos/sucursales, idempotencia durable real, eventos/avisos reales, recepción entre dispositivos y prueba física del propietario. La configuración de recogida no se declara guardada sin confirmación del repositorio. La decisión estructural está separada en GO_PICKUP_PERSISTENCE_PENDING_20261205.md.

## Comprobaciones reproducibles sin datos reales

Desde raíz (Node instalado, sin instalaciones nuevas):

~~~text
node --experimental-strip-types --test artifacts/api-server/tests/pickup.test.mjs artifacts/api-server/tests/pickup-routes.test.mjs
node node_modules/typescript/lib/tsc.js -b lib/api-zod lib/db
node node_modules/typescript/lib/tsc.js -p artifacts/api-server/tsconfig.json --noEmit
node node_modules/typescript/lib/tsc.js -p artifacts/go-app-mobile/tsconfig.json --noEmit
git diff --check
~~~

Desde artifacts/go-app-mobile:

~~~text
node --experimental-strip-types --test tests/pickup-native.test.mjs tests/module-publication.test.mjs tests/business-demo.test.mjs tests/business-wizard-speed.test.mjs tests/catalog-review-products.test.mjs
~~~

El HTTP de pruebas usa un puerto efímero loopback y reemplaza únicamente Supabase por respuestas sintéticas; ejecuta el middleware administrativo y router reales. Los tests nativos ejecutan los componentes TSX con React y transporte sintético; no acreditan el teclado ni los gestos de iPhone. Anchuras 320/390/768 y ambas lateralidades verifican estructura y acciones; no sustituyen QA visual.

## Activación y comprobación física posteriores

1. PC1 confirma rama/SHA/versión del contrato #932; Nelson aprueba el adaptador y, si son imprescindibles, las migraciones versionadas. No se autoriza SQL mediante este documento.
2. Implementar PickupRepository bajo el JWT original, con las garantías de la decisión pendiente. Integrar y comprobar en DEV antes de habilitar datos, sin producción ni cobros.
3. Solo con capacidad real disponible: ADMIN → Nueva reserva → Supermercados y alimentación → sección → comercio de prueba autorizado. Introducir un producto libre o elegir catálogo, fecha/franja, presupuesto → Revisar → Confirmar. Debe devolver ID y estado verdaderos.
4. Comercio de prueba: Empresa → configuración → Preparación y recogida. Confirmar/proponer cambio → aceptación cliente → preparar → listo → importe final aceptado si procede → entregado. Recuperar la misma identidad desde ambos dispositivos y revisar Calendario/Listados sin duplicados.
5. Repetir habitual, cambiar cantidades/fecha, cancelar sin enviar, forzar conflicto de revisión y repetir petición tras pérdida de respuesta. Verificar aislamiento y capacidad con dos clientes sintéticos.

Los Metros 8088, 8089 y 8090 se conservan; no se solicita una prueba que aparente que este flujo ya está disponible remotamente. #934 conserva su preview de navegación en 8089. No cambios en PC1, PC3, producción, pilotos, GO Espacios, Tailscale ni fábrica. Sin coste ni inferencias.

## Recuperación

La base f5f1df48 permanece intacta. La implementación vive en una rama independiente; no se aplicó SQL ni se cambió ningún registro, por lo que no hay datos que restaurar. Si se rechaza el contrato candidato, conservar el commit y adaptar la frontera en otro commit; no resetear avances ajenos. El PR no debe presentar como verificadas las garantías que dependen del futuro adaptador central.

## Evidencia de compatibilidad

La pasada amplia móvil produjo 214/227 resultados correctos. Doce fallos se reprodujeron por nombre contra las fuentes originales de origin/desarrollo (7 + 5), con sus mismos límites de fixture/expectativas antiguas: no se modifican motores aprobados para ocultarlos. La prueba restante recorría todos los sectores suponiendo que todos usan StepEspacios; se adapta para mantener los nueve sectores originales y comprobar Alimentación por separado en StepPickup. Se reejecutan esas pruebas dirigidas; no se declara que la suite heredada completa esté verde. Evidencias locales ignoradas: .local/pickup-regression.log, pickup-baseline.log y pickup-baseline-remaining.log dentro del móvil.

Las pruebas del repositorio sintético verifican aislamiento por comercio **y sucursal**, historial exacto de términos/propuestas y proyección por ID. Su adaptador de base de datos continúa pendiente: ni un HTTP 200 ni el resultado sintético prueban RLS o persistencia remota.
