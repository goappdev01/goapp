# GO IA CENTRAL: integración controlada de PR #62

Base MAIN y recuperación exacta: `9124a4d4d5590aca55bec65f0ce2870a053b0f19`. Desarrollo PC3 intacto en su bundle y en el ancestro `3b2f1b889c7a32618237cf906ddaa2953b8acc97`. Checkpoint Git `refs/teso-recovery/central-ai/20261202-173834` y bundle recuperable en `C:/Users/Usuario/AppData/Local/GO-Sync-Recovery/central-ai-preintegration-20261202-173834/main-before-integration.bundle`. No se reinician bases ni se descartan datos.

## Activación compatible

Se conserva la conversación y reproducción nativa existentes, con actividad del avatar vinculada a la voz, controles compartidos y accesos contextuales desde Notas, Calendario y Compras. Las acciones personales reutilizan las mismas fichas, catálogo, identidades, guardado y recordatorios. Las reservas siguen sus motores, autorizaciones y confirmaciones. No se crean cuentas ni reservas reales durante esta comprobación, ni se efectúan inferencias de pago.

La medición y límites DEMO nuevos quedan bloqueados hasta una autorización independiente de la migración `20261202060754_go_ai_usage_v1.sql`. El servidor exige `GO_AI_USAGE_SCHEMA_VERSION=20261202060754`; la captura requiere también `GO_AI_USAGE_ENABLED=true`. Esta integración no configura ninguna variable ni aplica la migración. El panel verifica capacidades con JWT y permiso propietario antes de montar informes/formularios. Las rutas nuevas de datos rechazan peticiones mientras el esquema esté pendiente. El flujo anterior del proveedor y su presupuesto piloto se conservan; no se sustituye el control económico existente.

Docker construye y arranca el servicio; no aplica el SQL de este fichero. Se observará el despliegue automático de la fuente MAIN y su estado Railway/health antes de declarar servido. La aparición de código en MAIN no equivale a instalar el esquema ni a habilitar sus funciones.

## Comprobaciones antes de integrar

- 28 pruebas backend dirigidas correctas: aislamiento, presupuesto/medición, permisos, bloqueo sin esquema, reservas y contrato de catálogo. Los ejercicios SQL son en PGlite aislado, no en Supabase oficial.
- 58 comprobaciones móviles correctas, incluidas las acciones personales probadas después de completar sus enlaces locales de dependencias. Dos fallos de arrastre se reprodujeron exactamente en un worktree limpio de MAIN anterior: no son nuevas regresiones y siguen pendientes; no se ha modificado su motor.
- 17 comprobaciones de privacidad y control humano correctas. El fallo CI original era la falta de la referencia ownerCatalog.ts en el inventario; un fixture posterior no reconocía el parámetro aiOnly de la ruta de capacidades. Se actualiza la evidencia y el fixture al contrato real sin relajar consentimiento ni titularidad.
- Tres recorridos empresariales/DEMO correctos, con María/Rosa y una reserva exclusivamente aislada. No acreditan una reserva física ni una escritura sobre producción.
- TypeScript móvil/backend y diff-check correctos.

Informes XML, logs del CI original, comparación con MAIN y checkpoint se conservan localmente. La compilación iOS/servidor, CI remoto y servido se verificarán con el candidato y el merge publicados.

## Verificación operativa y recuperación

Antes de la integración se reconsulta MAIN y se exige el HEAD esperado de PR. Si MAIN avanza, se integra y verifica ese cambio antes de publicar; no se fuerza Git. El checkpoint y la rama PC3 permiten recuperar sin perder el desarrollo. Ante una regresión grave nueva, revertir el merge de forma no destructiva, conservar los commits y verificar otra vez el entorno servido; nunca restaurar datos antiguos sobre reservas o notas actuales.

Los Metros PC2 deben recibir MAIN mediante el sincronizador existente, sin adelantar sus checkouts manualmente para ocultar fallos. La rama de desarrollo conserva su independencia. PC1 8088/8089 no fueron accesibles desde PC2; el propietario ha indicado que pedirá su comprobación al agente PC1. Se requiere su evidencia local del SHA JS, fuentes y HEAD, conservando el trabajo de Espacios, vídeos, modelos e incidencias. No se cambia Tailscale ni su firewall.

## QA física por el propietario

1. Recargar PC2 8088 y comprobar **Ajustes → Versión de GO cargada** contra el SHA de entrega.
2. Abrir GO IA, enviar una consulta breve y comprobar que el avatar sigue la reproducción, interrupción y finalización de la voz. La conversación real conserva su presupuesto y permisos existentes; las pruebas técnicas no consumieron la API.
3. Abrir una nota propia de prueba, usar su GO contextual para buscar o cambiar esa nota y revisar el resultado al cerrar/reabrir. No se usan notas ajenas.
4. Desde Calendario, abrir una nota de prueba y su GO contextual; revisar identidad, fecha y aviso. Los fallos de arrastre ya existentes no se dan por corregidos.
5. Abrir una lista de compra de prueba y su GO contextual: añadir un producto existente o cambiar cantidad; comprobar lista, cantidades y reapertura sin duplicados.
6. ADMIN → Consumos → Consumo de IA debe mostrar la instalación pendiente. No intentar habilitar medición ni límites hasta la autorización de Supabase.

La prueba física, la conversación autenticada y la comprobación de PC1 se informan por separado del resultado automatizado. No se inicia otra misión ni una reconstrucción de Espacios/SALÓN y no se activa la fábrica.
