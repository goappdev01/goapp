# PC3 · GO IA y próxima visita · #918

Base comprobada `goappdev01/goapp`, `origin/desarrollo` en `f5f1df48abcc14bc4e3a83ab0489d1ec760074ee`. El trabajo consume el contrato de Comunicación #917 y la resolución de destinatarios de CHAT #904. Los tres PR se dirigen a `desarrollo`. [Tarjeta #918](https://trello.com/c/xSL7tta9) · [Comunicación PR #98](https://github.com/goappdev01/goapp/pull/98) · [CHAT contextual PR #101](https://github.com/goappdev01/goapp/pull/101)

| Petición | Fuente y ejecución confirmada |
| --- | --- |
| «Llévame a mi próxima visita» | Busca la próxima reserva propia confirmada o la ficha GO personal aceptada del calendario actual. Si hay empate, pide elegir desde la ficha. Reutiliza el enlace «Ir» de Landing con la dirección registrada. Abrir Google Maps acredita la entrega del destino al dispositivo. |
| «Dime la dirección de mi próxima visita» | Lee la dirección registrada de una visita inequívoca. Funciona sin solicitar ubicación del dispositivo. |
| «Comparte la dirección de la siguiente cita con Nelson» | Muestra la dirección y el destinatario. Usa la ubicación estructurada del CHAT con un participante verificado. Para un contacto sin chat GO, con teléfono utilizable, ofrece abrir el borrador de WhatsApp para revisión y envío manual. |
| «Envía mi ubicación actual a Yolanda» | Solicita una captura puntual en primer plano tras identificar el destinatario. Conserva la marca de precisión aproximada. Antes de compartir, comprueba permiso, cuenta, vigencia de la captura y destinatario. La preparación permanece en memoria. Tras confirmar un envío GO, se usa el buzón de reintento existente de CHAT. |
| «Avisa de que llegaré diez minutos tarde» | Reutiliza el texto de «Llego tarde». Pide la estimación si falta y permite nombrar un contacto. Reutiliza Comunicación GO o el borrador de WhatsApp. La orden de comunicación no modifica la hora de la reserva ni aplaza recordatorios. |
| «Llama a mi próxima visita» | Usa el enlace telefónico del sistema. Muestra destinatario y terminación del número. iOS y Android controlan la confirmación y el establecimiento de la llamada. |
| «Comparte mi ubicación en tiempo real» | Informa que el canal admite capturas puntuales. No inicia una suscripción, seguimiento o acceso en segundo plano. |

«Confirmo la acción de visita» confirma únicamente el borrador en revisión. También admite confirmaciones específicas de ruta, marcador, ubicación, dirección y aviso. Un «sí» aislado muestra nuevamente la revisión. Comunicación GO exige un recibo antes de comunicar que el mensaje se guardó. Los datos recuperados de reservas, GPS, teléfonos y fichas permanecen fuera del historial de inferencia del asistente. Las confirmaciones funcionan por texto o transcripción compatible. Una captura puntual se anuncia en voz con destinatario y canal, sin leer las coordenadas completas.

La entrada central conserva el control de ADMIN. Cada turno de preparación y confirmación consulta la membresía efectiva al servidor. Las escrituras delegadas a Comunicación conservan su verificación de ADMIN y acceso a la reserva en API. Un contacto de la agenda del dispositivo no equivale a un participante habilitado en GO. Para destinatarios ambiguos se pide el nombre completo. La app vuelve a comprobar el mismo destinatario, la misma visita y los datos relevantes antes de la acción.

## Consumo y filtro Nelson

«Muestra el consumo de ubicación y llamadas» muestra contadores de sesión por usuario autenticado y tipo de operación. Cuenta la lectura efectuada, el borrador o la aplicación abiertos y los mensajes guardados. Un borrador de WhatsApp contabilizado no equivale a un envío. Se cuenta un único resultado del mismo borrador confirmado y sus reintentos. Los contadores son locales, duran lo que dura la sesión y no guardan coordenadas, teléfonos, direcciones ni audios. Las órdenes reconocidas se resuelven localmente con los contratos existentes, sin una inferencia adicional.

El primer tramo reutiliza los contratos actuales y no precisa SQL. La medición persistente y conciliada por usuario, operación, canal y resultado necesita una revisión coordinada del registro transversal por Nelson y PC1. Reutilizar la propuesta de #916 y #917. Si requiere alterar tablas, funciones SQL o RLS, separar esa entrega y solicitar autorización antes de implementarla.

Paquetes para evaluación, sin importe ni límites comerciales fijados:

- **Consultas de visita.** Próxima visita, dirección y apertura de navegación.
- **Coordinación de visitas.** Avisos aproximados, dirección y capturas puntuales confirmadas mediante canales disponibles.
- **Operación avanzada.** Coordinación y transferencias al marcador según permisos y capacidades verificadas. La utilidad se mide separando aperturas, mensajes persistidos y acciones disponibles en la plataforma externa.

## Verificación y límites

- TypeScript móvil, pruebas sintéticas de lectura y confirmación, agenda, permiso de ubicación, revocación del ADMIN, cambio de destinatario, persistencia, demora aproximada y compatibilidad del enlace telefónico.
- Suite dirigida de servidor para el contrato de Comunicación e identificación de actor. Las pruebas sustituyen los receptores externos, GPS y los enlaces del dispositivo. El fixture histórico de `assistant-location.test.mjs` falla tanto en la dependencia #101 como en esta rama al resolver `./goNavigationAppearance`.
- Expo Go conserva texto y las capacidades nativas que efectivamente expone el dispositivo. Para diálogo directo en iPhone, el piloto de reconocimiento de #919 sigue separado. Pendientes el SHA servido en DEV y la prueba física en iPhone y Android de permisos, Google Maps, WhatsApp y marcador, incluidas las restricciones de conducción. [PR #81](https://github.com/goappdev01/goapp/pull/81)
- Se conservan producción, Supabase, Railway, procesos Metro, puertos y GO Imprimir. No se crearon migraciones, reservas ni envíos a terceros. No se hizo ninguna llamada real, despliegue o gasto.
