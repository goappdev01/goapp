# Fotografías de catálogo: activación pendiente

La biblioteca local preparada tiene 86 referencias JPEG (64 de Restaurantes y 22 de Peluquerías). Dos pares antiguos de peluquería comparten bytes: hay 84 fotografías distintas. Las seis incorporadas ahora son distintas entre sí y de las anteriores. El propietario comprobó en iPhone el 25/11/2026 la selección y visualización de la biblioteca publicada; esa prueba se conserva.

## Código preparado en `codex/catalog-photos-real`

- El selector existente admite Galería y Cámara para empresas reales; conserva ejemplos, sustitución visual y «Eliminar» de la ficha. DEMO permanece local.
- La API preparada autentica el JWT, comprueba propietario y empresa verificada antes de subir un JPEG de hasta 270 KB, elimina segmentos de metadatos JPEG y devuelve una referencia opaca `catalog-photo:<business_id>/<photo_id>.jpg`.
- El bucket propuesto `go-catalog-photos` es **privado**. Su SQL de borrador concede INSERT solo al propietario verificado y SELECT al propietario o a usuarios autenticados cuando un servicio activo de una empresa publicada referencia exactamente la foto. No comparte permisos con `go-business-documents` ni `go-support-private`.
- El cliente solicita una URL firmada de cinco minutos y la guarda en memoria, separada por identidad, durante cuatro minutos. Los servicios y la configuración admiten solo referencias de la biblioteca, de la propia empresa o `none`; URL externas y datos `data:` no pasan a catálogo real.
- La sincronización empresarial conserva la referencia en configuración y servicio. La vista de reserva usa la misma referencia y no modifica precios ni reservas.

## Bloqueo productivo concreto

El proyecto Supabase `goapp` tenía 13 migraciones el 25/11/2026, ningún bucket y ningún servicio. La única copia local accesible encontrada fue `E:\GO-Backups-Privado\Supabase-goapp-2026-11-14\goapp-postgres-20261115-015811.dump` (734673 bytes, SHA-256 `DE898C279E4E63C8C2547C3155D82DA619A4F12C5BBFC9F2DDDDBF664A3AF5CE`). Es anterior a la migración 13 y **no acredita** respaldo actual restaurable. El conector Supabase no ofrece descarga de backup; el navegador local de esta sesión tampoco está disponible. No se aplicó SQL ni se desplegó Railway.

Antes de escribir en producción hay que obtener una exportación actual del proyecto correcto, registrar su SHA-256, restaurarla en PostgreSQL 17 aislado y comprobar las 13 migraciones, tablas, roles y RLS. La copia de base no incluye bytes de Storage: inventariar y respaldar los buckets actuales por separado antes de cambios que los afecten. Con respaldo acreditado, ensayar `artifacts/api-server/supabase/drafts/catalog_photos_private_v1.sql` en una copia, revisar `pg_policies` y probar dos empresas y dos usuarios antes de aplicarlo al proyecto alojado.

## Pendientes antes de declarar cierre real

1. Completar una política y una ruta de retirada física segura: el botón «Eliminar» quita la referencia de la ficha, pero el objeto antiguo se conserva para evitar pérdida durante sustituciones y fallos. Reconciliar también referencias en `business_settings` y `services` antes de permitir DELETE.
2. Garantizar reducción a tamaño en iPhone para fotos grandes. Hoy el selector comprime y exige 270 KB; algunas fotos pueden rechazarse. El servidor comprueba cabecera, dimensiones y fin de JPEG, pero no decodifica todos los píxeles.
3. Validar la subida, cambio, retirada, reinicio, segunda sesión, cliente publicado y denegación cruzada contra el bucket alojado con cuentas sintéticas. No usar datos ni imágenes privadas de terceros.
4. Verificar el mecanismo de despliegue de Railway antes de integrar código servidor en MAIN. La reversión del código consiste en volver al commit anterior; el bucket y los objetos **no** se purgan automáticamente. Si una activación falla, conservar bytes y referencias hasta reparar o restaurar de forma revisada.
5. La biblioteca tiene 64 fotos de Restaurantes y 22 referencias de Peluquerías (20 imágenes distintas). Faltan hasta 86 fotos de comida para el objetivo de 150; añadir solamente fuentes individuales con licencia y autor comprobados, sin duplicar archivos ni fingir cobertura.

No declarar operativa la persistencia real ni hacer push a MAIN mientras falten el respaldo y las comprobaciones de seguridad anteriores. Esta rama es un checkpoint técnico recuperable, no una activación de producción.
