#!/usr/bin/env node
/**
 * Builds Android APK(s) for sergPlayer.
 * Usage:
 *   node tools/build-android.mjs [--full | --clean] [--debug]
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const ANDROID_DIR = path.join(ROOT_DIR, 'android');
const ASSETS_DIR = path.join(ANDROID_DIR, 'app', 'src', 'main', 'assets');
const WWW_DIR = path.join(ASSETS_DIR, 'www');
const MY_TV_APP_DIR = path.join(ROOT_DIR, 'MyTVApp');

const args = process.argv.slice(2);
const variant = args.includes('--clean') ? '--clean' : '--full';
const isDebug = args.includes('--debug');
const gradleTask = isDebug ? 'assembleDebug' : 'assembleRelease';

function run(cmd, cmdArgs, cwd, extraEnv = {}) {
  console.log(`[android] > ${cmd} ${cmdArgs.join(' ')}`);
  execFileSync(cmd, cmdArgs, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, ...extraEnv },
  });
}

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const dstPath = path.join(dst, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, dstPath);
    } else {
      fs.copyFileSync(srcPath, dstPath);
    }
  }
}

function readVersion() {
  const raw = fs.readFileSync(path.join(ROOT_DIR, 'app', 'public', 'appinfo.json'), 'utf8');
  return JSON.parse(raw).version || '4.6.47';
}

function main() {
  // 1. Build web app + embedded modules directly into android/app/src/main/assets/www/
  run('node', ['tools/package-variants.mjs', variant, '--export-www', 'android/app/src/main/assets/www'], ROOT_DIR);

  // 2. Copy service files for embedded Node.js runtime
  const serviceAssetsDir = path.join(ASSETS_DIR, 'service');
  fs.rmSync(serviceAssetsDir, { recursive: true, force: true });
  fs.mkdirSync(serviceAssetsDir, { recursive: true });
  for (const name of ['phone-service.js', 'phone.html', 'account.html', 'isrg-root-x1.pem']) {
    const src = path.join(ROOT_DIR, 'service', name);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(serviceAssetsDir, name));
    }
  }
  const avatarsSrc = path.join(ROOT_DIR, 'service', 'avatars');
  if (fs.existsSync(avatarsSrc)) {
    const avatarsDst = path.join(serviceAssetsDir, 'avatars');
    fs.mkdirSync(avatarsDst, { recursive: true });
    for (const file of fs.readdirSync(avatarsSrc)) {
      if (file.endsWith('.png')) fs.copyFileSync(path.join(avatarsSrc, file), path.join(avatarsDst, file));
    }
  }

  // 3. Ensure JAVA_HOME / ANDROID_HOME for local Windows setup
  const env = {};
  if (!process.env.JAVA_HOME && fs.existsSync('D:\\Android\\jdk-17')) {
    env.JAVA_HOME = 'D:\\Android\\jdk-17';
  }
  if (!process.env.ANDROID_HOME && fs.existsSync('D:\\Android\\Sdk')) {
    env.ANDROID_HOME = 'D:\\Android\\Sdk';
  }

  const gradlew = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
  run(gradlew, [gradleTask], ANDROID_DIR, env);

  // 4. Copy resulting APKs to workspace root
  const version = readVersion();
  const flavorSuffix = variant === '--clean' ? 'clean' : 'full';
  const buildKind = isDebug ? 'debug' : 'release';
  const outDir = path.join(ANDROID_DIR, 'app', 'build', 'outputs', 'apk', buildKind);
  if (fs.existsSync(outDir)) {
    const apks = fs.readdirSync(outDir).filter((f) => f.endsWith('.apk'));
    for (const apk of apks) {
      let archTag = 'universal';
      if (apk.includes('arm64-v8a')) archTag = 'arm64';
      else if (apk.includes('armeabi-v7a')) archTag = 'armv7';
      else if (apk.includes('x86_64')) archTag = 'x86_64';
      else if (apk.includes('x86')) archTag = 'x86';
      const targetName = `com.serg4.player_${version}_${flavorSuffix}_android_${archTag}.apk`;
      fs.copyFileSync(path.join(outDir, apk), path.join(ROOT_DIR, targetName));
      console.log(`[android] Created ${targetName}`);
    }
  }
}

main();
