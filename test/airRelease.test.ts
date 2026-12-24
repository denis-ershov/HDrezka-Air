import assert from 'node:assert/strict';
import test from 'node:test';
import { readSubtitleResponse, ZIP_MAX_ARCHIVE_BYTES } from '../src/air/subtitles/zipExtractor';
import { resolveHandoff } from '../src/air/sync/handoff';
import { WebDavProgressSyncClient } from '../src/air/sync/progressSync';
import { githubReleaseToUpdateInterface } from '../src/air/updater/githubReleaseAdapter';
import { parseSha256ForAsset } from '../src/air/updater/releaseSelector';
import { isKidsCardAllowed } from '../src/air/ux/uxHelpers';
import type { FilmCardInterface } from '../src/type/FilmCard.interface';

test('children’s grid requires a suitable rating or family metadata', () => {
  const allowed = (subtitle: string) => isKidsCardAllowed({ subtitle, title: 'Test' } as FilmCardInterface);
  assert.equal(allowed('2025, Россия'), false);
  assert.equal(allowed('Семейный, 14+'), false);
  assert.equal(allowed('Семейный, ужасы'), false);
  assert.equal(allowed('2025, Сімейний'), true);
  assert.equal(allowed('2025, 6+'), true);
});

test('streamed subtitles respect the actual cumulative length without Content-Length', async () => {
  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(ZIP_MAX_ARCHIVE_BYTES));
      controller.enqueue(new Uint8Array(1));
    },
    cancel() { cancelled = true; },
  });
  await assert.rejects(readSubtitleResponse(new Response(stream)), /SUBTITLE_SIZE_LIMIT/);
  assert.equal(cancelled, true);
  await assert.rejects(readSubtitleResponse(new Response('oops', { status: 404 })));
  assert.deepEqual(await readSubtitleResponse(new Response('abc')), new TextEncoder().encode('abc'));
});

test('WebDAV rechecks privacy between pull and push', async (t) => {
  const privacy = { incognitoMode: false };
  const config = { endpointUrl: 'https://example.org/', username: 'test', password: 'test', getPrivacy: () => privacy };
  assert.throws(() => new WebDavProgressSyncClient({ ...config, endpointUrl: 'http://example.org/' }));
  const client = new WebDavProgressSyncClient(config);
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    privacy.incognitoMode = true;
    return new Response('{}');
  });
  await assert.rejects(client.sync({}), /incognito/);
  await assert.rejects(client.pull(), /incognito/);
  assert.equal(fetch.mock.callCount(), 1);
});

test('handoff accepts only film paths and explicit time, without forwarding sender credentials', () => {
  const path = '/series/drama/123-test.html';
  const base = 'https://example.org' + path;
  for (const suffix of ['#t:65-s:1-e:2', '?s=1&e=2']) {
    assert.deepEqual(resolveHandoff(base + suffix, 93), {
      link: path, handoff: { positionSec: 93, season: '1', episode: '2' },
    });
  }
  assert.equal(resolveHandoff(base, -1), null);
  assert.equal(resolveHandoff(base, Infinity), null);
  assert.equal(resolveHandoff(base, 86401), null);
  assert.equal(resolveHandoff('https://example.org/settings', 1), null);
  assert.equal(resolveHandoff('https://user:pass@example.org' + path, 1), null);
});

test('updater parses SHA-256 checksums for selected APK and exposes checksumsUrl', () => {
  const hashArm64 = 'a'.repeat(64);
  const hashArmv7 = 'b'.repeat(64);
  const checksums = [
    `# sha256sum output`,
    `${hashArm64}  hdrezka-air-0.4.0-arm64-v8a.apk`,
    `${hashArmv7} *hdrezka-air-0.4.0-armeabi-v7a.apk`,
  ].join('\n');

  assert.equal(
    parseSha256ForAsset(checksums, 'https://github.com/o/r/releases/download/v0.4.0/hdrezka-air-0.4.0-arm64-v8a.apk'),
    hashArm64
  );
  assert.equal(parseSha256ForAsset(checksums, 'hdrezka-air-0.4.0-armeabi-v7a.apk'), hashArmv7);
  assert.equal(parseSha256ForAsset(checksums, 'hdrezka-air-0.4.0-universal.apk'), null);

  const update = githubReleaseToUpdateInterface({
    tag_name: 'v0.4.0',
    assets: [
      { name: 'hdrezka-air-0.4.0-arm64-v8a.apk', browser_download_url: 'https://example.org/a.apk', size: 1 },
      { name: 'checksums.sha256', browser_download_url: 'https://example.org/checksums.sha256', size: 1 },
    ],
  });
  assert.equal(update?.checksumsUrl, 'https://example.org/checksums.sha256');
});
