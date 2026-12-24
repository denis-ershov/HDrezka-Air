/**
 * Пассивный TTL-кэш каталога с in-flight coalescing (склейкой параллельных запросов).
 * Адаптирован по паттерну ListCache.cs из HDREZKA for Windows (MIT License).
 *
 * Особенности:
 * - Не делает фоновых запросов и скрейпинга (строго в рамках п. 3 правил HDrezka).
 * - Параллельные запросы с одинаковым ключом склеиваются в один сетевой запрос.
 * - Проверка идентичности запроса защищает от гонки при `clear()` / `delete()`:
 *   устаревший in-flight запрос, стартовавший до очистки, никогда не перезапишет свежий кэш.
 */

interface CacheEntry<T> {
  readonly value: T;
  readonly expiresAt: number;
}

export class AirListCache {
  private readonly entries = new Map<string, CacheEntry<unknown>>();
  private readonly inFlight = new Map<string, Promise<unknown>>();
  private readonly maxEntries: number;

  constructor(maxEntries = 100) {
    this.maxEntries = maxEntries;
  }

  async getOrFetch<T>(
    key: string,
    ttlMs: number,
    fetcher: () => Promise<T>,
    now = Date.now()
  ): Promise<T> {
    const existing = this.entries.get(key);

    if (existing && existing.expiresAt > now) {
      return existing.value as T;
    }

    const pending = this.inFlight.get(key);

    if (pending) {
      return pending as Promise<T>;
    }

    const request: Promise<T> = Promise.resolve().then(async () => {
      try {
        const value = await fetcher();

        // Сохраняем результат только если кэш не был сброшен за время сетевого запроса
        if (this.inFlight.get(key) === request && value !== null && value !== undefined) {
          this.set(key, value, ttlMs);
        }

        return value;
      } finally {
        if (this.inFlight.get(key) === request) {
          this.inFlight.delete(key);
        }
      }
    });

    this.inFlight.set(key, request);

    return request;
  }

  set<T>(key: string, value: T, ttlMs: number, now = Date.now()): void {
    if (this.entries.size >= this.maxEntries && !this.entries.has(key)) {
      const oldestKey = this.entries.keys().next().value;

      if (oldestKey !== undefined) {
        this.entries.delete(oldestKey);
      }
    }

    this.entries.set(key, {
      value,
      expiresAt: now + ttlMs,
    });
  }

  peek<T>(key: string): T | undefined {
    return this.entries.get(key)?.value as T | undefined;
  }

  get<T>(key: string, now = Date.now()): T | undefined {
    const entry = this.entries.get(key);

    if (!entry) {
      return undefined;
    }

    if (entry.expiresAt <= now) {
      this.entries.delete(key);

      return undefined;
    }

    return entry.value as T;
  }

  delete(key: string): void {
    this.entries.delete(key);
    this.inFlight.delete(key);
  }

  /** Сброс кэша (обязателен при смене зеркала или выходе из аккаунта). */
  clear(): void {
    this.entries.clear();
    this.inFlight.clear();
  }

  get size(): number {
    return this.entries.size;
  }
}

export const airListCache = new AirListCache(120);
