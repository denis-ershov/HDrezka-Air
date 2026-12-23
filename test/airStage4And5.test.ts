import assert from 'node:assert/strict';
import test from 'node:test';

import { AirListCache } from '../src/air/cache/listCache';
import {
  findActiveSubtitleText,
  parseAssOrSsaCues,
  parseSrtOrVttCues,
  parseSubtitleCues,
} from '../src/air/subtitles/subtitleCueParser';
import {
  buildBrowserHandoffBookmarklet,
  buildProgressKey,
  mergeProgressMaps,
  parseTimeToSeconds,
} from '../src/air/sync/progressSync';
import {
  clearRememberedFocusKey,
  getRememberedFocusKey,
  rememberFocusKey,
} from '../src/air/ux/focusMemory';
import {
  isFilmAllowedInKidsMode,
  maskSpoilerText,
  shouldShowSkipIntro,
} from '../src/air/ux/uxHelpers';

test('parseSrtOrVttCues parses SRT cues and strips HTML tags', () => {
  const srt = [
    '1',
    '00:00:01,000 --> 00:00:03,500',
    '<i>Привет</i>, мир!',
    '',
    '2',
    '00:00:05,000 --> 00:00:08,000',
    'Вторая строка',
  ].join('\n');

  const cues = parseSrtOrVttCues(srt);
  assert.equal(cues.length, 2);
  assert.equal(cues[0].text, 'Привет, мир!');
  assert.equal(findActiveSubtitleText(cues, 2.0, 0, '1:1'), 'Привет, мир!');
  // +1000ms offset shifts cue from 1..3.5s to 2..4.5s
  assert.equal(findActiveSubtitleText(cues, 1.5, 1000, '1:1'), null);
  assert.equal(findActiveSubtitleText(cues, 4.0, 1000, '1:1'), 'Привет, мир!');
});

test('parseAssOrSsaCues parses ASS Dialogue lines and strips override tags', () => {
  const ass = [
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    'Dialogue: 0,0:00:10.00,0:00:14.50,Default,,0,0,0,,{\\an8}Строка 1\\NСтрока 2',
  ].join('\n');

  const cues = parseSubtitleCues(ass, 'episode01.ass');
  assert.equal(cues.length, 1);
  assert.equal(cues[0].text, 'Строка 1\nСтрока 2');
  assert.equal(findActiveSubtitleText(cues, 12.0), 'Строка 1\nСтрока 2');
});

test('mergeProgressMaps resolves conflicts by latest updatedAt', () => {
  const key = buildProgressKey('12345', 1, 2);
  const local = {
    [key]: {
      filmId: '12345',
      filmLink: '/series/test.html',
      season: 1,
      episode: 2,
      positionSec: 120,
      durationSec: 2400,
      updatedAt: 1000,
    },
  };
  const remote = {
    [key]: {
      filmId: '12345',
      filmLink: '/series/test.html',
      season: 1,
      episode: 2,
      positionSec: 640,
      durationSec: 2400,
      updatedAt: 2000,
    },
  };

  const merged = mergeProgressMaps(local, remote);
  assert.equal(merged[key].positionSec, 640);
});

test('parseTimeToSeconds and buildBrowserHandoffBookmarklet work correctly', () => {
  assert.equal(parseTimeToSeconds('05:30'), 330);
  assert.equal(parseTimeToSeconds('1:02:03'), 3723);
  assert.equal(parseTimeToSeconds('420'), 420);

  const bm = buildBrowserHandoffBookmarklet('http://192.168.8.147:41234', '123456');
  assert.ok(bm.startsWith('javascript:'));
  assert.ok(decodeURIComponent(bm).includes('/api/handoff'));
  assert.ok(decodeURIComponent(bm).includes('123456'));
});

test('UX helpers: kids filter, spoiler shield, skip intro, and focus memory', () => {
  assert.equal(isFilmAllowedInKidsMode({ genres: ['Мультфильмы', 'Семейный'] }), true);
  assert.equal(isFilmAllowedInKidsMode({ genres: ['Ужасы', 'Триллер'], ageRating: '18+' }), false);

  assert.equal(maskSpoilerText('Главный герой погибает', false, true).includes('Спойлер скрыт'), true);
  assert.equal(maskSpoilerText('Главный герой погибает', true, true), 'Главный герой погибает');

  assert.equal(shouldShowSkipIntro(15, 2400, true, 85), true);
  assert.equal(shouldShowSkipIntro(2, 2400, true, 85), false);
  assert.equal(shouldShowSkipIntro(15, 2400, false, 85), false);

  rememberFocusKey('home', 'card-42');
  assert.equal(getRememberedFocusKey('home'), 'card-42');
  clearRememberedFocusKey('home');
  assert.equal(getRememberedFocusKey('home'), undefined);
});

test('overlapping subtitles: long cue stays visible after 4+ short overlapping cues', () => {
  const cues = [
    { startSec: 0, endSec: 10, text: 'Длинная вывеска' },
    { startSec: 1, endSec: 2, text: 'Короткая 1' },
    { startSec: 2, endSec: 3, text: 'Короткая 2' },
    { startSec: 3, endSec: 4, text: 'Короткая 3' },
    { startSec: 4, endSec: 5, text: 'Короткая 4' },
  ];

  assert.equal(findActiveSubtitleText(cues, 6.0, 0, '1:1'), 'Длинная вывеска');
  assert.equal(findActiveSubtitleText(cues, 2.5, 0, '1:1'), 'Длинная вывеска\nКороткая 2');
});

test('AirListCache.clear() invalidates stale in-flight requests (old -> new -> new)', async () => {
  const cache = new AirListCache(10);
  let resolveOld!: (v: string) => void;
  const oldPromise = new Promise<string>((resolve) => {
    resolveOld = resolve;
  });

  const req1 = cache.getOrFetch('page1', 60_000, () => oldPromise);
  cache.clear();
  const req2 = cache.getOrFetch('page1', 60_000, async () => 'new');

  assert.equal(await req2, 'new');
  resolveOld('old');
  assert.equal(await req1, 'old');
  // Старый запрос не должен перезаписать свежий кэш
  assert.equal(cache.get<string>('page1'), 'new');
});
