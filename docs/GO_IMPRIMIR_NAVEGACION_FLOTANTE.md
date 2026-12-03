# GO Imprimir — navegación flotante y acceso profesional

18/10/2026 · Agente 5 · rama `codex/go-imprimir-agent5`.

Se conservaron los cambios locales anteriores. La intervención se limita a presentación y navegación de la web.

## Cambios

- Un solo Acceso en el inicio profesional sin sesión: círculo grande de 128 px, área de 152 × 162 px aproximadamente, abajo a la derecha. Se elimina únicamente el GO que abría ese mismo acceso. El GO profesional autorizado sigue abriendo Pedidos y el GO del cliente conserva selección directa y pulsación larga.
- Hoja de acceso compacta situada abajo, sin el panel alto vacío anterior. Email, contraseña y Entrar conservan sus manejadores y valores. En móvil Entrar deja sitio a su derecha al retorno, sin quedar tapado. Al volver al formulario se conservan las credenciales introducidas en memoria; se comprobó iniciando sesión después de retroceder, sin volver a escribirlas.
- `FloatingNavigation` compartido para ambos contextos: botones cuadrados de 54 × 54 px, radio de 12 px, flechas y aspecto profesional previo. Posición fija en el viewport, independiente del contenido y sin fila inferior.
- Ningún retorno inútil en el Landing. Uno a profundidad 1; dos cuando retroceder y volver al inicio son destinos distintos. En IA, cerrar esa superficie y volver al inicio también se distinguen cuando corresponde. El estado de IA no repite otro botón Volver dentro del panel.
- Solo los botones reciben eventos de puntero. El espacio entre ellos deja pasar pulsaciones y desplazamiento al contenido.
- La adaptación existente a VisualViewport se comparte entre Cliente y Profesional. Sigue altura y desplazamiento visibles y eleva la navegación por encima del teclado. Se conserva el zoom del navegador.
- El margen de desplazamiento se calcula cuando el contenido coincide geométricamente con los controles: 78 px para un control de 54 px más separación, y área segura adicional cuando corresponde. Si no coinciden, el margen extra es 0. No existe un pie ni una franja que reduzca permanentemente el área de trabajo.

## Verificación

- 142 pruebas web aprobadas, sin fallos: 137 anteriores conservadas y 5 nuevas. Las expectativas antiguas de dos retornos duplicados o inactivos se adaptaron al requisito de mostrar únicamente destinos útiles. Se comprueban ambos idiomas y contextos, profundidad, cierre de IA, callbacks independientes y margen solo ante superposición.
- TypeScript web correcto y compilación Vite correcta. Persiste el aviso previo de importación estática y dinámica de `qrcode`; no impide compilar.
- Navegador: 375 × 667, 390 × 844, 430 × 932, tablet 768 × 1024 y escritorio 1280 × 800. Sin desbordamiento horizontal en las vistas comprobadas. Controles de 54 px, pulsables y sin superposición con las órbitas del cliente.
- Altura reducida 390 × 350 con foco en contraseña: campos completos, Entrar y retorno accesibles, scroll disponible. Al restaurar la altura, la hoja vuelve abajo. Esto es una comprobación de geometría, no un teclado físico de Safari.
- Recorridos comprobados: inicio y acceso profesional, autenticación de la demo, cola autorizada, inicio profesional, Configuración, Tarifas e Impresoras; cliente vacío, Documentos, Opciones, Copias, Revisar, preparación de recogida y reserva de IA. Opciones y cantidad se conservan al regresar. No se confirmó ningún pedido ni se ejecutó impresión física.
- Última compilación: en tarifas a 390 × 844, Guardar termina en y=759,6 y los controles comienzan en y=778, sin tapar la acción final. En escritorio el margen adicional medido es 0 px.
- Las pruebas de Node y las herramientas de compilación necesitaron ejecución fuera del sandbox tras comprobar errores EPERM al resolver dependencias enlazadas. No se instalaron paquetes ni se cambiaron permisos o políticas.

## Archivos

- Nuevo: `artifacts/go-print-web/src/floating-navigation.tsx`.
- Modificados: `artifacts/go-print-web/src/orbital.tsx`, `src/staff-mobile.ts`, `src/styles.css`, `tests/staff-mobile.test.mjs`, `tests/orbit.test.mjs`.
- Este informe. Compilación generada en `artifacts/go-print-web/dist`; auxiliares, copia previa y registro de pruebas en `.cache`.

Se compararon por SHA-256 y permanecen intactos `staff.tsx`, `public.tsx`, `orbit-model.ts`, `client-actions.tsx`, `tariffs.tsx` y `api.ts`. No se modificaron autenticación, permisos, tarifas, precios, QR, contratos, backend, agente Windows ni lógica de impresión. No se guardaron cambios de configuración del establecimiento. La geometría y colores de las órbitas del cliente se conservan.

## Revisión privada y límites

La demo existente sirve la nueva compilación sin reiniciarla. Con Tailscale conectado, recargar:

- Cliente: <http://100.105.48.111:5185/imprimir/demo-gregorio>
- Profesional: <http://100.105.48.111:5185/imprimir/demo-gregorio/panel>

Pendiente la comprobación física de teclado, barras y áreas seguras en Safari del iPhone. Se mantienen las dependencias anteriores del analizador real y la validación presencial de impresoras; esta intervención no habilita documentos reales ni impresión física. GO principal/Metro y los servidores y puente de GO Imprimir no se reiniciaron. Sin commit, merge, push ni despliegue.
