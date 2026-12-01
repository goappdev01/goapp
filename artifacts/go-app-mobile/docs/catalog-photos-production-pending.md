# Catálogo transversal y fotografías: estado publicado

El asistente empresarial reutiliza el importador único `GoOcrImportSheet`, el OCR convencional Tesseract/Poppler del servidor y el revisor editable. Cámara, Galería, PDF y web leen la fuente seleccionada. No hay resultados de muestra en el flujo real. La introducción manual permanece disponible.

Las empresas verificadas usan las rutas de gestión y el catálogo existente de Supabase. Los documentos privados de OWNER usan el mismo extractor y conservan la autoridad central `go_owner_business_documents`, con guardado CAS. No se crea una empresa pública ni se activa comercialmente una prueba por importar su catálogo.

GO IA interpreta solo después de una solicitud explícita con consentimiento. Reutiliza el proveedor, proyecto, modelo y presupuesto acumulado central de 4 USD; no habilita otras cuentas ni reservas. Los documentos se leen por OCR en GO y se transmiten únicamente las filas reconocidas y el texto elegido. Fuentes ilegibles producen un error real. No se han efectuado inferencias de pago para validar esta entrega. Complementos y relaciones se revisan con el editor existente; no se adivinan asociaciones.

Las fotografías propias se comprimen en el dispositivo y se guardan en el bucket privado existente `go-catalog-photos`. `photoUri` sigue siendo portada compatible; `photoUris` conserva el orden. La misma ficha permite añadir, sustituir, ordenar y retirar fotografías de productos o servicios. Retirar una referencia no destruye objetos que otras fichas puedan seguir usando.

Las referencias de OWNER tienen espacio de nombres por cuenta y documento; requieren membresía OWNER vigente y no se publican a otros perfiles. El cliente de catálogo publicado solo recibe URLs temporales de servicios activos y visibles de empresas verificadas y publicadas. Una referencia de ejemplo `demo-catalog:<id>` sigue resolviendo únicamente recursos incluidos en GO.

Migración oficial: `20261201200435_go_catalog_owner_photos_reviewed_updates.sql`. Sin tablas ni buckets nuevos. Conserva IDs y reservas al actualizar entradas revisadas y protege el acceso a las galerías.

Pruebas, alcance y límites: `development/business-catalog-import-20261201.json`. La prueba de cámara, selector, lectura real, subida/recuperación desde iPhone/tablet y conversación pagada sigue pendiente del propietario. Las pruebas SQL con rol autenticado no se presentan como una sesión móvil.

Recorrido: GO Empresa → Mis negocios → seleccionar empresa → Configuración → Servicios. Elegir Cámara, Galería o PDF; revisar nombres, precio y duración; confirmar importación. Para duplicados, elegir expresamente actualizar. El recuadro de cámara de cada ficha gestiona sus fotos; la primera es portada. Salir y abrir desde otro dispositivo con la misma cuenta para comprobar la recuperación. El catálogo del cliente conserva Con fotos/Sin fotos y la selección existente. No se crea una reserva por importar o ampliar una fotografía.
