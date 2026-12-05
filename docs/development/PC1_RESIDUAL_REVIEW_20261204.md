# PC1 — revisión residual DEV, 04/12/2026

## Alcance y protección

Revisión de #901 solicitada después de la reactivación y validación física. Reutiliza el cierre aceptado del 03/12: 54 ramas de recuperación, 743 archivos recuperados y auditoría de 131 worktrees. Esas cifras son antecedentes aceptados, no un inventario repetido hoy. No se han vuelto a recorrer los 9257 archivos históricos ni los repositorios excluidos.

Referencia oficial consultada: `origin/desarrollo` **f5f1df48abcc14bc4e3a83ab0489d1ec760074ee**. El cierre histórico `2603d911295ae226dbc55dbbe133d11099cba61a` ya está incorporado; las diferencias posteriores hasta desarrollo corresponden a la integración conversacional PR #71. No se ha fusionado ninguna rama de producción.

Se revisaron los cuatro checkouts de PC1 creados para la reactivación y GO VISUAL. El código funcional está publicado; no aparecieron fuentes nuevas sin commit ni archivos sin seguimiento en esos cuatro checkouts. Los tres Metros muestran únicamente `expo-env.d.ts` generado, equivalente al archivo Git al normalizar saltos de línea/espacios finales. Se copiaron esos archivos a la evidencia privada; no se descartó nada. El repositorio GO APP no contiene stashes en esta consulta. Los demás worktrees históricos permanecen conservados y fuera de esta revisión residual.

Antes de crear esta rama documental se protegieron cinco puntas actuales con refs locales nuevas y un bundle incremental de 54373 bytes, verificado. Requiere la base f5f1df48, ya protegida en el bundle anterior. No sustituye ni elimina el respaldo histórico. Los manifiestos, configuración local y rutas completas están en evidencias privadas de PC1; no se publican credenciales ni datos de empresas.

## Versiones realmente servidas

| Equipo/puerto | Rama local anunciada | SHA completo | Evidencia y alcance |
|---|---|---|---|
| PC1 8088 | codex/pc1-dev-8088-20261204 | d7f1c8873cf6cecb4f47cc27e5fcb664cebb4cd5 | Manifiesto/bundle, diez fuentes y SHA/huella API en JS ya comprobados; prueba física de acceso/autenticación confirmada por el propietario. |
| PC1 8089 | codex/pc1-dev-metro-reactivation-20261204 | d7f1c8873cf6cecb4f47cc27e5fcb664cebb4cd5 | Misma comprobación y aceptación física; proceso conservado. |
| PC2 8088 | codex/pc2-dev-8088-20261204 | d7f1c8873cf6cecb4f47cc27e5fcb664cebb4cd5 | Bundle/mapa cotejados con Git; ocho comprobaciones, incluida la ausencia esperada del nuevo menú de Compras; SHA y API en JS coinciden. |
| PC2 8089 | codex/pc2-dev-8089-20261204 | 5f695202a505073031a9154d47f9b27fe2aa2b70 | Previsualización publicada PR #75; ocho fuentes completas exactas, SHA y API en JS coincidentes; referencia estable durante la comprobación. |

La API efectiva coincide en los cuatro puertos, mediante `EXPO_PUBLIC_API_URL`. Se conserva la configuración DEV cuya autenticación confirmó el propietario en PC1 y PC2. La comparación incluye configuración y JavaScript servido, no solo respuestas HTTP ni ancestros Git. Los archivos generados consultables desde Ajustes forman parte de la comprobación técnica; no se ha repetido una lectura física de la versión ADMIN en cada pantalla.

Tres puertos comparten una corrección de infraestructura aún no integrada en desarrollo; PC2 8089 añade una previsualización deliberada. No se presentan esas ramas como la versión oficial integrada ni se fuerza su igualación. La ruta histórica de PC2 con una etiqueta antigua no determina qué rama sirve: se han comprobado el código y el SHA actuales.

PC1 **8090** también se conserva en su worktree independiente, SHA d7f1c887. El propietario confirmó que funciona tras corregir exclusivamente el bloqueo TCP de 8090 en Tailscale. Los PID de PC1 8088/8089/8090 no se cambiaron durante esta revisión. La nueva referencia de GO APP que PC3 quiera mostrar sigue pendiente de su confirmación en Trello #940; no se sustituye por GO Imprimir.

