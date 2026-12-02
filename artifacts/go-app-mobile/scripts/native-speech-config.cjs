// Optional during Expo Go development; mandatory for an explicitly requested native voice build.
function withNativeSpeechRecognition(config, { resolvePackage = require.resolve, required = process.env.GO_REQUIRE_NATIVE_SPEECH === "1" } = {}) {
  try { resolvePackage("expo-speech-recognition/package.json"); }
  catch {
    if (required) throw Error("Falta expo-speech-recognition 58.0.1. Instala el lockfile en una copia de compilación independiente antes de generar la app nativa de GO.");
    return config;
  }
  const plugins = config.plugins ?? [];
  if (plugins.some(plugin => (Array.isArray(plugin) ? plugin[0] : plugin) === "expo-speech-recognition")) return config;
  return { ...config, plugins: [...plugins, ["expo-speech-recognition", {
    microphonePermission: "Permite que GO escuche lo que le dictas al pulsar el micrófono.",
    speechRecognitionPermission: "Permite el reconocimiento de voz de GO.",
    androidSpeechServicePackages: ["com.google.android.googlequicksearchbox", "com.google.android.as"],
  }]] };
}
module.exports = { withNativeSpeechRecognition };
