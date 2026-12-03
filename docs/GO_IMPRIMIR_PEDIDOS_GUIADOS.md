# GO Imprimir V1 — hoja única de impresión y biblioteca pendiente

## Funcionamiento implementado

Núcleo GO Imprimir → «Continuar manualmente» abre directamente una **única hoja de impresión**. Documentos, Opciones, Copias, Recogida y Revisar abren esa misma hoja; no hay pasos, pestañas ni submenús obligatorios. Seguimiento sigue disponible por enlace privado y se abre automáticamente tras recibir el pedido. La IA permanece desconectada y el núcleo profesional conserva su comportamiento.

- **Subir archivo / Añadir otro archivo:** PDF/JPEG/PNG, selección aditiva y eliminación individual. Solo se comprueban metadatos y límites; no se interpreta, previsualiza ni considera seguro el contenido.
- **Una fila por documento:** formato, color, caras y copias mediante controles táctiles. Ningún formato, color ni número de caras se preselecciona. Solo las combinaciones configuradas con tarifa activa pueden resolver una modalidad. Si hay varios papeles compatibles se requiere elegir el papel. Cada archivo conserva su borrador independiente.
- **GO:** un único botón valida los datos obligatorios y usa el envío anterior. Los avisos aparecen en rojo dentro de la hoja, incluido «Selecciona el formato de impresión». No desaparecen los borradores al cambiar de órbita. El presupuesto especial sigue disponible como ajuste secundario explícito y mantiene las opciones comunes de su contrato.
- **Precio y recogida:** cada fila y el total muestran «Precio pendiente de confirmar» mientras faltan páginas verificadas. No se calcula ni inventa un importe en el navegador. Fecha solicitada y pago en el establecimiento se muestran en la misma hoja. Tras el envío, el seguimiento conserva el cálculo del servidor y la confirmación expresa cuando este la autorice; no se confirma disponibilidad ni producción automáticamente.
- **Órbitas del cliente:** nombres dentro de los círculos, sin iconos. Se conserva el orden de las seis funciones y sus ángulos en móvil y escritorio. La constelación se reduce uniformemente y el contenido aparece debajo con desplazamiento. El panel profesional no cambia.

Se reutilizan `submit`, las subidas, los contratos, la API de precios y sus controles de concurrencia. El bloqueo síncrono existente impide reenvíos mientras está en curso la operación. No hay un segundo circuito de pedidos. Se ignoran respuestas de actualización anteriores a otra más reciente o de un pedido/negocio que ya no esté abierto. La fecha local escucha tanto entrada como cambio, igual que el campo anterior.

Las referencias a los archivos locales se liberan al pasar al pedido recibido y al confirmarse cada subida. Solo permanecen en memoria los archivos necesarios para reintentar una subida incompleta; nunca se copian a localStorage, IndexedDB ni una biblioteca permanente.

## Biblioteca: preparación visible, infraestructura pendiente

La biblioteca se identifica como pendiente en un apartado secundario de la hoja; la selección temporal nunca se presenta como almacenamiento permanente.

**No están implementados ni simulados:** acceso de clientes con correo y contraseña, almacenamiento personal persistente, selección de documentos guardados por el propietario, reutilización entre empresas, borrado individual o total de una biblioteca. La cuenta profesional no se reutiliza para otorgar acceso a clientes. La entrada de cuenta queda deshabilitada y explica la dependencia.

El almacenamiento actual pertenece a un pedido y a un `business_id`; no existe una biblioteca personal independiente ni autorización de transferencia entre empresas. Antes de habilitarla hacen falta:

- Integración real de la sesión de cliente con el proveedor de identidad existente, sin contraseñas almacenadas por la web ni permisos profesionales.
- Modelo privado de activos del propietario, con RLS y claves de almacenamiento inaccesibles a imprentas; identidad derivada de la sesión verificada en servidor.
- Alta de copias/referencias para un pedido mediante concesión expresa del propietario, acotada a empresa/pedido/documento, vencimiento y revocación. La imprenta nunca puede consultar la biblioteca completa.
- Mantener evidencia de análisis y hash; ninguna reutilización puede convertir un archivo pendiente en validado. Eliminar en biblioteca debe revocar el acceso futuro y limpiar sus copias sin destruir un pedido activo válido.
- Endpoints autenticados de consulta, selección y eliminación individual/total, con pruebas contra otro cliente y otra empresa. No se ha creado una tabla o endpoint ficticio para aparentar esta funcionalidad.

Por tanto, **la prueba de reutilización por el titular de una cuenta sigue pendiente**. No se incluye como prueba aprobada.

## Documentos temporales y borrado

Se conservan las caducidades por documento, los bloqueos tras vencer, la eliminación individual del pedido y el mecanismo `runPrintCleanup` con registro, reintentos y protección de subidas en curso. Las regresiones de esas funciones se ejecutan de nuevo en bases temporales. Los archivos del invitado no se guardan en biblioteca.

