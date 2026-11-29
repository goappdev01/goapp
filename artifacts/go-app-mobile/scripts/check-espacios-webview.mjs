import { createRequire } from 'node:module';

const fromApp = createRequire(new URL('../package.json', import.meta.url));
const expected = fromApp('./package.json').dependencies['react-native-webview'];

try {
  const wrapperPath = fromApp.resolve('expo/build/dom/webview/RNWebView');
  const fromExpo = createRequire(wrapperPath);
  const installed = fromExpo('react-native-webview/package.json').version;
  if (installed !== expected) {
    throw new Error(`Expected react-native-webview ${expected}, found ${installed}`);
  }
  console.log(`GO Espacios WebView ready: Expo resolves react-native-webview ${installed}`);
} catch (error) {
  console.error(`GO Espacios WebView unavailable: ${error.message}`);
  console.error('Run pnpm install --frozen-lockfile from the repository root, then restart this Metro.');
  process.exitCode = 1;
}
