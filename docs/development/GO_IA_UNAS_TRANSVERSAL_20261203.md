# GO IA transversal y piloto Uñas — 03/12/2026

## Diagnóstico comprobado antes de editar

Base MAIN: `d1be9c76ea56d7a0d7e3d3a228a6cfb088eddcea`. Incluye el checkpoint `1fe94973929c0f03a770cf15a53fbd198bcf1175`.

La respuesta real de `/api/supabase/module-publication` tenía Peluquería y Restaurante en piloto, pero no Uñas. Railway no tenía una variable `GO_MODULE_PUBLICATION` que sustituyera ese valor. El filtro cliente y el servidor aplicaban correctamente una política predeterminada incompleta. No era un problema de los puertos.

El asistente ocultaba las entradas clásicas únicamente para productos de Restauración. Los servicios seguían exponiendo cámara, galería, PDF y web por separado.

## Cambio

- Una entrada GO IA en el paso de catálogo de todas las actividades, para negocios nuevos y existentes. Dentro: cámara, galería, PDF, enlace HTTPS público e instrucciones. Se conserva la introducción manual existente.
- Los archivos aceptados se interpretan automáticamente; enlace e instrucciones se envían tras la pulsación expresa. Información de privacidad accesible antes de elegir. La interfaz operativa muestra GO IA; el proveedor solo figura en la información de privacidad.
- Un solo gateway, modelo, reserva atómica de presupuesto, clave de petición y revisión editable. No hay reintentos de pago automáticos, OCR clásico en este recorrido, guardado previo a la confirmación ni duraciones ficticias.
- La lectura web reutiliza el lector HTTPS público con resolución DNS controlada, límites y redirecciones comprobadas. Se conserva el orden de encabezados y filas. No interpreta páginas privadas, páginas que requieren ejecución de JavaScript ni enlaces de autenticación; puede utilizarse imagen/PDF en esos casos.
- Los encabezados jerárquicos explícitos se conservan en el campo de categoría existente como `Grupo › Subgrupo`, con el límite existente de 80 caracteres. El editor común proyecta esos encabezados como grupos y subgrupos. Las nuevas identidades se incorporan al borrador de una estructura ya guardada sin mover fichas revisadas, reactivar asociaciones archivadas ni sustituir nombres personalizados. Guardar usa la transacción y revisión existentes; abrir/cancelar no escribe.
- Uñas se habilita como piloto junto a Peluquería, con alias exactos. Una configuración central explícita puede seguir cerrándolo. Esto no publica empresas privadas ni altera roles, RLS o disponibilidad.
- Se conserva la implementación ya existente de fotos múltiples, diseño opcional, profesional, disponibilidad, confirmación, persistencia y calendario común. Cliente y profesional usan el mismo lector de diseño persistido.

## Verificación técnica

- Interfaz real del asistente con adaptadores aislados: Restaurantes, Peluquerías, Uñas y Clínica muestran una entrada GO IA, sin accesos clásicos; captura aceptada, cancelación, revisión y persistencia sin duplicados.
- Ciclo React del revisor: productos/servicios, imagen/PDF, enlace/instrucciones, consentimiento antes del envío, una interpretación, campos ausentes pendientes y confirmación final. Se reutilizan las regresiones de Strict Mode, cierre, cambio de cuenta/empresa y reintento con la misma referencia.
- Editor: encabezados explícitos, incorporación a estructura previa, conservación de identidades y asociaciones archivadas, ausencia de escrituras durante lectura, revisión y concurrencia.
- API: lector de página y gateway con transporte ficticio, presupuesto central, bloqueo de repetición, publicación y cierre explícito de Uñas, disponibilidad y acceso interno sin elevar permisos. Diseños ajenos, retirados y sesiones sin acceso rechazados.
- PostgreSQL efímero: persistencia transaccional, recuperación, revisión concurrente, aislamiento, importación atómica de productos/servicios y conservación de datos anteriores. La prueba opcional con PostgreSQL/JWT/PostgREST externos queda omitida por no disponer de ese entorno aislado; no se sustituye por una prueba en empresas reales.
- TypeScript móvil y API, `git diff --check` y verificaciones de privacidad/confirmación humana.

No se ejecutaron inferencias de pago ni reservas reales. No se aplicaron migraciones, cambios de datos centrales, credenciales, presupuesto o herramientas de reserva por IA. La fábrica permanece parada. PC1/PC3, GO Espacios y pilotos no se intervienen.

## Comprobación física pendiente

1. Recargar GO en PC2 8088 o 8089. En Ajustes comprobar el SHA cargado como ADMIN.
2. Empresa → crear por actividad → Belleza → Uñas, o seleccionar un negocio Uñas existente → Configuración → Servicios.
3. Abrir **Importar con GO IA**. Comprobar los cinco tipos de fuente y la información de privacidad. Cámara/Galería/PDF interpretan después de aceptar el archivo; enlace/instrucciones requieren pulsar **Interpretar con GO IA**. Una prueba de interpretación real consume el presupuesto existente y la realiza el propietario.
4. Revisar y corregir nombres, precios, categorías y duraciones de servicios. Confirmar, salir y volver. Abrir el editor de grupos, comprobar las nuevas fichas y guardar la estructura revisada.
5. Revisar profesional y horarios con datos autorizados. La publicación del negocio sigue siendo una acción expresa del propietario y conserva todos sus requisitos existentes.
6. Desde la cuenta cliente: Reservas → Belleza → Uñas → negocio publicado/autorizado → servicio → ampliar foto y elegir diseño, o continuar sin diseño → profesional → fecha/hora disponible → revisar y confirmar.
7. Comprobar la misma reserva y diseño en la agenda del cliente y del profesional. Repetir sin diseño y comprobar que no se duplica la reserva.

La creación y reserva física en iPhone permanecen pendientes del propietario. No se inicia otra tarjeta de Restaurantes.

## Reversión

La referencia estable anterior es el MAIN indicado arriba. Los cambios se integran mediante un commit y PR identificables: una reversión del commit de esta misión conserva datos y migraciones existentes. Deshabilitar explícitamente `reservas.unas` en la política central cierra nuevas operaciones del piloto, sin borrar historial ni cambiar permisos. No es necesario revertir SQL.
