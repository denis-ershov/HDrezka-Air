import assert from 'node:assert/strict';
import test from 'node:test';

function stub(name: string, exports: object) {
  const filename = require.resolve(name);
  require.cache[filename] = { filename, loaded: true, exports } as NodeModule;
}

test('only active and fallback resources load initially, language change loads the requested bundle', async () => {
  let saved = 'de';
  stub('../src/util/Storage', {
    storage: { getConfigStorage: () => ({ loadString: () => saved, saveString: (_: string, next: string) => { saved = next; } }) },
  });
  const { initI18n, setLanguage } = require('../src/i18n');
  const { t } = require('../src/i18n/translate');
  const instance = await initI18n();
  assert.deepEqual(Object.keys(instance.store.data).sort(), ['de', 'ru']);
  assert.equal(require.cache[require.resolve('../src/i18n/es')], undefined);
  assert.equal(t('Home'), 'Startseite');
  await setLanguage('es');
  assert.equal(saved, 'es');
  assert.equal(t('Home'), 'Inicio');
  assert.ok(t('Air Active mode', { v0: 'LITE' }).includes('LITE'));
});

test('backup v1 restores old keys without credentials, v2 accepts progress, future formats fail closed', () => {
  stub('../src/config', { CONFIG_KEY_SECTIONS: { playerBufferTimeSetting: 'settingsPlayer' } });
  const { parseBackupFile, sanitizeConfig, sanitizeServiceConfig, getBackupSections } = require('../src/util/Backup/logic');
  const legacy = { app: 'lumen', version: 1, data: { settingsPlayer: { config: { playerBufferTime: 45, kidsPinHash: 'secret' } } } };
  const old = parseBackupFile(JSON.stringify(legacy));
  assert.deepEqual(sanitizeConfig(old.data.settingsPlayer.config, { playerBufferTimeSetting: undefined }), { playerBufferTimeSetting: 45 });
  assert.deepEqual(sanitizeServiceConfig({ userAgent: 'UA', cookies: 'secret' }), { userAgentNew: 'UA' });
  const current = parseBackupFile(JSON.stringify({ app: 'lumen', version: 2, data: { history: [], progress: [] } }));
  assert.deepEqual(getBackupSections(current.data), ['history', 'progress']);
  assert.equal(parseBackupFile(JSON.stringify({ ...legacy, version: 3 })), null);
});
