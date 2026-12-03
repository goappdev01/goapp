# Editor universal GO · continuación de d4e01ecd · 03/12/2026

## Continuación actual: código conectado, activación central pendiente

Se continúa **en la misma rama** `codex/pc2-universal-catalog-editor-20261203`. `origin/main` se comprobó mediante fetch y sigue en `41dcc17671026d4e34deec0bb7e9a9cf8486b675`. No se han integrado estos cambios en MAIN ni se ha modificado el código servido de producción.

La lectura de metadatos de Supabase confirmó que `public.go_catalog_editor_read(jsonb)`, `public.go_catalog_editor_save(jsonb,bigint,text,uuid,jsonb,jsonb)` y `go_catalog_private.editor_structures` **no existen todavía**. No se consultaron empresas reales en esa comprobación. El SQL concreto está en `artifacts/api-server/supabase/drafts/catalog_structure_editor_v1.sql`: es una **propuesta no aplicada**, pendiente de autorización independiente y conversión a migración versionada por el procedimiento del repositorio. La CLI de Supabase no está disponible en este entorno; no se ha instalado otra herramienta ni usado esa ausencia para aplicar DDL por otra vía.

| Área | Código y evidencia disponibles | Límite de activación |
|---|---|---|
| Controlador | `CatalogEditorController`: borrador, deshacer, guardado sin cambios inmediato, exclusión de doble pulsación, solicitud durable reutilizada tras perder respuesta, invalidación de sesión y conservación de borrador ante conflicto | Repositorio autenticado requiere los RPC nuevos |
| Pantalla | `CatalogUniversalEditor`: tres niveles, fichas uniformes con foto/nombre/precio, edición de producto o servicio, duración solo en servicios, varias fotos con el componente existente, crear/renombrar/archivar/recuperar contenedores, mover frente a vincular también | No sustituye aún los formularios aprobados; acceso nuevo preparado dentro del paso Servicios |
| Arrastre | Gesto nativo común, tres niveles por geometría medida, hueco de destino, transición de vecinos, sombra/escala/inclinación, háptica, auto-scroll y despliegue al mantener sobre destino | Pulsación corta y ficha comprobadas en web a 390 px; arrastre táctil iPhone/Android pendiente |
| Servidor | Las rutas usan la autenticación y titularidad existentes. Esquemas cerrados, alcance derivado de ruta/sesión, fotos del mismo establecimiento, errores de conflicto/dependencia explícitos | No se ha desplegado el código de esta rama |
| Transacción | PostgreSQL aislado: grafo y cambios canónicos juntos; token del catálogo y revisión esperada; historial mínimo de cambios; idempotencia durable mediante hash y revisión; reintento devuelve el estado actual y el acuse de la operación original | Persistencia oficial pendiente de autorización de la propuesta SQL |
| Fuentes canónicas | `services` para empresa verificada; documento central existente para propietario. Renombrar fija el ID legacy exacto y actualiza las asignaciones profesionales por nombre. Los servicios también actualizan `business_settings` dentro de la transacción para evitar que el propio asistente reponga campos anteriores | Los clientes antiguos conservan sus contratos; no se afirma que sus escritores sin CAS adquieran garantías nuevas |
| GO IA | Propuesta de jerarquía por sector desde los nombres/descripciones canónicos seleccionados en servidor, alias por petición, gateway/presupuesto central existentes, consentimiento y vista previa, caché de lotes confirmados, sin reintentos automáticos | Proveedor aislado en pruebas: **cero inferencias de pago** y ninguna prueba real contra OpenAI |
| Condiciones y precios por oferta | Contrato de la etapa A conservado; `operationalRules:false` y rechazo explícito en cliente, servidor y SQL | **No operativos**. Antes de habilitarlos debe ampliarse la transacción canónica de presupuesto/reserva para consumir oferta y revisión, sin vías alternativas que omitan las reglas. Esta continuación no modifica reservas |
| Sustitución definitiva | Formularios y motores anteriores conservados | Pendiente de activación de persistencia, permisos en entorno publicado, condiciones comerciales cuando correspondan y aprobación física. No se declara C–G íntegramente cerrada |

### Rutas y guardado

Se reutilizan los routers actuales:

