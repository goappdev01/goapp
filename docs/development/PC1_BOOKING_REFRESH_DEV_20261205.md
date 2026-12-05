# PC1 — Reservas: actualización e historial durable — 05/12/2026

## Alcance y entorno comprobado

Corrección desde `origin/desarrollo` (`f5f1df48abcc14bc4e3a83ab0489d1ec760074ee`), rama `codex/pc1-booking-refresh-dev-20261205`. Sin migraciones, cambios de permisos, datos compartidos, producción, pagos ni comunicaciones. No se modifica la política canónica de Uñas ni se activa una autoridad de reservas alternativa.

8089 utiliza el checkout independiente `pc1-space-solutions`; el checkout de esta PR no sustituye sus avances de Landing, Calendario ni GO Espacios. Su configuración pública se comparó con el dominio del servicio Railway **desarrollo** usando las herramientas conectadas. Coincide. Las variables y credenciales se conservan fuera del código. 8088 y 8090 no se modifican.

## Evidencia del fallo real

Consulta de registros de Railway DEV del 05/12/2026 (08:12–11:12 UTC):

- Las peticiones de autenticación ADMIN y de documentos privados de empresas responden 200 (algunas lecturas, 304).
- `GET /api/supabase/booking-calendar-business` devuelve repetidamente **501**, aproximadamente cada 30 segundos, para dos fuentes del catálogo. No es un fallo general de Internet ni de inicio de sesión.
- La API intenta el contrato opcional `go_booking_calendar_business`. La inspección **de solo lectura** de `pg_proc` en Supabase **goapp** confirma que no está instalado. El contrato existente `go_owner_business_save` sí está presente.
- El fallback del API busca únicamente empresas canónicas verificadas y sus enlaces de configuración. No reconoce los documentos privados existentes sin enlace canónico y devuelve 501.
- El catálogo móvil agrega sus repositorios con `Promise.all`: la actualización de uno de esos negocios rechaza la consulta completa. El hook conserva la proyección guardada y muestra el aviso amarillo. El aviso señala un fallo real de esa actualización; no demuestra que la reserva previamente guardada se haya perdido.

No se obtuvieron contraseñas, tokens ni claves privadas para esta investigación. Las respuestas y consultas usadas para el informe son agregadas; no se publican nombres, contactos ni identificadores privados.

## Persistencia efectiva observada

Inspección de solo lectura de Supabase DEV, durante el diagnóstico:

| Almacenamiento | Resultado observado |
| --- | --- |
| `public.bookings` | 0 filas |
| Documentos privados de negocio, excluido el catálogo | 10 documentos, 90 reservas en sus payloads |
| Registros del lunes 07/12/2026 | 3 identificadores distintos dentro de su propietario/documento |
| Estado de esos tres registros | **CANCELLED**; ninguno se reactiva |
| Enlaces canónicos de esos tres registros | Sin `serverBookingId` |
| Última actualización de documentos observada | 05/12/2026 10:50:28 UTC |

Por tanto, el histórico observado está guardado **remotamente en Supabase**, no exclusivamente en memoria o AsyncStorage. Es persistencia del documento privado, distinta de una reserva canónica en `public.bookings`. No se puede presentar ninguno de los tres registros cancelados como reserva activa. Sin identificar y autorizar una reserva sintética adicional en el servidor compartido, esta inspección no prueba la confirmación remota de una reserva activa nueva concreta del iPhone.

## Regresión y comparación histórica

- `c4b0e3ed` añadió el fallback de consulta canónica sin contemplar documentos privados no vinculados.
- Antes de `8ba34452`, el catálogo de pruebas del propietario leía sus reservas desde esos documentos. `8ba34452` conserva esa ruta para otras actividades y habilita la lectura canónica para Uñas.
- La combinación expone el hueco de compatibilidad al actualizar todo el catálogo, incluso mientras se consulta una reserva de otra actividad. No se atribuye el fallo a la geometría del Landing, a las transiciones ni al visor 3D: estos no producen la petición 501.
- Se conserva la activación del piloto. No se rebaja la autoridad de confirmación ni se inventan enlaces entre empresas.

