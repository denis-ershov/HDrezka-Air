import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { AirListCache } from '../src/air/cache/listCache';
import {
  detectAutoProfile,
  PERFORMANCE_PROFILES,
  resolvePerformanceSettings,
} from '../src/air/performance/performanceProfiles';
import { githubReleaseToUpdateInterface } from '../src/air/updater/githubReleaseAdapter';
import {
  compareSemver,
  GitHubReleaseResponse,
  parseGitHubReleaseUpdate,
  selectApkAssetForAbi,
} from '../src/air/updater/releaseSelector';

const GB = 1024 * 1024 * 1024;

describe('HDrezka Air updater (GitHub Releases)', () => {
  const sampleRelease: GitHubReleaseResponse = {
    tag_name: 'v0.2.0',
    body: 'Улучшена производительность на ТВ с 1–2 ГБ RAM',
    html_url: 'https://github.com/denis-ershov/HDrezka-Air/releases/tag/v0.2.0',
    assets: [
      {
        name: 'hdrezka-air-0.2.0-armeabi-v7a.apk',
        browser_download_url: 'https://example.com/v7a.apk',
        size: 16_000_000,
      },
      {
        name: 'hdrezka-air-0.2.0-arm64-v8a.apk',
        browser_download_url: 'https://example.com/arm64.apk',
        size: 17_000_000,
      },
      {
        name: 'checksums.sha256',
        browser_download_url: 'https://example.com/checksums.sha256',
        size: 256,
      },
    ],
  };

  it('compares semver versions accurately', () => {
    assert.ok(compareSemver('v0.2.0', '0.1.9') > 0);
    assert.equal(compareSemver('v1.6.2', '1.6.2'), 0);
    assert.ok(compareSemver('0.1.0', '0.1.1') < 0);
  });

  it('selects matching ABI APK and exposes checksums URL', () => {
    const info = parseGitHubReleaseUpdate(sampleRelease, ['arm64-v8a', 'armeabi-v7a']);
    assert.ok(info);
    assert.equal(info.versionName, '0.2.0');
    assert.equal(info.apkUrl, 'https://example.com/arm64.apk');
    assert.equal(info.checksumsUrl, 'https://example.com/checksums.sha256');
  });

  it('falls back to universal APK when exact ABI is absent', () => {
    const apk = selectApkAssetForAbi(
      [
        { name: 'hdrezka-air-universal.apk', browser_download_url: 'https://example.com/u.apk', size: 100 },
        { name: 'hdrezka-air-arm64-v8a.apk', browser_download_url: 'https://example.com/a.apk', size: 50 },
      ],
      ['x86_64']
    );
    assert.equal(apk?.browser_download_url, 'https://example.com/u.apk');
  });

  it('maps GitHub release to AppUpdater UpdateInterface', () => {
    const mapped = githubReleaseToUpdateInterface(sampleRelease);
    assert.ok(mapped);
    assert.equal(mapped.versionName, '0.2.0');
    assert.equal(mapped.downloadAndroidUrls?.['arm64-v8a'], 'https://example.com/arm64.apk');
    assert.equal(mapped.downloadAndroidUrls?.['armeabi-v7a'], 'https://example.com/v7a.apk');
  });
});

describe('HDrezka Air performance profiles', () => {
  it('selects lite for <= 2GB RAM, balanced for 3GB, quality for 4GB+', () => {
    assert.equal(detectAutoProfile(1.5 * GB), 'lite');
    assert.equal(detectAutoProfile(2 * GB), 'lite');
    assert.equal(detectAutoProfile(3 * GB), 'balanced');
    assert.equal(detectAutoProfile(4 * GB), 'quality');
  });

  it('forces lite when legacy isLowMode is enabled', () => {
    const settings = resolvePerformanceSettings('auto', 8 * GB, true);
    assert.equal(settings.profile, 'lite');
    assert.equal(settings.disableCardAnimations, true);
    assert.equal(settings.imageTransitionMs, 0);
    assert.equal(settings.imageCachePolicy, 'disk');
  });

  it('respects explicit user profile override', () => {
    const settings = resolvePerformanceSettings('quality', 1.5 * GB, false);
    assert.deepEqual(settings, PERFORMANCE_PROFILES.quality);
  });
});

describe('HDrezka AirListCache', () => {
  it('coalesces concurrent in-flight requests into a single network call', async () => {
    const cache = new AirListCache(10);
    let calls = 0;

    const fetcher = async () => {
      calls += 1;
      await new Promise((resolve) => setTimeout(resolve, 15));

      return { items: [1, 2, 3] };
    };

    const [a, b, c] = await Promise.all([
      cache.getOrFetch('home', 60_000, fetcher, 1000),
      cache.getOrFetch('home', 60_000, fetcher, 1000),
      cache.getOrFetch('home', 60_000, fetcher, 1000),
    ]);

    assert.equal(calls, 1);
    assert.deepEqual(a, { items: [1, 2, 3] });
    assert.deepEqual(b, a);
    assert.deepEqual(c, a);
  });

  it('expires entries after TTL and clears on mirror switch', async () => {
    const cache = new AirListCache(2);
    cache.set('k1', 'v1', 500, 1000);
    assert.equal(cache.get('k1', 1200), 'v1');
    assert.equal(cache.get('k1', 1500), undefined);

    cache.set('k2', 'v2', 5000, 2000);
    cache.clear();
    assert.equal(cache.size, 0);
  });
});
