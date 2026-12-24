import assert from 'node:assert/strict';
import test from 'node:test';

// Keep the production stores, parsers and migration code. Only native boundaries are fake.
const disk = new Map<string, Map<string, string>>();
let available = true;
let failWrites = false;
function db(id: string) {
  if (!disk.has(id)) disk.set(id, new Map());
  return disk.get(id)!;
}

function stub(name: string, exports: object) {
  const filename = require.resolve(name);
  require.cache[filename] = { filename, loaded: true, exports } as NodeModule;
}

stub('react-native', { Platform: { OS: 'android' } });
stub('../modules/air-lan-bridge', {
  getAirStorageEncryptionKey: () => available ? 'v2:' + '01'.repeat(16) : undefined,
  createPinSalt: () => '01'.repeat(16),
});
stub('react-native-mmkv', {
  createMMKV: ({ id, encryptionKey, encryptionType }: { id: string; encryptionKey?: string; encryptionType?: string }) => {
    if (id === 'cookies_enc' || id === 'air_secure') {
      assert.equal(encryptionType, 'AES-256');
      assert.equal(encryptionKey?.length, 32);
    }
    return {
      getAllKeys: () => [...db(id).keys()],
      contains: (key: string) => db(id).has(key),
      getString: (key: string) => db(id).get(key),
      set: (key: string, value: string) => {
        if (failWrites && id === 'air_secure') throw Error('write failed');
        db(id).set(key, value);
      },
      remove: (key: string) => db(id).delete(key),
      clearAll: () => db(id).clear(),
    };
  },
});

function restart(keystore = true) {
  available = keystore;
  for (const path of ['../src/util/Storage', '../src/util/Cookies', '../src/air/ux/uxSettingsStore',
    '../src/air/subtitles/subtitleStore', '../src/air/privacy/privacyPolicy']) {
    delete require.cache[require.resolve(path)];
  }
  return {
    ux: require('../src/air/ux/uxSettingsStore'),
    subs: require('../src/air/subtitles/subtitleStore'),
    cookies: require('../src/util/Cookies').cookiesManager,
    policy: require('../src/air/privacy/privacyPolicy'),
  };
}

test.beforeEach(() => {
  disk.clear();
  failWrites = false;
});

const settings = 'air_ux_settings_v1';
const subtitles = 'air_subtitle_global_config';

test('PIN survives an unrelated preference change during a Keystore outage', () => {
  db('misc').set(settings, JSON.stringify({ kidsMode: true, activeProfileId: 'kids', kidsPin: '1234' }));
  const { ux } = restart(false);
  ux.updateAirUxSettings({ incognitoMode: true });
  assert.equal(ux.selectAirLocalProfile('main'), false);
  assert.equal(JSON.parse(db('misc').get(settings)!).kidsPin, '1234');
  const recovered = restart().ux;
  assert.equal(recovered.selectAirLocalProfile('main'), false);
  assert.equal(recovered.selectAirLocalProfile('main', '1234'), true);
  assert.ok(!db('misc').get(settings)!.includes('kidsPin'));
});

test('failed PIN write keeps the original data until the next successful migration', () => {
  db('misc').set(settings, JSON.stringify({ kidsMode: true, kidsPin: '4567' }));
  failWrites = true;
  const { ux } = restart();
  assert.equal(ux.getAirUxSettings().pinUnavailable, true);
  ux.updateAirUxSettings({ spoilerShield: true });
  assert.ok(db('misc').get(settings)!.includes('4567'));
  failWrites = false;
  assert.equal(restart().ux.selectAirLocalProfile('main', '4567'), true);
});

test('attempt counter and PIN lock survive process recreation', () => {
  const { ux } = restart();
  assert.ok(ux.setAirKidsPin('4567'));
  ux.selectAirLocalProfile('kids');
  for (let i = 0; i < 5; i++) assert.equal(restart().ux.selectAirLocalProfile('main', '0000'), false);
  assert.equal(restart().ux.selectAirLocalProfile('main', '4567'), false);
  assert.ok(restart().policy.getKidsPinLockoutRemainingMs() > 0);
});

test('subtitle settings migrate only after verified storage and retain existing secure values', () => {
  db('misc').set(subtitles, JSON.stringify({ openSubtitlesApiKey: 'old', preferredLanguages: ['uk'] }));
  failWrites = true;
  assert.equal(restart().subs.getAirSubtitleGlobalConfig().openSubtitlesApiKey, '');
  assert.ok(db('misc').has(subtitles));
  failWrites = false;
  const { subs } = restart();
  assert.equal(subs.getAirSubtitleGlobalConfig().openSubtitlesApiKey, 'old');
  assert.equal(db('misc').has(subtitles), false);
  assert.ok(subs.updateAirSubtitleGlobalConfig({ openSubtitlesApiKey: 'new' }));
  db('misc').set(subtitles, JSON.stringify({ openSubtitlesApiKey: 'old' }));
  const config = restart().subs.getAirSubtitleGlobalConfig();
  assert.equal(config.openSubtitlesApiKey, 'new');
  assert.deepEqual(config.preferredLanguages, ['uk']);
  assert.equal(db('misc').has(subtitles), false);
});

test('logout during outage invalidates both cookie stores across restarts', () => {
  db('cookies').set('site', '{"sid":"old"}');
  db('cookies_enc').set('site', '{"sid":"current"}');
  restart(false).cookies.reset();
  assert.deepEqual(restart(false).cookies.get('site'), {});
  assert.deepEqual(restart().cookies.get('site'), {});
  assert.equal(db('cookies').size + db('cookies_enc').size, 0);
  restart().cookies.set('site', { sid: 'new' });
  assert.deepEqual(restart().cookies.get('site'), { sid: 'new' });
});

test('resetting challenge cookies preserves the signed-in session and other mirrors after restart', () => {
  const { cookies } = restart();
  const auth = { dle_user_id: 'id', dle_password: 'password', dle_hash: 'hash', PHPSESSID: 'session' };
  cookies.set('mirror', { ...auth, cf_clearance: 'expired', __cf_bm: 'old', cf_chl_test: 'old' });
  cookies.set('other', { cf_clearance: 'fresh' });
  require('../src/util/Cookies').clearChallengeCookies('mirror');
  const next = restart().cookies;
  assert.deepEqual(next.get('mirror'), auth);
  assert.deepEqual(next.get('other'), { cf_clearance: 'fresh' });
});
