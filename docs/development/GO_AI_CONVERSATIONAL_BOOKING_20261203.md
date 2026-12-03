# Reserva conversacional GO IA · PC2 · 03/12/2026

## Base y alcance

Base de revisión: MAIN `038363b534cd90656e0095c0623ca21bfa572f9d` (PR #70). Rama de fabricación: `codex/pc2-conversational-booking-close-20261203`.

Se conserva el editor universal y su checkpoint, el diseño aprobado, el chat, la boca y reproducción existentes, la privacidad por cuenta, los contratos de catálogo y el motor de reservas. No hay migraciones, nuevas dependencias, cambios de roles, pagos, inferencias de pago ni reservas en establecimientos reales. No se toca PC1, PC3, los Metros, GO Espacios ni la fábrica.

## Causa y corrección

1. CentralAssistant interceptaba cualquier petición de reservas en la cuenta propietaria antes de llegar al servidor. El lector centralDemoBookings solo consultaba y abría GO Reservas; un «sí» devolvía otra instrucción para terminar manualmente. Se conserva esa consulta para solicitudes explícitas de DEMO. Las peticiones ordinarias llegan al contrato autenticado existente.
2. Entre turnos se conservaba texto, pero no los IDs elegidos ni la selección estructurada de herramientas. El contexto tipado conserva referencias de empresa, servicios, fecha/hora local, opciones de catálogo, profesional y comensales cuando corresponden. Es una pista de conversación, nunca autoridad: servidor y motor canónico vuelven a verificarla. Se guarda localmente solo con la preferencia de recordar; no se añade una tabla de conversaciones.
3. La hora explícita prevalece sobre la franja propuesta por el modelo. Si no está disponible, se ofrecen hasta tres horas reales cercanas distintas; no se reserva una alternativa sin elección. Se conservan las correcciones y las elecciones ordinales. Se reutilizan el parser y reloj comunes, incluida la zona IANA y las horas dictadas.
4. Una selección completa prepara la propuesta durable ya existente sin navegación obligatoria ni una narración de pago adicional. Se presentan empresa, servicios, día/hora, profesional asignado si procede, precio y condiciones disponibles. Solo después se admite autorización inequívoca por texto/voz transcrita o el botón común.
5. La autorización humana llega a `/central-assistant/proposal/confirm` y después a `/supabase/bookings/catalog`, con JWT original, cotización/plan esperados y la misma request_key durable. No hay herramienta del modelo capaz de ejecutar la reserva. Se revalida también la autorización nominal del establecimiento antes del envío. Una petición repetida o de resultado incierto conserva la referencia; no se permite sustituirla mientras está pendiente de reconciliación.
6. La respuesta final exige identificador persistido y estado PENDING/CONFIRMED. Se comunica pendiente de aceptación cuando corresponde y se notifica a los lectores existentes de reservas/calendario para que recarguen. Los avisos y proyecciones del servidor siguen perteneciendo al motor común.
7. El protocolo se anuncia en capabilities para no enviar campos nuevos a un backend antiguo. Los clientes anteriores reciben el resumen compatible, sin claves adicionales que sus validadores estrictos rechacen. Las reservas no se mezclan con el contexto de Tableros o incidencias de Espacios.

## Evidencia técnica

- 30 pruebas API: herramientas y conversación con transporte externo sustituido; rutas Express HTTP reales locales; ledger PostgreSQL aislado PGlite; presupuesto, confirmación inmutable, permisos y revocación, contexto/hora, alternativas, catálogo, restaurante sin profesional, PENDING/CONFIRMED, rechazo/resultado incierto e idempotencia. No equivalen a reservas de producción.
- 44 pruebas móviles: conversación, confirmación textual/transcripción, correcciones, interrupción, doble envío, reintento, cancelación previa, aislamiento por cuenta, historial optativo, voz/reproductor existentes, navegación y refresco tras el resultado persistido.
- 17 pruebas de privacidad y supervisión humana; inventario CI verificado.
- TypeScript móvil/API y `git diff --check`.
- Caso guionizado de servicio ambiguo: una pregunta de servicio y un resumen de confirmación, sin preguntar de nuevo empresa, día, hora ni profesional. Caso completo: propuesta directa y una confirmación. Se mide el orquestador con respuestas de herramientas controladas; no se afirma haber medido una conversación real del proveedor.

Comandos reproducibles desde la raíz, utilizando las dependencias instaladas:

```powershell
$env:GO_AI_TEST_DEPS=(Resolve-Path artifacts/api-server).Path
$env:GO_CENTRAL_TEST_DEPS=$env:GO_AI_TEST_DEPS
node --test artifacts/api-server/tests/central-ai-reservations.test.mjs artifacts/api-server/tests/central-ai-budget.postgres.test.mjs artifacts/api-server/tests/central-assistant.test.mjs artifacts/api-server/tests/central-booking-protocol.test.mjs
node artifacts/go-app-mobile/node_modules/typescript/bin/tsc -b lib/api-zod
node artifacts/go-app-mobile/node_modules/typescript/bin/tsc -p artifacts/api-server/tsconfig.json --noEmit
node artifacts/go-app-mobile/node_modules/typescript/bin/tsc -p artifacts/go-app-mobile/tsconfig.json --noEmit
```

Desde `artifacts/go-app-mobile`:

```powershell
node --test tests/central-assistant.test.mjs tests/central-device-actions-ui.test.mjs tests/central-settings-profiles.test.mjs
```

## Bloqueo de activación comprobado

Consulta central de solo lectura el 03/12/2026: ledger habilitado, límite acumulado de 4 USD y **cero establecimientos en authorized_businesses**. Hay dos cuentas autorizadas; no se han modificado sus permisos. Railway permite comprobar que existe GO_CENTRAL_AI_BOOKINGS_ENABLED, pero el conector OAuth oculta su valor; no se infiere que esté activo. Con cero establecimientos, capabilities.actions seguirá siendo false incluso si ese interruptor vale true.

Por tanto, el cierre real está bloqueado por la autorización nominal y preparación de un establecimiento de prueba, además de la revisión/autorización para integrar este PR. No se cambia la lista, publicación comercial, booking_enabled ni verificación de ninguna empresa. No se sustituye la falta de autorización por ADMIN, datos inventados o reservas locales. Un negocio privado o incompleto no se hace público automáticamente para poder probarlo.

La escucha directa sigue usando el adaptador nativo existente. En Expo Go de iPhone, si falta el módulo nativo de reconocimiento, no se simula; puede probarse el recorrido por texto o dictado del teclado. Esta misión no incorpora una compilación nativa ni audio facturable.

## Activación y comprobación física posterior

1. Revisar y autorizar el PR; comprobar nuevamente MAIN concurrente. Sin autorización no se hace merge ni despliegue.
2. Identificar con el propietario un establecimiento sintético autorizado y comprobar su publicación/visibilidad, catálogo, profesionales o recursos, horarios, políticas y permisos. Preparar una autorización nominal revisable antes de cualquier cambio central. No hace falta una nueva estructura SQL para este código.
3. Con las autorizaciones oportunas, desplegar el MAIN validado en el servicio existente goapp-api y comprobar SUCCESS/healthz/capabilities. Confirmar la configuración efectiva del interruptor y los permisos existentes; no ampliar roles.
4. Dejar que el sincronizador conservador avance 8088/8089 y cotejar el sello JS y las fuentes del bundle con el SHA integrado. HTTP 200 solo no acredita versión. No sobrescribir desarrollo independiente.
5. En iPhone: GO central → pedir una reserva a una hora concreta en el establecimiento autorizado → elegir únicamente el servicio si falta → comprobar resumen → responder «Sí, confirmo» o usar Confirmar reserva → verificar referencia y estado en cliente, empresa y calendario. Repetir confirmación: misma reserva. Corregir hora antes de confirmar: propuesta nueva y ninguna reserva anterior. Cancelar propuesta: ninguna escritura de reserva.
6. Probar hora agotada, reintento de resultado incierto y acceso ajeno con cuentas autorizadas. Separar lectura en voz alta de escucha nativa disponible. No declarar QA física hasta comprobación del propietario.

## Recuperación

El punto anterior exacto queda en el padre MAIN indicado al inicio y en la historia de GitHub. Si se rechaza la revisión, la rama conserva el desarrollo y los servicios permanecen intactos. Si se autoriza integración y posteriormente aparece una regresión, revertir el commit de esta misión mediante el flujo coordinado de MAIN y conservar la rama; no resetear historiales ni modificar datos. El apagado nominal existente de reservas por IA permite detener nuevas operaciones sin borrar reservas persistidas. No se requiere reversión SQL.
