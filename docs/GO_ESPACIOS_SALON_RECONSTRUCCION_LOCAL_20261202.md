# SALÓN: reconstrucción local real y límites de la presentación

Actualización del 02/12/2026. Complementa el informe de preparación anterior: **esta continuación sí ejecutó SfM y reconstrucción densa**. Rama aislada `codex/go-spaces-guided-capture-20261201`; MAIN, PC2, pilotos, Tailscale y servicios productivos sin modificar.

## Resultado observado

Existe un resultado real del vídeo de SALÓN, generado íntegramente en PC1. **Es parcial y todavía no tiene calidad profesional**: hay zonas sin reconstruir y ruido. No equivale a una vivienda completa ni acredita precisión métrica. No se ha rellenado la escena con la vivienda ilustrativa.

- 155 fotogramas preparados, 1280×720, 2 FPS, del vídeo H.264 1920×1080, 77,433333 s, 38.418.233 bytes.
- Original preservado: `E:\Usuario\Downloads\mx4m3g1g-u67nvvn4kq.mp4`.
- SHA-256 original: `2a705afc1f24a69f7da7f4969f7129b27f1bac1371a1dff222407958bbd8f520`.
- COLMAP 4.2, CPU, dos hilos: extracción, emparejado secuencial y mapper ejecutados.
- Tres componentes desconectados. Principal: **111 cámaras, 9.711 puntos dispersos, 59.422 observaciones**, reproyección media 0,636611 píxeles. Los otros componentes (33 y 12 cámaras) se conservan; no se han unido inventando una correspondencia.
- OpenMVS 2.4.0 oficial, portable, CPU, sin instalación global: conversión, densificación, triangulación y textura ejecutadas.
- 327.807 puntos densos y **465.094 triángulos**, sin relleno de agujeros, sin decimación. Densificación: aproximadamente 14 min 48 s en este PC. No se extrapola ese tiempo a otras capturas.

La textura GLB+PNG exportada no produjo una imagen coherente en el visor compartido. Se probó invertir V, pero tampoco corrigió el resultado y **no se presenta como solución**. Sus archivos se conservan. Se optó por visualizar los colores de la nube densa, con la misma malla para selección. Se identificó y corrigió un fallo concreto del empaquetado: copiar colores PLY normalizados como si los bytes 0–255 fueran valores flotantes saturaba el resultado. Ahora se utiliza el atributo normalizado 0–1 y se verifica su rango.

En Chrome de PC1 se comprobó visualmente el mismo `SpaceModelReview.dom.tsx` que utiliza la aplicación: vista interior y general, nube coloreada reconocible y parcial, mensaje real `ready`, una superficie de malla seleccionable. No son gaussianas ni una fotografía estática. La prueba de escritorio **no acredita fluidez ni calidad física en iPhone**.

## Archivo privado disponible para PC1

Directorio permanente fuera de Git:

`C:\Users\Usuario\AppData\Local\GO Espacios\models\8a162248-c988-4bd4-8fee-c419710fd62c`

- `model.glb`: 19.170.800 bytes, nube coloreada y malla de inspección en el mismo marco.
- SHA-256: `8441ceeee362770310d7cdc196b3732ae96ac9977fd304f5aa66267fbf5f89af`.
- Versión: `01219549-ee15-4977-8cb3-00151e467ecf`.
- Espacio existente: `5111d445-783c-44e4-be07-0360014ae4af`.
- `source/`: copias del GLB y PNG exportados, malla PLY, nube PLY y manifiesto de preparación.
- Los derivados de prueba permanecen en `models\_history`; no se muestran como alternativas válidas.

Los datos originales de cálculo, poses y componentes están en `%TEMP%\go-salon-colmap-prepared-20261202`. El resultado principal y sus fuentes se copiaron al directorio permanente anterior. No se borraron ni reemplazaron los originales de COCINA ni SALÓN.

La vertical y cámara inicial se estiman con las poses de COLMAP. **No son una calibración métrica**. El empaquetado verifica hash del vídeo antes/después, conserva triángulos y colores y no cambia la geometría para disimular huecos.

## Integración aislada, permisos e incidencias

El adaptador de desarrollo se activa exclusivamente con `RCT_METRO_PORT=8089`, mediante el middleware de Metro. No incorpora modelos privados al bundle ni al repositorio. Antes de listar o abrir un archivo exige la sesión GO y consulta la API oficial de capturas privadas con ese mismo token. Sólo devuelve modelos cuyo espacio está autorizado por dicha API. El acceso al GLB dura cinco minutos mediante un ticket impredecible; no se cambian RLS, permisos ni infraestructura.

Se reutilizan el visor, el contrato de anclaje, el formulario y el calendario GO existentes:

- Navegación general/interior, movimiento y aproximación con dos dedos en interior, sin modificar los botones flotantes aprobados.
- Pulsación de **550 ms**, cancelada al mover más de 8 px o usar multitáctil; raycast sobre la malla, no sobre un fondo o un objeto predefinido.
- Punto, normal, cámara, superficie, espacio y versión se conservan. La nube y la malla tienen la misma transformación; esto no acredita que toda superficie coincida con la estancia física.
- Descripción, título, fotos opcionales, fecha, prioridad, estado y responsable sin asignar o la propia cuenta autorizada. No se inventan permisos para otros responsables.
- Edición con revisión, reintento idempotente, conflictos sin sobrescritura, resolución y marcadores verdes/pendientes diferenciados.
- En esta integración local **las incidencias del modelo COLMAP se guardan por cuenta en el dispositivo** mediante el adaptador de almacenamiento existente. Las fotografías reutilizan almacenamiento privado de GO. No se afirma sincronización remota ni disponibilidad en otro móvil.
- El calendario común proyecta actuación/vencimiento con IDs estables; retirar fecha o resolver retira el evento correspondiente, conservando el registro. El retorno recupera el espacio, la versión y la cámara.

