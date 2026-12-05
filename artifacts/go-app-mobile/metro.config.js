// Avoid recurrent EMFILE bursts in the isolated Windows 8089 process only.
require("../../tools/metro-sync/windows-io-budget.cjs").installWindowsMetroIoBudget({
  onPressure: ({ limit }) => console.info("[GO Metro 8089] Concurrent file I/O limited to " + limit),
});

const { getDefaultConfig } = require("expo/metro-config");

// Expo handles workspace resolution and pnpm support automatically.
const config = getDefaultConfig(__dirname);

// Keep SVG files available as static image assets on web.
if (!config.resolver.assetExts.includes("svg")) {
  config.resolver.assetExts.push("svg");
}

// Isolated PC1 presentation adapter. Other ports never expose local private model files.
const originalEnhanceMiddleware = config.server.enhanceMiddleware;
config.server.enhanceMiddleware = (middleware, server) => {
  const next = originalEnhanceMiddleware ? originalEnhanceMiddleware(middleware, server) : middleware;
  if (String(process.env.RCT_METRO_PORT) !== "8089") return next;
  const { createLocalSpaceModelMiddleware } = require("./scripts/local-space-model-server.cjs");
  const localModels = createLocalSpaceModelMiddleware();
  return (req, res, finish) => localModels(req, res, () => next(req, res, finish));
};

module.exports = require("../../tools/metro-sync/build-info.cjs").withBuildInfo(config, __dirname);
