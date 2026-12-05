# #937 — Comparación privada de cestas y límites de activación

Fecha: 2026-12-04. Rama codex/pc2-shopping-basket-comparison-20261204, basada en el checkpoint ab8c9a06 de #934 (PR #76), descendiente de origin/desarrollo f5f1df48.

## Alcance implementado

`comparePrivateShoppingBaskets` en artifacts/go-app-mobile/lib/shoppingComparison.ts es una proyección de solo lectura de la lista existente y los establecimientos elegidos manualmente. Reutiliza validateShopping, shoppingPresentationPrice, shoppingSubtotal y shoppingEstimate; no crea otro cálculo de precios ni otra lista.

Devuelve por establecimiento: líneas e identificadores originales, observaciones seleccionadas y sus fechas, subtotal por moneda, cobertura, número de artículos con precio y sin precio, e intervalo de fechas de las observaciones utilizadas. Mantiene el orden de establecimientos elegido. Distingue vacío, incompleto, varias monedas y datos privados completos.

No cambia la tienda activa, selección, favoritos, productos, cantidades ni observaciones. El nombre escrito de una tienda es una etiqueta privada, no identifica una sucursal verificada. La ausencia de precio no equivale a falta de existencias. Los datos no se anuncian como oficiales, actuales garantizados ni comerciales. No convierte divisas, no completa importes ausentes y no recomienda una tienda a partir de subtotales parciales. Los importes no representables quedan incompletos.

## Estado real de conexión

Motor privado preparado y probado, sin registrar nueva pantalla, ruta API, publicación, llamada de IA, geolocalización ni tarea automática. No está conectado todavía a un botón del iPhone. No es un comparador colaborativo operativo ni acredita persistencia pública. Las pruebas utilizan registros sintéticos aislados; no acceden a usuarios o establecimientos reales.

La identificación precisa de producto/presentación y la selección de precios conservan las reglas del motor actual; este resultado solo relaciona observaciones privadas de la misma fila. No acredita correspondencia comercial GTIN ni vigencia de una oferta. El campo rankingAvailable=false impide presentarlo por contrato como una recomendación comercial.

## Pruebas

Desde artifacts/go-app-mobile:

```powershell
node --test tests/shopping-comparison.test.mjs tests/shopping-decimal-precision.test.mjs tests/shopping-experience.test.mjs
```

25/25 casos correctos, ocho específicos nuevos: decimales y orden, cesta parcial de 7/12, información ausente, divisas, producto/marca/presentación/unidad distintas, selección explícita de observación y fecha, suma no representable y normalización de etiquetas sin inventar sucursales. Se comprueba que la lista no cambia.

TypeScript móvil y git diff --check se ejecutan antes del commit. Los 17 fallos históricos de unified-notes ya documentados en #934 no se han reejecutado por este módulo aislado; no se presentan como resueltos. QA física y conexión completa pendientes.

## Separación estructural para Nelson, sin ejecución SQL

Esta fase no cambia ningún esquema SQL, contrato persistido, tabla, función, trigger, RLS o dato guardado. No requiere migración ni despliegue. Antes de programar publicación compartida, confirmar con Nelson los contratos existentes a reutilizar para:

1. Productos, variantes y presentaciones canónicas; establecimientos y sucursales contrastadas. No convertir texto libre de la lista en un ID comercial ni crear un catálogo paralelo.
2. Observaciones compartidas, evidencias privadas y moderación; unicidad e idempotencia durable del acto de compra. El estado verde es declaración de producto cogido, no pago verificado.
3. Autorización inicial de colaboración documentada y revocable; revisión jurídica del modelo de participación. No activar tarifas, cobros o modalidad por defecto.
4. Geovalidación transitoria en primer plano, reciente y suficientemente precisa, con sucursal inequívoca. Comprobación en servidor, no confiar en banderas enviadas por el cliente. GPS denegado, antiguo, ambiguo o domicilio: no publicar; la lista sigue funcionando.
5. Proyección pública mínima separada de cuenta, coordenadas, tickets, cantidades y agrupaciones de compra. Aislamiento y RLS de lectura/escritura; acceso a análisis e historial global solo ADMIN efectivo validado por servidor. Historial privado de una lista no concede ese acceso global.
6. Valoraciones TESO 11–99 según catálogo aprobado: consumidor autorizado, una activa por cuenta/producto, sustitución atómica, permisos de empresa de solo lectura y moderación trazable, sin alterar notas por pago.
7. Recogida #932/#935 y contrato #936: observación privada o de consumidor no se convierte en precio contractual, pedido ni reserva. Mantener el motor común y confirmación expresa; no esperar predicciones, pasillos o Restaurantes para revisar estos contratos.

Cualquier cambio estructural aprobado posteriormente requiere migración autocontenida cronológica bajo artifacts/api-server/supabase/migrations/, pruebas aisladas y autorización de activación correspondiente. No se crea SQL especulativo ni se consulta producción en esta fase.

## Publicación y recuperación

PR a desarrollo, independiente del PR #75 y dependiente del cálculo del PR #76. Sin integración automática: desarrollo alimenta DEV y no hay autorización de despliegue por esta entrega. Revertir únicamente el commit de esta fase retira el módulo y las pruebas; no hay datos o migraciones que revertir. 8088, 8089 y 8090 permanecen intactos y no sirven este nuevo código.
