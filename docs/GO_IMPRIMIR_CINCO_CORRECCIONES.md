# Cinco correcciones de Opciones y Visualizar — 21/10/2026

## Implementación

- Gramajes: reutiliza las variantes del catálogo publicado. Solo se ofrecen valores compatibles con papel, formato, color y caras; cambiar material selecciona el producto correspondiente y reutiliza el recálculo del servidor. Una modalidad sin gramaje confirmado indica «disponibilidad pendiente». No se han añadido productos ni cambiado tarifas de Gregorio.
- Opciones tiene «Visualizar» directo al mismo `PrintResultWorkspace`. Desaparece la pregunta Sí/No. Se conserva «Continuar por el resumen» y la política existente de aceptación. El acceso directo no acepta la configuración: requiere «✓ Aceptar configuración» y el GO final permanece bloqueado mientras falten configuraciones aceptadas, precio o resultado seguro válido.
- `DocumentSummaryBlocks` presenta Documento, Papel, Impresión, Tamaño y ajuste y Precio. Nombres, páginas verificadas, intervalo, productos, gramaje, copias, caras/hojas, ajuste y valores pendientes se muestran por filas. El importe procede exclusivamente de la línea vigente calculada por el servidor. Se mantienen total, desglose, consentimiento de recorte y errores operativos.
- Ni las siete órbitas ni el agente Windows cambian. No hay migraciones ni cambios en pedidos, productos, tarifas o documentos guardados.

## Ensayo interno real, separado de las subidas desconocidas

En la demo local, entrar con la cuenta profesional de ensayo y abrir **Configuración → Ensayo interno de previsualización**. Se reutilizan `PrintLayoutControls`, `SafeDocumentPreview`, `DocumentSummaryBlocks`, `preparePrintLayout`, `paper.py` y `raster_pdf.py`.

El generador existente dibuja sus propios píxeles conocidos, de una o tres páginas de 100 × 100 puntos. Un proceso Python separado recibe únicamente geometría validada y el identificador de ese documento fijo. No recibe archivos, rutas ni URL. Produce realmente PDF rasterizado y PNG sobre A4/A3 con orientación, escala, intervalo, márgenes y posición. No usa una imagen de sustitución ni interpreta un PDF subido.

El área de ensayo tiene 5 mm de margen y está marcada **no verificada para impresora**. No equivale al perfil físico de Gregorio. No se expone la metadata ficticia de conversor del arnés de pruebas como evidencia antimalware. La procedencia es `generated_synthetic_v1`, distinta de un documento analizado.

El ensayo no crea pedidos, no proporciona un precio comercial y no envía trabajos a colas. Su aceptación está vinculada a la huella de configuración y caduca con el resultado; no sustituye las aceptaciones de pedidos. Las imágenes requieren autorización en cada petición. Hay límites de generación, dos procesos como máximo, tiempo de 20 s, salida máxima de 16 MB, ocho resultados y caducidad de diez minutos.

Las rutas del ensayo solo se montan en la herramienta local `pilot-demo.mjs`, requieren identidad profesional existente **y** lista explícita de usuarios internos. Están desactivadas por defecto y se rechazan en `NODE_ENV=production` incluso con indicadores activados. No se añaden al servidor API de producción. La demo actual se ha arrancado con `.cache/go-print-internal-preview-start.mjs`, que habilita únicamente la identidad ficticia interna del entorno local. No se guardan nuevas credenciales ni se amplían roles empresariales.

## Restricciones reales y trabajo de Nelson

Los archivos nuevos, incluidos los que suba un administrador, siguen bloqueados. Para previsualizarlos debe completarse el circuito ya documentado en [Seguridad documental](GO_IMPRIMIR_SEGURIDAD_DOCUMENTAL_V1.md) y [Previsualización sobre papel](GO_IMPRIMIR_PREVISUALIZACION_PAPEL.md):

1. Cualificar ClamAV real, versiones y firmas, con rechazo ante fallo o indisponibilidad.
2. Cualificar en Linux la imagen de conversión por hash, Docker rootless/cgroups v2, seccomp, aislamiento de red y límites efectivos de CPU, memoria, tiempo y procesos. No ejecutar el conversor de archivos desconocidos directamente en este Windows.
3. Conectar trabajador, almacenamiento privado, normalización, segundo análisis y renderizado del resultado, con sus permisos, huellas, versiones, caducidad y limpieza. Autorizar expresamente las empresas admitidas.
4. Para impresión física, verificar capacidades, áreas imprimibles y entrega exacta al controlador de cada impresora. El ensayo sintético no cualifica PDF→XPS ni prueba una hoja física.

El catálogo público actual de Gregorio conserva versión 12, cero productos y cero formatos adicionales. Por eso no se inventan gramajes ni papeles normales para esa empresa. La selección 70/75/80/120 y los acabados se comprueban con un catálogo sintético en una base temporal separada.

## Validación

- 217 pruebas web, incluidas seis del ensayo interno: desactivación por defecto/producción, autorización, esquema cerrado, PNG reales a 25/35/85/100 %, A4/A3, intervalos, caducidad, aceptación idempotente y errores del generador.
- 47 pruebas de composición, precios y distribución.
- 14 pruebas con PostgreSQL temporal del circuito inmediato y 19 de resultados/aceptaciones: **297 aprobadas**. En estas pruebas del circuito de pedidos el escáner y los perfiles son dobles explícitos; no constituyen cualificación de seguridad de producción.
- TypeScript web/API y compilaciones web/API correctos. Se conserva el aviso previo de Vite sobre un paquete mayor de 500 kB.
- Navegador: apertura directa desde Opciones sin pregunta, GO bloqueado antes de aceptar configuración, dos documentos con gramajes/cantidades independientes, miniatura cargada, precio calculado por servidor y bloques dentro del ancho a 320/375/390/430/768/1280 px. En el ensayo interno: resultado A3 horizontal al 35 %, páginas 2–3, navegación, zoom y aceptación invalidada tras cambiar escala.
- Estas comprobaciones son de navegador y documentos sintéticos; **no Safari físico ni impresión real**. En iPhone quedan por comprobar barras/áreas seguras, teclado, desplazamiento, zoom y retorno.

Demo privada cliente: http://100.105.48.111:5185/imprimir/demo-gregorio . Profesional: añadir `/panel`. Recargar para cargar la última interfaz.

Conservación comprobada por hashes: 21 pedidos, 28 registros de documentos y cinco objetos persistidos, sin cambios en tarifas, opciones ni configuración. El instalador Windows mantiene SHA-256 `EC55940E5888631ABBE4003689812A65752830B10A1F971378F62F86E3ADF0CA`. Cliente y panel responden HTTP 200 por el puente Tailscale existente; sigue activo el proceso independiente de la demo. No se ha modificado el puente, el firewall ni Metro.

Archivos de esta intervención: `src/{compact-print-options,print-result,public,client-actions,document-preview,staff}.tsx`, `src/styles.css`, nuevos `src/{document-summary,internal-preview}.tsx`, `tools/pilot-demo.mjs`, nuevo `tools/internal-preview.mjs`, pruebas `tests/{client-actions,compact-options,print-result,internal-preview}.test.mjs` de `artifacts/go-print-web`; límite opcional del generador existente `artifacts/api-server/tests/helpers/go-print-paper-fixture.mjs`; esta nota. No hay cambios en contratos, migraciones o agente Windows.