**Límites de acceso:** PC2 es accesible para leer sus Metros; no hay una sesión remota de su sistema operativo. Sus PID, stashes y fuentes locales sin publicar no se afirman comprobados. Se solicitó un informe residual de solo lectura al agente PC2 en [PR #75](https://github.com/goappdev01/goapp/pull/75#issuecomment-7402375962). PC1 5185 no tenía escucha en la consulta; no se ha arrancado, detenido ni configurado y no se atribuye ese estado a esta revisión.

## Matriz funcional de diferencias

| Módulo | Estado y origen | Pendiente o decisión |
|---|---|---|
| Landing y órbitas generales | Código aprobado de desarrollo conservado; los cambios nuevos de órbitas pertenecen al interior de Compras de PR #75. | Ningún rediseño ni recuperación adicional necesarios en esta revisión. |
| Ajustes y sincronizador | PR #73: referencia desarrollo, versión Git/API en JS, protección de divergencias y modo publicado para 8090. | Integración autorizada; el watcher solo admite avances compatibles y bloquea divergencias/dependencias, no fusiona ramas. |
| GO IA y reservas | PR #71 ya está en f5f1df48; los cuatro puertos incluyen esa base. | No repetir su integración ni crear reservas de prueba reales. |
| Notas | Base conservada; PR #75 modifica la nota de Compras y su guardado/listas. | No extender esos cambios a otras notas sin pruebas y revisión. |
| GO Compras — guardar/listas | PR #75: crear al guardar sin lista, conservar cantidades al cancelar/reintentar y menú orbital de listas con lateralidad. | Está en PC2 8089; QA física de esa función y validación central pendientes según PC2. |
| GO Compras — precios | PR #76: lectura decimal y redondeo por línea, mismo contrato persistido. | Publicada y aislada; no está en los cuatro puertos de la tabla. Probar convivencia con PR #75 antes de una entrega conjunta. |
| GO Compras — comparador | PR #77: módulo privado de cálculo por tienda, cobertura y artículos sin precio, utilizando el cálculo decimal existente. | Entrega parcial de PC2, sin pantalla/API registrada ni conexión al iPhone. No es un comparador colaborativo operativo; requiere PR #76. |
| Calendario | Sin diferencias nuevas en las PR examinadas. | No repetir la auditoría general ni declarar superada su deuda histórica de fixtures. |
| Calculadora y contactos | Sin cambios nuevos en las ramas examinadas. | No ejecutar tarjetas nuevas ni confundir ausencia de cambios con una prueba funcional nueva. |
| Empresas, catálogo universal y Uñas | Base de desarrollo conservada. Ninguna de estas PR añade SQL o activa persistencia/condiciones centrales. | Estado real de migraciones y activaciones reservado a revisión de Nelson; no inferirlo del código. |
| Restaurantes y peluquería | Pilotos y motores existentes sin modificaciones en esta revisión. | No generar reservas, cobros o datos reales para comprobarlos. |
| GO Espacios | Código aprobado ya incorporado, congelado; no hay cambios de diseño, captura, visor, incidencias ni reconstrucción en las PR nuevas. | Conservar demo y activos; la aceptación de acceso no acredita una prueba nueva del modelo tras la transición DEV. |
| GO VISUAL | PR #74: contrato, selección/clonación, edición de zonas y vinculación de grupos existentes con búsqueda. | Parcial, sin ruta comercial, persistencia, cotización por destinos ni reservas operativas; permanece aislada. No cerrar #905. |
| Resto de GO APP | No hay diferencias adicionales en los conjuntos de archivos de estas PR. | Se reutiliza el inventario histórico; no se anuncia una validación funcional completa nueva. |
| GO Imprimir | Excluido, repositorio y autorizaciones independientes. | No se ha inspeccionado, integrado ni activado. |

El mismo SHA no demuestra igualdad de sesiones, empresas, documentos o almacenamiento. No se han leído, fusionado, migrado ni sobrescrito datos de usuarios. Las diferencias entre datos locales y centrales no se dan por resueltas mediante sincronización de código.

## Publicaciones, dependencias y pruebas

| PR | Punta publicada | Alcance / pruebas disponibles | Disposición |
|---|---|---|---|
| [#73](https://github.com/goappdev01/goapp/pull/73) | d7f1c8873cf6cecb4f47cc27e5fcb664cebb4cd5 | Infraestructura común; 15 pruebas dirigidas y tipos compartidos/móvil registrados; safeguards correcto; acceso PC1 aceptado físicamente. | Candidata a revisión y autorización. |
| [#74](https://github.com/goappdev01/goapp/pull/74) | c0ffa4aace0cf64361d8cc1391b8c7f1c7441137 | 23 pruebas de núcleo + 11 React; TypeScript compartido/móvil/API y safeguards correctos. Fixtures explícitos, no aceptación comercial. | Conservar publicada en borrador; trabajo parcial. |
| [#75](https://github.com/goappdev01/goapp/pull/75) | 5f695202a505073031a9154d47f9b27fe2aa2b70 | PC2 informa 107 regresiones + 11 comprobaciones finales y tipos; safeguards y fuentes servidas comprobados por PC1. | Incorpora exactamente PR #73; no integrarla como si fuera independiente. QA funcional pendiente. |
| [#76](https://github.com/goappdev01/goapp/pull/76) | ab8c9a06cc816c813fb64ea3520fd41f9d36d503 | PC2 informa 39 pruebas, tipos y compilación Hermes aislada; safeguards correcto. | Su padre es f5f1df48: independiente de #75. Revisión/QA física pendientes. |
| [#77](https://github.com/goappdev01/goapp/pull/77) | d46bb5975ad1d87737156e5e93eed63eb61d2d7e | PC2 informa 25 pruebas, tipos y diff-check; datos sintéticos, sin QA física o central. | Su padre es ab8c9a06 de #76; tres archivos propios adicionales. Mantener publicada y parcial. |
| [#72](https://github.com/goappdev01/goapp/pull/72) | 512a578200bd3e08745aed9d14caa54dff1f3307 | Documentación histórica publicada; destino anterior de producción. | Conservar intacta; filtrar/adaptar lo válido a DEV antes de proponer otra integración. |

Las cifras de PC2 se identifican como informes de su autor; no se han repetido sus suites ni intervenido en su checkout. Los resultados propios válidos se reutilizan por SHA. La deuda de 55 fallos de la selección amplia del cierre histórico no se ha reejecutado ni se presenta como resuelta. Esta rama solo añade el informe y su matriz; no necesita una nueva compilación de la aplicación ni instalaciones.

Comprobación de diferencias: ninguna de las PR #73–#77 cambia lockfiles, manifiestos de dependencias o migraciones SQL. Los archivos propios de #74 no se solapan con las correcciones de Compras. Esto permite revisar por separado; no sustituye pruebas conjuntas de comportamiento. No se creó un candidato que mezcle automáticamente todas las ramas. PR #77 también se revisó al aparecer durante el cierre, sin ejecutar esa tarjeta de PC2.

## Activos, autorización y cierre de la revisión

El tag remoto `go-espacios-demo-miguel-20261203` sigue apuntando a **6465aa047b68c42a118b8aca2fdd627c2ffdb3da**. Se reutiliza el respaldo privado de 92 partes, 1820760282 bytes, previamente verificado por contenido/hash. No se ha repetido la conservación válida ni se han publicado recursos privados. La copia remota privada y la exportación de incidencias/anexos locales del iPhone siguen sin acreditarse; no están incluidas falsamente en ese respaldo de PC1.

No se ha hecho merge, despliegue, migración, inferencia ni modificación de datos/credenciales. `railway.json` contiene despliegue de API y PC2 indica en PR #75 que desarrollo alimenta Railway DEV. La vinculación Git/despliegue no se ha consultado en Railway: **requiere confirmación de Nelson y autorización del responsable antes de integrar**, incluso una PR documental si provoca publicación automática. GitHub informa las PR #73–#76 como mergeables y con safeguards correcto; eso no concede autorización. Para #77 se recoge el informe de su autor y su dependencia, sin extenderle esas comprobaciones anteriores.

Orden propuesto: revisar #73 como base común; revisar #75 sabiendo que ya contiene ese commit; revisar #76 y su convivencia con Compras; #77 depende de #76 y sigue parcial; mantener #74 como entrega parcial y #72 como antecedente a filtrar. No mover tarjetas a REALIZADOS ni activar condiciones centrales. Una reversión se preparará mediante PR selectiva desde desarrollo y pruebas, conservando ramas/checkpoints; nunca mediante reset, limpieza o restauración de la antigua API que fallaba. La configuración DEV y el permiso limitado de 8090 deben preservarse.

Quedan pendientes la respuesta residual de PC2, la rama de PC3, QA funcional de las previsualizaciones, lectura física de versión ADMIN si se exige y autorización de integración/despliegue. Esta revisión no declara completadas esas capacidades ni la consolidación oficial de los commits pendientes.