No se registró este modelo en producción ni se aplicaron migraciones. Para una publicación remota definitiva faltan registrar sus archivos/versiones por el flujo oficial y verificar las incidencias en servidor; esta misión mantiene el aislamiento solicitado.

## Pruebas ejecutadas

- TypeScript móvil completo: superado.
- Ocho casos dirigidos: acceso privado y caducidad; aislamiento, persistencia al reinstanciar el adaptador, idempotencia, revisión y resolución; comparación de recibos JSON; colores de marcadores; orientación de cámara y normales; calendario al cambiar/quitar fecha, resolver y reabrir sin duplicar IDs.
- Geometría real del SALÓN: GLTFLoader leyó los 19.170.800 bytes; 327.807 puntos, 465.094 triángulos, colores 0–1 y transformación común. **59 de 81 rayos** desde una cámara reconstruida intersectaron superficies. Dos puntos distintos y sus cámaras se conservaron exactamente por JSON. Los rayos sin intersección no generan superficies.
- Esquema/API: cinco casos existentes superados y caso adicional de espacio privado con foto, responsable, fecha, idempotencia, aislamiento, resolución y control de revisiones superado en PGlite local. No equivale a una escritura productiva.
- Regresión: órbitas de captura y botones flotantes aprobados, superados. El caso de órbitas requiere `node --experimental-strip-types --test`; el primer intento sin ese soporte falló al importar TypeScript y se corrigió el comando, no la lógica.
- Revisión visual en Chrome con el visor real: carga, vista interior y general comprobadas; calidad parcial insuficiente para certificar la presentación final.

Verificación de archivo reproducible, sin llamadas externas:

```powershell
cd 'C:\Users\Usuario\.codex\worktrees\go-espacios-demo\goapp\artifacts\go-app-mobile'
node scripts/verify-real-space-model.mjs 'C:\Users\Usuario\AppData\Local\GO Espacios\models\8a162248-c988-4bd4-8fee-c419710fd62c'
```

## KIRI y coste

Consulta GET de saldo ejecutada el 02/12/2026 a las 04:47:10 UTC desde el servidor autorizado: HTTP 200, código 200, **8 créditos**. Clave leída sólo de `process.env.KIRI_API_KEY`, sin imprimirla. El acceso SSH temporal autorizado se retiró al terminar y sus archivos de clave fueron eliminados. No se envió el vídeo ni se creó otra tarea. Coste externo de esta continuación: **cero**.

Se conserva el expediente fallido anterior `050c3a34-ff4f-431a-b17e-2f51dd45dea2`. La rama contiene la preparación de un reintento explícito estimado en un crédito, con consentimiento propio; la migración está sin aplicar y no se activa ese envío. Disponer de saldo no sustituye la autorización de otra operación. No se ha contratado Apple, una suscripción ni un proveedor adicional.

## Arranque y validación física pendientes

El primer reinicio automático de 8089 fue rechazado por el control de ejecución con `blocked by policy`, sin más motivo. La orden no se ejecutó: los procesos 8089 PID 10820 y 8088 PID 7820 siguieron intactos en la comprobación posterior. Se informó del bloqueo sin eludirlo. Tras la instrucción del propietario de comprobar el procedimiento habitual, el control permitió ejecutar el lanzador concreto y verificable: **8089 reiniciado, PID 6172; 8088 PID 7820 intacto**.

El bundle iOS final anunciado por el manifiesto se descargó completo por `100.105.48.111:8089`: **23.218.409 bytes**, SHA-256 `a1536855f263fe0fa8fe0cb5f9bdb5a3e179ab5eb75370f7f63d0db76997fa1b`. Contiene `loadLocalReconstructions`, `/_go-spaces-local`, `SpaceCapturePanel`, `projectModelIncidentCalendar` y la API oficial. Sustituye la comprobación previa del bundle de 23.218.048 bytes. Esto prueba integración del código móvil en ese bundle, **no la apertura física del modelo**.

Se utilizó `artifacts/go-app-mobile/scripts/Start-GoSpacesPresentation8089.ps1`, sintaxis PowerShell verificada. Comprueba el directorio/comando del proceso, se limita al 8089 de este worktree y mantiene la API oficial y la dirección Tailscale existentes. No cambia Windows, permisos, dependencias ni el 8088. El manifiesto de 8089 confirma el projectRoot aislado y `100.105.48.111:8089`; el middleware responde **401 sin sesión**, frente al HTML 200 del Metro anterior. **No se necesita intervención manual para el reinicio**.

Tras activar y verificar el middleware y bundle: `exp://100.105.48.111:8089` → GO Espacios → Planos → Espacios realistas → SALÓN → Ver SALÓN → Pantalla completa. Comprobar navegación y pulsación prolongada en una superficie disponible; guardar y reabrir una incidencia sólo si se desea conservarla. No se necesita grabar otro vídeo ni pulsar Procesar.

Pendientes: prueba física agrupada de navegación, fotos, guardado, retorno y calendario; medición de memoria/fluidez en iPhone; referencia y puntos de control para el objetivo de 15 cm; completar cobertura/calidad del modelo. **No se declara terminado el objetivo comercial**.
