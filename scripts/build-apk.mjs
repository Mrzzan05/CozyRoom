import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const androidDir = path.join(rootDir, 'android');
const releasesDir = path.join(rootDir, 'releases');

const pkg = JSON.parse(
  fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'),
);
const version = pkg.version || '0.1.0';
const labelArg = process.argv[2]?.trim();
const tagSuffix = labelArg ? `-${labelArg.replace(/[^a-zA-Z0-9._-]/g, '-')}` : '';

function runStep(label, command, args, cwd) {
  console.log(`\n[android:apk] ${label}...`);
  const result = spawnSync(command, args, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.status !== 0) {
    console.error(`[android:apk] Failed at step: ${label}`);
    process.exit(result.status ?? 1);
  }
}

runStep('Syncing web bundle & Capacitor Android project', 'npm', ['run', 'android:sync'], rootDir);

const gradlew = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
const gradleArgs = [':app:assembleDebug', '--no-daemon'];

function appendProxyArgs(envValue, scheme) {
  if (!envValue) return;
  try {
    const parsed = new URL(envValue.includes('://') ? envValue : `http://${envValue}`);
    if (parsed.hostname) {
      gradleArgs.push(`-D${scheme}.proxyHost=${parsed.hostname}`);
      if (parsed.port) {
        gradleArgs.push(`-D${scheme}.proxyPort=${parsed.port}`);
      }
    }
  } catch {
    // Ignore malformed proxy env strings
  }
}

appendProxyArgs(process.env.HTTP_PROXY || process.env.http_proxy, 'http');
appendProxyArgs(
  process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy,
  'https',
);

runStep('Building Android Debug APK via Gradle', gradlew, gradleArgs, androidDir);

const builtApk = path.join(
  androidDir,
  'app',
  'build',
  'outputs',
  'apk',
  'debug',
  'app-debug.apk',
);

if (!fs.existsSync(builtApk)) {
  console.error(`[android:apk] Expected APK not found at: ${builtApk}`);
  process.exit(1);
}

fs.mkdirSync(releasesDir, { recursive: true });
const outName = `CozyRoom-v${version}${tagSuffix}-debug.apk`;
const outPath = path.join(releasesDir, outName);
fs.copyFileSync(builtApk, outPath);

const sizeMb = (fs.statSync(outPath).size / (1024 * 1024)).toFixed(2);
console.log(`\n[android:apk] Ready: ${outPath} (${sizeMb} MB)`);
