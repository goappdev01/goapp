# GO Espacios: reorganización por espacio activo

## Antes de editar

Checkpoint recuperable: `26effd41e35e4c02fcffb6bad9ee4a5a1c115e21`, rama local `codex/checkpoint-space-navigation-20261202`. Worktree limpio. Metro 8089: PID 5788, checkout `go-espacios-demo`. Se conserva íntegro el modelo SALÓN `d9071763-dbb9-43e1-8800-bce0522e89ce` y todos los originales privados fuera de Git.

## Flujo actual auditado

- Landing genérico → Espacios → Mis espacios → Capturar → seleccionar espacio.
- Landing → Planos → Espacios realistas → seleccionar → modelo.
- Vídeos dentro de Capturar; Ver invoca Compartir.
- El panel recarga y selecciona el primer espacio al abrirse. Atrás cierra el panel sin distinguir biblioteca, selector y visor.
- Fotografías y documentos del Landing pertenecen a la vivienda ilustrativa, no al espacio privado seleccionado.

## Flujo propuesto

- Entrada → recuperar último espacio de la cuenta, revalidado contra catálogo autorizado; sin selección válida → Mis espacios.
- Cabecera persistente con nombre y Cambiar espacio. Órbita del espacio: Visitar, Capturar, Vídeos, Planos, Incidencias, Fotografías, Documentos, Calendario y avisos. Gestión secundaria conserva tarifas/plantillas y vivienda ilustrativa identificada.
- Capturar: guía, cámara, importar, vídeos, reconstrucción con autorización específica existente. No selector/alta redundantes.
- Vídeos → reproductor interno → Atrás → misma biblioteca. Compartir separado.
- Visitar abre versión elegida; sin preferencia y con varias versiones solicita elección. No reemplaza una elección por una versión experimental. Incidencias recuperan exclusivamente su versión.
- Historial por pantalla; Atrás deshace un nivel, Cerrar sale con protección del borrador. Lateralidad y controles comunes permanecen intactos.
- Planos/documentos/fotos privados reutilizan los endpoints y almacenamiento existentes del ID activo. No se asigna a un espacio real el plano ilustrativo de 88 m².

## Límites de esta intervención

Solo rama aislada/PC1 8089. Checkpoints GitHub autorizados; no MAIN, 8088, despliegues, migraciones, llamadas de reconstrucción ni gastos. La calidad del modelo y la calibración métrica siguen pendientes; la reorganización no altera geometría ni anclajes.

## Validación por etapas

1. Contexto de cuenta, selección persistente, historial y elección de versión.
2. Órbitas, entradas directas, reproductor y biblioteca, archivos privados, incidencias existentes.
3. Tipos/pruebas dirigidas, geometría móvil, bundle iOS efectivo, checkpoint publicado. Validación física por propietario pendiente.

## Pulsaciones previstas desde la órbita activa

Vídeos: 1 (antes al menos 3). Visitar: 1 con versión elegida (antes al menos 3). Capturar: 1 sin volver a elegir espacio. Cambiar espacio: 2. La primera elección de versión entre varias requiere una selección explícita adicional.

## Resultado implementado

- `SpaceCapturePanel` pasa a ser la superficie del espacio activo, dentro del módulo, en vez de un Modal independiente. Reutiliza sus motores existentes de captura, cola, consentimiento, reconstrucciones y visor. Ocultar el módulo al abrir calendario/IA conserva sus hijos y el espacio activo.
- Preferencias locales versionadas por cuenta: último espacio y elección explícita de reconstrucción. El catálogo autenticado revalida el espacio en cada entrada. Si una versión elegida desaparece del catálogo, se vuelve a ofrecer elección; no se sustituye silenciosamente.
- Historial por pantallas: biblioteca → reproductor → biblioteca; incidencias → visor de su versión → listado con búsqueda/estado/desplazamiento anteriores; captura → vídeos → captura. El visor se mantiene montado al visitar otras secciones del mismo espacio.
- Órbita principal con ocho destinos, GO mayor, círculos y etiquetas ampliados a dos líneas. Captura muestra cuatro acciones y añade Reconstruir cuando existen vídeos alojados o trabajos. Selector/alta se trasladan al nivel del espacio.
- Vídeos: reproducción interna mediante `expo-video`, Compartir independiente, revisión existente, incorporación con autorización específica, retirada confirmada, tamaño/duración disponibles. Recuperación/cargas se agrupan bajo una opción secundaria. No se inició ningún procesamiento.
- Planos, fotos y documentos usan el ID privado activo y los endpoints oficiales existentes de referencias. Las copias pendientes de guardar se conservan por cuenta/espacio mediante el almacén de referencias existente. PDF usa WebView local en iOS; en Android se ofrece apertura externa. Los archivos de muestra permanecen separados y accesibles en Gestión → Vivienda ilustrativa.
- Incidencias del espacio activo: filtros conservados, vuelta a la cámara/anclaje de su versión, sin migrar coordenadas. Se conserva el contrato de fotos, responsable, fecha, estado, permisos y persistencia. No se escribieron incidencias de prueba reales.
- Calendario GO único: se transmite el ID activo al adaptador existente y se filtran sus eventos sin alterar IDs ni duplicar recordatorios. Los avisos de la sección reutilizan la proyección de actuaciones/vencimientos existente. El resto de orígenes del calendario mantiene su comportamiento.
- GO IA común: adaptador local para ofrecer accesos a vídeos, visita, captura, planos e incidencias del espacio activo. Revalida el catálogo antes de abrir. Ofrece el botón exacto; entender una frase no afirma haber ejecutado una acción. No se añade otro asistente, ni se envía contexto privado a un proveedor nuevo, ni se hicieron consultas de IA en estas pruebas.
- Atrás deshace un nivel, Cerrar sale al Landing general. Se protegen borradores sin guardar. Se conserva el componente común y su lateralidad/posición persistente; no se altera su geometría ni el engranaje de Expo.

