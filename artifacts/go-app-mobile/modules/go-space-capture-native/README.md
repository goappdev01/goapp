# Captura nativa de GO Espacios — implementación candidata

Este adaptador amplía **la cámara existente de Expo**, sin abrir una segunda cámara ni sustituir la cola privada, el vídeo original, el visor o las incidencias. Está escrito para `expo-camera 58.0.12`, Expo 58 y React Native 0.88 presentes en este worktree.

## Qué está implementado

- Código Swift que añade `AVCaptureVideoDataOutput` a la misma `AVCaptureSession` después de que exista la salida de grabación. Examina a lo sumo dos fotogramas reales por segundo, en una cola separada. Usa la luminancia YUV de resolución reducida y descarta análisis tardío; no transmite imágenes por el puente.
- Código Kotlin con `CameraX ImageAnalysis`, `STRATEGY_KEEP_ONLY_LATEST`, ejecutor separado y cierre de cada `ImageProxy` incluso al descartar la muestra. Añade análisis al mismo grupo de `Preview` y `VideoCapture`. Si el hardware rechaza la combinación, conserva la grabación y notifica que el análisis no está disponible.
- Métricas reales de luz, bordes y cambio de imagen; marca temporal de cámara y número de secuencia. `imageChange` no es una medida de solapamiento: `overlapVerified` permanece `false`. La estabilidad/movimiento sigue viniendo del sensor actual del dispositivo, y no se inventa una malla ni cobertura.
- Contrato TypeScript y detección de capacidad del binario real. En Expo Go, que no contiene esta extensión, `nativeFrameAnalysisProps` devuelve un objeto vacío y no cambia la cámara.
- Plugin de prebuild optativo, protegido por `GO_SPACES_NATIVE_CAPTURE=1` y limitado al workspace efímero de EAS (`EAS_BUILD=true`). Rechaza prebuild local para no modificar archivos físicos de pnpm que puedan estar compartidos entre worktrees. Comprueba la versión y los anclajes exactos; prepara todos los cambios en memoria y falla si la dependencia ha cambiado o hay una aplicación parcial. Las pruebas aplican el plugin exclusivamente a copias temporales.

## Activación antes de una compilación autorizada

1. Ya se añade condicionalmente `./modules/go-space-capture-native/plugin/index.cjs` a `plugins` en el app config cuando `GO_SPACES_NATIVE_CAPTURE=1`; se conserva la lista existente. `eas.json` incluye el perfil `spaces-development` y la URL pública de la API oficial que ya utiliza Metro 8089. No contiene claves, no inicia ningún build ni crea otra autenticación. La sesión y los permisos siguen verificándose en el servidor.
2. Instalar la versión compatible de `expo-dev-client` mediante pnpm/Expo y conservar el lockfile. El SDK instalado recomienda `~58.0.15`; confirmar con `expo install` antes de instalar. No se ha instalado en esta intervención para conservar el entorno actual: Expo CLI puede cambiar su destino predeterminado al detectar esta dependencia. Cuando se instale, los arranques destinados a Expo Go deben usar explícitamente `expo start --go --lan --port 8089`; el binario nativo usará `--dev-client`. No reiniciar el Metro actual sólo para esta preparación.
3. Configurar el `bundleIdentifier` de desarrollo, proyecto/owner EAS y perfil; reutilizar identidades oficiales autorizadas. El archivo `eas.development.example.json` es un perfil preparado, no una cuenta ni un proyecto EAS creado.
4. El `package.json` configura `expo.autolinking.ios/android.buildFromSource=["expo-camera"]`, la opción documentada para que esa dependencia incluya el nuevo código en lugar de su binario precompilado. No se usa la variable no documentada `EXPO_USE_SOURCE`. La alternativa oficial para desactivar todos los precompilados iOS es `EXPO_USE_PRECOMPILED_MODULES=0`, innecesaria cuando basta con seleccionar la cámara. No se han cambiado versiones, certificados ni credenciales.
5. Antes de llamar a EAS Build, comprobar cuota gratuita, cuenta, privacidad del código y autorización para usar los certificados/perfiles. No enviar vídeos privados, ZIP de modelos, archivos temporales ni secretos con el contexto de build.
6. La captura guiada ya incluye `nativeFrameAnalysisProps` únicamente cuando el binario anuncia capacidad real. Su consumidor comprueba secuencia, tiempos monótonos, sensores de la misma dirección a ±0,4 s y retraso de entrega antes de añadir evidencia. Si no concuerdan los relojes, no se concede verde. El tiempo de cámara no se identifica con el tiempo del archivo de vídeo; esa correlación sigue pendiente de validación nativa.

## Qué NO está verificado

No hay compilación Swift/Kotlin ni ejecución en dispositivo de este código en PC1 Windows. Las pruebas de patch/contrato prueban generación determinista y rechazo seguro, no compatibilidad binaria. Antes de habilitarlo, ejecutar un build real y comprobar 4K/lente/orientación, seguridad de memoria, temperatura, carga CPU, vídeo continuo y ausencia de pérdida de fotogramas. El detector nativo trabaja sobre luma reducida; sus umbrales necesitan contrastarse con el núcleo JS y vídeos reales en el iPhone. No presentar verde nativo como operativo hasta esa validación.

Las áreas verdes de la guía son evidencia acumulada de calidad en direcciones medidas, no reconstrucción de superficies. No se implementa todavía correspondencia de características/flujo óptico ni calibración métrica. Los fotogramas nativos muestreados se liberan inmediatamente; no se usan servicios externos.

## EAS Build desde PC1 sin un Mac físico

EAS Build puede compilar iOS en la infraestructura macOS de Expo desde Windows. Para instalar en iPhone mediante distribución interna ad hoc se necesitan una membresía Apple Developer activa, identificador de app, certificado de distribución, perfil de aprovisionamiento y UDID del iPhone incluido. Reutilizar credenciales existentes sólo con autorización; no revocar ni generar certificados automáticamente.

Precios oficiales consultados el 02/12/2026: plan Free de Expo anuncia **15 builds iOS y 15 Android al mes**, cola de baja prioridad, coste de plan **0 USD**. Es una capacidad publicada; no se ha verificado la cuota disponible de la cuenta actual. Apple Developer Program publica **99 USD por año**, con importe local/impuestos según región, salvo cuenta ya inscrita o exención. El build no se ha iniciado ni se ha contratado plan alguno. Las credenciales y los perfiles que falten requieren intervención autorizada del propietario; su contraseña/2FA se introducen únicamente en el flujo oficial.

Fuentes oficiales:

- https://docs.expo.dev/build/setup/
- https://docs.expo.dev/guides/prebuilt-expo-modules/
- https://docs.expo.dev/build/internal-distribution/
- https://expo.dev/pricing
- https://developer.apple.com/programs/enroll/
- https://developer.apple.com/documentation/avfoundation/avcapturevideodataoutput
- https://developer.android.com/media/camera/camerax/analyze

Alternativa evaluada: VisionCamera ofrece una salida de fotogramas, pero introduciría otro motor de cámara y dependencias nativas nuevas. Esta propuesta reutiliza Expo Camera ya instalado y deja la integración optativa hasta comprobar el binario.