- Empresa verificada: `GET /api/supabase/manage/businesses/:businessId/catalog-editor`; `POST .../save` y `POST .../organize`.
- Documento privado autorizado: `GET /api/supabase/admin/business-documents/:document/catalog-editor`; `POST .../save` y `POST .../organize`.

Leer no crea grafos ni empresas. La estructura inicial proyecta las categorías y asociaciones existentes sobre los IDs canónicos, manteniendo el origen de los grupos principales; no convierte aristas de complementos en otro motor de reservas. Un movimiento cambia la asociación, no el producto. El archivo de un contenedor o la retirada de una asociación no elimina fichas ni reservas. La eliminación permanente y los tiempos avanzados siguen en sus flujos originales protegidos: no hay un borrado genérico nuevo.

Cada guardado bloquea el ámbito y las filas canónicas pertinentes, revalida identidad/titularidad y compara revisión/token antes de escribir. Una excepción revierte fichas, configuración y estructura conjuntamente. No se guarda el catálogo completo en la tabla de idempotencia: solo hash de orden, referencia y revisión. Un acuse de una petición anterior no vuelve a servir una copia antigua como catálogo vigente. Las fichas nuevas de empresas verificadas son privadas por defecto: el indicador explícito `catalogEditorPrivate` mantiene `active:false` y `visible:false`, incluso si un escritor anterior intenta activarlas. Esto reutiliza las políticas actuales de lectura pública y los guardas de catálogo activo, sin modificarlas. La ficha solo sale de ese estado mediante una publicación expresa revisada y guardada, y sigue sujeta al estado real del establecimiento; no publica el negocio ni activa pagos. Un documento privado de propietario nunca se convierte en empresa pública por esta operación.

El SQL nuevo no cambia tablas ni funciones de reservas existentes, ni crea copias activas de empresas/productos. Añade tres tablas privadas y RPC delimitados, sin permisos directos a clientes sobre esas tablas, y un trigger acotado al indicador nuevo de privacidad en `services`; no reescribe filas previas ni altera políticas o roles. Los wrappers revalidan el usuario real; un administrador no obtiene lectura global. El historial conserva relaciones y solo los campos editados necesarios para trazabilidad, bajo el mismo ámbito. Se propone conservarlo durante la vida de la configuración para recuperación; antes de activación debe validarse esa conservación con la política de datos de GO. El borrado autorizado de la cuenta elimina únicamente sus nuevos registros mediante las relaciones propias, sin añadir un botón de purga. Una reversión del editor debe conservar su guardia de privacidad mientras existan fichas privadas con ese indicador.

Los datos legacy ambiguos o tiempos avanzados incompatibles producen un impedimento visible; no se regeneran IDs ni se asignan duraciones ficticias para superar una validación. Los precios ausentes permanecen desconocidos y deben revisarse antes de guardar una ficha editada.

### Validación y recorrido pendiente

Pruebas dirigidas:

Resultado de esta continuación: **60 pruebas de móvil/contratos y 17 de backend/regresión superadas**, TypeScript de móvil, contratos y servidor; exportación iOS JavaScript más wrappers DOM correcta. La exportación es comprobación de bundle, no compilación nativa ni prueba de permisos/gestos en iPhone.

- Móvil/contratos: contrato de jerarquía, referencias compartidas, permisos de alcance, herencia de restricciones, controlador, precios desconocidos, proyección inicial, geometría, grid, organizador anterior y sus gestos.
- Backend: SQL ejecutado realmente en **PostgreSQL efímero PGlite**, con fixtures sintéticos; rutas Express reales conectadas a ese SQL mediante un transporte aislado; propietario/terceros/sesión caducada; rollback, CAS, replay, fuentes canónicas y configuración común. No equivale a Supabase de producción ni a concurrencia distribuida bajo carga.
- GO IA: límite externo sustituido por proveedor aislado, comprobando modelo configurado, `store:false`, ausencia de herramientas/escrituras, rechazo de IDs inventados, cierre de reserva presupuestaria y ausencia de reintento. No se gastaron créditos.
- Revisión visual: componente real con repositorio inyectado de prueba, a 390 px en Chrome. Detectó que `minDistance(0)` activaba el Pan inmediatamente en web; se retiró para respetar la pulsación larga. Se comprobó después la apertura real de ficha, cuadrícula y controles inferiores. No es validación física de Expo Go.

