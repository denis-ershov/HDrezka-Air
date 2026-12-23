import assert from 'node:assert/strict';
import test from 'node:test';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const withReleaseSigning = require('../plugins/withReleaseSigning.js');

const SAMPLE_EXPO_BUILD_GRADLE = `
android {
    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            signingConfig signingConfigs.debug
            minifyEnabled true
        }
    }
}
`;

test('withReleaseSigning keeps buildTypes.debug on signingConfigs.debug and sets buildTypes.release to signingConfigs.release', () => {
  const result: string = withReleaseSigning.applyReleaseSigningToGradle(SAMPLE_EXPO_BUILD_GRADLE);

  assert.ok(result.includes('// @generated withReleaseSigning'), 'should add generated marker');
  assert.ok(result.includes('AIR_KEYSTORE_PATH'), 'should configure release keystore from env');

  const debugBlockMatch = result.match(/buildTypes\s*\{\s*debug\s*\{([\s\S]*?)\}/);
  const releaseBlockMatch = result.match(/buildTypes\s*\{[\s\S]*?\n\s*release\s*\{([\s\S]*?)\}/);

  assert.ok(debugBlockMatch, 'buildTypes.debug block should exist');
  assert.ok(releaseBlockMatch, 'buildTypes.release block should exist');

  assert.ok(
    debugBlockMatch[1].includes('signingConfig signingConfigs.debug'),
    `buildTypes.debug must use signingConfigs.debug, got:\n${debugBlockMatch[1]}`
  );
  assert.ok(
    !debugBlockMatch[1].includes('signingConfigs.release'),
    'buildTypes.debug must NEVER use signingConfigs.release'
  );
  assert.ok(
    releaseBlockMatch[1].includes('signingConfig signingConfigs.release'),
    `buildTypes.release must use signingConfigs.release, got:\n${releaseBlockMatch[1]}`
  );
});
