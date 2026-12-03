# GO Imprimir — experiencia profesional móvil

18/10/2026 · `codex/go-imprimir-agent5`. Cambio de presentación y navegación sobre el trabajo existente.

## Resultado

- Eliminados Núcleo/Nivel, las instrucciones iniciales, el indicador de personal autorizado, el pie de desarrollo y el retroceso superior izquierdo. Se mantienen los errores y los avisos de seguridad y simulación que afectan a una operación.
- En móvil, GO inicial mide 180 × 180 px y Acceso tiene un área de 128 × 132 px, con círculo de 100 px. El conjunto se coloca abajo con margen seguro; en los tres tamaños comprobados GO termina a 20 px del borde útil inferior, antes de aplicar las áreas seguras del dispositivo.
- GO abre Acceso sin sesión; con una sesión autorizada abre directamente Todos los pedidos. No atraviesa un panel de IA, no muestra peticiones ficticias y no llama a servicios externos. La reserva interna para IA se conserva sin presentarla como operativa.
- Retorno inferior derecho cuadrado de 54 × 54 px, esquinas redondeadas e icono blanco: un botón a profundidad 1; dos destinos distintos a partir de profundidad 2; ninguno inútil en el inicio. Su fila reserva espacio y permanece fuera del contenido desplazable.
- Las hojas de edición móviles utilizan todo el panel disponible. Las órbitas permanecen en el inicio y en los niveles de selección; se retiran del espacio de un editor concreto, evitando cabeceras cortadas o superpuestas.
- Email y Contraseña completos, texto de 16 px, campos de al menos 48 px, ancho limitado al panel y desplazamiento vertical. No se modifica el envío, renovación o autorización de credenciales.
- El viewport profesional sigue VisualViewport para la altura visible y el desplazamiento del teclado de iOS. Al escribir en un área corta, oculta la navegación orbital contextual y mantiene el campo accesible. La superficie del cliente no utiliza esos ajustes.
- Productos, tarifas, perfiles, papeles, gramajes, formatos, materiales, bandejas, prioridades y pedidos mantienen sus controles y sus servicios originales. La tabla de productos pasa a fichas compactas en móvil; conserva tabla en escritorio. La impresora ya asociada presenta su estado en lugar de repetir un botón de asociación deshabilitado.
- Los datos actuales del establecimiento se pueden consultar desde Configuración. Su edición general no se ha inventado: esta API de impresión no proporciona un editor de ficha empresarial. Tarifas, productos, impresoras y reglas sí conservan su edición y guardado existentes.

## Verificación

112 pruebas web aprobadas: las 106 existentes más 6 nuevas de navegación profesional y viewport. La prueba anterior de inventario conserva sus comprobaciones de seguridad, asociación, formatos y límites; solo actualiza dos expectativas de texto a los nuevos nombres visibles. TypeScript y compilación Vite correctos; permanece la advertencia previa de importación estática/dinámica de QR, sin fallo de compilación.

Comprobaciones de navegador:

| Tamaño | Comprobado |
|---|---|
| 375 × 667 | Inicio abajo; acceso; tarifas; productos y compatibilidad; impresoras, orientación, materiales, bandejas y prioridades; navegación de retorno; ausencia de desbordamiento horizontal |
| 390 × 844 | Inicio; ocho tarifas; acceso autorizado; impresoras; retorno; comparación exacta de geometría del cliente |
| 430 × 932 | Inicio; tarifas; impresoras y sus campos completos, sin desbordamiento horizontal |
| 390 × 350 | Área reducida al escribir: Email/Contraseña dentro del ancho, foco conservado y Entrar alcanzable mediante scroll, antes de la fila de retorno |
| 1280 × 800 | Panel profesional operativo, campos dentro del ancho, panel y navegación separados, sin desbordamiento horizontal |

Se creó únicamente un borrador local de regla, se comprobó su conservación al retroceder y volver y se descartó recargando la configuración guardada. No se guardaron cambios de tarifas, productos, impresoras, reglas o pedidos. No se solicitó detección física ni impresión.

El marco temporal de tamaños usa los mismos componentes compilados con esbuild y el servidor local existente con su autenticación intacta. Evita una incompatibilidad del preload de Vite con iframes loopback del navegador integrado. La compilación Vite final también se probó en el marco privado existente de 390 × 844, con inicio de sesión y autorización del servidor correctos. El marco temporal solo escucha en loopback y se cierra tras comprobarlo.

No se controla un iPhone físico desde estas herramientas. La apertura/cierre del teclado y las barras reales de Safari requieren la comprobación final en el teléfono; la reducción de altura aquí es una prueba de geometría, no una sesión real de Safari.

## Protección del trabajo anterior

- 24 archivos protegidos comparados por SHA-256, sin diferencias: vistas/acciones del cliente, motor inmediato, modelo orbital, contratos de impresión, backend y agente Windows.
- El contenido anterior completo de styles.css se conserva exactamente. Todas las reglas nuevas se limitan al entorno profesional o a sus controles exclusivos.
- Cliente a 390 × 844: núcleo 133,578125 px, satélites 109,796875 px, mismas seis posiciones; Recogida termina en y=830,5078125, exactamente como antes.
- Sin cambios de precios, cálculos, permisos, autenticación, cuarentena, documentos o persistencia. Sin migraciones, cambios productivos, commit, merge, push ni despliegue.

## Archivos de esta entrega

- `artifacts/go-print-web/src/orbital.tsx`: acción profesional directa, eliminación del ruido y navegación inferior.
- `artifacts/go-print-web/src/staff.tsx`: acceso limpio, recorrido manual directo y datos existentes de Configuración.
- Nuevo `artifacts/go-print-web/src/staff-mobile.ts`: adaptación al viewport visible y foco.
- `artifacts/go-print-web/src/styles.css`: reglas profesionales aisladas para tamaño, posición, formularios y controles táctiles.
- `artifacts/go-print-web/src/operations-workspace.tsx`: presentación compacta de productos y ayudas secundarias pertinentes.
- `artifacts/go-print-web/src/printer-setup.tsx`: acciones breves, estado de asociación y avisos operativos conservados.
- Nuevo `artifacts/go-print-web/tests/staff-mobile.test.mjs`: seis pruebas adicionales.
- `artifacts/go-print-web/tests/immediate.test.mjs`: expectativas de dos textos de inventario actualizadas; garantías anteriores conservadas.
- Este informe. Los auxiliares de comprobación y copias previas quedan solo en `.cache`, fuera de la aplicación.

## Revisión privada

Panel desde iPhone con Tailscale conectado:

`http://100.105.48.111:5185/imprimir/demo-gregorio/panel`

La demo y el puente privado existentes permanecen activos. Recargar para recibir la compilación nueva. La detección de equipos sigue correspondiendo al agente autorizado del ordenador de la imprenta. No se habilitan impresoras físicas ni documentos reales: siguen pendientes el analizador real, el procesamiento seguro y la verificación presencial de los controladores.
