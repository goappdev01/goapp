# PC2: dictado directo y audio nativo de GO · 2 de diciembre de 2026

## Causa del dictado no disponible

La base usa Expo 58.0.19. Tiene expo-speech 58.0.3 para **leer texto**, y expo-audio para grabar/reproducir; ninguno transcribe voz. El inventario instalado y pnpm-lock de partida no contienen expo-speech-recognition. El adaptador buscaba ExpoSpeechRecognition, ausente de Expo Go; el micrófono de Notas consultaba además la transcripción del backend de reservas. Un servicio remoto desactivado producía el mensaje de dictado no configurado aunque el permiso del micrófono fuese correcto.

[Expo documenta que Expo Go solo ejecuta las bibliotecas nativas incluidas](https://docs.expo.dev/workflow/customizing/). [expo-speech es salida de texto a voz](https://docs.expo.dev/versions/latest/sdk/speech/). Recargar JavaScript o conceder permisos no incorpora un módulo nativo al binario de Expo Go.

## Dictado implementado

useBookingVoice admite directRecognition: { locale }. Notas y Compras lo usan para solicitar escucha directa en una app nativa; en web se conserva SpeechRecognition del navegador. La ruta directa no consulta capacidades de reservas, no graba un archivo y no sube audio. Se conserva el transporte anterior para sus consumidores existentes que no optan por esta ruta.

El adaptador reutiliza ExpoSpeechRecognition mediante requireOptionalNativeModule. Distingue Expo Go, módulo ausente, reconocedor del sistema ausente, ejecución local no disponible y fallo al consultar el entorno. El permiso se pide solo al pulsar el micrófono. Se fuerza requiresOnDeviceRecognition:true y recordingOptions.persist:false, sin motor remoto alternativo ni descarga automática de modelos. En Android 13+ se comprueba que el idioma exacto figure entre los modelos instalados; Android 12 con soporte local usa el modo nativo obligatorio, ya que la consulta de modelos no está disponible en esa API. Un error del sistema no genera texto inventado.

La sesión devuelve únicamente un resultado final, limpia sus listeners y limita esperas de inicio/finalización a 10 segundos. Cerrar la vista, cambiar identidad o pasar a segundo plano cancela la sesión. Los permisos, el idioma ausente, el micrófono ocupado y la interrupción tienen mensajes públicos y permiten seguir escribiendo. En iOS la ejecución local obligatoria pide únicamente micrófono: la [API del reconocedor distingue ese permiso del reconocimiento que puede usar servidores de Apple](https://github.com/jamsch/expo-speech-recognition#permissions).

El paquete fijado en package.json y pnpm-lock.yaml es **expo-speech-recognition 58.0.1**, cuyo [package.json primario](https://github.com/jamsch/expo-speech-recognition/blob/main/package.json) usa Expo 58, React Native 0.88 y React 19.3 en su entorno de desarrollo. app.config integra su plugin si está instalado y configura los textos de permiso y la visibilidad de servicios Android. GO_REQUIRE_NATIVE_SPEECH=1 obliga a que se resuelva la dependencia antes de una compilación destinada a voz; falla con una instrucción concreta si falta. No se ha instalado mediante los junctions de node_modules de los Metros activos.

## Audio real para el reproductor

El módulo local modules/go-speech-audio se registra como **GoSpeechAudio**, con este contrato:

- isAvailable(): boolean, síncrono; indica presencia/capacidad del puente, no certifica una voz física.
- synthesize({text,language,voice?}): Promise<{uri:string}>.
- cancel(): Promise<void>; rechaza la generación pendiente y elimina sus parciales.
- dispose(uri): Promise<void>; elimina solo archivos generados y registrados por esta instancia en su caché privada.

En iOS, AVSpeechSynthesizer.write genera PCM a un WAV privado. Se seleccionan voces Apple disponibles; se excluyen proveedores de terceros y voces personales. En Android, TextToSpeech.synthesizeToFile usa exclusivamente voces instaladas que declaran isNetworkConnectionRequired=false. La selección explícita de una voz incompatible falla; no se sustituye por una voz de red. La comprobación de idioma sigue el idioma y la voz seleccionados, sin iniciar instalaciones.

Ambos generan a la velocidad natural del sistema, con pitch 1. La velocidad posterior pertenece al reproductor. Al soltar el progreso, tocar una posición o usar ±15 segundos, se busca en el mismo archivo y continúa la reproducción desde el destino si este es anterior al final, también si estaba pausada o había terminado. Se conserva la velocidad elegida y la boca depende del estado real de reproducción, sin regenerar la síntesis ni llamar al proveedor. Una búsqueda pendiente cancelada o perteneciente a una fuente sustituida no puede reactivar su reproductor. El audio grabado web aplica la misma continuación sobre su elemento existente. No se fabrican duración, posición ni progreso a partir de caracteres: **expo-audio debe leerlos del archivo real**, y realizar la pausa y el desplazamiento por segundos sobre esa fuente.

Android respeta el límite nativo por solicitud: fragmenta sin recortar texto ni separar parejas UTF-16 y une el PCM real en un WAV completo. WavAssembler comprueba cabeceras, formato igual entre fragmentos, fotogramas completos y límites de archivo; no concatena cabeceras ni rellena audio supuesto. La unión se ejecuta fuera del hilo principal. Hay límite explícito de 100000 unidades de texto por solicitud y 512 MiB de PCM combinado en Android; excederlo produce error, sin truncamiento silencioso. iOS también limita explícitamente el texto a 100000 unidades. Son límites de recursos, no una promesa de duración.

Se usan nombres aleatorios dentro de la caché privada go-speech-audio. La cancelación, el fallo, la destrucción del módulo y la disposición liberan archivos según su propietario; el arranque retira restos de generación de esa caché. El wrapper debe cancelar al abandonar sesión/identidad y disponer cualquier URI recibida tarde o sustituida. El módulo no reproduce audio por sí mismo ni solicita micrófono para sintetizar. [Apple documenta la generación de buffers](https://developer.apple.com/documentation/avfaudio/avspeechsynthesizer/write(_:tobuffercallback:)); [Android limita la longitud por síntesis](https://developer.android.com/reference/android/speech/tts/TextToSpeech) y [declara si una voz necesita red](https://developer.android.com/reference/android/speech/tts/Voice#isNetworkConnectionRequired()). La validación sin red de la voz/OS concretos queda pendiente.

## Comprobaciones técnicas realizadas

- Suites dirigidas de reconocimiento, permisos, configuración, hooks y transporte anterior: correctas. Usan fixtures y no acreditan reconocimiento físico.
- Compilación y ejecución con javac/java de WavAssembler y SpeechTextChunks de producción: conservación exacta de texto largo/emoji, unión binaria de 20 minutos de PCM sintético, metadatos de longitud impar, rechazo de formatos distintos/truncamientos y borrado en cancelación. El PCM sintético comprueba estructura y bytes; no es una grabación ni una prueba de voz del teléfono.
- Instalación frozen aislada verificada por el coordinador en C:/Users/Usuario/AppData/Local/GO-IA-voice-lock-planning-20261202, con scripts ignorados y un único paquete nuevo descargado: expo-speech-recognition 58.0.1. No se ha instalado mediante los junctions de los Metros activos.
- Configuración real instalada: expo config --type prebuild y --type introspect terminan correctamente con GO_REQUIRE_NATIVE_SPEECH=1; se verifican NSSpeechRecognitionUsageDescription, el texto genérico de NSMicrophoneUsageDescription, RECORD_AUDIO y queries de com.google.android.googlequicksearchbox/com.google.android.as. El plugin instalado mantiene un identificador histórico 56.0.1 en createRunOncePlugin; package.json y la resolución real son 58.0.1. No se altera el paquete de terceros.
- Autolinking real de Expo SDK 58: SEARCH y RESOLVE descubren **expo-speech-recognition 58.0.1 y go-speech-audio 1.0.0** para android y apple, sin duplicados; la resolución devuelve las clases y los pods ExpoSpeechRecognition/GoSpeechAudio. [Ese directorio se descubre por defecto](https://docs.expo.dev/modules/autolinking/).
- TypeScript de la aplicación con --noEmit --incremental false: correcto en la copia PC2.

Se han revisado las declaraciones y llamadas de Expo Modules API contra los módulos SDK 58 instalados: Record/@Field, Promise, AsyncFunction, runOnQueue y los nombres registrados coinciden con ese contrato. Las llamadas AVSpeechSynthesizer.write y TextToSpeech.synthesizeToFile corresponden a las APIs primarias citadas; esta revisión de fuente no sustituye al compilador.

No se ha compilado Swift/Kotlin ni instalado un APK/IPA. PC2 dispone de Java 16 para las pruebas Java, sin Android SDK/Gradle/Kotlin ni Xcode verificados. Las pruebas anteriores no certifican la compilación nativa ni la duración de una lectura física.

## Dependencia de compilación nativa

Estas son instrucciones para una **copia independiente de compilación**, sin reutilizar los junctions de dependencias ni los puertos de los Metros activos. La instalación de dependencias se ha realizado únicamente en esa copia aislada, como se indica arriba. No se han ejecutado builds nativos, instalaciones de la app del teléfono, servicios nuevos ni EAS/servicios de pago en esta reparación.

1. Copiar el árbol de trabajo final y sus archivos package.json/pnpm-lock.yaml a una carpeta de compilación independiente. No copiar los junctions node_modules. El lockfile final contiene el pin exacto expo-speech-recognition 58.0.1. Instalar allí con pnpm install --frozen-lockfile. Esta operación descarga dependencias y corresponde a la preparación del entorno de compilación.
2. Configurar android.package y, para iOS, ios.bundleIdentifier propios del proyecto antes de generar la app. La base no los fija; esta reparación no inventa una identidad de aplicación o una firma. Conservar scheme, slug e identidad funcional de GO.
3. Establecer GO_REQUIRE_NATIVE_SPEECH=1 en ese proceso. Ejecutar pnpm exec expo config --type prebuild para comprobar que se resuelve el plugin. Ejecutar expo-modules-autolinking search/resolve para android y apple desde esa copia y confirmar ExpoSpeechRecognition y GoSpeechAudio. El módulo local de audio no necesita instalación npm adicional.
4. **Android local:** preparar Android Studio/SDK, herramientas y JDK compatibles con Expo SDK 58 según la [guía del entorno](https://docs.expo.dev/get-started/set-up-your-environment/). El Java 16 detectado no debe asumirse suficiente para el build. Con el teléfono autorizado por USB, ejecutar pnpm exec expo run:android --device --port 8092 desde la copia de compilación, usando un puerto libre dedicado. Esto genera y compila Android e instala la app propia; no abre Expo Go.
5. **iOS local:** usar un Mac con Xcode/CocoaPods y firma de desarrollo ya disponible; Windows no compila Xcode. En esa copia, con el iPhone conectado, ejecutar pnpm exec expo run:ios --device --port 8092. No contratar una compilación o una cuenta de pago para seguir estas instrucciones. Si la firma no está disponible, esa dependencia queda pendiente. [Expo describe los builds de depuración locales](https://docs.expo.dev/guides/local-app-development/).
6. Instalar y abrir esa compilación propia. Un cambio posterior de fuentes/módulos nativos exige reconstruir; recargar JS en Expo Go no basta. Mantener separados los datos y la sesión elegidos para QA; no migrar bases de datos.

## Comprobación física pendiente

En la app propia, autorizar micrófono al pulsar GO y dictar español desde Notas sin abrir el dictado del teclado. Verificar texto final una sola vez, edición manual conservada, rechazo de permiso, idioma/modelo ausente, doble pulsación, cerrar/reabrir, cambio de identidad y segundo plano. Repetir con red desactivada y documentar OS, idioma, voz y servicio nativo. No afirmar localidad verificada antes de esa prueba.

Para el reproductor, generar respuestas de 10 y 20 minutos reales con una voz instalada, confirmar duración leyendo el archivo y escuchar que 1x sea natural. Probar pausa/reanudación, ±15 segundos, arrastre a mitad/final y toque directo de la barra. Repetir desde pausa y tras terminar: al soltar antes del final debe continuar desde ese punto con la misma velocidad y el mismo archivo; tocar el final no debe reiniciar. Verificar el indicador dentro de ambos extremos de la barra. Probar cambio de velocidad, replay, cambio de respuesta, cierre y cambio de identidad durante la generación o una búsqueda pendiente. Comprobar que solo hay un audio activo, que los resultados tardíos no reaparecen y que los archivos privados se liberan al disponerlos. Expo Go debe seguir dando salida de voz/texto con sus límites explicados, sin fingir escucha directa o posición temporal.

## Comandos exactos de la verificación aislada

Desde C:/Users/Usuario/AppData/Local/GO-IA-voice-lock-planning-20261202/artifacts/go-app-mobile, con GO_REQUIRE_NATIVE_SPEECH=1 y CI=1 en ese proceso:

```powershell
node node_modules/expo/bin/cli config --type prebuild --json
node node_modules/expo/bin/cli config --type introspect --json
$voiceAutolinkCli = "C:/Users/Usuario/AppData/Local/GO-IA-voice-lock-planning-20261202/node_modules/.pnpm/expo-modules-autolinking@58.0.15_typescript@6.0.3/node_modules/expo-modules-autolinking/bin/expo-modules-autolinking.js"
$voiceProjectRoot = (Get-Location).Path
foreach ($voicePlatform in @("android", "apple")) {
  node $voiceAutolinkCli search --json --project-root $voiceProjectRoot --platform $voicePlatform
  node $voiceAutolinkCli resolve --json --project-root $voiceProjectRoot --platform $voicePlatform
}
```

Los comandos config inspeccionan la configuración; no ejecutan prebuild ni generan/compilan proyectos nativos. No se han cambiado package.json ni pnpm-lock.yaml durante esta verificación.

## Entrega compatible con Expo Go y comprobación del propietario

El propietario confirma que dispone solo de Windows y Expo Go. Por tanto, la escucha nativa y la línea temporal precisa de la lectura de GO no pueden validarse ni habilitarse en ese binario. Se conserva la lectura del sistema con controles compatibles y sin duraciones inventadas. La preparación nativa no equivale a un IPA/APK compilado o instalado. No se contrató una vía de compilación ni se cambiaron identificadores o firmas.

Checkpoint previo: 5fd7d2eeda64a9517eddfe63a971d4c5b5966867, refs/teso-recovery/central-ai/physical-fixes-20261202 y bundle privado main-before-fixes.bundle. Las 168 comprobaciones conjuntas y las 135 de Compras pasaron; TypeScript y diff-check correctos. Las pruebas nativas disponibles comprueban Java/WAV, autolinking y contratos; no acreditan compilación Swift/Kotlin ni voz física. No se realizaron inferencias de pago ni reservas de producción.

Comprobación de PC2 8088 tras recargar:

1. Ajustes muestra V.1; ADMIN puede copiar el SHA cargado y compararlo con la entrega.
2. Abrir Compras. Si hay divergencias, la pantalla Revisar las dos versiones conserva copias completas y muestra cada campo incompatible. Elegir conscientemente el valor de cada cantidad y confirmar; las cantidades no se suman. Cancelar/revisar no borra ninguna copia. Más permite compartir las copias conservadas por acción expresa del propietario. No se han leído ni resuelto los datos reales del iPhone/tablet desde PC2: el inspector perdió la conexión y no se extrajo almacenamiento. La resolución de sus cantidades reales requiere esa revisión física.
3. Elegir productos, volver a las órbitas e intentar entrar en Lista o Mis listas. La confirmación existente permite cancelar conservando la selección, guardar o descartarla expresamente; al guardar, cerrar y reabrir deben conservarse productos y cantidades.
4. Crear una nota propia de prueba con fecha futura, hora 16:45 y un aviso. Desde su GO escribir: Puedes cambiar esta nota a un día después manteniendo la misma hora. Revisar la fecha y reabrir: debe ser la misma ficha, misma hora y un solo aviso actualizado. Repetir desde GO central nombrando la nota; una búsqueda única permite después Cambiala a un día después y Deshaz el último cambio. Sin objetivo seguro se solicita aclaración, sin escritura.
5. Las acciones personales locales no se introducen en el historial del proveedor. Reservas conserva su motor, controles y estado de activación anteriores; no se habilita su ejecución por esta corrección.
6. En Expo Go comprobar que el aviso de voz distingue la limitación del binario del permiso de micrófono. No insistir en reinicios o permisos para intentar añadir un módulo que Expo Go no incluye.

En la futura compilación propia, comprobar la reproducción larga con texto/documento local de prueba y una voz instalada, sin elevar los límites de salida de IA ni provocar inferencias extensas solo para fabricar audio. El archivo debe existir antes de mostrar duración. Pausa, ±15 s y arrastre usan ese mismo archivo, mantienen la velocidad seleccionada y continúan desde el destino; ir al final no reinicia. Verificar la boca físicamente al escuchar, pausar, mover y cerrar.

Los comandos de configuración pueden usar CI solo en su proceso de comprobación. El Metro de desarrollo debe arrancar sin CI=1, que desactiva el seguimiento de archivos en Expo.
