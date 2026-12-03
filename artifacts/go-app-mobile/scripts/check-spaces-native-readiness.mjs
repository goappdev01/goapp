#!/usr/bin/env node
/** Local inventory only: no EAS build, login, registration, credential generation or network request. */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(new URL('../package.json', import.meta.url));
const app = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8')).expo;
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const eas = JSON.parse(readFileSync(new URL('../eas.json', import.meta.url), 'utf8'));
let devClient = null;
try { devClient = require('expo-dev-client/package.json').version; } catch { /* Missing dependency is explicit. */ }
const blockers = [];
const profile = eas.build?.['spaces-development'];
if (!/^https:\/\/[^\s]+\/api$/.test(profile?.env?.EXPO_PUBLIC_API_URL ?? ''))
  blockers.push('authorised HTTPS API base is not configured in the native build profile');
if (!devClient) blockers.push('expo-dev-client compatible dependency is not installed');
if (!app.ios?.bundleIdentifier) blockers.push('authorised development iOS bundle identifier is not configured');
if (!app.extra?.eas?.projectId) blockers.push('authorised existing EAS project ID is not configured');
blockers.push('available EAS account build quota is not verified');
blockers.push('authorised Apple membership, signing certificate, provisioning profile and iPhone UDID are not verified');
console.log(JSON.stringify({ nativeSource: 'implementation_candidate', cameraVersion: require('expo-camera/package.json').version,
  expoVersion: require('expo/package.json').version, devClientVersion: devClient,
  sourceCompilation: pkg.expo?.autolinking, profile: 'spaces-development',
  profileConfigured: !!profile, publicApiConfigured: !!profile?.env?.EXPO_PUBLIC_API_URL,
  runtimeUnchangedInExpoGo: true,
  readyToStartBuild: blockers.length === 0, blockers, actionsExecuted: [],
  note: 'This check never starts a build or proves native compilation or device behaviour.' }, null, 2));