## Corrección propuesta

En el fallback existente, y únicamente tras autenticar al usuario, se comprueba si el identificador de fuente corresponde exactamente a su documento privado `legacy` o a su documento UUID. Se consulta **solo `document_key`**, con filtro de propietario y el JWT de la sesión, respetando RLS.

Si el documento existe, el API devuelve el contrato ya reconocido `404 / BOOKING_CALENDAR_BUSINESS_NOT_LINKED`. El repositorio móvil ya sabe recuperar ese histórico desde `store.load()`, que consulta el almacenamiento central. No necesita otra caché ni otro motor. Este resultado no concede autoridad de escritura: disponibilidad, confirmación y cambios canónicos siguen necesitando sus enlaces y respuestas reales del servidor.

Los documentos ajenos o inexistentes, permisos denegados, fallos de almacenamiento y respuestas inválidas continúan dando error. No se elimina el aviso ni se convierte un 501 arbitrario en éxito. Las cancelaciones se conservan. Una lista canónica vacía no constituye una eliminación autoritativa del histórico; una mutación expresamente confirmada del documento sí se refleja al volver a leerlo.

## Pruebas y límites

- 8 pruebas del handler real del API: documento propio, legacy, propietario ajeno, documento ausente, errores 403/503, acuse inválido, autenticación, contrato canónico y RPC activo.
- 9 pruebas de compatibilidad móvil: servicios/profesionales y enlaces, bloqueo de confirmación sin servidor compatible, lectura histórica, cancelaciones, errores visibles y respuesta vacía no autoritativa.
- 21 pruebas del almacenamiento central. La nueva prueba confirma **tres reservas consecutivas** mediante el repositorio existente y su almacenamiento central, cierra/reabre una base SQL temporal independiente, abre clientes fríos sin caché, comprueba los mismos identificadores en reservas y proyecciones de Calendario/Landing, repite lecturas sin duplicados y conserva cancelación y eliminación expresas.
- La prueba SQL utiliza datos sintéticos y una base local desechable. No se hicieron escrituras en Supabase compartido. No equivale a una comprobación física en iPhone ni a una reserva real contra Railway.
- TypeScript del API: correcto. Comprobaciones adicionales y SHA servido se registran en la PR.

## Activación y comprobación pendiente

La corrección cambia el API. Actualizar Metro no puede modificar una respuesta emitida por Railway. Esta tarjeta no autoriza despliegues bajo la normativa vigente: se prepara PR hacia desarrollo, **sin integrarla ni desplegarla automáticamente**.

Se necesita autorización separada para que el procedimiento coordinado publique **solo la corrección revisada de API DEV**, sin migraciones y sin tocar producción. Hasta entonces, el aviso puede seguir apareciendo; no se declara resuelto en el iPhone ni se pide repetir una comprobación que todavía recibiría el mismo servidor.

Tras activar el API DEV: comprobar la nueva respuesta autenticada y su ausencia de 501 para documentos propios, mantener errores de permisos y conexión, realizar una reserva sintética autorizada en una empresa de pruebas y verificar el acuse remoto, Calendario y PRÓXIMA VISITA. Cerrar y reabrir GO y comprobar el mismo identificador, sin duplicados. Después, recorrido físico en PC1 8089: Reservas → servicio → fecha/hora → confirmar → Calendario → Landing / PRÓXIMA VISITA.

## Filtro Nelson

La corrección de compatibilidad **no modifica estructura de BD**. El contrato canónico opcional sigue siendo una dependencia separada: si se decide activarlo, sus cambios estructurales requieren revisión de las migraciones versionadas existentes y autorización de Nelson. Esta PR no los aplica ni los sustituye por SQL manual.
