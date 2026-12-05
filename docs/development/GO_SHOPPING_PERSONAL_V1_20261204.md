# GO Compras personales #934 — vista nativa V1

Fecha: 2026-12-04. Base verificada: origin/desarrollo f5f1df48abcc14bc4e3a83ab0489d1ec760074ee.
Rama: codex/pc2-shopping-intelligence-20261204. PR #76, destino desarrollo.

La orden definitiva sustituye los comentarios anteriores de #934. Este documento amplía la fase histórica de decimales; no presenta aquella fase como una entrega completa. Conserva los cambios de #933/PR #75 (5f695202a505073031a9154d47f9b27fe2aa2b70) y #937/PR #77 (d46bb5975ad1d87737156e5e93eed63eb61d2d7e), integrados únicamente en esta rama auxiliar.

## Funciones conectadas a React Native

- Mismo catálogo orbital y navegación aprobados. Se conservan las categorías, grupos plegables, arrastre de productos/grupos y cantidades de #933. No hay WebView ni pantalla web sustitutiva.
- Múltiples listas, creación desde GUARDAR y catálogo privado reutilizable. Favoritos y nuevas observaciones de precio se comparten entre las listas vivas del mismo titular/contexto mediante el almacén transaccional existente. Cantidad, selección, carrito, presupuesto y precio elegido de cada lista permanecen independientes.
- Deslizar a la derecha selecciona; el control verde marca recogido, sin declarar pago. Se mantiene la retirada con confirmación y el catálogo. No existe un tercer botón individual de pagado.
- Una acción FINALIZAR COMPRA revisa y guarda juntos los recogidos; conserva pendientes y favoritos. Cancelar no escribe. El ticket total es opcional, separado del subtotal estimado y no se reparte entre productos.
- Operación de finalización con ID estable durante el reintento; el historial reconoce también ese ID después de salir de la ventana de los últimos 200 comandos. Si falla la comprobación después de guardar, COMPROBAR FINALIZACIÓN verifica la misma operación; no crea otra compra. Una confirmación pendiente conserva su ticket original.
- Presupuesto opcional por lista, actualización de carrito/pendiente/proyección/margen, precios desconocidos y monedas independientes. Los productos no se suman dos veces y un importe parcial se identifica como tal.
- Preferencias privadas: actualizar precios voluntariamente SÍ/NO, sugerencias y sistema de medidas. Nuevas listas heredan preferencias del mismo contexto, sin heredar presupuesto. NO no abre preguntas ni invitaciones de precio.
- Favoritos desde las mismas estrellas; selección individual o Seleccionar todos con confirmación, ajuste de cantidades y GUARDAR. No se añaden automáticamente a nuevas compras.
- Más detalles del producto: variedad, formato, categoría, cantidad/contenido, medidas, observaciones e historial de precios. Un producto manual solo exige nombre. Se conserva el historial sin modificar la observación elegida en otras listas.
- Sugerencias locales opcionales basadas en al menos tres fechas distintas de compras finalizadas y regulares. Se explica el intervalo, permite editar cantidad, añadir o rechazar, y se puede desactivar. No usa el carrito sin finalizar, llamadas de IA ni altas automáticas.
- Comparador privado de #937 con subtotal conocido, cobertura y fechas por establecimiento; no declara una cesta parcial como la más barata, ni publica precios o garantiza existencias.
- GO contextual conserva los comandos existentes y añade consultas de presupuesto, favoritos, precio, cambio inequívoco de lista y preparación de sugerencias, usando los mismos registros/operaciones. Es un intérprete local acotado: no se afirma comprensión universal ni escucha nativa disponible en Expo Go.
- Controles nuevos/adaptados con GoPressable, promesas retornadas, bloqueo de duplicados y errores contextuales. Se mantienen los flotantes y lateralidad; pruebas de representación a 320/390/768 puntos no equivalen a tacto real.

## Medidas y compatibilidad

