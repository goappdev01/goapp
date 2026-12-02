# PC1 8089: recuperación oficial de empresas y sincronización de GO Espacios

## Causa y corrección reutilizada

El worktree `go-espacios-demo` estaba limpio en `52cc56847f8e06de829c18f3b3cbfe38725763af`, rama `codex/go-spaces-guided-capture-20261201`. Su base MAIN era `32b53a1e`; no incluía la corrección `bf9451af5ea0e212febccf6c6ed9b88ffde9361d`. Por eso todavía montaba el proveedor global que abría «Recuperación de empresas» por diferencias con históricos locales.

Se integró MAIN por merge, conservando autoría e historia. **No se creó otro sistema de recuperación**. `OwnerBusinessDemoContext.tsx`, `centralBusinessStorage.ts`, `businessDemoCatalog.ts`, `EmpresaPanel.tsx` y `app/index.tsx` coinciden con la versión oficial incorporada. La autoridad central se consulta primero; originales y copias locales se conservan; los conflictos reconocidos utilizan recibos separados del contenido empresarial. Los errores reales permanecen visibles dentro de Empresa y permiten un reintento concurrente único. No se suprimen fallos de guardado para comunicar éxito falso.

## MAIN incorporado y protección

Primera integración: MAIN `6e4ee05126465b9a3b5411b97c1aeec370b42e9b`, mediante `e9d02451`. Incluye los once commits que faltaban: corrección de empresas, revisión del Landing y accesos, posiciones orbitales por tamaño, recordatorios/dictado, herramientas directas, redes y conexión del asistente con catálogos de reservas existentes.

Durante las comprobaciones MAIN avanzó a `be8d383312a6e23957ee8a0296b345f155732483`. Se incorporó también esa versión: preservación oficial de los commits anteriores de captura y motor común de verificación de versiones de Metro. No se instaló un watcher, tarea de Windows o fábrica, ni se modificó el MAIN local/remoto.

El único conflicto fue `metro.config.js`: MAIN exportaba `withBuildInfo(config, __dirname)` y la rama mantenía el middleware privado de modelos. Se conservó el middleware privado y se envolvió con la función oficial. Así conviven `/__go/version`, el sello de JavaScript y la autorización del SALÓN local. Una prueba HTTP verifica explícitamente que la composición conserva tanto el rechazo anónimo como las rutas ordinarias.

Los archivos de `components/espacios`, captura nativa y dependencias se compararon contra `52cc5684`: **sin cambios de contenido por estas integraciones**. Se mantiene la reconstrucción real parcial, captura guiada, visor y anclajes. La malla/nube del SALÓN conserva 19.170.800 bytes y SHA-256 `8441ceeee362770310d7cdc196b3732ae96ac9977fd304f5aa66267fbf5f89af` en su carpeta privada. No se modificaron vídeos ni originales/derivados de COCINA. No se ejecutó procesamiento de reconstrucción ni IA.

No se ejecutaron operaciones sobre empresas reales, no se borró almacenamiento local, no se cambiaron usuarios, permisos, RLS o credenciales. Tampoco se realizaron migraciones, despliegues o instalaciones de dependencias. 8088 (PID 7820 durante la intervención), PC2, pilotos y fábricas se preservan. Sólo se reinicia 8089 cuando hace falta cargar la nueva configuración de Metro.

## Pruebas y límites

- TypeScript móvil completo correcto tras ambas integraciones.
- 20 pruebas del adaptador central correctas: originales/copia local preservados, autoridad central, documentos ausentes, conflictos, revocación y recuperación sin sobrescritura.
- Dos pruebas específicas del proveedor correctas: ausencia de alertas globales/reintento único y rechazo de una respuesta de una sesión anterior.
- Dos pruebas de acceso privado y composición de middlewares correctas; una de la UI de versión cargada correcta.
- Ocho pruebas del motor oficial de sincronización correctas, en repositorios/servidores aislados; no se ejecutó su watcher sobre otros entornos.
- Nueve pruebas de regresión de GO Espacios correctas: persistencia, aislamiento, idempotencia, calendario, marcadores, cámara, normales y botones flotantes.
- Landing: 74/75 pruebas correctas. Falla una comparación textual que exige que el JSX de reservas sea idéntico a un commit anterior; MAIN ha cambiado ese JSX para el catálogo central. No se alteró para forzar la prueba.
- La batería empresarial ampliada **no se declara superada**. Se observó el fallo del caso de IDs de empresa y una aserción textual antigua del Landing en `owner-demo-context.test.mjs`; se limitó la ejecución amplia para centrar el diagnóstico. El caso de IDs también falla ejecutado aisladamente con prueba/store idénticos a MAIN. No se modificaron la protección de IDs ni esos componentes ajenos para ocultar el resultado. Los casos específicos de esta corrección se ejecutaron aparte con resultados correctos.

El primer bundle actualizado de 8089, antes de incorporar el sello de versión, se descargó completo: 23.342.941 bytes, SHA-256 `394f8b95c00cc767242b76f2d36eacabb128a258a9fd683c34b743ebb837135e`. Confirma la ausencia del texto de alerta global y la presencia de diagnóstico central, captura guiada, visor, SALÓN local y API oficial. No se utiliza ese HTTP 200 como única evidencia.

## Verificación efectiva del servidor

Tras el commit y el reinicio controlado se utiliza **el verificador oficial** de `tools/metro-sync/sync.cjs`, limitado a PC1 8089: manifiesto, bundle, source map y comparación exacta de las fuentes de Landing, proveedor/almacenamiento empresarial, captura guiada, panel de captura, gateway, cliente del modelo local y componentes del sello de versión con el SHA servido. También verifica la API pública autorizada y la coincidencia entre versión incluida en JavaScript y `/__go/version`.

La evidencia final se conserva fuera de Git en `%LOCALAPPDATA%\GO Espacios\verification\main-sync-20261202.json`, sin tokens ni contenido de empresas. El verificador no borra datos, no actualiza checkouts ni detiene procesos. Este informe describe el procedimiento; el resultado efectivo y SHA final se comunican al cerrar la intervención.

La primera ejecución real del verificador oficial detectó `spawnSync git ENOBUFS`: el Landing de Git ocupa 1.359.688 bytes, mayor que el búfer predeterminado de 1 MiB. Se corrigió **el mismo verificador existente** con salida acotada a 8 MiB. La lectura de fuentes conserva sus saltos finales, separados del recorte de salidas de metadatos de Git, para no dar un falso desacuerdo con el source map. El caso de regresión utiliza más de 1 MiB, salto final y una respuesta HTTP 200 con fuente antigua: rechaza el código antiguo y acepta sólo la fuente completa correcta. No cambia la lógica de empresas ni habilita actualizaciones automáticas.

Acceso: `exp://100.105.48.111:8089`. Recargar GO; comprobar que no aparece la alerta y que se mantienen las empresas. GO Espacios → Planos → Espacios realistas → SALÓN conserva la reconstrucción **parcial y sin calibrar**; esta sincronización no mejora ni certifica su calidad visual. En Ajustes, al final, «Versión de GO cargada» permite consultar el SHA de ese JavaScript.

La comprobación física del iPhone y la integridad de sus documentos privados se mantienen pendientes de confirmación del propietario. No se necesita reinstalar Expo Go ni eliminar sus datos.
