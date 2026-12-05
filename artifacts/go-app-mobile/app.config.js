const { hostname } = require("node:os");
const { withNativeSpeechRecognition } = require("./scripts/native-speech-config.cjs");

const EXPO_GO_MACHINES = {
  "DESKTOP-CES4UCF": "RAÚL — PC1",
  "DESKTOP-D05P009": "TESO — PC2",
};

// Expo CLI sets RCT_METRO_PORT to its resolved port before serving manifests.
// Change only the Expo Go display name; retain the app/project identity.
module.exports = ({ config }) => {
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
