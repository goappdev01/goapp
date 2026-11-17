# Panel de cuenta: revisión del parche local

La entrega cubre programación y comprobaciones locales. No acredita preparación para lanzamiento: faltan servicios de cuenta y privacidad. Al iniciar, HEAD y la referencia local origin/main coincidían; no se ha actualizado ni publicado ninguna referencia remota.

## Comportamiento disponible

| Opción | Resultado y fuente |
| --- | --- |
| Identidad y estado de sesión | Lectura autenticada de `/supabase/auth/me`, mediante el adaptador de sesión existente. Se comprueban propietario del perfil e identidad vigente después de leer la respuesta. Sin fallback a datos locales de empresa, DEMO o una cuenta anterior. Error de conexión: `No disponible`, con `Volver a comprobar`. |
| Nombre, correo y teléfono | Lectura de la cuenta actual. Correo y teléfono indican verificación según Auth; el teléfono del registro o del perfil no se presenta como teléfono verificado. `Nombre y foto` no carga imágenes remotas ni permite modificar identidad. |
| Mi empresa | Solo es accionable si `GoBusinessAccessContext` concede acceso y su propietario coincide con el perfil autenticado. Mantiene el destino y la comprobación existente del padre. Una respuesta de otra cuenta no revela el nombre de empresa. |
| Cambiar contexto | Conserva el selector existente. Las acciones diferidas se invalidan cuando cambia la sesión; abrir un selector no concede permisos de empresa. |
| Cerrar sesión | Conserva cancelación de recordatorios privados y borrado autorizado de sesión existentes. Un fallo mantiene el panel y muestra un error mediante alerta nativa. |
| Idioma | Español e inglés del `LanguageContext` existente. Cambio visible, persistencia por dispositivo, confirmación y reversión visible si falla el guardado. Conserva la clave de almacenamiento. |
| Apariencia | Reutiliza exclusivamente el control existente de opacidad de botones de navegación. No ofrece un tema claro/oscuro inexistente. |
| Notificaciones | Conserva `GoAlertModePicker`, la clave persistida y las reglas de eventos/recordatorios. Silencio impide globos y avisos sensoriales del contexto; visual conserva globo sin sonido/vibración. Lectura inicial conservadora para evitar sonido antes de recuperar un silencio guardado. Fallos de lectura/guardado visibles y reintentables. |
| Mostrar ayudas otra vez | Espera a que se eliminen las tres marcas de tutorial existentes antes de reiniciar sus estados y cerrar el panel hacia la pantalla principal. Un fallo no anuncia éxito y permite reintento. |
| Privacidad: ubicación | Lee únicamente el permiso de ubicación del sistema; no solicita permiso, coordenadas ni geocodificación. Ofrece `Abrir ajustes del sistema` en móvil y vuelve a leer al regresar. Distingue permiso del sistema y consentimiento para compartir en una función concreta. En Expo Go, el permiso pertenece a la aplicación anfitriona. |
| Navegación | Conserva jerarquía, gesto, botones flotantes y selección heredada de mano. La entrada ahora también desplaza su contenido, reserva espacio inferior y permite nombres largos. Atrás tiene 44 puntos de área táctil. Se retira el estado `ACTIVO` inventado. |

## Opciones honestamente no disponibles

Plan, precios, renovación, beneficios, consumo medido, facturas y métodos de pago no tienen un servicio de cuenta conectado en los archivos examinados. Se muestra `No disponible` o `Sin datos disponibles`; no se afirma que el consumo sea cero ni que el usuario carezca de una suscripción o tarjeta real. No hay botones de contratación, cobro o cambio de tarjeta.

Visibilidad del perfil, analítica, restricciones generales de GO/IA, exportación y eliminación de cuenta carecen de un flujo persistido y autorizado. Son filas informativas con esa limitación explícita. No se guardan interruptores decorativos ni se declara una protección contextual activada sin un mecanismo que la aplique. No se encontró la ruta funcional general `GO → CONFIGURACIÓN → PREFERENCIAS → PRIVACIDAD` en esta base; no se crea una política paralela. La persistencia y aplicación por cuenta de estos controles, la política común de GO/IA y los flujos autorizados de derechos de datos quedan pendientes antes del lanzamiento.

La edición de nombre/foto, correo y teléfono queda pendiente de rutas de guardado y verificación. No se añade una segunda fuente de identidad ni se intenta leer el teléfono de la SIM.

`Mis Pedidos` conserva el callback, pero esta entrada muestra `Historial no disponible`: el destino actual carga `go_marketplace_pedidos_v1` sin propietario de cuenta y genera estados/ETA de demostración. No es una fuente de pedidos autenticados. Se requiere un historial con propiedad verificable antes de habilitar `historialAccountScoped`. No se cambian ni borran los pedidos existentes ni se amplía la tarjeta para rehacer Marketplace.

Se retira toda la zona de desarrollo del panel, también con `__DEV__`. `restoreNemesiDemo` sigue conservada en `data/goSeedNemesiDemo.ts`, sin invocación desde el panel. No se inventa un nuevo acceso interno: antes de exponerla se necesitan comprobación autorizada de rol, entorno/empresa de demostración y confirmación explícita. No se ha ejecutado ninguna restauración.

## Comprobaciones locales y límites

- `pnpm --filter @workspace/go-app-mobile typecheck`: correcto.
- Desde `artifacts/go-app-mobile`: `node --test --test-reporter=spec tests/account-profile.test.mjs tests/profile-logout.test.mjs tests/native-reminder-runtime.test.mjs tests/native-reminder-scheduler.test.mjs tests/go-account-controls.test.mjs tests/navigation-appearance.test.mjs`: 74 pruebas aprobadas. Incluyen 16 nuevas pruebas del servicio, hooks, componentes reales y callback de tutorial; aislamiento, respuestas tardías, revocación, estados vacíos, permisos, fallos y reapertura de preferencias.
- La ejecución vecina de `account-selection.test.mjs` y `context-localization.test.mjs` presenta siete fallos preexistentes: cuatro esperan tres campos de registro donde ya existen cuatro, y tres esperan una escala mínima distinta en las tarjetas de selección de contexto. Se reprodujeron los mismos siete con las fuentes previas de HEAD en memoria: 68 aprobadas y siete fallidas. Comando: `node --require ./tests/helpers/account-profile-baseline.cjs --test --test-reporter=spec tests/account-selection.test.mjs tests/context-localization.test.mjs`. El helper solo sustituye lecturas de los dos archivos modificados que esas suites consumen; no hace checkout, escrituras Git ni solicitudes de red. Esas expectativas no se han alterado para hacerlas pasar.

Los puertos de autenticación, almacenamiento, GPS, avisos y medidas nativas de las pruebas son de prueba, con identidades artificiales. No se ha verificado disponibilidad real del backend, geometría táctil, permisos, sonido ni vibración en un iPhone físico. El generador de sonido del contexto existente solo emite audio en web; en móvil se conserva su vibración y los recordatorios nativos ya existentes, sujetos al sistema. No se ha añadido sonido nativo ni se declara probado físicamente.

Solo hay cambios de aplicación móvil, pruebas y este informe. No se han modificado backend, esquemas, políticas, infraestructura ni datos reales; no se han añadido dependencias. No se han realizado commits, publicaciones, migraciones, cobros, operaciones en Trello ni cambios de Metro, 8089, Tailscale o API. La revisión/publicación del parche y la comprobación de Metro corresponden al coordinador después de la autorización pertinente.
