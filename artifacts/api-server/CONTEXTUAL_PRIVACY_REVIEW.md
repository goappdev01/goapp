# GO IA: revisión de salidas contextuales (rama de preparación)

Esta rama no está desplegada. No cambia datos, roles, proveedores ni infraestructura.

## Límites aplicados en código

- `central-assistant/respond`: sigue exigiendo ADMIN real y consentimiento por solicitud. El servidor envía a OpenAI solo los tres mensajes más recientes del chat central y ninguna herramienta. Mensajes anteriores recordados localmente no se adjuntan automáticamente.
- `central-assistant/transcribe`: exige ADMIN y consentimiento por solicitud. Solo se envía la grabación indicada a OpenAI para transcripción.
- `booking-assistant/interpret` y `/plan`: conservan los motores locales existentes y responden en modo `rules`. Su texto libre y contexto no se envían a OpenAI, incluso si llega un indicador genérico de consentimiento, mientras no haya un minimizador contextual validado.
- `booking-assistant/transcribe`: exige autorización afirmativa para **esa grabación** antes de transmitirla. El cliente nativo la solicita antes de grabar; cancelar no inicia captura ni transferencia. La autorización se elimina tras terminar o abortar.

El control común es `src/lib/openAiPrivacy.ts`. La API conserva las formas de respuesta existentes. Los errores y diagnósticos no incorporan el texto, el audio ni las credenciales.

## Dependencias antes de integrar o desplegar

1. Completar la persistencia fiable de preferencias de privacidad por identidad y ámbito. La pantalla actual de privacidad en Perfil presenta elementos visuales sin un control servidor que pueda consultarse. Esta rama adopta la restricción más segura para las salidas opcionales; no interpreta la pantalla como permiso.
2. Validar en iPhone el diálogo de consentimiento del dictado, accesibilidad y reanudación tras cancelar. Las pruebas de esta rama son simuladas.
3. Decidir y probar un minimizador contextual para reactivar interpretación remota de reservas y planes. No enviar texto completo ni datos de otros módulos como sustituto provisional.
4. Completar el entorno de dependencias existente para ejecutar TypeScript del servidor y la prueba HTTP anterior de reservas. No se han instalado paquetes en esta rama.
5. Revisar privacidad y seguridad, autorizar integración en MAIN y desplegar el backend por separado. Hasta entonces los controles de esta rama **no están operativos en producción**.