Para preparar la prueba física oficial: revisar y autorizar exclusivamente la propuesta SQL, generar la migración versionada por el procedimiento autorizado, comprobar dependencias/políticas y protección proporcional, aplicar, integrar esta rama, verificar el despliegue y actualizar los dos Metros de PC2. No servir esta rama como si fuera MAIN mientras falte esa activación.

Recorrido propuesto tras esos pasos: Empresa → negocio propio → Configuración → Servicios → **Grupos, subgrupos y fichas**. Probar crear/renombrar/plegar grupos, tocar una ficha, añadir sus fotografías, moverla y vincularla también, deshacer y guardar. Cerrar y recuperar desde otro dispositivo autorizado. Probar Cancelar sin escritura y un conflicto de dos sesiones. Una propuesta GO IA exige acción informada expresa, revisión y Guardar; no realiza reservas. No modificar empresas de pilotos para estas pruebas.

PC1, PC3, Tailscale, pilotos, otros motores y fábricas permanecen fuera de la intervención. No se han aplicado migraciones ni generado imágenes.

## Checkpoint histórico d4e01ecd (A/B)

## Punto de partida y estado

Base: MAIN `41dcc17671026d4e34deec0bb7e9a9cf8486b675`. Rama de fabricación: `codex/pc2-universal-catalog-editor-20261203`.

Este checkpoint **no sustituye el organizador publicado ni presenta el editor universal como terminado**. Contiene el contrato compartido de relaciones, operaciones de borrador, restricciones adicionales y el presentador visual anidado. No registra rutas nuevas, no guarda datos reales, no habilita reglas comerciales ni modifica reservas. Los formularios existentes se conservan hasta completar C–G.

| Etapa | Estado verificable |
|---|---|
| A · Arquitectura y relaciones | Contrato TypeScript/Zod, identidades, alcance, movimientos, asociaciones, archivo/recuperación y revisión esperada; pruebas unitarias |
| B · Editor visual | Presentador reutilizable de tres niveles, cuadrícula uniforme, fotografía, nombre y precio; callbacks de edición, creación, plegado y gesto nativo común; todavía sin controlador/persistencia activados |
| C · Edición y fotos | Se reutilizarán repositorio, `CatalogPhotoButton` y escritor de servicios existentes; no completada |
| D · Arrastre avanzado | Se comparte `CatalogDragPiece`; el presentador admite transiciones de vecinos y huecos. Falta integrar controlador de tres niveles, háptica, relieve y asentamiento del gesto |
| E · Condiciones | Contrato y evaluación adicional preparados; conexión transaccional con disponibilidad, precios y reservas pendiente. No se declaran operativas |
| F · GO IA | Motor existente conservado. Propuesta de jerarquía/asociaciones aún no conectada; ninguna inferencia de pago |
| G · Sustitución | No iniciada; requiere recorrido real, persistencia, permisos y aprobación física |

## Auditoría dirigida de lo existente

La consulta de metadatos de Supabase se limitó a nombres/tipos de columnas y firmas de funciones. No se leyeron productos, nombres de empresas, fotografías ni reservas reales.

