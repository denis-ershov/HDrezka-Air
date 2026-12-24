import assert from 'node:assert/strict';
import test from 'node:test';
import { createDecipheriv, generateKeyPairSync, privateDecrypt, webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { AirListCache } from '../src/air/cache/listCache';
import { ForbiddenError, RequestGuard } from '../src/air/network/requestGuard';
import { adjacentEpisode } from '../src/air/player/episodes';
import { emptyFilters, matchesFilters, normalizeAccent, ordered, posterRating, uniqueCards, yearOf } from '../src/air/ux/catalog';
import { displayPreferences, historySection, migrateKeys, progressSection } from '../src/util/Backup/playback';
import type { FilmCardInterface } from '../src/type/FilmCard.interface';
import type { FilmVoiceInterface } from '../src/type/FilmVoice.interface';

test('in-flight requests share results, foreground jumps ahead of queued background work', async () => {
  const guard = new RequestGuard(1);
  const calls: string[] = [];
  const load = (key: string) => async () => { calls.push(key); return key; };
  const first = guard.get('host', 'a', load('a'));
  const other = guard.get('host', 'b', load('b'), 'background');
  const last = guard.get('host', 'c', load('c'), 'background');
  assert.equal(first, guard.get('host', 'a', load('duplicate')));
  assert.equal(last, guard.get('host', 'c', load('duplicate')));
  await Promise.all([first, other, last]);
  assert.deepEqual(calls, ['a', 'c', 'b']);
});

test('403 cooldown is per host, avoids queued calls and expires without extending itself', async () => {
  let now = 0;
  let calls = 0;
  const guard = new RequestGuard(1, 30, () => now);
  const ok = async () => String(++calls);
  const failed = guard.get('a', '1', async () => { throw new ForbiddenError(); });
  const queued = guard.get('a', '2', ok);
  await Promise.all([assert.rejects(failed, ForbiddenError), assert.rejects(queued, ForbiddenError)]);
  assert.equal(await guard.get('b', '2', ok), '1');
  now = 29;
  await assert.rejects(guard.get('a', '3', ok), ForbiddenError);
  now++;
  assert.equal(await guard.get('a', '3', ok), '2');
});

test('deleting a single page does not strand unrelated promises in the cache', async () => {
  const cache = new AirListCache();
  const other = cache.getOrFetch('b', 1, async () => 'first', 0);
  cache.delete('a');
  await other;
  assert.equal(await cache.getOrFetch('b', 1, async () => 'new', Date.now() + 10), 'new');
});

test('next and previous skip empty seasons and use actual episode ids', () => {
  const voice = { lastSeasonId: '1', lastEpisodeId: '12', seasons: [
    { seasonId: '1', episodes: [{ episodeId: '12' }] },
    { seasonId: '2', episodes: [] },
    { seasonId: '3', episodes: [{ episodeId: '25' }] },
  ] } as FilmVoiceInterface;
  assert.deepEqual(adjacentEpisode(voice, 1), { seasonId: '3', episodeId: '25' });
  assert.equal(adjacentEpisode(voice, -1), null);
  voice.lastSeasonId = '3';
  voice.lastEpisodeId = '25';
  assert.deepEqual(adjacentEpisode(voice, -1), { seasonId: '1', episodeId: '12' });
  assert.equal(adjacentEpisode(voice, 1), null);
});

test('catalog filters, stable pagination, tabs, accent and rating preference', () => {
  const card = { id: '1', subtitle: '2021, США, Канада, Драма' } as FilmCardInterface;
  assert.deepEqual(uniqueCards([card, { ...card }, { ...card, id: '2' }]).map(x => x.id), ['1', '2']);
  assert.ok(matchesFilters(card, { ...emptyFilters, from: '2021', to: '2021', include: ['США'] }));
  assert.ok(!matchesFilters(card, { ...emptyFilters, exclude: ['Канада'] }));
  assert.ok(!matchesFilters(card, { ...emptyFilters, to: '2020' }));
  assert.deepEqual(ordered([{ id: 'a' }, { id: 'b' }, { id: 'c' }], ['c'], ['b']), [{ id: 'c' }, { id: 'a' }]);
  assert.equal(normalizeAccent(' #aBc '), '#AABBCC');
  assert.equal(normalizeAccent('red'), '');
  assert.ok(yearOf({ year: '2012 г.' }) < yearOf({ year: '' }));
  const kp = { name: 'КиноПоиск', rating: 7 };
  assert.equal(posterRating([kp, { name: 'IMDb', rating: 8.5 }]), 'IMDb 8.5');
  assert.equal(posterRating([kp]), 'КП 7.0');
});

test('backup uses a field allowlist, validates before replacing and migrates legacy preferences', () => {
  const secrets = { kidsPinHash: 'secret', cookies: 'secret', openSubtitlesApiKey: 'secret' };
  const history = historySection([{ id: '1', link: '/a', title: 'A', poster: '', isWatched: false, updatedAt: 123, ...secrets }]);
  const progress = progressSection([{ filmId: '1', lastVoiceId: 'v', ...secrets, voices: {
    v: { ...secrets, timestamps: { '1-2': { time: 15, progress: 10, deviceId: 'secret', ...secrets } } },
  } }]);
  const display = displayPreferences({ ...secrets, kidsMode: false, homeOrder: ['films'], accent: 'fff' });
  assert.deepEqual(display, { homeOrder: ['films'], accent: '#FFFFFF' });
  const json = JSON.stringify({ history, progress, display });
  assert.ok(!json.includes('secret'));
  assert.equal(JSON.parse(json).history[0].updatedAt, 123);
  assert.equal(JSON.parse(json).progress[0].voices.v.timestamps['1-2'].time, 15);
  assert.equal(historySection([...(history ?? []), {}]), undefined);
  assert.equal(progressSection([{ filmId: '__proto__', voices: {}, lastVoiceId: null }]), undefined);
  assert.deepEqual(migrateKeys({ playerBufferTime: 3, userAgent: 'old', userAgentNew: 'new' }),
    { playerBufferTimeSetting: 3, userAgentNew: 'new' });
});

test('LAN browser form interoperates with AES-GCM for QR and RSA-OAEP for desktop PIN', () => {
  const script = readFileSync('modules/air-lan-bridge/android/src/main/assets/air-login.js', 'utf8');
  const forge = readFileSync('node_modules/node-forge/dist/forge.min.js', 'utf8');
  const context: any = { navigator: { userAgent: 'test' }, crypto: webcrypto, setTimeout, clearTimeout };
  context.window = context;
  context.self = context;
  runInNewContext(forge, context);
  runInNewContext(script, context);
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  for (const fragment of ['ab'.repeat(16), '']) {
    const credentials = { username: 'тест', password: ' test-password ', mirror: 'https://example.org', pin: fragment ? '' : '000123' };
    const envelope = context.sealLogin(credentials, fragment, publicKey.export({ type: 'spki', format: 'pem' }));
    assert.ok(!envelope.includes(credentials.password));
    const { iv, wrapped, data } = JSON.parse(envelope);
    const key = fragment ? Buffer.from(fragment, 'hex')
      : privateDecrypt({ key: privateKey, oaepHash: 'sha256' }, Buffer.from(wrapped, 'base64'));
    const cipher = createDecipheriv(fragment ? 'aes-128-gcm' : 'aes-256-gcm', key, Buffer.from(iv, 'base64'));
    const bytes = Buffer.from(data, 'base64');
    cipher.setAuthTag(bytes.subarray(-16));
    assert.deepEqual(JSON.parse(Buffer.concat([cipher.update(bytes.subarray(0, -16)), cipher.final()]).toString()), credentials);
  }
});
