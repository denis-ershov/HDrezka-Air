'use strict';

/**
 * Конфиг-плагин безопасности и release-подписи HDrezka Air:
 * 1. Отключает `android:allowBackup` в AndroidManifest.xml, чтобы сессионные cookies и MMKV
 *    не уходили в облачное резервное копирование Android.
 * 2. Подключает `signingConfigs.release` из переменных окружения (`AIR_KEYSTORE_PATH`,
 *    `AIR_KEYSTORE_PASSWORD`, `AIR_KEY_ALIAS`, `AIR_KEY_PASSWORD`) при их наличии,
 *    оставляя fallback на debug-ключ только для локальной разработки.
 */

const { withAndroidManifest, withAppBuildGradle } = require('@expo/config-plugins');

const MARKER = '// @generated withReleaseSigning';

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

    let contents = mod.modResults.contents;
    if (contents.includes(MARKER)) {
      return mod;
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

    contents = contents.replace(
      /(signingConfigs\s*\{\s*\n\s*debug\s*\{[\s\S]*?\n\s*\})/,
      `$1\n${releaseSigningBlock}`
    );

    contents = contents.replace(
      /(release\s*\{[\s\S]*?)signingConfig\s+signingConfigs\.debug/,
      '$1signingConfig signingConfigs.release'
    );

    mod.modResults.contents = contents;

    return mod;
  });

  return config;
};

module.exports = withReleaseSigning;