La ejecución periódica automática del limpiador **no está conectada en el runtime ni en la demo actual**. Para producción hace falta un trabajador/scheduler autorizado, política efectiva de retención y vencimiento de borradores abandonados, limpieza tras finalizar y supervisión de fallos. Debe probarse que no borra antes de completar un pedido activo válido, incluidas prórrogas y copias; la mera existencia de `expires_at` no acredita ese servicio automático. No se prometen borrados automáticos ya operativos ni se fijan obligaciones legales nuevas en esta entrega.

Sigue pendiente el analizador real y el recuento fiable de páginas. En la demo los documentos quedan en cuarentena, sin apertura, descarga, impresión ni precio cerrado. No se ha conectado IA externa ni se han utilizado documentos personales.

## Validación de esta simplificación

Se mantienen las regresiones de seguridad, importes del servidor, tarifas, permisos, aislamiento, capacidad, gavetas y cuarentena. Las pruebas del antiguo asistente se adaptan a la nueva hoja conservando esas garantías y comprobando selección explícita, avisos inline, uno/varios documentos, cantidades 1/17/100, edición independiente y un único envío. Se ejecutan TypeScript, Vite, pruebas web y API, y las regresiones PostgreSQL exclusivamente en bases temporales locales.

Resultado: **214 pruebas aprobadas, cero fallos/omitidas** (web 76, API 70, PostgreSQL 68), TypeScript y compilación Vite correctos. Navegador a 390 × 844: PDF ficticio A4/blanco y negro/una cara/3 copias y PNG ficticio A3/color/doble cara/2 copias en una misma hoja, sin formato preseleccionado; aviso rojo y fecha obligatoria; seis órbitas con posiciones normalizadas idénticas y borradores conservados; GO por doble pulsación produjo un solo pedido nuevo (cola de 2 a 3). Ambos archivos permanecen en cuarentena, sin controles de apertura y con confirmación económica deshabilitada. Vista de escritorio 1280 × 800 sin desbordamiento horizontal. Estas comprobaciones usan el navegador del ordenador con tamaño móvil; la revisión física de Safari en el iPhone corresponde al usuario.

Archivos de esta intervención: `src/public.tsx`, `src/guided-order.tsx`, `src/client-pricing.tsx` (solo campos opcionales del borrador local), `src/orbital.tsx`, `src/styles.css`, `tests/guided-order.test.mjs`, `tests/orbit.test.mjs` y este documento, dentro de `artifacts/go-print-web` salvo esta documentación. Sin cambios de backend, contratos, migraciones o tarifas.

## Demo local

La demo permanece en <http://127.0.0.1:5185/imprimir/demo-gregorio>. Pulsar el núcleo GO Imprimir y **Continuar manualmente**. Profesional: <http://127.0.0.1:5185/imprimir/demo-gregorio/panel>; cuenta ficticia `operador@demo.invalid` / `Demo-local-2026!`.

Si no está arrancada, desde este worktree:

```powershell
node artifacts/go-print-web/tools/demo.mjs
```

Solo datos ficticios. Cada reinicio crea una base temporal nueva; no detenerla para conservar la configuración de esta revisión. No se ejecutan migraciones productivas, commits, merge, push ni despliegues.

## Limpieza visual aprobada como base — 18 de octubre

Se conserva la composición y el procedimiento de pedido. El núcleo pasa de 0,35 a 0,365 veces el ancho orbital, sin mover los centros de las seis órbitas. Tipografía mayor y seminegrita dentro de los círculos; «IMPRIMIR» aumenta su tamaño. En la revisión 390 × 844: núcleo de 134 px, órbitas de 110 px, etiquetas de 18 px; al abrir una función las etiquetas quedan en 13,23 px, sin desbordamiento. También se comprueba inglés.

La interfaz pública retira rótulos de desarrollo, franja superior, profundidad visible, slug y pie técnico. Las dos flechas inferiores usan las acciones existentes: volver una profundidad/cerrar IA y volver al Landing. Tienen 48 × 48 px y una franja propia inferior con área segura, fuera de la zona desplazable de formularios. Se verifica que no cubren GO; volver desde IA conserva la fecha del borrador. Solo se conserva el contador informativo de archivos cuando hay una selección temporal; blanco y con borde completo, sin aspecto de acción. El pago se sigue indicando en la hoja.

La cabecera cambia «Profesional» por «Empresa» únicamente al recibir el estado autorizado del panel. El inicio de sesión sigue comprobando las lecturas privadas de cola/configuración antes de publicar la sesión; el selector no autentica. Cuenta ficticia autorizada y cierre de sesión comprobados en navegador. Sin cambios en tarifas, pedidos, archivos, API, reglas o persistencia.

Validación de esta intervención: 77 pruebas web aprobadas, TypeScript y Vite correctos; comprobación en navegador del ordenador a tamaño iPhone, sin acreditar una prueba física de Safari. La demo y el puente privado se mantienen sin reiniciar su base temporal.

Para documentos reales siguen pendientes el analizador real autorizado y el recuento seguro de páginas, la ejecución periódica y supervisada del limpiador y la preparación autorizada del entorno persistente del piloto con almacenamiento privado. La biblioteca personal y la IA son ampliaciones pendientes; la navegación manual de invitados funciona sin ellas. La limpieza visual no elimina los avisos operativos de cuarentena y precio pendiente dentro del pedido.