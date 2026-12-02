const path = require('node:path');
const { withDangerousMod } = require('expo/config-plugins');
const { applyNativeCapturePatch } = require('./patch.cjs');

module.exports = function withGoSpaceNativeFrameAnalysis(config) {
  // Explicit opt-in; regular Expo Go manifests and all other builds remain unpatched.
  if (process.env.GO_SPACES_NATIVE_CAPTURE !== '1') return config;
  let next = { ...config, extra: { ...config.extra, goSpacesNativeCaptureRequested: 1 } };
  const patch = async cfg => {
    // pnpm can share the dependency's physical files across local worktrees. Never patch those.
    if (process.env.EAS_BUILD !== 'true')
      throw Error('GO native capture patches camera sources only inside the isolated EAS Build workspace; local dependencies were not modified');
    const root = path.dirname(require.resolve('expo-camera/package.json', { paths: [cfg.modRequest.projectRoot] }));
    applyNativeCapturePatch(root);
    return cfg;
  };
  return withDangerousMod(withDangerousMod(next, ['ios', patch]), ['android', patch]);
};