## Verificaciones y evidencias

- TypeScript móvil: correcto. 35 pruebas dirigidas: correctas. Incluyen ciclo montado del panel real con puertos nativos/API sustituidos por fixtures explícitos, cambio de cuenta/espacio, reproducción separada de Compartir, retorno a incidencia sin reabrir el modelo, persistencia de selección, elección de versión, calendario filtrado, captura guiada y originales grandes, anclajes y conflictos de revisión.
- La prueba web usa los componentes reales con datos ficticios. Capturas privadas de 320/390/430 px: `%LOCALAPPDATA%/GO Espacios/navigation-20261202/mobile-320-390-430.png`. Se corrigió el corte de palabras en la anchura estrecha aprovechando el ancho completo. Iconos de la fixture y controles de navegación son sustitutos identificados; sus componentes nativos se verificaron por separado. Los flotantes pueden compartir ligeramente el borde de Planos conforme a la norma permanente; nunca se desplazan automáticamente.
- Se detectaron dos casos antiguos del arnés general de calendario desactualizados respecto a GO IA (`GoAiIdentity`/voz). No se modificó ese arnés ni el calendario para hacerlos pasar. Las comprobaciones específicas de regreso contextual y el nuevo filtro de espacio sí pasaron. No se declara pasada toda la suite general.
- Metro 8089 mantiene el mismo proceso PID 5788, projectRoot del worktree aislado y host anunciado `100.105.48.111:8089`. El bundle iOS efectivo contiene el espacio activo, reproductor, preferencias y acciones. La corrección táctil anterior vive en el bundle DOM separado del visor; no se interpreta su ausencia del bundle nativo como código obsoleto.
- Evidencia final del SHA servido y hashes: `%LOCALAPPDATA%/GO Espacios/navigation-20261202/served-proof.json` (se genera tras publicar el checkpoint).
- Todos los originales, modelos y anclajes se mantienen. No se modifican MAIN, 8088, PC2/PC3, servicios, base de datos, permisos ni sincronizadores; no hay migraciones, despliegues ni gastos. Se utiliza el Metro 8089 existente del worktree, sin instalar ni modificar el sincronizador oficial.

## Límites y prueba física pendiente

- Falta validar en iPhone la reproducción MOV/MP4 con archivos privados reales, PDF local y las transiciones nativas de cámara/galería, calendario y GO IA. Las pruebas técnicas usan fixtures, no una sesión del propietario ni una reconstrucción simulada como resultado.
- GO IA abre las secciones del espacio activo mediante un botón confirmado. Cambiar a otro espacio nombrado por lenguaje natural y editar registros por voz no se incorporan en este adaptador; se usa el selector autorizado. No se declara comprensión general de órdenes ni nuevas acciones de servidor.
- Planos privados muestra los planos efectivamente importados. No genera distribución 2D ni escala de una malla sin calibración. La calidad comercial del SALÓN y la precisión métrica siguen pendientes de la misión de reconstrucción.
- Cambios del listado/biblioteca y visor se conservan durante la sesión. Al cerrar y reabrir la aplicación se recuperan espacio y versión elegida; no se promete reanudar automáticamente la reproducción o un formulario sin guardar después de matar el proceso.
- Publicación solo en `codex/go-spaces-guided-capture-20261201`; MAIN y 8088 esperan aprobación física e integración coordinada.

Recorrido: abrir `exp://100.105.48.111:8089` → GO Espacios → elegir SALÓN si es la primera entrada. Probar Vídeos → Ver → Atrás; Visitar espacio → elegir versión existente → pulsación prolongada → Atrás; Planos → plano importado → Atrás; Calendario y avisos → calendario GO → Atrás. Cambiar a COCINA desde la cabecera y comprobar que conserva su propia biblioteca. Cerrar vuelve al Landing general.
