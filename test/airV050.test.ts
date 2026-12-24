import assert from 'node:assert/strict';
import test from 'node:test';

import { PosterLoadQueue } from '../src/air/cache/posterQueue';
import { AIR_APP_PACKAGE, AIR_RELEASE_CERT_SHA256 } from '../src/air/config/airConfig';
import { buildLocalDiagnosticsSnapshot, redactDiagnosticText } from '../src/air/diagnostics/airDiagnostics';
import { classifyPlaybackError } from '../src/air/network/cdnFailover';
import { evaluateMemoryPressure } from '../src/air/performance/adaptiveAuto';
import { resolvePerformanceSettings } from '../src/air/performance/performanceProfiles';
import { AirSleepTimer } from '../src/air/player/sleepTimer';
import { resolveRestoredFocusIndex } from '../src/air/ux/focusMemory';

test('redactDiagnosticText strips cookies, tokens, stream URLs, and search queries', () => {
  const raw = [
    'Cookie: dle_password=secret123; PHPSESSID=abc999; cf_clearance=xyz',
    'Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig',
    'Stream: https://cdn.example.org/hls/1080/index.m3u8?token=topsecret',
    'Search: https://mirror.example.org/search/?do=search&q=secret_movie',
  ].join('\n');

  const redacted = redactDiagnosticText(raw);
  assert.ok(!redacted.includes('secret123'));
  assert.ok(!redacted.includes('abc999'));
  assert.ok(!redacted.includes('eyJhbGci'));
  assert.ok(!redacted.includes('index.m3u8'));
  assert.ok(!redacted.includes('secret_movie'));
  assert.ok(redacted.includes('[REDACTED]'));
  assert.ok(redacted.includes('[REDACTED_STREAM_URL]'));
});

test('buildLocalDiagnosticsSnapshot returns clean telemetry without network calls', () => {
  const snap = buildLocalDiagnosticsSnapshot({
    appVersion: '0.5.0',
    requestedProfile: 'auto',
    resolvedProfile: 'lite',
  });
  assert.equal(snap.appVersion, '0.5.0');
  assert.equal(snap.resolvedProfile, 'lite');
  assert.equal(typeof snap.posterQueue.totalAcquired, 'number');
});

test('PosterLoadQueue tracks stats accurately across acquire, cancel, and release', async () => {
  const q = new PosterLoadQueue();
  const s1 = q.acquire(1);
  const s2 = q.acquire(1);
  await s1.promise;
  s2.cancel();
  q.release(1);

  const stats = q.getStats();
  assert.equal(stats.totalAcquired, 2);
  assert.equal(stats.totalCancelled, 1);
  assert.equal(stats.peakActive, 1);
  assert.equal(stats.active, 0);
  assert.equal(stats.queued, 0);
});

test('resolveRestoredFocusIndex finds exact match or clamps to nearest item', () => {
  const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.equal(resolveRestoredFocusIndex(items, 'b', 0), 1);
  assert.equal(resolveRestoredFocusIndex(items, 'missing', 1), 1);
  assert.equal(resolveRestoredFocusIndex(items, 'missing', 99), 2);
  assert.equal(resolveRestoredFocusIndex([], 'a', 0), -1);
});

test('ultra_lite profile provides minimal memory footprint for 1 GB TV boxes', () => {
  const ultra = resolvePerformanceSettings('ultra_lite', 1024 * 1024 * 1024);
  const lite = resolvePerformanceSettings('lite', 1024 * 1024 * 1024);
  assert.equal(ultra.profile, 'ultra_lite');
  assert.ok(ultra.posterMaxDecodeWidth < lite.posterMaxDecodeWidth);
  assert.ok(ultra.posterMaxConcurrentLoads < lite.posterMaxConcurrentLoads);
  assert.ok(ultra.playerBuffer.targetBufferBytes < lite.playerBuffer.targetBufferBytes);
});

test('classifyPlaybackError separates access, decoder, and network failures', () => {
  assert.equal(classifyPlaybackError('HTTP 403 Forbidden'), 'access');
  assert.equal(classifyPlaybackError('401 Unauthorized'), 'access');
  assert.equal(classifyPlaybackError('MediaCodecVideoRenderer decoder error'), 'decoder');
  assert.equal(classifyPlaybackError('java.net.SocketTimeoutException'), 'network');
  assert.equal(classifyPlaybackError(undefined), 'network');
});

