# #936 · Botón y recorrido de revisión · PC2 · 05/12/2026

Orden expresa del propietario: conectar el botón y permitir comprobación física con datos sintéticos, sin simular confirmación/recepción ni habilitar el envío central pendiente de Nelson.

## Conservación e integración

Rama codex/pc2-shopping-pickup-936-20261205, PR #102 a desarrollo. Conserva #935/PR #99, el adaptador privado #936 y, mediante merge sin sobrescritura, la versión b6a588dd de Compras que estaba servida en 8089. No se integra en desarrollo o MAIN ni se despliega el backend.

El botón se sitúa en la lista activa, fuera del conjunto orbital. No cambia diámetros, categorías, GO central ni navegación original. Atrás desde la selección vuelve a la lista; Atrás desde los pasos internos respeta revisión → edición → establecimientos → selección. X conserva el cierre del módulo mediante la acción existente. Los flotantes y su lateralidad/posición persistida son los componentes comunes.

## Recorrido exacto para iPhone

1. Abrir exp://100.88.150.79:8089 y recargar la aplicación.
2. GO → NOTA → GO Compras → LISTA. Si no hay lista activa, elegir una existente desde MIS LISTAS.
3. Pulsar ENCARGAR PARA RECOGER. En DEV se ve la banda PRUEBA SINTÉTICA · Comercios ficticios · Sin envío. La selección de la lista se usa solo en memoria; no se marca comprado ni se modifica.
4. Para no usar contenido personal, pulsar Usar productos de prueba → Seleccionar todos. También se puede elegir un subconjunto de la lista propia; no sale del dispositivo en este ensayo. Las notas no se copian salvo elección expresa. Paquetes/docenas/medidas no compatibles exigen revisar cantidad y unidad.
5. Elegir establecimiento → PRUEBA · Comercio de alimentación o PRUEBA · Mercado. Ambos son ficticios, sin catálogo ni disponibilidad reales.
6. Ajustar cantidad, preparación y observaciones. Escribir fecha AAAA-MM-DD, Desde HH:MM, Hasta HH:MM y presupuesto opcional. Se usa Europe/Madrid en los comercios sintéticos, claramente identificados.
7. Pulsar Revisar encargo: se muestran los productos, preparación, fecha/franja y presupuesto. Los importes finales no se inventan.
8. Terminar revisión indica No se ha enviado ningún encargo; no crea ID de pedido, recepción, reserva, evento ni pago. Atrás permite corregir y X cierra Compras.
9. Reabrir la lista original y comprobar que conserva productos, cantidades, precios, selección y listas guardadas.

## Controles técnicos

Se reutilizan PickupScreen, prepareShoppingPickup, shoppingPickupSubmission, GoPressable y navegación GO. La revisión valida el borrador editado, no una copia inicial que pierda cantidades/preparación. También revalida identidad, lista y revisiones: un cambio concurrente invalida el cierre de revisión.

El ensayo proporciona únicamente comercios/productos sintéticos explícitos. No implementa un repositorio de pedidos simulado. No llama a pickupClient ni a la API; sus borradores van a un Map efímero independiente de los borradores reales y desaparecen al cerrar. La barrera prepareOnly impide el envío también al consultar la opción de comercios reales. No se falsean capacidades del servidor ni se habilitan RLS/permisos.

Las pruebas del componente completo parten del botón real GoShoppingNote y usan el formulario real de #935, adaptador real #936 y flotantes comunes; interceptan y rechazan cualquier transmisión y comprueban cero escrituras en la lista. Son pruebas automatizadas, no QA táctil o visual en iPhone. La aceptación física corresponde al propietario.

## Publicación y límites

Publicar únicamente la rama/PR a desarrollo; actualizar solo el checkout limpio de 8089 mediante avance rápido conservando su rama y configuración DEV. No cambiar 8088, 8090, PC1, PC3, producción, Supabase, Railway, pilotos, GO Espacios ni Tailscale. Sin nuevas dependencias, migraciones, pagos, inferencias ni fábrica. Verificar manifiesto, bundle iOS y fuentes/SHA cargados mediante el motor común; HTTP 200 solo no acredita versión.

El contrato operativo #932/PC1 y el adaptador de persistencia/RLS autorizado por Nelson siguen pendientes. El ensayo no los sustituye ni declara terminado el circuito compartido entre cliente y comercio.
