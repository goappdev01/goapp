# PC2 — Persistencia central de empresas · 01/12/2026

## Causa y alcance

`OwnerBusinessDemoProvider` suministraba AsyncStorage directamente al catálogo del propietario. Cada dispositivo tenía su propio directorio y documentos. Un dispositivo nuevo abría el documento de compatibilidad vacío (`legacy`), que se presentaba como negocio sin nombre y 0/8. Metro sirve JavaScript; no comparte AsyncStorage entre iPhone y tablet.

El flujo ordinario de empresas registradas ya utiliza `business_settings` mediante el gateway autenticado. Se conserva. El defecto corregido corresponde al catálogo de empresas de prueba del propietario, compartido por sus contextos visuales; no se convierten sus identificadores en negocios publicados ni se habilitan reservas reales.

La consulta de `businesses` y `business_settings` no encontró el restaurante por su nombre. Esto no demuestra pérdida del documento local ni permite afirmar recuperación del iPhone. No se ha accedido al iPhone, ocupado con GO Espacios, ni a PC1.

## Implementación

- `centralBusinessStorage.ts` adapta el mismo contrato getItem/setItem a autoridad remota. Los originales `go_owner_business_demo_v1:<cuenta>[:<empresa>]`, su directorio `:catalog` y sus copias `:backup` no se sobrescriben. Las nuevas confirmaciones y copias de trabajo tienen claves distintas.
- Importación automática de documentos locales disponibles: valida mediante el store existente, conserva IDs, publica documentos antes que referencias del directorio y combina únicamente altas por ID. No publica un negocio vacío sustitutivo desde un dispositivo nuevo. Una versión local distinta de una central se conserva y se comunica como conflicto, sin elegir silenciosamente una como más reciente.
- Gateway existente `supabaseApiRequest`, JWT de la sesión, verificación de cuenta esperada y `requireAdmin`. Rutas GET/PUT `/api/supabase/admin/business-documents/:document`. Autorización efectiva OWNER en cada solicitud y RLS también en Supabase. Sin claves de servicio en móvil.
- Migración aditiva aplicada `20261201121733_go_owner_business_documents`: documentos por propietario/empresa, revisión CAS, versión anterior, validación de identidad y aislamiento. No modifica tablas de empresas, reservas ni pilotos. Funciones SECURITY INVOKER; sin permisos anónimos.
- El guardado solo finaliza con acuse remoto. Errores de red no se convierten en éxito local o en una empresa vacía. La revisión evita sobrescrituras antiguas y acepta reintentos idénticos. No se repiten automáticamente mutaciones conflictivas.
- Actualización del catálogo al volver a primer plano. Se mantienen `serverBookings:false`, los ocho pasos, configuración, reservas aisladas existentes y plano completo con posiciones, dimensiones, IDs y modo automático/manual.
- No se ha modificado el algoritmo de distribución ni el diseño o posición de Atrás/Cerrar.

## Evidencias técnicas

- Ocho pruebas nuevas de dos clientes y módulos fríos independientes: catálogo real existente compuesto con el adaptador, ocho pasos, plano exacto, modo manual/automático, creación/selección/renombrado, ausencia de IDs duplicados, originales intactos, fallos de red, conflicto CAS, recuperación tras fallo de directorio, cambio de identidad y carga del documento legacy durante su propia migración sin bloquear su cola de I/O. Se verifica también recuperación desde copias locales existentes cuando falta el documento principal, sin modificar las copias y avisando de su antigüedad. El servidor de transporte de estas pruebas es aislado; no se presenta como Supabase real.
- Dos pruebas de servidor: migración ejecutada en PostgreSQL embebido PGlite con RLS/CAS y límites por propietario; HTTP real contra router con upstream aislado para sesión caducada, revocación, técnico, no autenticado, JWT y conflicto.
- Supabase oficial: documento temporal identificado exclusivamente para esta prueba, sin crear cuentas ni negocios. Solicitud SQL independiente A guarda revisión 1; solicitud B recupera ocho pasos y modo automático y guarda revisión 2. Una tercera lectura confirma ancho 620, x=240 y modo manual; escritura con revisión 1 rechazada. Identidad ajena ve cero documentos. Limpieza específica verificada: cero registros temporales restantes. Son comprobaciones del RPC/RLS mediante conexiones SQL con rol autenticado y claims controlados, no un inicio de sesión móvil ni una reserva real.
- Catorce pruebas dirigidas del provider, cambio de sesión, autorización y retorno GPS superadas.
- Regresión ampliada del store/asistente: 93/95 superadas. Dos fallos reproducidos sin cambios sobre MAIN base `05552d562dbc1bb456cc5e9ce504222e7cb31742`: expectativa antigua de escritura al avanzar en un plano limpio; fixture que intenta volver sin esperar la navegación asíncrona de Nombre. Un test de regexp del Landing en la suite completa del provider también falla en código no modificado; no se alteran Landing ni expectativas ajenas para ocultarlos.
- TypeScript móvil y servidor, `git diff --check` y compilación iOS explícita del provider. Verificación final del código servido y despliegue registrada en la entrega del chat.
- Revisión de seguridad Supabase: no incidencias críticas; avisos existentes de otras funciones SECURITY DEFINER y configuración de contraseña, fuera de esta intervención. Las funciones añadidas son INVOKER y no aparecen en esos avisos.

## Recuperación y comprobación pendientes

El documento original de GO Restaurante Pruebas sigue pendiente de localizar en el almacenamiento del iPhone. No se ha pedido su manipulación ni se ha forzado recarga. Cuando el propietario vuelva a utilizar ese dispositivo con el código nuevo y la misma cuenta autorizada, el adaptador puede importar sus documentos originales sin borrarlos. Si ya hay versiones centrales distintas, mostrará el conflicto y preservará los originales para revisión.

Después de esa importación, abrir GO Empresa → Mis negocios en la tablet con la misma cuenta, tras volver a primer plano, debe recuperar el catálogo central. La comprobación física de ambos dispositivos y de su identidad real queda pendiente. No se afirma que el restaurante concreto ya esté recuperado.

No se ha iniciado la tarjeta 02, activado la fábrica, consumido IA de pago ni intervenido en 8089, Tailscale, PC1 o GO Espacios.
