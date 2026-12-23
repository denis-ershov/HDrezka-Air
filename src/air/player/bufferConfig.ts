/**
 * Построитель адаптивной конфигурации буфера Media3 (Этап 3).
 * Связывает профили производительности HDrezka Air (`Lite`/`Balanced`/`Quality`)
 * с `bufferConfig` плеера `react-native-video` v7, сохраняя приоритет ручных настроек.
 */

import { PerformanceSettings } from 'Air/performance/performanceProfiles';

export interface Media3BufferConfig {
  readonly minBufferMs: number;
  readonly maxBufferMs: number;
  readonly bufferForPlaybackMs: number;
  readonly bufferForPlaybackAfterRebufferMs: number;
  readonly backBufferDurationMs: number;
  readonly targetBufferBytes: number;
}

export function buildAdaptiveBufferConfig(
  perf: PerformanceSettings,
  userBufferSeconds?: number,
  userBackBufferSeconds?: number
): Media3BufferConfig {
  const base = perf.playerBuffer;
  const maxBufferMs =
    typeof userBufferSeconds === 'number' && userBufferSeconds > 0
      ? Math.max(userBufferSeconds * 1000, base.minBufferMs)
      : base.maxBufferMs;

  const minBufferMs = Math.min(base.minBufferMs, maxBufferMs);
  const backBufferDurationMs =
    typeof userBackBufferSeconds === 'number' && userBackBufferSeconds >= 0
      ? userBackBufferSeconds * 1000
      : base.backBufferMs;

  return {
    minBufferMs,
    maxBufferMs,
    bufferForPlaybackMs: base.bufferForPlaybackMs,
    bufferForPlaybackAfterRebufferMs: base.bufferForPlaybackAfterRebufferMs,
    backBufferDurationMs,
    targetBufferBytes: base.targetBufferBytes,
  };
}
