import assert from 'node:assert/strict';
import test from 'node:test';

import { PosterLoadQueue } from '../src/air/cache/posterQueue';
import { ADAPTIVE_RECOVERY_COOLDOWN_MS, AdaptiveAutoController } from '../src/air/performance/adaptiveAuto';
import { resolvePerformanceSettings } from '../src/air/performance/performanceProfiles';
import { buildAdaptiveBufferConfig } from '../src/air/player/bufferConfig';
import {
  canPersistLocalHistory,
  canPersistPlaybackTime,
  canPersistSearchHistory,
  canPersistServerWatch,
  canSyncExternalProgress,
  getKidsPinLockoutRemainingMs,
  hashKidsPin,
  resetKidsPinLockout,
  verifyKidsPin,
} from '../src/air/privacy/privacyPolicy';
import {
  extractSubtitleFromZipBytes,
  isSafeZipEntryPath,
  listSafeSubtitleZipEntries,
} from '../src/air/subtitles/zipExtractor';
import { validateHandoffUrl } from '../src/air/sync/progressSync';

/**
 * Создаёт минимальный валидный Stored (method 0) ZIP-архив для unit-тестов.
 */
function buildStoredZip(files: { name: string; content: string }[]): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const cdParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const dataBytes = encoder.encode(file.content);

    const lfh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lfh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 0, true); // stored
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lfh.set(nameBytes, 30);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);

    localParts.push(lfh, dataBytes);
    cdParts.push(cd);
    offset += lfh.length + dataBytes.length;
  }

  const cdSize = cdParts.reduce((sum, p) => sum + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const totalLen = offset + cdSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let cursor = 0;
  for (const p of [...localParts, ...cdParts, eocd]) {
    out.set(p, cursor);
    cursor += p.length;
  }

  return out;
}

test('privacyPolicy blocks all persistence in incognito mode and hashes Kids PIN securely', () => {
  const incognito = { incognitoMode: true };
  assert.equal(canPersistServerWatch(incognito), false);
  assert.equal(canPersistLocalHistory(incognito), false);
  assert.equal(canPersistPlaybackTime(incognito), false);
  assert.equal(canPersistSearchHistory(incognito), false);
  assert.equal(canSyncExternalProgress(incognito), false);

  resetKidsPinLockout();
  const hash1 = hashKidsPin('4829');
  const hash2 = hashKidsPin('4829');
  assert.ok(hash1.startsWith('v2:'), 'PIN hash must use v2 per-PIN random salt');
  assert.notEqual(hash1, hash2, 'identical PINs must produce different salted hashes');
  assert.equal(verifyKidsPin('4829', hash1), true);
  assert.equal(verifyKidsPin('0000', hash1), false);

  // 5 неверных попыток подряд -> блокировка на 60 сек
  const baseNow = 1_000_000;
  resetKidsPinLockout();
  for (let i = 0; i < 5; i += 1) {
    assert.equal(verifyKidsPin('9999', hash1, baseNow + i * 100), false);
  }
  assert.ok(getKidsPinLockoutRemainingMs(baseNow + 1000) > 0, 'lockout should be active after 5 failures');
  assert.equal(verifyKidsPin('4829', hash1, baseNow + 1000), false, 'correct PIN must be rejected during lockout');
  assert.equal(verifyKidsPin('4829', hash1, baseNow + 65_000), true, 'correct PIN accepted after lockout expires');
  resetKidsPinLockout();
});

test('validateHandoffUrl allows only HTTPS URLs and rejects unsafe schemes', () => {
  assert.equal(validateHandoffUrl('https://hdrezka.ag/films/123.html'), 'https://hdrezka.ag/films/123.html');
  assert.equal(validateHandoffUrl('http://hdrezka.ag/films/123.html'), null);
  assert.equal(validateHandoffUrl('javascript:alert(1)'), null);
  assert.equal(validateHandoffUrl('file:///etc/passwd'), null);
});

