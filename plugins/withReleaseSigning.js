'use strict';

/**
 * Конфиг-плагин безопасности и release-подписи HDrezka Air:
 * 1. Отключает `android:allowBackup="false"` в AndroidManifest.xml.
 * 2. Добавляет `signingConfigs.release` из переменных окружения (`AIR_KEYSTORE_PATH`,
 *    `AIR_KEYSTORE_PASSWORD`, `AIR_KEY_ALIAS`, `AIR_KEY_PASSWORD`).
 * 3. Назначает `signingConfig signingConfigs.release` СТРОГО внутри `buildTypes.release`,
 *    никогда не затрагивая `buildTypes.debug`.
 */

const { withAndroidManifest, withAppBuildGradle } = require('@expo/config-plugins');

const MARKER = '// @generated withReleaseSigning';

function applyReleaseSigningToGradle(contents) {
  if (contents.includes(MARKER)) {
    return contents;
  }

  const releaseSigningBlock = [
    `        ${MARKER}`,
    '        release {',
    '            def ksPath = System.getenv("AIR_KEYSTORE_PATH")',
    '            if (ksPath && file(ksPath).exists()) {',
    '                storeFile file(ksPath)',
    '                storePassword System.getenv("AIR_KEYSTORE_PASSWORD")',
    '                keyAlias System.getenv("AIR_KEY_ALIAS")',
    '                keyPassword System.getenv("AIR_KEY_PASSWORD")',
    '            } else {',
    '                storeFile signingConfigs.debug.storeFile',
    '                storePassword signingConfigs.debug.storePassword',
    '                keyAlias signingConfigs.debug.keyAlias',
    '                keyPassword signingConfigs.debug.keyPassword',
    '            }',
    '        }',
  ].join('\n');

  let updated = contents.replace(
    /(signingConfigs\s*\{\s*\n\s*debug\s*\{[\s\S]*?\n\s*\})/,
    `$1\n${releaseSigningBlock}`
  );

  // Точечная замена СТРОГО внутри блока `buildTypes { ... release { ... } }`,
  // чтобы `buildTypes.debug` гарантированно оставался на `signingConfigs.debug`.
  updated = updated.replace(
    /(buildTypes\s*\{[\s\S]*?\n\s*release\s*\{[\s\S]*?)signingConfig\s+signingConfigs\.debug/,
    '$1signingConfig signingConfigs.release'
  );

  return updated;
}

const withReleaseSigning = (config) => {
  config = withAndroidManifest(config, (mod) => {
    const app = mod.modResults.manifest.application?.[0];
    if (app?.$) {
      app.$['android:allowBackup'] = 'false';
    }

    return mod;
  });

  config = withAppBuildGradle(config, (mod) => {
    if (mod.modResults.language !== 'groovy') {
      return mod;
    }

    mod.modResults.contents = applyReleaseSigningToGradle(mod.modResults.contents);

    return mod;
  });

  return config;
};

withReleaseSigning.applyReleaseSigningToGradle = applyReleaseSigningToGradle;

module.exports = withReleaseSigning;
