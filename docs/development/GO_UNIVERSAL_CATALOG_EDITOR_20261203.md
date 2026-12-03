# Editor universal GO · checkpoint A/B · 03/12/2026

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