test('buildAdaptiveBufferConfig uses profile backBufferMs and targetBufferBytes when userBackBuffer is undefined', () => {
  const lite = resolvePerformanceSettings('lite');
  const cfg = buildAdaptiveBufferConfig(lite, undefined, undefined);
  assert.equal(cfg.backBufferDurationMs, 10_000);
  assert.equal(cfg.targetBufferBytes, lite.playerBuffer.targetBufferBytes);

  const balanced = resolvePerformanceSettings('balanced');
  const cfgBal = buildAdaptiveBufferConfig(balanced, undefined, -1);
  assert.equal(cfgBal.backBufferDurationMs, 20_000);
});

test('PosterLoadQueue enforces maxConcurrent limit and supports cancellation', async () => {
  const queue = new PosterLoadQueue();
  const s1 = queue.acquire(2);
  const s2 = queue.acquire(2);
  const s3 = queue.acquire(2);
  const s4 = queue.acquire(2);

  await s1.promise;
  await s2.promise;
  assert.equal(queue.activeCount, 2);
  assert.equal(queue.queuedCount, 2);

  s3.cancel();
  assert.equal(queue.queuedCount, 1);

  queue.release(2);
  await s4.promise;
  assert.equal(queue.activeCount, 2);
  assert.equal(queue.queuedCount, 0);

  queue.release(2);
  queue.release(2);
  assert.equal(queue.activeCount, 0);
});

test('zipExtractor safely lists and matches episode subtitle while blocking traversal & nested zip', () => {
  assert.equal(isSafeZipEntryPath('../evil.srt'), false);
  assert.equal(isSafeZipEntryPath('/abs/path.srt'), false);
  assert.equal(isSafeZipEntryPath('nested.zip'), false);
  assert.equal(isSafeZipEntryPath('Season1/Show.S01E02.ru.srt'), true);

  const zip = buildStoredZip([
    { name: '../traversal.srt', content: 'bad' },
    { name: 'Season1/Show.S01E01.ru.srt', content: '1\n00:00:01,000 --> 00:00:02,000\nEp1' },
    { name: 'Season1/Show.S01E02.ru.srt', content: '1\n00:00:01,000 --> 00:00:02,000\nEp2' },
  ]);

  const safeEntries = listSafeSubtitleZipEntries(zip);
  assert.equal(safeEntries.length, 2);

  const extracted = extractSubtitleFromZipBytes(zip, 1, 2);
  assert.ok(extracted);
  assert.equal(extracted.filename, 'Season1/Show.S01E02.ru.srt');
  assert.ok(new TextDecoder().decode(extracted.bytes).includes('Ep2'));
});

test('AdaptiveAutoController downgrades Auto on memory pressure and recovers with 60s hysteresis', () => {
  const ctrl = new AdaptiveAutoController();
  const t0 = 10_000;

  assert.equal(ctrl.applyToTier('auto', 'quality'), 'quality');
  assert.equal(ctrl.applyToTier('quality', 'quality'), 'quality');

  ctrl.reportMemoryPressure(t0);
  assert.equal(ctrl.applyToTier('auto', 'quality'), 'balanced');
  assert.equal(ctrl.applyToTier('quality', 'quality'), 'quality', 'manual profile stays untouched');

  ctrl.reportMemoryPressure(t0 + 5_000);
  assert.equal(ctrl.applyToTier('auto', 'quality'), 'lite');

  // Слишком рано для восстановления
  assert.equal(ctrl.tryRecover(t0 + 30_000), false);
  assert.equal(ctrl.applyToTier('auto', 'quality'), 'lite');

  // После 60 сек восстанавливается на 1 ступень (lite -> balanced)
  assert.equal(ctrl.tryRecover(t0 + 5_000 + ADAPTIVE_RECOVERY_COOLDOWN_MS), true);
  assert.equal(ctrl.applyToTier('auto', 'quality'), 'balanced');

  // Ещё через 60 сек возвращается к quality
  assert.equal(ctrl.tryRecover(t0 + 5_000 + ADAPTIVE_RECOVERY_COOLDOWN_MS * 2), true);
  assert.equal(ctrl.applyToTier('auto', 'quality'), 'quality');
});
