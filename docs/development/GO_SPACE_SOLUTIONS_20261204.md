# PC1 · Incidencias / Soluciones · prueba Miguel

Rama `codex/pc1-space-solutions-20261204`, desde `origin/desarrollo`
`f5f1df48abcc14bc4e3a83ab0489d1ec760074ee`, con dependencia explícita de
la infraestructura DEV `d7f1c887` (PR #73). PR exclusivamente hacia desarrollo.
Sin integración en MAIN, despliegue, SQL, reconstrucción ni inferencia ejecutada.

## Funcionalidad implementada

- Nombre Incidencias / Soluciones en órbita y registros.
- Panel común de alternativas manuales; materiales, herramientas, profesionales,
  presupuesto documentado, gestiones y plazo con el calendario de fechas existente.
- Proveedores habituales y preferencias por cuenta, con búsqueda y web aportada.
- Comparación por material: cantidad de presentaciones, características, proveedor,
  precio unitario/subtotal, envío/total, disponibilidad, entrega, URL, fecha y fuente.
  Los importes desconocidos permanecen desconocidos. No se ordenan fichas
  incompletas como ofertas más baratas. La aritmética reutiliza `shoppingSubtotal`.
- Selección de productos y de solución. El gateway de incidencias existente confirma
  el paso a gestión iniciada. Diálogo explícito para confirmar solución definitiva.
- Rojo pendiente/reabierta, amarillo asignada/en proceso, verde resuelta;
  función única para SVG 2D, Three.js y franjas/textos de tarjetas. Se conservan
  los estados detallados y los registros resueltos históricos, sin modificarlos.
- `GoPressable`: respuesta inmediata, bloqueo de duplicados, actividad y errores
  contextuales. Se conservan los borradores cuando un guardado falla.
- El adaptador local de modelos usa la API pública DEV configurada en el proceso;
  se retiró su destino histórico fijo. La comprobación de propiedad, tickets
  privados y caducidad siguen activos. Sin configuración explícita falla cerrado.

## Persistencia y alcance

`lib/solutions/solutionContract.ts` y `solutionRepository.ts` separan el dominio
de la UI `components/solutions/IncidentSolutionsPanel.tsx`.

Las soluciones/proveedores nuevos se guardan **en el dispositivo**, por usuario,
organización (privada en esta integración), espacio, incidencia y versión. No se
afirma sincronización remota ni uso compartido empresarial. Revisión optimista
y serialización impiden sobrescrituras silenciosas; los datos corruptos se retienen.
El guardado comprueba sesión y autorización ADMIN usando el contrato existente.
Las incidencias continúan utilizando su gateway original: servidor para modelos
alojados, repositorio privado existente para COLMAP/híbridos locales. Ningún anclaje,
modelo, archivo, incidencia o base se sustituye por el registro de soluciones.
La precisión métrica sigue sin certificarse. En Gaussian visual puro no se inventa raycast.

Nelson debe revisar el contrato y políticas DEV antes de persistencia remota compartida.
No se ha creado ni aplicado una migración ni duplicado una base de datos.

## GO IA, comercio y coordinación

La acción prepara una consulta, la copia con pulsación explícita y abre la GO IA
central existente. El usuario pega/envía y revisa la respuesta, que puede incorporar
como propuesta revisada. No hay un motor nuevo de IA ni importación estructurada
automática de respuestas. La API central lee el contexto autorizado de incidencias
alojadas; los modelos privados locales utilizan la consulta explícita del usuario.
Abrir este panel, comparar y cargar el ejemplo no genera inferencia ni compras.

El ejemplo para Miguel es estático y **claramente identificado**: no se presenta
como IA, diagnóstico profesional ni oferta comercial. Sus dos proveedores de
ejemplo no tienen precios, stock, entrega ni enlaces inventados.

`CommercialSearchConnector` prepara el puerto para búsqueda servidor intercambiable.
Está desactivado; no hay servicio, catálogo/afiliación contratado ni secreto cliente.
Los enlaces remunerados aportados se identifican y no reciben prioridad de ranking.
Nelson debe confirmar proveedor, API, precios, licencia, privacidad, derechos de
catálogo y condiciones de afiliación antes de conectar. Recomendaciones automáticas,
precios en vivo y verificación de existencias no se presentan como operativos.

Coordinación PC2 en PR #77, comentario `7403134371`: se conserva su comparador de
cestas privadas y PR #76/#77 sin modificarlos ni copiar otro motor. Este cambio añade
el contrato de ofertas de reparación con fuente/fecha/envío; no activa ofertas públicas.

## Validación

- 29 pruebas dirigidas de núcleo/UI, colores, geometría orbital y calendario existente.
- 1 prueba del destino API explícito; 10 pruebas de regresión de incidencias locales, identidad de superficies, cámara y
  acceso privado/caducidad de modelos; 1 prueba de conservación de vídeos.
- TypeScript móvil sin errores.
- La suite histórica `espacios.test.mjs` conserva 18/21: los mismos tres fallos
  anteriores al cambio, reproducidos en el checkout d7 intacto: límite antiguo de
  vídeo, geometría antigua de órbitas y destino antiguo de landing. No se ha
  cambiado funcionalidad aprobada para satisfacer esas expectativas obsoletas.
- Pruebas con fixtures y gateway simulado no equivalen a sesión física en iPhone.
  No se ha creado ni resuelto una incidencia real durante las pruebas.

## Recorrido físico pendiente · PC1 8089

1. Abrir `exp://100.105.48.111:8089` con la cuenta ADMIN autorizada.
2. GO Espacios → Visitar espacio → seleccionar SALÓN y versión conservada.
3. Mantener pulsada una superficie más de 500 ms; guardar incidencia si se desea.
4. Incidencias / Soluciones → ficha → Soluciones y materiales.
5. Proponer solución manual o cargar ejemplo identificado para Miguel.
6. Consultar materiales/proveedores; incorporar un producto a la propuesta.
7. Elegir solución: amarillo. Confirmar resolución tras comprobarla: verde.
8. Volver al punto y reabrir el registro; comprobar persistencia al reiniciar.
9. GO IA es opcional: pegar/enviar solo cuando el usuario autorice su consumo.

La demo original Miguel (tag `go-espacios-demo-miguel-20261203`, `6465aa04`)
y sus recursos privados permanecen intactos. La copia remota privada de originales
sigue pendiente de verificación, según el informe de conservación anterior.
