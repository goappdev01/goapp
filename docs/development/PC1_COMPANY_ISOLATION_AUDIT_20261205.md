# PC1 — Auditoría de aislamiento entre cuentas y empresas (05/12/2026)

## Alcance y método

Auditoría de las fuentes móviles DEV y de los contratos de autorización existentes. Base comparada: c4a9af092e0c0ed45c5ad212655c2fe8740ea75c (PR #96); la vista previa 8089 conserva además sus avances anteriores. No se consultaron cuentas privadas ni registros de usuarios reales. No se modificaron backend, esquema, RLS o migraciones. Las pruebas utilizan dos identidades sintéticas independientes, varias empresas, transporte y almacenamiento sintéticos, junto con los motores y el proveedor React reales.

No se considera demostrada una filtración en el servidor ni se atribuye a un registro concreto la observación física sin disponer de su trazabilidad. Sí se reprodujeron fallos de aislamiento en el cliente que justifican estas correcciones.

## Hallazgos reproducidos y correcciones

| Ruta | Antes | Corrección |
|---|---|---|
| BusinessDemoStore.getSnapshot | Permitía leer el documento retenido tras revocar canUse y devolvía referencias modificables a configuración/servicios/planos. | Revalida el permiso en cada lectura y entrega un snapshot estable profundamente inmutable. Se mantiene la identidad del snapshot necesaria para useSyncExternalStore; las mutaciones utilizan las transacciones existentes. |
| Catálogo DEMO | getCompanies/getSelectedId/getSelectedStore no comprobaban autorización en lecturas síncronas. | Comprobación común de autorización; los nombres archivados se conservan sin leer una tienda ya revocada. |
| Cambio de sesión | Una instancia antigua del mismo propietario podía volver a ser utilizable al regresar a la cuenta. | Epoch de sesión en el proveedor; logout/cambio de cuenta invalida definitivamente sus instancias antiguas. Una cuenta nueva rehidrata su propio catálogo. La referencia interna se conserva durante un permiso nativo/GPS, sin exponer datos hasta terminar la revalidación. |
| Caché de planos y reservas antiguas | Claves solo por businessId/planId, sin autorización de lectura. La prueba podía leer desde la segunda cuenta un plano histórico de la primera. | Claves por cuenta y empresa/plano; se verifica la pertenencia con el contrato autenticado existente antes de leer o escribir y se comprueba la identidad tras cada espera. Una copia histórica solo se adopta después de verificar acceso y coincidencia de IDs. Las claves originales permanecen intactas. |
| Panel operativo de reservas | Ruta de plano con businessId genérico my_business; estados de profesionales/elementos podían quedar asociados al render anterior. | Se utiliza la empresa seleccionada. Los estados de profesionales, planos y reservas tienen su scope y no se muestran bajo otro negocio durante la transición. |
| Respuestas de API | fetchWithAuth comprobaba identidad tras recibir cabeceras; la lectura del cuerpo podía terminar después del logout/cambio de cuenta. | El adaptador común valida la identidad completa de sesión antes y después de la operación, también al ejecutar escrituras encoladas. Rechaza respuestas de profesionales/servicios/horarios cuyo business_id no coincida. El índice de rutas se vacía al cambiar el contexto interno. |
| Biblioteca privada de modelos | La biblioteca corresponde al propietario, no a una empresa; el botón de revisión añadía una referencia al negocio sin un consentimiento de vinculación distinto. Esto no es por sí mismo acceso a otra cuenta. | Se explica el origen de la biblioteca y se exige vinculación explícita a la empresa identificada. Cancelar no crea referencias. El estado se renueva al cambiar de instancia autorizada; anclajes y publicación se validan contra los recursos actuales del negocio. |
| Reapertura de catálogo nuevo | Al crear una empresa, el directorio podía conservar una referencia al documento de compatibilidad vacío sin haberlo persistido; una sesión nueva lo interpretaba como documento perdido. | Antes de publicar el directorio se conserva ese documento mediante una preferencia interna en su tienda autorizada. No sustituye datos ni modifica el esquema. Las pérdidas históricas ambiguas siguen fallando de forma segura: no se rellenan con información de otra empresa. |

Contraste automatizado con la base: mutableSnapshot=true, staleReadAfterRevocation=true y foreignOwnerCacheReadable=true. Con las correcciones los tres resultados son false. Se usa únicamente material sintético.

## Procedencia y autoridad de los datos

| Información | Fuente y aislamiento |
|---|---|
| Profesionales | config.plantillaItems de la tienda de la empresa; IDs por owner+company y vínculos staffServices a sus servicios. Registrados: endpoint de gestión autorizado y business_id verificado. |
| Recursos y planos | plan.id/businessId de la misma tienda, con correspondencia física/profesional existente. Los archivos históricos no se usan como prueba de permiso. |
| Servicios y catálogos | Configuración persistida por empresa; repositorio exige el businessId original. Se rechazan respuestas de otra empresa antes de mostrarlas. |
| Configuración | Catálogo del propietario y documento por empresa; no se usa el nombre visible para conceder autorización. Se conserva la compatibilidad con los documentos anteriores. |
| Modelos | Archivo privado de la cuenta autenticada; referencia de versión en go_realistic_booking_dev_v1:<owner>:<business>. No se guardan URLs firmadas. Una biblioteca de cuenta no se presenta como propiedad automática del negocio. |
| Reservas | Misma tienda/recurso y motor existentes; las proyecciones de calendario conservan businessId y ownerUserId. El catálogo puede agregar empresas del mismo propietario en vistas que lo solicitan expresamente; la selección de una empresa utiliza su repositorio concreto. |
| Preferencias de espacio | Workspace por userId; pasarela de medios valida identidad y acceso privado. No se han modificado originales, modelos, coordenadas ni incidencias. |

Auditoría estática del backend: adminBusinessDocuments exige membresía owner; las consultas filtran owner_id a partir de la identidad autenticada. La migración existente 20261201121733_go_owner_business_documents.sql aplica RLS por auth.uid y membresía, y valida IDs de empresa/plano y participantes. No se ejecutó esa migración ni se certificó el estado de una base remota.

## Pruebas y límites

- Dos propietarios, varias empresas y almacenamiento compartido: nombres, profesionales, servicios, planos y reservas no se cruzan; incluso IDs locales repetidos de reserva conservan su namespace.
- Cierre de sesión, cambio de cuenta, retorno al mismo propietario y reapertura de la aplicación con el proveedor React y suscripciones reales.
- Respuesta de API cuyo cuerpo termina tras cambiar de usuario y tras logout/relogin del mismo usuario: rechazada.
- Permisos revocados, caché de otra cuenta, respuestas con business_id incorrecto, anclajes de otro negocio y listas de publicación incompletas: rechazados.
- Vincular un modelo requiere confirmación; cancelar no cambia el documento. Se conserva el acceso dentro de Configuración → Plano.
- Las pruebas no utilizan datos reales, credenciales nuevas, SQL, reconstrucciones ni servicios de pago. No constituyen una certificación de seguridad de todos los endpoints ni de producción.
- La ampliación de regresiones históricas se comparó con la base: 24 fallos preexistentes y los mismos 24 en la rama, sin fallos nuevos en ese grupo. Incluye fixtures sin dependencias actualizadas y expectativas visuales antiguas; no se reabren tareas visuales ajenas.
- La publicación y reserva multiusuario real del modo 3D siguen sujetas a las dependencias de Nelson documentadas en GO_REALISTIC_BOOKING_DEV_20261205.md.

## Comprobación física

En PC1 8089: cuenta propietaria autorizada → vista Empresa → elegir una empresa de prueba → Configuración → Plano → Modo realista 3D. Cambiar a otra empresa y confirmar su nombre, servicios y recursos; la configuración 3D de la anterior no debe aparecer. La biblioteca privada de la cuenta solo se abre a petición y exige confirmar a qué empresa vincular una versión. Después, cerrar sesión, entrar con otra cuenta autorizada y reabrir: solo debe recuperar su catálogo.

No se borra ni modifica ningún registro real para esta comprobación. La confirmación física del propietario queda pendiente; no se inicia otra tarjeta.


Resultado técnico de esta corrección: 64 pruebas dirigidas de aislamiento/reservas/visor correctas, TypeScript móvil correcto y 17 pruebas de protección correctas. En la ampliación histórica: 113/137 correctas; los 24 fallos coinciden exactamente con los 24 fallos de la línea base (50/74), sin regresiones nuevas en ese grupo. La comparación de comportamiento previo/corregido y los resultados de Metro se conservan también en la PR. No se afirma una validación física ya realizada.
