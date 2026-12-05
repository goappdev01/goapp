# GO Compras #934: fase de decimales y precios

Fecha: 2026-12-04. Base: origin/desarrollo f5f1df48abcc14bc4e3a83ab0489d1ec760074ee.
Rama: codex/pc2-shopping-intelligence-20261204. Entrega parcial de #934, independiente del PR #75 (#933).

## Problemas reproducidos y corrección

- El validador rechazaba `1.250,50`. Ahora admite agrupación española inequívoca y conserva el significado anterior de una sola coma o punto decimal: `1.250` continúa siendo 1,25. No reformatea el texto mientras se escribe.
- Un precio de 10.075 y cantidad 1 daba 10.07. Ahora el subtotal es 10.08; cantidad 3 da 30.23. Se conserva el redondeo por línea, una vez después de multiplicar, con fracciones decimales exactas y redondeo positivo a la mitad hacia arriba.
- Los totales suman céntimos por moneda sin combinar divisas. Importes que no pueden representarse con seguridad se cuentan como desconocidos en lugar de presentarse como exactos.
- La normalización mantiene kg/l/unidad y las condiciones existentes de equivalencia de producto, marca, formato, variedad y moneda. Rechaza precios o presentaciones inválidos.

Los BigInt solo se utilizan durante el cálculo. El contrato persistido sigue siendo version:1 y contiene los mismos números y campos; no se guardan BigInt ni se reescriben observaciones históricas. No cambian categorías, cantidades, IDs, favoritos, selección, filtros, diseño o sincronización.

## Evidencia técnica

Comando desde artifacts/go-app-mobile:

```powershell
node --test tests/shopping-decimal-precision.test.mjs tests/shopping-experience.test.mjs tests/shopping-v1-consolidation.test.mjs tests/shopping-presentation.test.mjs tests/shopping-supabase-sync.test.mjs
```

Resultado: 39/39. Incluye seis pruebas nuevas de agrupación española, redondeo, normalización, monedas, importes no representables y edición del campo real con guardado y reapertura de almacenamiento de prueba.

TypeScript móvil (`tsc -p artifacts/go-app-mobile/tsconfig.json --noEmit`): correcto. Compilación aislada del módulo transpilado a bytecode con hermes-compiler 260318099.0.4 instalado: correcta; no equivale a ejecución nativa en iPhone. `git diff --check`: correcto.

Batería adicional tests/unified-notes.test.mjs: 59 casos, 42 correctos y 17 fallidos tanto con la fuente original de HEAD como con la modificada; mismos nombres de fallos. La comparación sustituye únicamente la lectura del módulo por la fuente original en memoria, sin cambiar el checkout. Hay expectativas históricas de ocho órbitas, restauración bloqueante y otros flujos que el código base ya no cumple. Se conservan las pruebas y se informa de los fallos; no se considera verde esta batería ni se corrigen interfaces para satisfacer expectativas antiguas.

Evidencias detalladas locales (ignoradas por Git): .local/shopping-934-validation/{baseline.tap,modified.tap,baseline-comparison.json}. Las pruebas de sincronización utilizan un servidor fixture; no prueban escritura real en Supabase ni dos dispositivos físicos.

## Límite de esta publicación y dependencias

No se modifica backend ni estructura SQL; no requiere migración, despliegue o datos de empresas/pilotos. No se integra automáticamente en desarrollo. 8088, 8089 y 8090 permanecen en sus versiones funcionales anteriores; esta corrección no se sirve aún en esos puertos.

Antes de ampliar #934:

- Las unidades nuevas no pueden añadirse sin más al enum persistido: clientes anteriores rechazan unidades desconocidas y pueden bloquear una lista completa. Hace falta un contrato compatible para medidas originales y equivalencias, conservando masa/volumen y galón estadounidense; consultar a Nelson si requiere estructura central.
- Valoraciones públicas TESO 11–99, comentarios, moderación y roles consumidor/empresa requieren el catálogo normativo aprobado y un contrato central con permisos y RLS. No se inventan tablas, puntuaciones ni etiquetas y no se autoriza migración por esta fase.
- Predicción opcional, presupuesto de compra, preferencias de actualización de precios, referencias comerciales y pasillos siguen pendientes de auditoría o desarrollo residual; no se declaran completados por corregir los decimales.
- No se fabrican datos de Campillo, precios oficiales, mapas, pasillos, ubicación ni disponibilidad de proveedores. #936 debe reutilizar contratos PC1 de pedidos para recoger cuando estén publicados.

## Revisión y recuperación

Revisar el PR contra desarrollo antes de integrar. La reversión es revertir el commit de esta fase; no hay migración inversa ni restauración de listas que ejecutar. Preservar el PR #75 y el trabajo de PC1/PC3.

QA física pendiente tras autorización de actualización del entorno: introducir 1.250,50 en un precio, salir del campo, comprobar total con cantidad 2 (2.501,00), cerrar y reabrir; verificar también que el teclado iOS permite editar y borrar normalmente. El redondeo de 10.075 debe comprobarse con una observación que conserve tres decimales. No modificar datos reales para realizar estas comprobaciones.