test('AirSleepTimer starts, reports remaining time, and cancels cleanly', () => {
  const timer = new AirSleepTimer();
  const now = 1_000_000;
  timer.start(15, now);
  assert.equal(timer.getState().durationMin, 15);
  assert.equal(timer.getRemainingMs(now + 60_000), 14 * 60_000);

  timer.cancel();
  assert.equal(timer.getState().durationMin, 0);
  assert.equal(timer.getRemainingMs(now + 60_000), 0);
});

test('evaluateMemoryPressure classifies API 34+ MemoryInfo and JVM heap states accurately', () => {
  assert.equal(evaluateMemoryPressure({
    lowMemory: false, availMemMb: 800, thresholdMb: 200, totalMemMb: 2048, heapUsedRatio: 0.45,
  }), 'none');
  assert.equal(evaluateMemoryPressure({
    lowMemory: false, availMemMb: 250, thresholdMb: 200, totalMemMb: 2048, heapUsedRatio: 0.50,
  }), 'moderate');
  assert.equal(evaluateMemoryPressure({
    lowMemory: false, availMemMb: 600, thresholdMb: 200, totalMemMb: 2048, heapUsedRatio: 0.80,
  }), 'moderate');
  assert.equal(evaluateMemoryPressure({
    lowMemory: true, availMemMb: 600, thresholdMb: 200, totalMemMb: 2048, heapUsedRatio: 0.40,
  }), 'severe');
  assert.equal(evaluateMemoryPressure({
    lowMemory: false, availMemMb: 180, thresholdMb: 200, totalMemMb: 2048, heapUsedRatio: 0.90,
  }), 'severe');
});

test('pinned release certificate fingerprint and package name are valid', () => {
  assert.equal(AIR_APP_PACKAGE, 'com.hdrezkaair.app');
  assert.match(AIR_RELEASE_CERT_SHA256, /^[0-9a-f]{64}$/);
});

test('PosterLoadQueue enforces strict concurrency limit on 50 simultaneous mounts and idempotent release', async () => {
  const queue = new PosterLoadQueue();
  const limit = 6;
  const leases = Array.from({ length: 50 }, () => queue.acquire(limit));

  // Сразу после массового монтирования активны строго 6 слотов, остальные 44 ждут в очереди.
  assert.equal(queue.activeCount, 6);
  assert.equal(queue.queuedCount, 44);
  assert.equal(queue.getStats().peakActive, 6);

  let resolvedCount = 0;
  const completed = leases.map((lease) =>
    lease.promise.then(() => {
      resolvedCount += 1;
      assert.ok(queue.activeCount <= limit, `activeCount ${queue.activeCount} exceeded ${limit}`);
      // Повторный release того же lease не должен освобождать чужой слот.
      lease.release();
      lease.release();
    })
  );

  await Promise.all(completed);
  assert.equal(resolvedCount, 50);
  assert.equal(queue.activeCount, 0);
  assert.equal(queue.queuedCount, 0);
  assert.equal(queue.getStats().peakActive, limit);
});

test('PosterLoadQueue stale cancel/release on recycled card does not corrupt active slots', async () => {
  const queue = new PosterLoadQueue();
  const first = queue.acquire(2);
  const second = queue.acquire(2);
  const third = queue.acquire(2);
  const fourth = queue.acquire(2);

  assert.equal(queue.activeCount, 2);
  assert.equal(queue.queuedCount, 2);

  // Отменяем 3-ю карточку до получения слота (симуляция быстрого скролла).
  third.cancel();
  third.release();
  assert.equal(queue.activeCount, 2);
  assert.equal(queue.queuedCount, 1);

  // Завершаем 1-ю дважды (симуляция запоздалого onLoadEnd после cleanup).
  first.release();
  first.release();
  await fourth.promise;
  assert.equal(queue.activeCount, 2);
  assert.equal(queue.queuedCount, 0);

  second.release();
  fourth.release();
  assert.equal(queue.activeCount, 0);
});
