import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  HDREZKA_MIRROR_EMAIL,
  HDREZKA_RULES_URL,
  validateMirrorForAuth,
} from '../src/air/compliance/serviceRules';
import { AIR_FEATURES, DEFAULT_PERFORMANCE_PROFILE } from '../src/air/config/airConfig';

describe('HDrezka Air compliance & config', () => {
  it('disables video downloads and Firebase sync by default', () => {
    assert.equal(AIR_FEATURES.enableVideoDownloads, false);
    assert.equal(AIR_FEATURES.enableFirebaseSync, false);
    assert.equal(AIR_FEATURES.requireHttpsForAuth, true);
    assert.equal(DEFAULT_PERFORMANCE_PROFILE, 'auto');
  });

  it('exposes official service rules and mirror email constants', () => {
    assert.equal(HDREZKA_RULES_URL, 'https://hdrezka.cm/rules/');
    assert.equal(HDREZKA_MIRROR_EMAIL, 'mirror@hdrezka.org');
  });

  it('allows valid HTTPS mirror URLs and strips trailing slashes', () => {
    const result = validateMirrorForAuth('  https://hdrzk.org///  ');
    assert.equal(result.valid, true);
    assert.equal(result.normalizedUrl, 'https://hdrzk.org');
  });

  it('rejects insecure HTTP mirrors for authentication', () => {
    const result = validateMirrorForAuth('http://hdrezka.tv');
    assert.equal(result.valid, false);
    assert.equal(result.reason, 'insecure_http');
  });

  it('rejects empty and malformed mirror URLs', () => {
    assert.deepEqual(validateMirrorForAuth('   '), { valid: false, reason: 'empty' });
    assert.deepEqual(validateMirrorForAuth('not-a-url'), { valid: false, reason: 'invalid_url' });
  });
});