| Necesidad | Implementación que se conserva | Brecha concreta |
|---|---|---|
| Identidad de producto/servicio | `public.services`; `BookableItem`; catálogo privado del documento propietario | No crear copias de un producto para representarlo en otra oferta |
| Categorías/orden actuales | `catalogMetadata`, `catalogMenu.ts`, RPC `go_import_catalog_menu_services` | Una categoría plana por producto no representa grupo → subgrupo → múltiples ofertas |
| Complementos | `go_catalog_private.associations`; `/catalog/associations`; `go_catalog_quote` | Su semántica es incluido/opcional/recomendado; no debe reutilizarse como jerarquía comercial |
| Configuración real | `public.business_settings.payload` y `/manage/businesses/:id/configuration` | El escritor existente reemplaza el payload y no ofrece CAS por estructura; insertar ahí el grafo lo expondría a sobrescrituras de clientes antiguos |
| Empresas privadas del propietario | `go_owner_business_documents`, revisión y `go_owner_business_save` | `businessDemoStore.cleanConfig` descarta propiedades desconocidas. Tampoco se debe mezclar un documento propietario con una empresa pública |
| Servicios antiguos | `catalogServiceId`/`legacyCatalogId`, campo opcional `SavedService.catalogId` | Si falta `catalogId`, el ID se deriva del nombre. Antes de permitir renombrar desde el editor nuevo debe fijarse exactamente el ID actual en la escritura autorizada, sin regenerarlo ni cambiar reservas |
| Horarios y disponibilidad | Ventanas existentes, zona horaria del negocio, calendario común | Las nuevas condiciones deben remitir a sus IDs y hechos resueltos, sin crear otro calculador horario |
| Profesionales/recursos | `staffSupportsBookingServices`, `ServiceTiming`, `bookingResources`, plano existente | Verificar referencias del mismo establecimiento en servidor; no inferir por nombre |
| Presupuesto/reserva | `go_catalog_quote`, `go_create_catalog_booking`, `go_create_restaurant_catalog_booking` | Hoy no reciben una selección de oferta/grupo ni una revisión del grafo. Guardar un precio por oferta en JSON no basta para cobrarlo o reservarlo de forma segura |
| Existencias/reparto/equipos | Requieren contrato autoritativo específico del módulo | No se ha acreditado un motor transversal de stock/reparto/equipos listo. No se simula ni se confunde stock con `unitQuantity` de puestos reservables |
| Fotografías | `useCatalogPhotoSource`, almacenamiento privado y `CatalogPhotoButton` | La nueva ficha se limita a referencias canónicas; no copia ni publica fotografías |

## Contrato común implementado

`lib/api-zod/src/catalog-structure.ts` se comparte entre cliente y servidor. Sus grupos, subgrupos y asociaciones tienen IDs propios; una asociación apunta a `itemId`, nunca contiene un segundo nombre, foto o registro de producto. Puede tener un precio por oferta, representado en céntimos y en la misma moneda explícita del producto, pendiente de validación por el motor canónico de presupuesto.

Mover conserva el ID de la asociación y cambia su ubicación. Añadir también a otro subgrupo crea únicamente otra asociación y es idempotente. Si el destino ya tiene la misma referencia, el movimiento se rechaza para que no se pierda silenciosamente una asociación con sus condiciones. Archivar un grupo, subgrupo o asociación no archiva ni elimina productos; la recuperación mantiene los IDs. No se implementa una eliminación permanente de productos mediante estas operaciones de grafo.

Las restricciones se evalúan conjuntamente en los tres niveles: el hijo no puede ampliar las opciones denegadas por un padre. Omitir una lista significa heredar; una lista vacía restringe todas las opciones. Fechas, canal, cantidad, ventanas autorizadas, profesionales y recursos se comprueban con hechos provenientes del repositorio/motor real. Si falta un hecho necesario, la evaluación adicional no pasa.

`passesAdditionalRestrictions` **no es autorización, disponibilidad ni confirmación de reserva**. El resultado exige expresamente una comprobación canónica de disponibilidad y precio. No existe una ruta publicada que acepte hechos del cliente como prueba. El backend deberá cargar el grafo y resolver esos hechos con su identidad autenticada; el precio o duración base no se reescriben desde un grupo.

## Presentador visual

`CatalogStructureGrid` recibe la estructura y las instancias canónicas de `BookableItem`, filtradas por establecimiento. Utiliza el mismo `CatalogDragPiece` nativo del organizador anterior. Los IDs visuales de las fichas son los de las asociaciones: dos fichas compartidas resuelven al mismo producto, pero cada una conserva su destino y oferta. La pulsación corta devuelve el ID canónico y el de la asociación al controlador; no escribe datos por su cuenta.

La cuadrícula calcula dos columnas en anchuras habituales de iPhone y más columnas con espacio suficiente. Nombre largo y corto conservan dimensiones iguales; el texto completo está en el nombre accesible y la ficha de edición. Con texto ampliado puede reducir globalmente el número de columnas para evitar recortes. Las categorías/sectores no se deducen del nombre ni se imponen ejemplos de restauración.

