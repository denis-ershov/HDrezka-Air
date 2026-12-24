import assert from 'node:assert/strict';
import test from 'node:test';
import en from '../src/i18n/en';

const placeholders = (text: string) => (text.match(/{{[^{}]+}}/g) ?? []).sort();
for (const language of 'en ru uk es de fr pl be kk tr it pt'.split(' ')) {
  test(language + ' has every translation and preserves all placeholders', () => {
    const dictionary = require('../src/i18n/' + language).default;
    assert.deepEqual(Object.keys(dictionary).sort(), Object.keys(en).sort());
    for (const [key, value] of Object.entries(en)) {
      assert.ok(dictionary[key].trim(), key);
      assert.deepEqual(placeholders(dictionary[key]), placeholders(value), key);
    }
  });
}
