# GO Imprimir: páginas, porcentaje y vista integrada (21/10/2026)

Continuación: [Opciones compactas, materiales y validación móvil](GO_IMPRIMIR_OPCIONES_COMPACTAS.md).

## Continuidad y comportamiento

Se recuperaron contratos de intervalo, cálculo de páginas seleccionadas, composición proporcional, integración parcial en Opciones y pruebas matemáticas. Se completaron controles y vista segura reutilizados en Opciones/Visualizar, actualización asíncrona por configuración, validación antes de aceptar y regresiones de persistencia, PDF preparado y recorrido en navegador. No se reconstruyen órbitas, agente ni tarifas.

- Todas las páginas es el valor inicial. El intervalo inclusivo `from`–`to` se valida contra el total original del proceso seguro. Sin ese total no se ofrece un intervalo validable ni se inventan páginas.
- Seleccionadas = `to - from + 1`; caras impresas = seleccionadas × copias; hojas = `ceil(seleccionadas / caras_por_hoja) × copias`. Las hojas impares no se comparten entre copias o documentos. El servidor aplica las tarifas existentes en céntimos enteros.
- El contador original de la base no se modifica. El cálculo aceptado conserva total original, selección y configuración cuando corresponde. El rango y porcentaje forman parte de la huella de cada documento.
- El conversor aislado selecciona las páginas originales exactas antes de componer. El PDF preparado contiene solo esas páginas, numeradas consecutivamente; la vista muestra su ordinal original y cara/hoja. Windows no vuelve a aplicar el intervalo.
- Ajustar a página mantiene el modo proporcional existente. Tamaño real requiere dimensiones originales verificadas. Editar el porcentaje selecciona escala personalizada (10–400 %), sin deformar. Si solo se conoce una base normalizada, se indica que el tamaño físico original no está verificado.
- Opciones integra páginas, porcentaje, posición, márgenes y el componente existente `SafeDocumentPreview`. Cada cambio regenera la composición en la misma pantalla y retira la imagen obsoleta durante la preparación. No hay otra pantalla ni un segundo compositor.
- Cada archivo conserva sus ajustes. Cambiarlos invalida exclusivamente las aceptaciones y resultados afectados. Se mantienen las políticas posteriores y el GO final con precio/huella vigentes y deduplicación del servidor.
- El circuito antiguo de entrega de originales no admite intervalos: se bloquea expresamente para impedir cobrar un rango y entregar el documento completo. Los pedidos anteriores mantienen sus condiciones.

## Validación

**488 pruebas distintas aprobadas**: 126 API/contratos/adaptador, 198 web, 158 PostgreSQL y 6 Python. La suite PostgreSQL de escritorio agotó `initdb` en una ejecución con carga; sus 15 pruebas pasaron al repetir únicamente esa suite. No se suman repeticiones ni el contenedor del ensayo interactivo.

Cobertura: todas las páginas, 3–8, intervalos inválidos, una página, impares/dúplex, porcentajes 25/35/50/85/100, A4/A3/orientaciones, proporciones y píxeles, metadatos originales, precio del servidor, independencia entre documentos, invalidación selectiva, PDF/manifiesto exactos, permisos, cuarentena, aceptación y duplicados. TypeScript correcto en contratos, API, web y agente; compilaciones web, API y trabajador correctas. Sigue el aviso no bloqueante de paquete web superior a 500 kB.

Ensayo de navegador: PDF sintéticos de 8 y 1 páginas en una base efímera separada. Compositor real de píxeles; escáner y perfil de impresora son dobles explícitos de prueba, no una cualificación. Se comprobó actualización dentro de Opciones, 3–8 → 6 páginas (originales 3 a 8), A3 horizontal, escalas, rechazo de 3–9, segundo documento A4 vertical al 50 % y dos copias, avance al aceptar y confirmación de 0,56 € con una tarifa **exclusivamente de prueba** de 7 céntimos/cara. Esa tarifa no se incorpora a Gregorio. Viewports equivalentes a 390×664, 768×1024 y 1280×800 sin desbordamiento horizontal; no equivalen a Safari físico.

