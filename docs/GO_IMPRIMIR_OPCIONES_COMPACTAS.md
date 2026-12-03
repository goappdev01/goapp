# GO Imprimir: Opciones compactas (21/10/2026)

## Continuidad

Se conservó el trabajo escrito antes de la interrupción: selectores compactos, catálogo por producto, intervalos, fila de copias/porcentaje y miniatura reutilizada. Al reanudar quedaban la regresión de composición que no llegó a ejecutarse por el límite de uso y las comprobaciones responsive con el ajuste final de 320 px. Se completaron sin reconstruir el módulo ni sustituir datos.

## Panel único

Orden: documento; tamaño/orientación; color/caras; papel/gramaje/acabado; páginas; copias y porcentaje; escala y ajustes aplicables; miniatura; Aceptar. Se usan selectores nativos cuando existen muchas alternativas. Servicios adicionales y márgenes/posición se despliegan en el mismo panel.

Los controles principales tienen al menos 44 px de alto y texto de 16 px. Copias y porcentaje comparten fila; el grupo −/cantidad/+ reserva 124 px mínimos, incluso a 320 px. Las reglas nuevas se limitan a la configuración del cliente. Las órbitas y el panel profesional conservan su presentación.

Todas las páginas es el valor inicial. El intervalo Desde/Hasta solo se habilita con total verificado; se conserva la validación del servidor, las páginas/hojas por copia y el cálculo en céntimos. El porcentaje selecciona escala personalizada y mantiene proporciones; Ajustar a página sigue disponible. Los ajustes y aceptaciones continúan asociados a cada documento y versión.

La miniatura existente `SafeDocumentPreview` consume exclusivamente el resultado preparado y autorizado. Se retira mientras cambia la composición, aparece inmediatamente antes de Aceptar y puede ampliarse. No hay otro motor, renderizador en el navegador ni simulación de archivos desconocidos. El acabado es una condición del producto y del trabajo: no se inventan reflejos, texturas o diferencias físicas de brillo/mate en la imagen.

## Catálogo y medidas

`client-print-catalog.ts` adapta los productos y opciones publicados a los controles; conserva sus identificadores y precios. Ofrece variantes completas o suplementos compatibles, elimina selecciones incompatibles al cambiar y evita sumar dos modalidades completas o duplicar material. Los gramajes y acabados proceden de productos activos con precio configurado; no se inventan 70/75/80 u otros valores.

`GET /api/go-print/shops/:slug/products` añade `formats`, solo nombre/ancho/alto configurados. No incluye colas, controladores ni agentes. Las impresoras deshabilitadas no aportan medidas; un mismo nombre con medidas contradictorias se omite. La autorización y las transacciones por empresa existentes no cambian. Las dimensiones comerciales no certifican márgenes físicos: el renderizado seguro conserva su comprobación independiente contra el dispositivo.

Medio folio y tamaños personalizados solo aparecen con medidas explícitas. Fotografía agrupa los tamaños publicados y dimensionados, incluyendo 10×15, 15×20 y 20×30 cm si el empresario los ofrece. No se asume que medio folio sea A5. El material etiquetado «Papel estándar · DEMO» permanece almacenado, pero deja de ofertarse como papel normal; sin catálogo válido se indica que falta configurarlo y no se acepta esa selección como modalidad publicada.

**Estado real de Gregorio al verificar:** 0 productos y 0 formatos configurados en la respuesta pública. No se añadieron productos, gramajes, dimensiones ni precios para ocultar esa ausencia. Las ocho opciones y tarifas anteriores siguen guardadas. Para ofrecer materiales reales deben configurarse desde las herramientas profesionales existentes.

## Pruebas y conservación

287 pruebas pertinentes aprobadas: 207 web (incluidos 9 casos nuevos), 47 de geometría/precios/distribución y 33 de PostgreSQL (14 de pedidos inmediatos y 19 de composición). Las suites anteriores no se eliminaron ni debilitaron. La prueba de falta de modalidades se conserva con su mensaje original; se distingue de la falta de catálogo de papel. No se suman repeticiones ni el contenedor de la sesión interactiva.

TypeScript web/API y compilaciones web/API correctos. Se mantiene el aviso no bloqueante de tamaño del paquete web. No se han añadido dependencias, tablas ni migraciones.

El navegador usa base efímera y PDF sintéticos de 8/1 páginas, compositor real de píxeles y dobles de prueba explícitos para análisis/perfil. Se comprobó: intervalo 3–8 e inválido, escalas, A4/A3, medio folio con 148×216 mm **solo como dato de ensayo**, fotografía horizontal 150×100 mm, gramajes 70/75/80/120 y fotográfico 200, mate/brillo, independencia del segundo documento y actualización de la miniatura. Esos datos no se incorporan a Gregorio.

Verificación final con anchos 320, 375, 390, 430, 768 y 1280 px: sin desbordamiento horizontal ni solapamiento de la fila de copias/porcentaje. − y + cambian realmente la cantidad. El botón Aceptar es alcanzable por desplazamiento y no se superpone al retorno flotante. La medición en navegador no equivale a Safari ni a un teclado de iPhone físicos.

Huella antes/después de la actualización: 21 pedidos, 28 registros de documentos y 5 objetos persistidos; tarifas, opciones, configuración y hashes de archivos sin cambios. El instalador Windows conserva SHA-256 `EC55940E5888631ABBE4003689812A65752830B10A1F971378F62F86E3ADF0CA`. No se ha modificado el agente ni sus vínculos.

## Pendiente y demo

Documentos desconocidos siguen bloqueados: faltan cualificar análisis ClamAV y conversión/renderizado aislado y la entrega exacta al controlador. No se interpreta un archivo desconocido para mostrar una miniatura. La coincidencia física de escala, márgenes, material y acabado requiere impresoras reales. También queda Safari físico, especialmente selector nativo, teclado, zoom y barras del navegador.

Demo activa: http://100.105.48.111:5185/imprimir/demo-gregorio (Tailscale); ordenador: http://127.0.0.1:5190/imprimir/demo-gregorio. Profesional: añadir `/panel`. Se conserva el puente privado y el bloqueo documental; no se alteran firewall, Metro ni otros proyectos.

Archivos: nuevos `src/client-print-catalog.ts`, `src/compact-print-options.tsx` y `tests/compact-options.test.mjs`; cambios en `src/{client-actions,public,immediate,print-adjustments,document-preview}.tsx` y `src/styles.css` de `artifacts/go-print-web`; `artifacts/api-server/src/go-print/operations-store.ts`; pruebas SQL `go-print-immediate-api.test.mjs` y `go-print-results.test.mjs`; este documento y enlace desde la nota de páginas/escala. Los registros y el arnés local están en `.cache`.

Sin commits, merges, pushes, despliegues, impresiones físicas ni cambios productivos.
