/**
 * Локальная диагностика HDrezka Air (Air Shield A3 / A5).
 * Никогда не отправляет телеметрию в сеть и гарантированно вырезает
 * секреты, cookies, токены, поисковые запросы и URL видеопотоков.
 */

import { airPosterQueue } from 'Air/cache/posterQueue';
import { PerformanceProfile } from 'Air/config/airConfig';
import { airAdaptiveAuto } from 'Air/performance/adaptiveAuto';

export interface AirDiagnosticsSnapshot {
  readonly timestamp: string;
  readonly appVersion: string;
  readonly requestedProfile: PerformanceProfile;
  readonly resolvedProfile: string;
  readonly adaptiveDowngradeSteps: number;
  readonly posterQueue: {
    readonly active: number;
    readonly queued: number;
    readonly totalAcquired: number;
    readonly totalCancelled: number;
    readonly peakActive: number;
  };
}

const SECRET_PATTERNS: readonly RegExp[] = [
  /(dle_password|dle_hash|PHPSESSID|cf_clearance|__cf_bm|api[_-]?key|password|token|authorization)=([^;\s&"']+)/gi,
  /(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi,
  /(https?:\/\/[^\s"'<>]+?\.(?:m3u8|mp4|ts|mpd)(?:\?[^\s"'<>]*)?)/gi,
  /([?&](?:q|query|search)=)[^&\s"'<>]+/gi,
];

/**
 * Удаляет из диагностической строки cookies, пароли, токены, ссылки на видеопотоки
 * и поисковые запросы пользователя.
 */
export function redactDiagnosticText(input: string): string {
  let result = input;
  result = result.replace(SECRET_PATTERNS[0], '$1=[REDACTED]');
  result = result.replace(SECRET_PATTERNS[1], '$1[REDACTED]');
  result = result.replace(SECRET_PATTERNS[2], '[REDACTED_STREAM_URL]');
  result = result.replace(SECRET_PATTERNS[3], '$1[REDACTED]');

  return result;
}

export function buildLocalDiagnosticsSnapshot(params: {
  appVersion: string;
  requestedProfile: PerformanceProfile;
  resolvedProfile: string;
}): AirDiagnosticsSnapshot {
  return {
    timestamp: new Date().toISOString(),
    appVersion: params.appVersion,
    requestedProfile: params.requestedProfile,
    resolvedProfile: params.resolvedProfile,
    adaptiveDowngradeSteps: airAdaptiveAuto.getDowngradeSteps(),
    posterQueue: airPosterQueue.getStats(),
  };
}
