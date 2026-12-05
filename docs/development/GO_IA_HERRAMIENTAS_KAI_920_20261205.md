# GO IA · Herramientas y Kai escucha (#920)

## Ajustes disponibles en el asistente central de ADMIN

El asistente interpreta órdenes de Herramientas en español por escrito o desde
la transcripción de voz existente. Muestra los valores juntos y espera
«confirmo los ajustes» para guardar. «Cancela los ajustes» descarta la propuesta.
«Dime mis ajustes» consulta los valores actuales. Si falta un valor, hay dos
valores para el mismo ajuste o la petición mezcla otras acciones, no se guarda
una parte de la orden. El cierre, el cambio de cuenta, la pérdida de acceso o
los cambios concurrentes invalidan la propuesta. Cada consulta y confirmación
vuelve a validar la sesión y la membresía ADMIN mediante `/supabase/admin/access`.

| Preferencia | Valores existentes y persistencia |
| --- | --- |
| Tamaño de interfaz | Compacto, estándar y grande. `go_ui_scale_v1`. |
| Lateralidad y posición de GO | Zurdo, diestro y centrado. Reutiliza el almacén de posición y `go_handedness_v1`. Centrar GO conserva el lateral de referencia. |
| Nivel de guía | Del 1 al 9. `go_guidance_level_v1`. El sistema conserva su ajuste dinámico de ayuda. |
| Vista del calendario | Día, semana y mes lineal. `cal_view` y `go_cal_view_mode_v1`. |
| Apariencia del calendario | Claro, oscuro y mixto. «Visión nocturna» aplica oscuro al calendario. `cal_day_night_mode_v1`. |
| Intervalo y horas del calendario | Automático, una hora, 30 o 15 minutos. Horas visibles u ocultas. Claves `cal_density`, `cal_show_hours` y sus equivalentes de rehidratación. |

Ejemplo: «Pon la interfaz grande, activa el modo zurdo y pon el calendario en
semana». El asistente enumera los tres cambios. «Confirmo los ajustes» aplica
el conjunto a los mismos controles de GO. La persistencia V1 es local al
dispositivo y reutiliza sus claves. La nueva preferencia «Kai escucha» queda
aislada por cuenta.

Se inspeccionaron los ajustes de voz y memoria de GO IA, apariencia de la
navegación, país e idioma, alertas, estilo visual y gesto rápido de la serpiente.
Sus controles actuales siguen gestionando sus valores, permisos y consentimientos.
La guía es la preferencia operativa de ayuda existente. La revisión no encontró
un modo global de comprensión ni un tema nocturno global de Herramientas.

## Compatibilidad del micrófono

| Entorno | Comportamiento previsto | Evidencia |
| --- | --- | --- |
| Expo Go, SDK 58 en iOS y Android | Ajustes por escrito. El interruptor indica que la palabra de activación requiere una compilación propia. | Versión del proyecto, comprobación del módulo nativo y prueba automatizada del adaptador. |
| Build propio iPhone/iPad | Si la compilación DEV autorizada incluye el módulo existente y habilita el piloto, una prueba explícita de hasta diez segundos busca el literal «Kai» mediante reconocimiento en el dispositivo. | Contrato y prueba con reconocedor simulado. Falta prueba en hardware para permisos, modelo, reconocimiento, transición del modal y corte al bloquear. |
| Build propio Android | Mismo recorrido. El adaptador consulta el modelo offline exacto cuando dispone de la consulta de locales de Android 13 o posterior. | Prueba del adaptador. Falta prueba física con el modelo instalado y con el modelo ausente. |
| Segundo plano, pantalla bloqueada, llamada o interrupción del sistema | La prueba se cancela al perder el primer plano. Una interrupción durante el permiso puede requerir volver a pulsar al regresar. | Cancelación en código y pruebas simuladas. |
| Siri y Atajos | App Intents y App Shortcuts son una vía futura para abrir GO por voz mediante el asistente del sistema. | Documentación de Apple. |
| Android con asistente del dispositivo | Abrir GO por nombre es una alternativa de plataforma. Las acciones específicas requieren el contrato de App Actions y comprobar su disponibilidad. | Documentación de Android. |
| CarPlay y Android Auto | Las categorías y permisos de plataforma requieren evaluación independiente. CarPlay documenta una categoría de conversación por voz. El teléfono y el vehículo conservan el control de sus mandos físicos. | Documentación oficial de ambas plataformas. |

El interruptor está junto al gesto rápido de Herramientas y arranca desactivado.
Activarlo guarda la preferencia. «Iniciar prueba de escucha» comprueba de nuevo
ADMIN y pide permiso al abrir el reconocedor existente. La captura se detiene al
tocar Detener, salir de Herramientas, cambiar de sesión o vencer el plazo. La
palabra final abre el asistente central y el propio asistente ofrece su control
habitual de voz. La activación usa el reconocedor local sin grabación persistente,
envío de audio o reactivación automática. La verificación ADMIN de la sesión
requiere el servidor DEV antes de empezar. Un resultado negativo deja Herramientas
abierto. El ajuste y el piloto tienen habilitaciones independientes.

## Prueba física DEV pendiente

En una compilación interna DEV previamente autorizada, reutilizar la configuración
nativa de voz de #919 y su plugin `expo-speech-recognition`. Exigir la dependencia
con `GO_REQUIRE_NATIVE_SPEECH=1` al preparar esa compilación y definir
`EXPO_PUBLIC_GO_KAI_WAKE_PILOT=true` únicamente en ella. Verificar el proyecto
Supabase goapp y Railway DEV antes de iniciar servicios. Usar cuentas sintéticas
ADMIN y EMPRESA/USUARIO y la configuración DEV por variables de entorno. La
compilación interna de voz necesita su perfil separado del perfil de GO Espacios.

Comprobar el estado inicial y persistencia del interruptor después de cerrar
Herramientas y después de reiniciar. Probar permiso concedido y denegado,
«Kai», una frase completa que contenga «Kai», parada inmediata, vencimiento,
salida al fondo, bloqueo y cambio de cuenta. Para comprobar solo el
reconocimiento local, validar ADMIN con conexión, iniciar la prueba y verificar
en el dispositivo que la captura no necesita enrutar voz a un servidor. El flujo
escrito y la persistencia se prueban también en Expo Go. Registrar modelo de
dispositivo, sistema, idioma y versión servida junto con el SHA.

El código de esta tarjeta usa preferencias locales y la comprobación ADMIN
existente. No requiere migraciones ni modificaciones del backend. Los contratos
de GO IA y los módulos de comunicación de PC1/PC2 siguen siendo puntos de
integración para cualquier ampliación.

## Fuentes

[Expo y código nativo](https://docs.expo.dev/workflow/customizing/),
[reconocimiento local en Apple](https://developer.apple.com/documentation/speech/sfspeechrecognizer/supportsondevicerecognition),
[reconocimiento en Android](https://developer.android.com/reference/android/speech/SpeechRecognizer),
[App Intents](https://developer.apple.com/documentation/appintents),
[CarPlay Developer Guide](https://developer.apple.com/download/files/CarPlay-Developer-Guide.pdf),
[asistente en Android](https://developer.android.com/develop/devices/assistant/overview) y
[categorías de apps para coches](https://developer.android.com/training/cars).
