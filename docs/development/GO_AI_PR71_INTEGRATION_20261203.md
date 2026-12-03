# Cierre técnico de PR #71 con la consolidación PC1

Orden del propietario del 03/12/2026: actualizar la rama existente, validar, integrar en MAIN y realizar el despliegue ordinario, sin migraciones ni inferencias de pago.

## Recuperación y compatibilidad

- PR original: https://github.com/goappdev01/goapp/pull/71, commit `8c69ef0afa563ca97ffaabc2c4dfcbbde5f46a32`.
- MAIN anterior a esta integración: `2603d911295ae226dbc55dbbe133d11099cba61a`, descendiente de `038363b534cd90656e0095c0623ca21bfa572f9d`.
- La rama incorpora MAIN mediante merge; no hay rebase ni sustitución de archivos completos. Ambas historias quedan recuperables.
- El único conflicto de texto está en `central-device-actions-ui.test.mjs`: se conservan tanto la prueba de reserva de PC2 como la navegación contextual de Espacios de PC1.
- Los archivos de GO Espacios, rutas de reconstrucción, scripts, modelos, configuración y SQL heredados coinciden con MAIN de PC1. El tag de la demo de Miguel `go-espacios-demo-miguel-20261203` no se mueve.
- Se conserva la navegación de Espacios en el asistente compartido y se aísla ese contexto de las propuestas de reserva. Un «sí» en Espacios no confirma una reserva pendiente de otra pantalla ni transmite su selección. El servidor rechaza llamadas a herramientas no anunciadas en ese contexto, incluso si las solicita el proveedor.
- La negociación del protocolo existente evita enviar campos nuevos a un backend antiguo durante el despliegue. No se modifican motores, roles, presupuesto, proveedores ni diseños.

## Comprobaciones tras incorporar MAIN

- 31 pruebas API de reservas/IA: contexto, fecha/hora concreta, alternativas, catálogo y opciones, identidad, permisos, revocación, confirmación, concurrencia/idempotencia, resultado incierto, presupuesto acumulado y separación de Espacios. Incluyen Express HTTP local y ledger PostgreSQL aislado.
- 48 pruebas móviles: conversación, confirmación textual/transcripción, historial/privacidad, reproducción, reintentos, cancelación, cambio de contexto y acceso/regreso de Espacios.
- Dos pruebas aisladas de rutas de reconstrucción de Espacios con transportes y vídeos sintéticos; no usan KIRI ni ficheros de la demo. Se ejecutan desde `artifacts/api-server`, que es el directorio requerido por su bundler.
- 17 pruebas de salvaguardas y 12 del sincronizador común.
- Total: 110 pruebas dirigidas correctas; no equivale a declarar verde toda la suite histórica de GO. TypeScript móvil/API y bibliotecas comunes comprobados.
- Se comprueba también la compilación local del backend y el diff. No se ejecutan migraciones ni reconstrucciones reales.

## Único candidato de prueba, sin activación

Se identifica el registro ya existente **GO PRUEBA — PELUQUERÍA**, ID `8b481921-225a-4b4b-afbc-40da857dbf61`. Pertenece a la cuenta empresarial de prueba autorizada, conserva cinco servicios reservables, tres profesionales y cinco filas de disponibilidad activa, en Europe/Madrid. La empresa está verificada; el propietario no tiene membresía ADMIN. No se crean otra empresa, otra identidad ni reservas.

La lectura central del 03/12/2026 confirma:

- Límite acumulado de GO IA: 4 USD, sin ampliación ni consumo por esta misión.
- Dos cuentas nominales autorizadas y cero establecimientos en `authorized_businesses`.
- `booking_enabled=false` en el candidato. Se conserva la verificación y toda su configuración.

Antes de una prueba real hay que autorizar específicamente el uso de este establecimiento y revisar el acceso de la identidad de prueba al control central. La ruta central continúa exigiendo ADMIN efectivo y autorización nominal; no se concede ese rol al empresario para hacerla funcionar. Activar reservas o visibilidad debe utilizar el flujo legítimo y alcance de prueba aprobado, sin publicar indiscriminadamente un negocio sintético. Cualquier ajuste central de acceso o activación queda separado de este merge y requiere autorización concreta. La inferencia con coste y la comprobación física siguen pendientes de autorización/validación del propietario.

## Publicación y recuperación

La PR conserva el SHA anterior y el merge con PC1. Su commit de integración en GitHub identifica el MAIN final. Se comprueba que Railway usa el mismo servicio/proyecto/entorno, repositorio y rama main, y que no existe un predeploy de migraciones. Se aprovecha el despliegue automático correcto sin repetir compilaciones.

Los checkouts de 8088 y 8089 de PC2 se actualizan por fast-forward mediante el sincronizador existente, tras revisar la modificación de package.json heredada de PC1 (configuración de autolinking, sin cambio de versiones ni de lockfile). La prueba servida debe cotejar manifiesto, bundle, fuentes, sello JS y revisión del servidor. Se conservan las preferencias y datos locales; no se toca PC1, PC3 ni la copia privada de presentación de Miguel.

Si aparece una regresión, revertir de forma coordinada el commit de esta integración y conservar la rama; no resetear historiales ni cambiar datos. No hay reversión SQL porque esta orden no ejecuta SQL de modificación. La fábrica permanece parada y no se inicia otra misión.
