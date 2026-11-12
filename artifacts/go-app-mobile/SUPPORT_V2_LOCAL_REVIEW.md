# GO AYUDA V2 — revisión local pendiente de validación del servidor

Se conserva el módulo existente: `LandingSupport`, `SupportAdminPanel`,
`SupportGateway`, expedientes, mensajes, adjuntos privados y estados V1.
La nueva recepción empresarial solo consume la autorización real de
`GoAdminAccessContext` y `requireAdmin`: membresía activa OWNER en
`admin_memberships`, como la bandeja de soporte existente. Elegir ADMIN en
el menú no concede acceso. No se crean roles ni se amplían permisos.

`businessId` sigue siendo la empresa remitente del flujo V1 a GO.
`recipientBusinessId` identifica exclusivamente la empresa destinataria V2.
Omitirlo siempre dirige la consulta a GO. La bandeja, el detalle y el editor
muestran origen y destino; cada destinatario conserva su borrador por separado.
La respuesta empresarial registra en servidor el sentido del mensaje, incluso
cuando un único ADMIN representa a ambas partes con datos de prueba.

El borrador `../api-server/supabase/drafts/go_support_v2_admin.sql` amplía las
tablas y funciones V1. El mismo control de acceso alcanza los identificadores
directos, mensajes, eventos, archivos y políticas de Storage existentes. La
tabla privada de servicios queda vacía, con activación falsa por defecto y sin
API de escritura. Es un punto de integración pendiente con contratación y
activación autorizadas; no implementa cobros ni habilita empresas.

No se ha aplicado SQL, modificado RLS alojado, activado servicios, publicado ni
escrito en Trello. `GO_SUPPORT_LIVE_ENABLED` conserva su valor original `false`.
El código permite revisar el formulario a GO y explica la falta de conexión;
no fabrica recepción, tickets, empresas activas ni respuestas.

## Validación local

La prueba integrada está en `tests/support-admin-panel.test.mjs`. Usa la API
Express real y PostgreSQL PGlite efímero; solo allí crea identidades y empresas
sintéticas. Está preparada para comprobar GO sin contratación, dos empresas destinatarias aisladas,
respuesta y revisión, adjuntos, RLS, API y RPC directas, sesión caducada,
desactivación del servicio y revocación/cambio de membresía, incluso para el
remitente original V2. No utiliza credenciales alojadas.

Pendiente real: este worktree carece de las dependencias del servidor
`@electric-sql/pglite`, `express` y sus tipos. La prueba integrada falla antes
de inicializar PostgreSQL por `MODULE_NOT_FOUND: @electric-sql/pglite`.
La instalación local devolvió HTTP 403 del registro y el intento sin red
devolvió `ENOTCACHED`. No se sustituye esa validación por simulaciones.
El chequeo de tipos del servidor tampoco puede resolver `@types/node` desde
su instalación incompleta. El chequeo de tipos móvil sí pasa.

Después de restaurar las dependencias ya declaradas en el paquete del servidor,
ejecutar desde `artifacts/go-app-mobile`:

```text
node --test tests/landing-support.test.mjs tests/support-admin-panel.test.mjs tests/support-assistant.test.mjs
node ../../node_modules/typescript/bin/tsc -p tsconfig.json --noEmit --pretty false
```

El resultado completo sigue pendiente hasta que la prueba integrada pase.
No hay comprobación física en iPhone acreditada por estas pruebas locales.

Resultado observado en esta revisión: 52 pruebas de interfaz, gateway y
asistente pasan al excluir explícitamente la prueba integrada bloqueada:

```text
node --test --test-skip-pattern="V2 real API" tests/landing-support.test.mjs tests/support-admin-panel.test.mjs tests/support-assistant.test.mjs
```

También pasan las tres pruebas existentes de gateway, borradores y refresco:

```text
node --test tests/support-gateway.test.mjs tests/support-drafts.test.mjs tests/support-refresh.test.mjs
```

Estas comprobaciones no acreditan el SQL ni el aislamiento efectivo de servidor.
