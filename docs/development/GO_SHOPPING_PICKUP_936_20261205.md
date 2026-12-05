# #936 · Primera parte independiente · PC2 · 05/12/2026

La orden de ejecución de #935 autoriza continuar la siguiente tarjeta si queda una dependencia externa. #935 está publicada en PR #99 (1944b60314bc8f6f610bd1919f5081b92f9060c6) y espera el adaptador común #932/PC1 y la decisión estructural de Nelson. Esta rama continúa únicamente la preparación privada lista → encargo, sin activar el alcance histórico completo de V2.

Rama codex/pc2-shopping-pickup-936-20261205, dependiente del mismo commit de #935; PR a desarrollo apilada, sin merge antes de resolver su base. El código compartido se conserva por ascendencia Git, no se copia otro motor.

## Componente reutilizable entregado

lib/shoppingPickup.ts prepara el mismo PickupDraft desde una selección explícita de artículos, conservando el orden, sin mutar la lista ni marcarla comprada. Admite referencias exactas de oferta, empresa y sucursal; jamás identifica productos por coincidencia de nombre ni convierte un precio observado en contractual.

No se envía la lista completa, IDs privados de origen, favoritos, historial, precios observados, presupuesto histórico ni notas personales. Solo se copian preferencias de preparación si el cliente lo elige expresamente. El enlace origen/lista/encargo queda separado del cuerpo que recibiría el comercio. Se revalidan usuario, lista y revisiones al confirmar.

Las medidas directamente compatibles reutilizan el validador del contrato de recogida. Paquetes, docenas, mililitros o unidades no representables exigen revisión explícita; no se adivina tamaño de envase ni se redondean cantidades. Una incidencia impide construir un envío parcial que omita productos silenciosamente. La revisión debe obtener nueva fecha/franja y destino confirmado. Esta preparación no llama a la API, IA, mapas ni pagos.

## Límites deliberados

La interfaz orbital y navegación aprobadas de Compras no se modifican. #934 y el comparador conservan sus ramas; su aceptación física no se sustituye por estos tests. La orden posterior de conexión añade el botón **ENCARGAR PARA RECOGER** dentro de la lista activa. Usa el mismo formulario de #935 y este adaptador; la revisión es operativa. El envío central sigue pendiente y no se simula.

Pendientes: revisión de contrato común de #935/#932; adaptador y RLS de Nelson; integración UI de #934 tras su aceptación; ofertas publicadas, stock confirmado, sucursales y permisos; mapas interiores y enlaces reales; consentimiento/operaciones GO IA comunes, avisos y calendario autenticados. No se inventan tiendas, precios, coordenadas, disponibilidad ni conexiones. No ejecutar SQL por este documento.

## Pruebas

Desde el móvil: node --experimental-strip-types --test tests/shopping-pickup.test.mjs.
Se ejecuta la implementación TypeScript real con listas y comercios sintéticos, sin transportes reales. Comprueba minimización, revisión de medidas, identidad, revisiones concurrentes, ofertas cruzadas, no mutación y ausencia de envío automático.

Sin cambios en BD, producción, MAIN, despliegues, pagos, inferencias, pilotos, PC1/PC3, GO Espacios ni los tres Metros. No habilitar un encargo real hasta verificar la persistencia central y la comprobación física correspondiente. La fábrica permanece parada.


## Conexión física autorizada posteriormente

El propietario autoriza el recorrido con datos sintéticos en 8089. Guía: GO_SHOPPING_PICKUP_PREVIEW_936_20261205.md. La rama incorpora por merge no destructivo b6a588dd7fcde5ce69fb857f43e4b83e8ee4ad35 de #934 para conservar su interfaz, navegación, favoritos y funciones. No modifica sus órbitas. Solo 8089 se actualizará al avance publicado, sin merge a desarrollo. Los comercios y productos de prueba están identificados, en memoria y disponibles únicamente mediante la opción de ensayo DEV; no representan disponibilidad, recepción ni pedidos reales.
