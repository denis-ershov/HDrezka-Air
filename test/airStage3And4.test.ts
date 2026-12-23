import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { AirCdnFailoverManager } from '../src/air/network/cdnFailover';
import { PERFORMANCE_PROFILES } from '../src/air/performance/performanceProfiles';
import { buildAdaptiveBufferConfig } from '../src/air/player/bufferConfig';
import { scoreSubtitleResult, searchAllSubtitleProviders, SubtitleProvider } from '../src/air/subtitles/providers';
import {
  buildEpisodeSubtitleKey,
  decodeSubtitleBytes,
  detectSubtitleFormat,
  extractLanguageFromFilename,
  getSubtitleMimeType,
  matchEpisodeSubtitleFile,
  rescaleSrtOrVttFps,
  shiftSrtOrVttTimestamps,
} from '../src/air/subtitles/subtitleCore';

describe('Stage 3: CDN failover & adaptive Media3 buffer', () => {
  it('switches to alternative CDN with exponential backoff and respects retry cap', () => {
    const mgr = new AirCdnFailoverManager({ maxRetriesPerStream: 2, baseBackoffMs: 1000 });
    const cdns = ['https://cdn1.example', 'https://cdn2.example'];

    const d1 = mgr.planRecovery('https://cdn1.example', cdns, 0, 10_000);
    assert.equal(d1.shouldRetry, true);
    assert.equal(d1.nextCdnUrl, 'https://cdn2.example');
    assert.equal(d1.delayMs, 1000);

    const d2 = mgr.planRecovery('https://cdn2.example', cdns, 1, 12_000);
    assert.equal(d2.shouldRetry, true);
    assert.equal(d2.delayMs, 2000);

    const d3 = mgr.planRecovery('https://cdn1.example', cdns, 2, 15_000);
    assert.equal(d3.shouldRetry, false);
    assert.equal(d3.nextCdnUrl, null);
  });

  it('prefers last successful CDN for subsequent streams', () => {
    const mgr = new AirCdnFailoverManager();
    mgr.recordSuccess('https://cdn2.example', 45);
    assert.equal(mgr.getPreferredCdn(['https://cdn1.example', 'https://cdn2.example']), 'https://cdn2.example');
  });

  it('builds adaptive Media3 buffer config from profile and honours user overrides', () => {
    const liteBuf = buildAdaptiveBufferConfig(PERFORMANCE_PROFILES.lite);
    assert.equal(liteBuf.minBufferMs, 10_000);
    assert.equal(liteBuf.maxBufferMs, 25_000);
    assert.equal(liteBuf.backBufferDurationMs, 10_000);

    const customBuf = buildAdaptiveBufferConfig(PERFORMANCE_PROFILES.lite, 40, 5);
    assert.equal(customBuf.maxBufferMs, 40_000);
    assert.equal(customBuf.backBufferDurationMs, 5_000);
  });
});

describe('Stage 4: Subtitle core (formats, Windows-1251, offset, FPS, ZIP matching)', () => {
  it('detects formats, MIME types, and language codes', () => {
    assert.equal(detectSubtitleFormat('Show.S01E01.ru.srt'), 'srt');
    assert.equal(detectSubtitleFormat('anime.ass'), 'ass');
    assert.equal(getSubtitleMimeType('ass'), 'text/x-ssa');
    assert.equal(extractLanguageFromFilename('/usb/Movies/Dune.2024.ru.srt'), 'ru');
    assert.equal(extractLanguageFromFilename('no-lang.vtt'), null);
  });

  it('auto-detects UTF-8 and Windows-1251 encodings', () => {
    const utf8 = new TextEncoder().encode('Привет, мир!');
    const r1 = decodeSubtitleBytes(utf8);
    assert.equal(r1.encoding, 'utf-8');
    assert.equal(r1.text, 'Привет, мир!');

    // "Привет" в Windows-1251: П(0xCF) р(0xF0) и(0xE8) в(0xE2) е(0xE5) т(0xF2)
    const cp1251 = new Uint8Array([0xCF, 0xF0, 0xE8, 0xE2, 0xE5, 0xF2]);
    const r2 = decodeSubtitleBytes(cp1251);
    assert.equal(r2.encoding, 'windows-1251');
    assert.equal(r2.text, 'Привет');
  });

  it('shifts SRT/VTT timestamps and clamps negative results to zero', () => {
    const srt = '1\n00:00:01,500 --> 00:00:03,000\nHello\n';
    const plus = shiftSrtOrVttTimestamps(srt, 750);
    assert.ok(plus.includes('00:00:02,250 --> 00:00:03,750'));

    const minus = shiftSrtOrVttTimestamps(srt, -2000);
    assert.ok(minus.includes('00:00:00,000 --> 00:00:01,000'));
  });

  it('rescales timestamps for FPS drift (25 -> 23.976)', () => {
    const srt = '1\n00:01:00,000 --> 00:01:02,000\nLine\n';
    const rescaled = rescaleSrtOrVttFps(srt, 25, 23.976);
    // 60_000 * (25 / 23.976) ≈ 62_563 ms -> 00:01:02,563
    assert.ok(rescaled.includes('00:01:02,563'));
  });

  it('matches season ZIP subtitle files to target (season, episode)', () => {
    const files = [
      'README.txt',
      'Series.S02E01.ru.srt',
      'Series.S02E05.ru.srt',
      'Series.2x06.ru.vtt',
    ];
    assert.equal(matchEpisodeSubtitleFile(files, 2, 5), 'Series.S02E05.ru.srt');
    assert.equal(matchEpisodeSubtitleFile(files, 2, 6), 'Series.2x06.ru.vtt');
    assert.equal(matchEpisodeSubtitleFile(files, 2, 9), null);
    assert.equal(buildEpisodeSubtitleKey('123', '56', 2, 5), 'air_sub:123:56:2:5');
  });

  it('scores and aggregates results across multiple subtitle providers safely', async () => {
    const good: SubtitleProvider = {
      id: 'opensubtitles',
      displayName: 'OpenSubtitles',
      search: async () => [
        {
          provider: 'opensubtitles',
          id: '1',
          language: 'ru',
          releaseName: 'Dune 2024',
          downloadsCount: 1200,
          score: scoreSubtitleResult(
            { language: 'ru', releaseName: 'Dune 2024', downloadsCount: 1200, matchedImdb: true },
            { title: 'Dune', languages: ['ru'] }
          ),
        },
      ],
    };
    const failing: SubtitleProvider = {
      id: 'subdl',
      displayName: 'SubDL',
      search: async () => {
        throw new Error('Network error');
      },
    };

    const res = await searchAllSubtitleProviders([good, failing], { title: 'Dune', languages: ['ru'] });
    assert.equal(res.length, 1);
    assert.equal(res[0].provider, 'opensubtitles');
    assert.ok(res[0].score >= 80);
  });
});
