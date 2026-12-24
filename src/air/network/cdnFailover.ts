/**
 * Менеджер устойчивости сети и автоматического переключения CDN (Этап 3).
 *
 * Особенности:
 * - Использует только штатные CDN-потоки, отданные сервисом для текущей сессии.
 * - Экспоненциальный backoff с жёстким лимитом попыток (без шторма запросов, п. 3 правил).
 * - Запоминает приоритет стабильных CDN с учётом ошибок и задержки (`latencyMs`).
 */

export interface CdnCandidateState {
  readonly cdnUrl: string;
  failures: number;
  lastErrorAt: number;
  lastLatencyMs?: number;
}

export interface RetryDecision {
  readonly shouldRetry: boolean;
  readonly nextCdnUrl: string | null;
  readonly delayMs: number;
  readonly attempt: number;
}

export class AirCdnFailoverManager {
  private readonly states = new Map<string, CdnCandidateState>();
  private readonly maxRetriesPerStream: number;
  private readonly baseBackoffMs: number;
  private readonly maxBackoffMs: number;
  private readonly cooldownMs: number;
  private preferredCdn: string | null = null;

  constructor(options?: {
    maxRetriesPerStream?: number;
    baseBackoffMs?: number;
    maxBackoffMs?: number;
    cooldownMs?: number;
  }) {
    this.maxRetriesPerStream = options?.maxRetriesPerStream ?? 4;
    this.baseBackoffMs = options?.baseBackoffMs ?? 1000;
    this.maxBackoffMs = options?.maxBackoffMs ?? 8000;
    this.cooldownMs = options?.cooldownMs ?? 60_000;
  }

  recordSuccess(cdnUrl: string, latencyMs?: number): void {
    const state = this.ensureState(cdnUrl);
    state.failures = 0;
    state.lastErrorAt = 0;
    if (typeof latencyMs === 'number' && Number.isFinite(latencyMs)) {
      state.lastLatencyMs = latencyMs;
    }
    this.preferredCdn = cdnUrl;
  }

  recordFailure(cdnUrl: string, now = Date.now()): void {
    const state = this.ensureState(cdnUrl);
    state.failures += 1;
    state.lastErrorAt = now;
    if (this.preferredCdn === cdnUrl) {
      this.preferredCdn = null;
    }
  }

  getPreferredCdn(availableCdns: readonly string[], now = Date.now()): string | null {
    if (availableCdns.length === 0) {
      return null;
    }

    if (this.preferredCdn && availableCdns.includes(this.preferredCdn)) {
      return this.preferredCdn;
    }

    const sorted = [...availableCdns].sort((a, b) => this.score(a, now) - this.score(b, now));

    return sorted[0] ?? null;
  }

  planRecovery(
    failedCdn: string,
    availableCdns: readonly string[],
    attempt: number,
    now = Date.now()
  ): RetryDecision {
    this.recordFailure(failedCdn, now);

    if (attempt >= this.maxRetriesPerStream) {
      return {
        shouldRetry: false,
        nextCdnUrl: null,
        delayMs: 0,
        attempt,
      };
    }

    const alternatives = availableCdns.filter((cdn) => cdn !== failedCdn);
    const nextCdn = alternatives.length > 0
      ? this.getPreferredCdn(alternatives, now)
      : failedCdn;

    const rawDelay = this.baseBackoffMs * (2 ** attempt);
    const delayMs = Math.min(rawDelay, this.maxBackoffMs);

    return {
      shouldRetry: nextCdn !== null,
      nextCdnUrl: nextCdn,
      delayMs,
      attempt: attempt + 1,
    };
  }

  reset(): void {
    this.states.clear();
    this.preferredCdn = null;
  }

  private ensureState(cdnUrl: string): CdnCandidateState {
    let state = this.states.get(cdnUrl);

    if (!state) {
      state = { cdnUrl, failures: 0, lastErrorAt: 0 };
      this.states.set(cdnUrl, state);
    }

    return state;
  }

  private score(cdnUrl: string, now: number): number {
    const state = this.states.get(cdnUrl);

    if (!state) {
      return 0;
    }

    const inCooldown = state.lastErrorAt > 0 && (now - state.lastErrorAt) < this.cooldownMs;
    const failurePenalty = inCooldown ? state.failures * 10_000 : state.failures * 100;
    const latencyPenalty = state.lastLatencyMs ?? 0;

    return failurePenalty + latencyPenalty;
  }
}

export type PlaybackErrorCategory = 'access' | 'decoder' | 'network';

/**
 * Классифицирует ошибку воспроизведения Media3 / сети (Air Player C1):
 * - `'access'`: 401/403/forbidden/unauthorized — повторы запрещены.
 * - `'decoder'`: ошибки кодека/рендерера/DRM — однократный fallback качества без CDN-шторма.
 * - `'network'`: таймаут, обрыв соединения, 5xx, IOException — допустим ограниченный CDN failover.
 */
export function classifyPlaybackError(message?: string): PlaybackErrorCategory {
  if (!message) {
    return 'network';
  }

  const lower = message.toLowerCase();
  if (/(^|\D)(401|403)(\D|$)|forbidden|unauthorized|access denied|premium required/.test(lower)) {
    return 'access';
  }

  if (/decoder|codec|mediacodec|exoplayback.*renderer|format.*unsupported|video.*surface/.test(lower)) {
    return 'decoder';
  }

  return 'network';
}

export const airCdnFailover = new AirCdnFailoverManager();
