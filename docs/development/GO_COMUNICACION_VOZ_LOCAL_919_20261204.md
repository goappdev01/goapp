# GO Comunicación y GO IA · Voz local #919

PC3 · 04/12/2026 · goappdev01/goapp · base `origin/desarrollo` `f5f1df48abcc14bc4e3a83ab0489d1ec760074ee`. El cambio es móvil y se presenta a `desarrollo`. Reutiliza el asistente de GO, el compositor, el reconocedor opcional, las voces del dispositivo y el control ADMIN existentes. La tarjeta requiere cero cambios estructurales de base de datos. [Trello #919](https://trello.com/c/M0oxrEWo) · [Auditoría #921](https://github.com/goappdev01/goapp/pull/80) · [Contrato vigente de conversación](GO_AI_PR71_INTEGRATION_20261203.md).

## Diálogo por voz en iPhone

En GO IA general y con ADMIN validado, la cara dorada abre una sesión a turnos. Una vez concedidos el consentimiento de envío y el permiso del micrófono, cada turno sigue este ciclo:

1. El reconocedor local existente escucha y muestra los resultados parciales en pantalla. El modo de una intervención del SDK cierra el turno cuando detecta el final de voz. En iOS, el código del SDK incluye un temporizador de tres segundos sin nuevos resultados. GO espera la transcripción final y el cierre de la captura antes de enviar.
2. El motor central existente interpreta el texto. El intérprete mantiene el contexto de la conversación y las propuestas de GO. Una frase reconocida automáticamente no confirma una reserva. El usuario revisa la propuesta y pulsa el control de confirmación existente.
3. GO lee la respuesta con el sintetizador del dispositivo y vuelve a escuchar tras la señal real de fin de reproducción. Durante la lectura el micrófono permanece cerrado. Pulsar la cara dorada durante una respuesta la interrumpe y vuelve a escuchar cuando se libera el audio.
4. **Terminar diálogo** cierra el micrófono y cancela el turno en curso. Pasar a escritura, salir, cambiar de cuenta o dejar la app en segundo plano también termina la sesión. Ante silencio prolongado, falta de permiso o error, GO se detiene y muestra una alternativa de recuperación. Si falla la respuesta, el texto final se puede copiar.

El diálogo usa el puerto nativo de voz y el reproductor existentes. El audio de entrada se procesa en el dispositivo y se transmite únicamente el texto final, con consentimiento. La respuesta general sigue requiriendo conexión y la autorización del piloto. El diálogo habilita la lectura durante esa sesión explícita. Las preferencias de lectura del modo escrito, selección de idioma/voz, pausas, lectura por frases y borrador editable siguen disponibles. En Expo Go se conserva la escritura y la opción de dictar como entrada del teclado. El diálogo continuo depende del reconocedor que incluya el binario. [Ciclo de diálogo](../../artifacts/go-app-mobile/lib/centralVoiceDialogue.ts) · [Reconocedor nativo](../../artifacts/go-app-mobile/lib/deviceSpeechRecognition.ts) · [Expo Go y librerías nativas](https://docs.expo.dev/develop/development-builds/faq/) · [Compositor compartido](../../artifacts/go-app-mobile/components/booking-assistant/BookingAssistantScreen.tsx).

## Investigación Google AI Edge

| Evidencia | Aplicación a GO |
| --- | --- |
| El anuncio oficial del 10/11/2026 muestra reconocimiento y síntesis en el dispositivo. Las cifras de ML Kit corresponden a Android. Para iOS, Google describe las tareas de audio de MediaPipe sobre LiteRT, con reconocimiento progresivo y síntesis por modelos locales. [Anuncio](https://developers.googleblog.com/en/on-device-speech-recognition-and-text-to-speech-in-google-ai-edge-gallery/) | La aplicación Gallery es una referencia de integración. Una prueba independiente en iPhone debe medir precisión español/inglés, latencia, memoria y batería en el dispositivo objetivo. |
| Gallery tiene código público Apache 2.0 y LiteRT-LM publica un paquete Swift y muestras de iOS/macOS. El paquete Parakeet revisado para reconocimiento se distribuye con CC BY 4.0. El anuncio lista PocketTTS y Kokoro como opciones de síntesis multilingüe. [MediaPipe para iOS](https://developers.google.com/edge/mediapipe/solutions/audio/text_to_speech#ios) · [Gallery](https://github.com/google-ai-edge/gallery) · [LiteRT-LM](https://github.com/google-ai-edge/LiteRT-LM) · [Ficha de Parakeet](https://huggingface.co/litert-community/parakeet-tdt-0.6b-v3) · [PocketTTS](https://huggingface.co/litert-community/pocket-tts) · [Kokoro](https://huggingface.co/litert-community/Kokoro-82M) | Un prototipo de Google necesita el artefacto iOS nativo de las tareas elegidas y la revisión de licencia de cada versión, peso, voz y recurso antes de distribuir. El build de Expo Go solo ejecuta módulos nativos que ya trae. Ese motor permanece fuera de la integración de #919. |

## Compilación local opcional en Mac

- Una copia independiente de la rama del PR #81, dependencias del lockfile, un Mac con Xcode 26.4 o posterior para Expo SDK 58, herramientas locales de Xcode y CocoaPods, y un iPhone con iOS 16.4 o posterior compatible con reconocimiento local en el idioma seleccionado. Para instalar en ese iPhone hacen falta modo desarrollador, emparejamiento con Xcode, equipo de firma autorizado y un identificador de app de desarrollo autorizado. Usar un puerto Metro libre para la sesión PC3, separado de los Metros existentes. [Requisitos de Expo SDK 58](https://docs.expo.dev/versions/v58.0.0/) · [Compilación local Expo](https://docs.expo.dev/guides/local-app-development/).
- Incluir `expo-speech-recognition@58.0.1` mediante el autolinking actual y configurar `GO_REQUIRE_NATIVE_SPEECH=1` para fallar si falta el plugin. El plugin declara las descripciones de micrófono y reconocimiento de voz en iOS. La aplicación solicita permiso de micrófono para el reconocedor con `requiresOnDeviceRecognition` y un modelo de idioma disponible. La síntesis conserva el módulo local de GO y la alternativa de voz del sistema. [Configuración nativa existente](../../artifacts/go-app-mobile/scripts/native-speech-config.cjs) · [Reconocimiento en el dispositivo](https://developer.apple.com/documentation/speech/sfspeechrecognitionrequest/requiresondevicerecognition).
- En la copia local, cuando se autorice la instalación, ejecutar desde `artifacts/go-app-mobile` el comando de abajo. Introducir el identificador de desarrollo aprobado cuando Expo lo solicite, seleccionar el iPhone y firmar con el equipo autorizado. La bandera habilita únicamente el diálogo de GO IA general en el binario iOS con reconocimiento local. Usar la URL HTTPS de DEV verificada. Las credenciales y los límites del motor central se mantienen en el servidor. La prueba con el motor real y cualquier gasto requieren autorización específica.

```sh
GO_REQUIRE_NATIVE_SPEECH=1 EXPO_PUBLIC_GO_VOICE_DIALOGUE_ENABLED=true EXPO_PUBLIC_API_URL="$GO_DEV_API_URL" pnpm exec expo run:ios --device --port "$GO_VOICE_DEV_PORT"
```

Expo Go incorpora bibliotecas nativas fijas. El paquete JavaScript y la bandera no pueden registrar `ExpoSpeechRecognition` en la app de Expo Go. Pasar audio grabado a un servicio remoto sería una arquitectura diferente y requeriría autorizar procesamiento, costes y cambios de backend. Esta corrección no utiliza esa vía. [Límites de Expo Go](https://docs.expo.dev/develop/development-builds/faq/).

## Instalación interna EAS desde Windows o Codex Cloud

El perfil `voice-ios-dev` genera una app iOS interna **GO IA Voz · DEV**, con su propio identificador y esquema. Compila en Release con JavaScript incluido y actualizaciones OTA deshabilitadas. El dominio y la API quedan fijados al servicio `goapp-api` de Railway `desarrollo`. El perfil de Espacios sigue con su configuración original. Railway identificó el dominio de DEV y un despliegue correcto desde `desarrollo`. El proxy de Codex Cloud bloqueó la comprobación HTTP directa; la disponibilidad del motor para el ADMIN de prueba se comprueba desde el piloto.

### Comprobaciones de cuenta y firma

1. En tu equipo, ejecuta `npx --yes eas-cli@latest whoami`. Si indica que no hay sesión, usa `npx --yes eas-cli@latest login` con la cuenta de Expo autorizada para GO APP. En el panel de Expo de esa cuenta, abre el uso o facturación y confirma que queda al menos una compilación iOS gratuita. La cuota publicada no acredita el saldo de la cuenta. [Expo](https://expo.dev/accounts) · [Cuotas](https://expo.dev/pricing).
2. En Apple Developer, selecciona el equipo autorizado para GO APP y verifica la membresía activa. Confirma el identificador de app de prueba terminado en `.voice.dev` y la disponibilidad de un certificado de distribución y un perfil ad hoc vigentes que correspondan a ese identificador e incluyan el UDID del iPhone. No compartas contraseñas, códigos 2FA ni claves. [Cuenta Apple Developer](https://developer.apple.com/account/) · [Distribución interna](https://docs.expo.dev/build/internal-distribution/).
3. En el proyecto Expo aprobado, identifica propietario, slug e ID de proyecto. Configura los cuatro valores de identidad mostrados abajo también como variables de visibilidad **Plain text** en el entorno EAS `development` de ese proyecto para que estén disponibles en el trabajador remoto. Los nombres se reservan al piloto de voz. Usa un proyecto con los enlaces de instalación restringidos al equipo, o revisa esa opción con su propietario si aún están accesibles sin sesión. [Variables EAS](https://docs.expo.dev/eas/environment-variables/) · [Acceso a builds internos](https://docs.expo.dev/build/internal-distribution/).

`eas whoami` devolvió `Not logged in` en Codex Cloud. La cuenta, la cuota y la firma del usuario quedan por confirmar en sus paneles. Si el iPhone todavía no figura entre los dispositivos, el titular autorizado puede ejecutar `npx --yes eas-cli@latest device:create` desde la copia del piloto y abrir en Safari del iPhone el enlace de registro. Registrar el dispositivo y actualizar el perfil ad hoc son pasos distintos. Si la firma, el identificador o el perfil faltan, Nelson debe autorizar esa preparación antes de intentar compilar.

### Preparar y compilar en una copia aparte

Desde PowerShell, con Node.js 22.13 o posterior y pnpm, clona la rama del PR #81 en una carpeta nueva. Las variables sirven solo a esta consola. Sustituye los cuatro textos por los valores comprobados y mantén esos mismos valores en el entorno de Expo indicado arriba. [Requisitos de Expo SDK 58](https://docs.expo.dev/versions/v58.0.0/).

```powershell
git clone --single-branch --branch codex/pc3-919-voz-local https://github.com/goappdev01/goapp.git goapp-voz-dev
Set-Location goapp-voz-dev
pnpm --filter ./artifacts/go-app-mobile... install --frozen-lockfile --ignore-scripts
Set-Location artifacts\go-app-mobile

$env:GO_VOICE_EAS_OWNER = '<propietario-del-proyecto-en-Expo>'
$env:GO_VOICE_EAS_SLUG = '<slug-del-proyecto-en-Expo>'
$env:GO_VOICE_EAS_PROJECT_ID = '<ID-del-proyecto-en-Expo>'
$env:GO_VOICE_IOS_BUNDLE_IDENTIFIER = '<identificador-iOS-autorizado-terminado-en-.voice.dev>'
$profile = (Get-Content eas.json -Raw | ConvertFrom-Json).build.'voice-ios-dev'
$profile.env.PSObject.Properties | ForEach-Object { Set-Item "Env:$($_.Name)" $_.Value }
$env:EXPO_NO_CAPABILITY_SYNC = '1'

npx --yes eas-cli@latest project:info
npx --yes eas-cli@latest device:list
Invoke-RestMethod "$env:EXPO_PUBLIC_API_URL/healthz"
```

Antes de iniciar la compilación, exige el proyecto Expo esperado, la cuenta y cuota comprobadas, firma ad hoc válida y respuesta `status: ok` de DEV. Si alguno falta, detenerse. La bandera de sincronización evita cambios automáticos de capacidades en Apple. Ejecuta una sola compilación con la firma ya aprobada. [Capacidades iOS en EAS](https://docs.expo.dev/build-reference/ios-capabilities/).

```powershell
npx --yes eas-cli@latest build --platform ios --profile voice-ios-dev --non-interactive --freeze-credentials
```

### Instalar y probar en el iPhone

1. Espera el estado terminado en Expo y abre **Install** o el QR en Safari del iPhone registrado. Identifica el icono **GO IA Voz · DEV** separado de GO y Expo Go.
2. Entra con un ADMIN autorizado de DEV y concede el permiso de micrófono y el consentimiento de envío. Usa únicamente datos sintéticos y prueba turnos reales solo si Nelson ya autorizó el consumo del piloto.
3. Pulsa una vez la cara dorada, haz dos preguntas consecutivas y comprueba que GO vuelva a escuchar después de cada respuesta. Interrumpe una respuesta con GO. Pulsa **Terminar diálogo** y verifica que cese la escucha. Registrar SHA, iOS y resultado sin grabar audio personal. [Instalación en iPhone con EAS](https://docs.expo.dev/tutorial/eas/ios-development-build-for-devices/).

## Verificación y comprobación física

La verificación con adaptadores sintéticos cubre dos turnos consecutivos con una sola pulsación inicial, uso exclusivo del resultado final, reapertura tras finalizar la lectura, cancelación, interrupción que espera la liberación del audio, ausencia del reconocedor, fallo del motor, dictado escrito y confirmación de reservas. La inspección de la configuración Expo con el plugin existente verifica `NSMicrophoneUsageDescription`, `NSSpeechRecognitionUsageDescription` y la versión 58.0.1. El entorno Linux puede comprobar el paquete JavaScript. La compilación nativa requiere Xcode en un Mac local o en EAS. La instalación y la escucha real se comprueban en el iPhone.

**Prueba física pendiente.** En el binario autorizado del PR, usar un ADMIN de DEV y datos sintéticos. Probar con dos intervenciones consecutivas sin teclado ni Enviar; comprobar la pausa al dejar de hablar, la respuesta audible y la reapertura del micrófono. Durante una respuesta, pulsar GO y hablar de nuevo. Pulsar Terminar diálogo y verificar que no quede escucha. Repetir con micrófono denegado, voz del sistema en español/inglés y salida a segundo plano. Verificar el reconocimiento local en modo avión por separado del motor central, que necesita conexión. Registrar el SHA servido y el dispositivo usado sin guardar audio ni transcripciones personales.