El arnés `GO_PRINT_RESULTS_UI_FIXTURE=1` añade `/__fixture/load` solo durante ese ensayo aislado para cargar dos PDF generados mediante el mismo manejador de entrada. Evita demoras del selector nativo en automatización; el selector se comprobó por separado. La ruta y el escáner de prueba no existen en la demo ni en producción.

## Dependencias y seguridad

Siguen pendientes cualificar ClamAV/firmas, conversión/renderizado Linux rootless con la selección de páginas, trabajador y almacenamiento privados y renderizador exacto PDF→XPS. La demo de Gregorio no utiliza dobles de seguridad para desbloquear archivos. Los desconocidos siguen bloqueados, sin precio cerrado ni vista previa ficticia.

Windows recibe el PDF preparado y parámetros aprobados a escala de salida 100 %, sin reaplicar porcentaje/rango. En esta intervención no cambian ni fuente ni instalador del agente. Coincidencia física pendiente de comprobar en controlador, papel, márgenes, bandeja, escala y dúplex reales. Safari/iPhone y teclado físicos también pendientes.

## Demo recuperada sin reinicializar

Se encontraron detenidos los servidores y un hijo huérfano de PostgreSQL. Se respaldó el clúster en `.cache/go-print-preserved-20261021`, se detuvo únicamente ese hijo identificado y se reabrió el mismo clúster. Sin `initdb`, semillas, migraciones ni sustitución de datos. El servicio de compatibilidad se recuperó reutilizando `demo.mjs` mediante un script temporal que omite explícitamente creación de base/tablas y pedido de muestra. No usar el arranque habitual de `demo.mjs` para recuperar estos datos: crea otra demo temporal.

Base recuperada: 20 pedidos y 27 documentos (uno de cada posteriores a la huella anterior de 19/26), y 5 objetos persistidos. Sus huellas, tarifas y configuración coinciden antes/después del arranque. No se fabricaron sustitutos de originales. Los objetos del antiguo almacenamiento exclusivamente en memoria no se recuperan tras terminar su proceso; los cinco objetos de disco se conservan. Originales ausentes permanecen indisponibles.

- Ordenador: http://127.0.0.1:5190/imprimir/demo-gregorio
- iPhone con Tailscale: http://100.105.48.111:5185/imprimir/demo-gregorio
- Profesional: añadir `/panel`.

Puente privado existente limitado al iPhone autorizado y ordenador. Sin cambios de firewall, Tailscale global ni Metro 8086. Para recuperar estos mismos servicios, si la base ya está activa y los puertos libres: `node .cache/go-print-resume-legacy-runtime.mjs`, `node artifacts/go-print-web/tools/pilot-demo.mjs` y `node .cache/go-print-tailscale-bridge.mjs`. Si cae PostgreSQL, comprobar el clúster existente antes de arrancarlo; nunca reinicializarlo.

## Archivos

- Contratos: `lib/api-zod/src/go-print/{print-layout,operations}.ts`.
- API: `artifacts/api-server/src/go-print/{operations-store,review-store,print-result-store}.ts`.
- Compositor: `artifacts/go-print-documents/converter/{paper.py,normalize.py}`.
- Web: nuevo `print-adjustments.tsx`; `public.tsx`, `review-flow.tsx`, `print-result.tsx`, `print-result-labels.ts`, `client-actions.tsx`, `immediate.tsx`, `styles.css`.
- Pruebas: `go-print-layout.test.mjs`, `helpers/go-print-paper-fixture.py`, `supabase/tests/go-print-results.test.mjs`, `go-print-web/tests/print-result.test.mjs`, `go-print-documents/tests/paper_test.py`.
- Esta nota y referencia en `GO_IMPRIMIR_PREVISUALIZACION_PAPEL.md`; herramientas/registros locales en `.cache`.

Sin dependencias, tablas o migraciones nuevas. Sin cambios en producción, commits, merges, pushes o despliegues.
