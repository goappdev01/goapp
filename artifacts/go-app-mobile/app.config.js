const { hostname } = require("node:os");
const { withNativeSpeechRecognition } = require("./scripts/native-speech-config.cjs");

const EXPO_GO_MACHINES = {
  "DESKTOP-CES4UCF": "RAÚL — PC1",
  "DESKTOP-D05P009": "TESO — PC2",
};

// Expo CLI sets RCT_METRO_PORT to its resolved port before serving manifests.
// Change only the Expo Go display name; retain the app/project identity.
module.exports = ({ config }) => {
  const voiceDevBuild = process.env.EXPO_PUBLIC_GO_VOICE_DEV_BUILD === "1" || process.env.EAS_BUILD_PROFILE === "voice-ios-dev";
  if (voiceDevBuild) {
    let authorizedApi;
    try { authorizedApi = new URL(process.env.GO_AUTHORIZED_DEV_API_URL); } catch {}
    if (!authorizedApi || authorizedApi.protocol !== "https:" || authorizedApi.pathname !== "/api"
      || authorizedApi.username || authorizedApi.password || authorizedApi.search || authorizedApi.hash
      || process.env.EXPO_PUBLIC_API_URL !== authorizedApi.href
      || process.env.EXPO_PUBLIC_DOMAIN !== authorizedApi.hostname
      || process.env.EXPO_PUBLIC_GO_VOICE_DEV_BUILD !== "1"
      || process.env.EXPO_PUBLIC_GO_VOICE_DIALOGUE_ENABLED !== "true"
      || process.env.GO_SPACES_NATIVE_CAPTURE === "1") {
      throw Error("El piloto de voz requiere el perfil voice-ios-dev y el dominio verificado de desarrollo.");
    }

    const owner = process.env.GO_VOICE_EAS_OWNER?.trim();
    const slug = process.env.GO_VOICE_EAS_SLUG?.trim();
    const projectId = process.env.GO_VOICE_EAS_PROJECT_ID?.trim();
    const bundleIdentifier = process.env.GO_VOICE_IOS_BUNDLE_IDENTIFIER?.trim();
    if (!owner || !slug || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(projectId ?? "")
      || !/^(?:[a-z0-9][a-z0-9-]*\.)+voice\.dev$/i.test(bundleIdentifier ?? "")) {
      throw Error("Configura el propietario, slug e ID del proyecto EAS autorizado y un identificador iOS propio terminado en .voice.dev.");
    }

    return withNativeSpeechRecognition({
      ...config,
      name: "GO IA Voz · DEV",
      owner,
      slug,
      scheme: "go-app-voice-dev",
      ios: { ...config.ios, bundleIdentifier },
      extra: { ...config.extra, eas: { ...config.extra?.eas, projectId } },
      updates: { ...config.updates, enabled: false },
    }, { required: true });
  }

  config = withNativeSpeechRecognition(config);
  if (process.env.GO_SPACES_NATIVE_CAPTURE === "1") {
    // Only the authorised native development build opts into source compilation.
    config = { ...config, plugins: [...(config.plugins ?? []), "./modules/go-space-capture-native/plugin/index.cjs"] };
  }
  const port = process.env.RCT_METRO_PORT;
  // The launcher may set a process-local Expo Go label without changing app identity.
  const localName = (port === "8088" || port === "8089" || port === "8090")
    ? process.env.GO_EXPO_DISPLAY_NAME?.trim()
    : undefined;
  if (localName) {
    return { ...config, name: localName };
  }
  const machine = EXPO_GO_MACHINES[hostname().toUpperCase()];
  if (machine && (port === "8088" || port === "8089" || port === "8090")) {
    return { ...config, name: `GO APP ${port} ${machine}` };
  }
  const name = port === "8088"
    ? "GO App · COLA TERMINADA · 8088"
    : port === "8089"
      ? "GO App · COMPROBACIONES · 8089"
      : undefined;
  return name ? { ...config, name } : config;
};
