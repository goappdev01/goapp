# Prueba integral central GO · PC2 · 03/12/2026

## Alcance autorizado y estado real

Dos identidades de prueba, un solo titular para varias empresas y un cliente independiente. Se usa el Auth, API y PostgreSQL oficiales existentes. No se habilitan cobros, inferencias de pago ni reservas automáticas de IA. Los datos de acceso y correos autorizados permanecen únicamente en `.local/e2e-qa/`, fuera de Git.

Estado de esta ejecución (no equivale a aceptación integral):

| Parte | Evidencia real | Pendiente |
|---|---|---|
| Empresario | El correo autorizado ya pertenece a una cuenta confirmada, perfil usuario y sin ADMIN. Se conserva esa identidad y su contraseña. | Inicio de sesión personal para disponer de un JWT auténtico; no se suplanta identidad mediante SQL. |
| Cliente | Alta por `POST /api/supabase/auth/register` en Railway/Supabase, nombre CLIENTE DE PRUEBA, perfil usuario; contraseña aleatoria guardada con DPAPI CurrentUser. | Confirmación del enlace de correo por el propietario; respuesta de alta sin sesión. |
| Persistencia actual | Antes de la migración: 11 documentos privados del propietario; 0 filas en empresas publicadas, servicios y reservas. | Estos documentos no acreditan todavía el circuito entre dos cuentas convencionales. No se convierten ni duplican automáticamente. |
| Editor central | Migración `20261203073432_go_catalog_structure_editor_v1` aplicada con éxito por el conector oficial, versión asignada por Supabase y conservada en Git. | Escritura/lectura bajo JWT real de las cuentas de prueba y QA física. |
| Aislamiento SQL | RLS activo en las tres tablas nuevas, acceso directo autenticado revocado, anon sin RPC, ayudante privado inaccesible, trigger acotado instalado. Recuentos existentes conservados. | Denegación end-to-end con ambos JWT reales y datos de prueba. |
| Reservas de Uñas | El motor transversal existe, pero la política oficial por defecto mantiene Uñas en estado interno. | Una cuenta cliente convencional no hereda ADMIN. Hace falta habilitación de prueba acotada a las identidades/empresas autorizadas; no se abre el módulo globalmente para fingir una prueba. |
| Empresas múltiples | Modelo real `businesses.owner_id` reutilizable para un titular. | El alta actual reutiliza la última empresa si no recibe ID y exige verificación. No se afirma que el recorrido multiactividad convencional esté probado. |

## Compatibilidad y recuperación

La precomprobación central detectó que `go_booking_discounts_private` no está instalado. Se corrigió el editor para usar la cotización canónica existente y aplicar promociones únicamente si ya existen. No se creó ese módulo ni se alteró su guard. Un trigger independiente del editor comprueba únicamente recibos con ofertas del editor; las demás reservas conservan su guard original.

La migración exige que el hash de la función central de reserva coincida con el snapshot revisado (`99eb7890b2d37138d2ac79dd0fd99cea`); aborta si otro agente la cambia. Conserva el cuerpo instalado y sustituye solo su punto de cotización. Tiene transacción y límite de espera de bloqueo de cinco segundos. No reescribe filas existentes.

Recuperación privada verificada:

- Copia previa `.local/catalog-categories/recovery-20261203/`: descifrado correcto y SHA de payload `5c2b6ffde635bd8db8d8bbf52adbe78ca1894476aa9cce229d8455fbc51c0edb` coincidente. Es la copia anterior de diez documentos, no una copia actual de los once.
- Snapshot específico de las ocho funciones y triggers afectados en `.local/catalog-editor/recovery-20261203/`, cifrado con DPAPI y descifrado comprobado. SHA del payload `ad113d0819f9181495e12479587b8f5242572b5e528e796bc6e51d6ba0590e22`. No contiene datos de empresas.
- Reversión total de DDL comprobada en PostgreSQL aislado: vuelve la función original y desaparece la estructura no confirmada. Esto no es una restauración de producción.
- Después de crear nuevas estructuras/reservas, una contención debe apagar las entradas nuevas y conservar tablas, revisiones y recibos. No restaurar copias antiguas encima de datos más recientes ni borrar las tablas.

## Activación y comprobaciones

`GO_CATALOG_STRUCTURE_EDITOR_ENABLED=true` se configura exclusivamente en goapp-api production tras la migración. El móvil publica el acceso por defecto tras esa autorización; `EXPO_PUBLIC_GO_CATALOG_STRUCTURE_EDITOR_ENABLED=false` sigue siendo un apagado de interfaz. Los permisos efectivos de titularidad no cambian.

La prueba adicional `catalog-editor-central-compat.test.mjs` ejecuta la migración contra el motor sin promociones, prueba rollback, cotización, reserva, recibo, idempotencia, denegación ajena y rechazo de reprogramación incompatible en PostgreSQL aislado. Las suites con promociones existentes siguen pasando. Son prerrequisitos técnicos; **no son reservas reales de aceptación**.

La aceptación real requiere registrar los IDs creados mediante la API, leerlos tras nuevo login, probar disponibilidad, doble envío, modificación/cancelación y denegación con la otra cuenta. Se conservará únicamente evidencia mínima, sin contraseñas ni tokens. No se declara cerrado ningún paso que carezca de esa evidencia.

## Continuación con la cuenta empresarial

La cuenta empresarial inició sesión personalmente en 8088. La comprobación central confirma tres empresas de prueba bajo la misma identidad, verificadas para esta prueba administrativa y con reservas desactivadas. No se ha modificado su contraseña ni concedido ADMIN. El cliente independiente también ha confirmado su correo; su login real funciona y las tres rutas privadas de edición de las empresas ajenas devuelven 404.

La prueba física detectó que solo aparecía Uñas: el acceso empresarial descartaba el resto del resultado de `/manage/businesses` al elegir la primera empresa verificada. El selector multinegocio de ADMIN es otro contexto, con documentos privados propios; no se han convertido ni copiado esos documentos a las empresas de prueba.

Se conserva ahora la lista autorizada completa y se conecta al desplegable ya existente del panel empresarial. Cada cambio espera el guardado del establecimiento anterior, revalida el listado real del servidor y recupera la configuración central por el ID seleccionado. La preferencia local por cuenta recuerda únicamente ese ID: nunca acredita propiedad ni verificación. Sesiones nuevas, respuestas tardías, negocios ajenos o permisos revocados no pueden reutilizar la selección anterior como autorización. No hay migración ni escritura de configuración al seleccionar.

Pruebas dirigidas de acceso y velocidad del asistente: selección entre tres negocios, persistencia de preferencia, rechazo de terceros/no verificados/pruebas caducadas, cambio de sesión, concurrencia con refresco, doble pulsación y guardado previo. La comprobación física de los tres negocios y el circuito completo de configuración/publicación/reserva siguen pendientes; un borrador con nombre y sin servicios/horarios no constituye una prueba de reserva.