Se conserva version:1 y el enum persistido previo: unidades, docenas, paquetes, kg, g, litros y ml. Las entradas US se convierten al contenido métrico compatible y conservan la representación original en metadatos opcionales; un cliente antiguo puede leerlos y conservarlos. Si ese cliente cambia la medida canónica, no se reimpone una representación original obsoleta. Moneda y sistema de medida son independientes.

Se calculan total de contenido, precio por 100 g/ml, kg/l y unidad cuando existen datos compatibles. No se convierte masa a volumen ni se confunde galón US con imperial. Los precios nuevos conservan la base de contenido conocida, evitando reutilizarlos como si correspondiesen a un envase de tamaño cambiado.

Constantes verificadas en [NIST Handbook 44, Appendix C](https://www.nist.gov/system/files/documents/2024/01/14/NIST%20HB%2044%202024%20Appendix%20C%20General%20Tables%20of%20Units%20of%20Measurement.pdf), consulta 2026-12-04: masa avoirdupois y volumen líquido estadounidense. El cálculo usa aritmética decimal/BigInt transitoria; se serializan los números del contrato existente.

## TESO y filtro Nelson

| Grupo | Entrega | Estado |
|---|---|---|
| A: contrato existente | Listas, favoritos, historial, ticket, presupuesto, preferencias y precios dentro del documento de Compras | Programado y probado con almacenamiento aislado |
| B: extensión compatible | Medida original opcional, borrador TESO privado, DTO público mínimo, búsqueda nativa parametrizable y referencias comerciales | Programado, sin nueva estructura central |
| C: publicación pública | Identidad consumidor, autorización servidor, persistencia, moderación imparcial y RLS | Pendiente de Nelson; sin endpoint, migración ni publicación activados |

Desde el detalle se puede preparar/revisar/editar/retirar un borrador privado con los 81 códigos numéricos válidos, comentario máximo 300 y presentación concreta. No se inventan significados, colores, medias ni criterios sanitarios. El catálogo oficial de significados debe facilitarlo el propietario.

La empresa solo puede consultar; el almacén rechaza su escritura de borrador. La futura proyección pública exige confirmación y referencias de producto/presentación y elimina IDs privados de lista/usuario, presupuesto, hábitos y ubicación. No sustituye una autorización servidor. El componente de directorio permite filtros y avisos de evidencia insuficiente con registros públicos proporcionados; en GO muestra explícitamente que la conexión central está pendiente. No contiene resultados públicos simulados ni un botón de publicación operativo.

Nelson debe autorizar y especificar identidad pública, permisos consumidor/empresa, deduplicación, retirada, moderación y conservación antes de crear/activar ese servicio. No se han ejecutado SQL, migraciones, cambios de permisos o escrituras sobre datos del propietario.

## Integraciones futuras delimitadas

Referencias opcionales: establecimiento/sucursal, producto/variante/presentación/catálogo, plano/versionado/planta/zona/pasillo/tramo/estantería, coordenadas con marco, fuente/confianza/fecha y oferta Marketplace. No se exige ninguna para una lista manual.

El contrato de ruta declara planificación hacia atrás desde el tramo frío final; no activa un navegador ficticio ni inventa información de Campillo. El contrato de encargo requiere confirmación expresa y precios del comercio: finalizar una lista personal no autoriza pedidos ni pagos. La integración operativa corresponde a #935/#936/#932 y al motor compartido de PC1; no se han iniciado esas tarjetas ni duplicado motores.

## Pruebas y evidencia

Desde artifacts/go-app-mobile:

```powershell
node --test --test-concurrency=2 --test-reporter=tap tests/shopping-*.test.mjs
node node_modules/typescript/lib/tsc.js -p tsconfig.json --noEmit
```

En PowerShell la lista de archivos se expandió mediante Get-ChildItem antes de invocar Node.

- 184/184 pruebas de Compras correctas, incluyendo 13 recorridos con los callbacks reales de la interfaz React Native cargados en el fixture.
- Compra obligatoria de 10 productos: recoger 8, devolver 1, cambiar cantidad, finalizar 7, conservar 3 pendientes y favoritos, reabrir el almacenamiento. Casos sin datos opcionales y con ticket independiente.
- Fallo antes/después de escribir, cancelación, comprobación/reintento del mismo ID, exclusión de cuenta/contexto, historial y observaciones privadas compartidas sin cambiar cantidad/precio elegido de otras listas.
- Presupuesto parcial, monedas, medidas US, compatibilidad con el lector real congelado de ab8c9a06, sugerencias con/sin historial, búsqueda TESO, proyección pública mínima y empresa sin escritura.
- Contrato de sincronización existente con dos instancias aisladas: conserva documento, preferencias, unidades originales y ticket. Utiliza servidor fixture; NO acredita escritura real en Supabase ni prueba física en dos dispositivos.
- TypeScript móvil y git diff --check correctos.

Batería adicional de Notas/Calendario/accesos: 127 casos, 61 correctos, 66 fallidos. Los mismos 49 fallos de las dos suites adicionales se reprodujeron leyendo las fuentes de desarrollo anterior en memoria; los otros 17 coinciden con la comparación histórica ya registrada. No hay nombres de fallo nuevos en esa comparación. Hay fixtures antiguos de extracciones JSX/contextos y expectativas históricas de Compras; no se han alterado otras interfaces para forzar su aprobación. Esta batería NO se declara verde.

Evidencias locales ignoradas: .local/shopping-934-native/{shopping-final.tap,notes-final.tap,notes-existing-baseline.tap,final-tests.json}, y la comparación histórica .local/shopping-934-validation/baseline-comparison.json. La lectura base se hizo en memoria, sin reset ni sustitución del checkout.

## Comprobación física propuesta: solo PC2 8089

Abrir exp://100.88.150.79:8089 con un perfil DEV autorizado; usar una lista de prueba, sin borrar ni restaurar compras antiguas.

1. NOTA → carrito COMPRAS → MIS LISTAS. Crear una lista de prueba mediante el control existente, o seleccionar productos y usar GUARDAR → Nueva lista como en #933. Añadir diez productos desde las órbitas; GUARDAR vuelve al Landing de Compras. Abrir LISTA.
2. Marcar favoritos con la estrella. Marcar ocho productos en verde; desmarcar uno y ajustar una cantidad. Pulsar FINALIZAR COMPRA → dejar ticket vacío → Confirmar finalización. Esperado: siete en historial, tres pendientes; los favoritos permanecen. Más → Compras realizadas permite comprobarlo. Cerrar y volver a abrir.
3. Repetir con otra selección y ticket opcional. Comprobar subtotal estimado y ticket declarado por separado. Cancelar antes de confirmar no cambia la compra.
4. Más → Presupuesto y preferencias → importe y moneda → Guardar presupuesto. Volver a la lista, variar cantidad/precio/verde y comprobar carrito, pendiente, proyección y margen. Un producto sin precio debe indicar total parcial. Vaciar presupuesto y guardarlo lo desactiva.
5. En ese mismo panel, alternar Actualizar precios mientras compro. Con NO no debe aparecer la invitación. Con SÍ la corrección sigue siendo voluntaria; no se publica.
6. Más → Favoritos, o satélite FAVORITOS desde el Landing. Seleccionar todos → confirmar → ajustar cantidades → GUARDAR. Comprobar la misma identidad y precios, sin cambiar cantidades de la lista de origen.
7. Editar un producto → Más detalles. Introducir, por ejemplo, 3 paquetes de 500 g a 2,50 por presentación: total 1.500 g y 7,50; en su detalle, 0,50 por 100 g. Probar contenido US y volver a abrir. No modificar presentaciones reales para esta prueba.
8. Más → Comparar mi compra. Con precios privados de diferentes establecimientos, comprobar subtotal y cobertura. Una cesta incompleta no debe presentarse como total final.
9. Más → Sugerencias de compra. Sin historial suficiente, debe decirlo. Las sugerencias reales requieren compras finalizadas suficientes; no se fabrican fechas para que aparezcan en la cuenta del usuario.
10. Mantener pulsada la imagen/detalle de producto → Valorar calidad alimentaria. Elegir decena/unidad, comentario → Revisar valoración → Guardar borrador privado. Consultar directorio debe informar que está pendiente, sin aparentar publicación. En empresa, solo consulta.
11. GO contextual por texto: consultar presupuesto, mis favoritos o precio de un producto; cambiar a una lista propia con nombre inequívoco. Comprobar lateralidad, teclado, arrastre y tamaños en iPhone/tablet.

Persistencia remota autenticada real y comprobación iPhone/tablet quedan pendientes del propietario; no se sustituyen por tests ni por HTTP 200. No se activa voz nueva ni consumo de IA.

## Publicación y recuperación

Solo rama/PR a desarrollo, sin merge automático. Vista de aceptación PC2 8089 después de verificar SHA y fuentes del bundle; 8088 estable y 8090 PC3 no se modifican. Sin backend, despliegues, migraciones, dependencias nuevas, costes ni fábrica.

Los checkpoints anteriores y las copias existentes se conservan. Para retirar la vista previa se puede volver al checkout estable previo de 8089 mediante el procedimiento conservador de Metro, preservando primero cualquier trabajo; no se ejecuta reset destructivo ni se eliminan campos o listas de usuario. Antes de integrar desarrollo, revisar PR y QA física, y resolver el alcance central pendiente con Nelson.

## Corrección de la comprobación física #934 — 2026-12-04

Esta ampliación es exclusivamente visual y de navegación. No modifica persistencia, reservas, catálogo, precios, favoritos, cálculo, presupuesto, predicción, finalización ni estructura central.

- La entrada/reentrada en Compras conserva como raíz el Landing orbital de siete categorías y sus satélites. La lista se carga como destino disponible, sin mostrarse como raíz. Se comprueba el estado visible del contenedor: conservar la lista montada para mantener su scroll no significa mostrarla sobre el Landing.
- Atrás desde LISTA vuelve al Landing orbital; desde categorías vuelve al nivel superior, y desde una utilidad vuelve a la pantalla de origen. El GO contextual de MIS LISTAS vuelve a MIS LISTAS. La X conserva el cierre del módulo y las protecciones de borrador/selección existentes.
- En una lista concreta, el acceso inferior se llama LISTAS. El Landing conserva MIS LISTAS y LISTA; AÑADIR sigue abriendo el catálogo orbital.
- MIS LISTAS reutiliza ShoppingListOrbitMenu y GoPressable: GO IA dorado central y cinco acciones Crear, Lista, Renombrar, Compartir y Eliminar. Sin lista activa permanecen visibles, deshabilitando las que necesitan una. El GO abre la conversación existente; su incorporación no dispara inferencias ni conecta servicios nuevos.
- Textos de una sola línea, medidos con Text nativo, con ajuste al ancho real del círculo y al tamaño de texto. Sin cortes de palabra ni saltos introducidos en Eliminar/Renombrar/Compartir.
- Zonas táctiles independientes entre las cinco acciones y GO, además de separación visual entre círculos.
- MIS LISTAS aprovecha el alto completo mediante scroll; los flotantes no reservan altura propia. Se libera únicamente su lateral diestro/zurdo. En el Landing se protegen también los accesos inferiores y se calcula el despeje mínimo respecto al anillo, sin modificar diámetros ni separaciones de las siete categorías. Se conserva el mecanismo común de posiciones personalizadas; no se modifican DraggableFAB ni GoNavigationFloating.
- Lista vacía: «Añade los productos que necesitas».

Pruebas: integración de Compras 193/193 correcta (incluye nueve recorridos/escenarios nuevos); comprobación adicional dirigida de la geometría táctil final 51/51 correcta, TypeScript y git diff --check correctos. Las expectativas anteriores de Atrás que cerraba, controles sin GO y colocación invasiva se actualizaron según esta orden, conservando las pruebas de datos y confirmaciones. No se repitió la batería histórica de 127 pruebas ajenas ya documentada.

Comprobación física: el inspector de 8089 no mostró dispositivos conectados durante esta intervención. No se acredita validación visual/táctil real en iPhone con las pruebas automatizadas. La aceptación sigue pendiente; no se declara realizada por verificar el bundle.

Recorrido breve, cuando se disponga del iPhone:
1. Cerrar Compras con X y entrar desde NOTA → carrito: primero siete categorías y GO central.
2. Pulsar LISTA → Atrás: regresa al Landing orbital, sin salir a NOTA. Pulsar LISTA → LISTAS: aparecen las listas guardadas y la identificación de la activa.
3. En MIS LISTAS, comprobar GO dorado central y las cinco acciones completas. Abrir GO y volver: retorna a MIS LISTAS, conservando el texto pendiente del nombre.
4. Abrir la lista activa → AÑADIR → categoría → subcategoría → Atrás → Atrás: vuelve al catálogo orbital sin perder la selección preparada. Las decisiones de GUARDAR/descartar se mantienen al salir del catálogo.
5. Comprobar ambos lados y tamaños de texto, especialmente Eliminar/Compartir y Panadería. Los flotantes deben quedar fuera de las zonas de lectura/pulsación; X cierra y Atrás navega.

Publicación limitada a la misma rama/PR DEV y vista PC2 8089. 8088, 8090, MAIN, producción y otros módulos quedan fuera de esta corrección.

## Separación definitiva de Atrás y X — 2026-12-04

La incidencia posterior a ef68ff8 se corrigió en el recorrido de navegación, sin cambios de geometría ni persistencia.

Causa reproducible en código: Atrás todavía podía llamar al cierre del contenedor cuando su callback conservaba el estado de la raíz orbital. Además, el callback general de cierre dependía del origen y, desde NOTA, podía devolver al editor en lugar de ir al Landing de GO APP. Las pruebas anteriores sustituían los componentes flotantes por hosts de prueba y no verificaban ese recorrido completo.

Ahora Atrás solo navega dentro de Compras; en la raíz orbital permanece allí y no ejecuta la salida del módulo. Los callbacks estables consultan el estado actual aunque el control conserve una referencia anterior. La X conserva las protecciones de teclado/borrador/selección y utiliza la salida al Landing existente. Los dos renderizadores de Compras (NOTA y nota guardada) reciben explícitamente esa salida; los demás módulos y sus controles comunes no se modifican.

Cinco nuevas pruebas usan GoCloseButton → GoNavigationFloating → DraggableFAB y GoScreenModal reales, con las primitivas nativas de prueba: callback retenido en ambos lados, vuelta LISTA → orbital, pulsación adicional de Atrás sin salida, X con destino diferenciado, conexiones de los renderizadores reales y rechazo de callbacks tras ocultarse el módulo. La reproducción inicial falló en los tres casos básicos; después de corregirlos pasan los cinco. Las pruebas comprueban que los documentos sintéticos no cambian. Esto acredita la cadena de callbacks; no sustituye la interacción táctil real en iPhone.

Validación: pruebas dirigidas 17/17; integración de Compras 198/198 y TypeScript correctos; git diff --check correcto. Evidencias locales ignoradas: .local/shopping-934-native/real-navigation-{before,after,directed,integration}.tap.

QA física pendiente, exclusivamente 8089:
1. Reabrir GO desde 8089 y entrar en Compras: aparece el Landing orbital.
2. Pulsar LISTA y luego la flecha Atrás: regresa a las categorías y GO dorado, sin mostrar el Landing de GO APP.
3. Pulsar otra vez LISTA y luego X: cierra Compras y muestra el Landing principal de GO APP.
4. Repetir entrando desde NOTA; comprobar que lista, cantidades y favoritos siguen intactos.

El comparador colaborativo permanece detenido. Sin migraciones, cambios de datos, servicios nuevos, despliegues ni modificaciones de 8088/8090.