El controlador deberá estar identificado por cuenta y establecimiento, conservar el origen nativo durante el gesto y mantener la geometría medida, la vista previa y el auto-scroll ya existentes. No se ha conectado este presentador a producción como una pantalla de demostración.

## Propuesta de persistencia — no aplicada

La opción propuesta añade únicamente almacenamiento de relaciones al esquema privado existente `go_catalog_private`. Conserva productos, servicios, complementos, fotos y reservas en sus fuentes actuales.

| Entidad propuesta | Contenido | Protección |
|---|---|---|
| `structures` | Propietario, ámbito `business` o `owner-document`, clave de ámbito, revisión, grafo actual, revisión publicada opcional | Único por ámbito autorizado; sin permisos de escritura directa de cliente; RLS y verificación real de titularidad en RPC |
| `structure_revisions` | Grafo por revisión, actor y momento del servidor | Recuperación de relaciones y trazabilidad; acceso acotado al mismo ámbito, sin copiar expedientes ni conversaciones |
| `structure_requests` | ID de operación, hash del contenido, revisión/resultado confirmado | Idempotencia durable; repetir contenido distinto con la misma referencia debe fallar |

RPC propuestos: leer estructura/revisión/capacidades, guardar con revisión esperada e ID de operación y recuperar una revisión de forma expresa. Su implementación debe bloquear el ámbito en una transacción, comprobar todos los IDs contra el catálogo actual, conservar la identidad legacy y no sobrescribir revisiones concurrentes. Los cuerpos deben permanecer cerrados a claves desconocidas. No se propone crear empresas ni rellenar catálogos automáticamente.

Para un negocio real se comprobará `businesses.owner_id = auth.uid()`; para un documento propietario se reutilizarán identidad, clave de documento y membresía OWNER activa existentes. ADMIN no obtendrá acceso global a datos ajenos. Las referencias a servicios, profesionales y recursos serán del mismo ámbito. No se confiará en nombres de usuario, claims editables de perfil ni hechos de disponibilidad enviados por el cliente.

La activación de restricciones o precios por oferta queda separada del guardado de un borrador comercial. Requiere integrar la revisión del grafo y la selección de oferta en `go_catalog_quote` y en la transacción real de reserva, revalidando precio, estado, horario y permisos. Los flujos antiguos sin estructura conservarán su contrato. No se activará una estructura parcialmente soportada que pueda saltarse restricciones por una ruta antigua.

Reversibilidad: desactivar el uso de estructuras nuevas y conservar sus revisiones para recuperación, manteniendo el catálogo y las reservas originales. No se propone rollback que borre tablas con datos o reescriba productos anteriores. La política final de conservación de revisiones debe quedar definida antes de activar escrituras oficiales.

Esta es una **propuesta de arquitectura**, no SQL aprobado para producción. No se ha creado ni aplicado una migración oficial. Antes de solicitar autorización de aplicación faltan el SQL versionado concreto, revisión de permisos, prueba aislada de concurrencia/idempotencia y evidencia de recuperación. No debe interpretarse la aprobación del diseño visual como autorización de cambios de base de datos.

## Pruebas y próximos bloqueos reales

Pruebas nuevas: 21 del contrato, 18 de geometría en seis anchuras/tres escalas de texto y 3 del presentador de tres niveles. Se comprueban además las 10 regresiones dirigidas del organizador existente. Son pruebas automatizadas aisladas, no persistencia central real ni gestos físicos de iPhone.

Antes de sustituir formularios o dar acceso funcional al editor universal quedan: controlador de tres niveles, edición completa con los escritores existentes, soporte transaccional y revisión de la propuesta de migración, puente de condiciones al servidor, propuesta GO IA versionada, integración y prueba física. El stock, reparto y equipos no se mostrarán como operativos sin una fuente autoritativa acreditada.

No se aplicaron migraciones, no se modificaron empresas reales, no se consumió API de pago y no se intervino en PC1, PC3 ni las fábricas. El editor operativo anterior y los Metros estables siguen siendo la referencia hasta una publicación funcional validada.

Fuentes oficiales consultadas el 03/12/2026: [RLS de Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security), [changelog](https://supabase.com/changelog.md). Se revisaron junto con los contratos del repositorio y metadatos de esquema; no se modificó configuración de Supabase.
