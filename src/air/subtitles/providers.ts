/**
 * Архитектура внешних провайдеров субтитров HDrezka Air (Этап 4, clean-room).
 * Поддерживаемые провайдеры P0: OpenSubtitles.com (REST API v1), SubDL, SubSource.
 * Запросы отправляют только метаданные видео (название/IMDB/сезон/серия),
 * никогда не передавая учётные данные HDrezka.
 */

export type SubtitleProviderId = 'opensubtitles' | 'subdl' | 'subsource';

export interface SubtitleSearchQuery {
  readonly title: string;
  readonly year?: number;
  readonly imdbId?: string;
  readonly season?: number;
  readonly episode?: number;
  readonly languages: readonly string[];
}

export interface SubtitleSearchResult {
  readonly provider: SubtitleProviderId;
  readonly id: string;
  readonly language: string;
  readonly releaseName: string;
  readonly downloadUrl?: string;
  readonly fileId?: number;
  readonly downloadsCount: number;
  readonly hearingImpaired?: boolean;
  readonly score: number;
}

export interface SubtitleProvider {
  readonly id: SubtitleProviderId;
  readonly displayName: string;
  search(query: SubtitleSearchQuery): Promise<SubtitleSearchResult[]>;
}

export function scoreSubtitleResult(
  item: {
    language: string;
    releaseName: string;
    downloadsCount: number;
    matchedImdb?: boolean;
    matchedEpisode?: boolean;
  },
  query: SubtitleSearchQuery
): number {
  let score = 0;

  if (item.matchedImdb) {
    score += 50;
  }
  if (item.matchedEpisode) {
    score += 30;
  }
  if (query.languages.includes(item.language.toLowerCase())) {
    score += 20;
  }
  if (item.releaseName.toLowerCase().includes(query.title.toLowerCase())) {
    score += 10;
  }

  score += Math.min(20, Math.floor(Math.log10(Math.max(1, item.downloadsCount)) * 4));

  return score;
}

/**
 * Провайдер OpenSubtitles.com REST API v1.
 * Требует пользовательский API key (бесплатная регистрация на opensubtitles.com).
 */
export class OpenSubtitlesProvider implements SubtitleProvider {
  readonly id: SubtitleProviderId = 'opensubtitles';
  readonly displayName = 'OpenSubtitles.com';
  private readonly apiKey: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  async search(query: SubtitleSearchQuery): Promise<SubtitleSearchResult[]> {
    if (!this.apiKey) {
      return [];
    }

    const params = new URLSearchParams();
    if (query.imdbId) {
      params.set('imdb_id', query.imdbId.replace(/^tt/i, ''));
    } else {
      params.set('query', query.title);
    }
    if (query.year) {
      params.set('year', String(query.year));
    }
    if (query.season) {
      params.set('season_number', String(query.season));
    }
    if (query.episode) {
      params.set('episode_number', String(query.episode));
    }
    if (query.languages.length > 0) {
      params.set('languages', query.languages.join(','));
    }

    const response = await fetch(`https://api.opensubtitles.com/api/v1/subtitles?${params.toString()}`, {
      headers: {
        'Api-Key': this.apiKey,
        Accept: 'application/json',
        'User-Agent': 'HDrezkaAir v0.1.0',
      },
    });

    if (!response.ok) {
      return [];
    }

    const payload = (await response.json()) as {
      data?: {
        id: string;
        attributes?: {
          language?: string;
          release?: string;
          download_count?: number;
          hearing_impaired?: boolean;
          files?: { file_id: number }[];
        };
      }[];
    };

    return (payload.data ?? [])
      .map((entry) => {
        const attr = entry.attributes;
        const language = (attr?.language ?? 'en').toLowerCase();
        const releaseName = attr?.release ?? query.title;
        const downloadsCount = attr?.download_count ?? 0;

        return {
          provider: this.id,
          id: entry.id,
          language,
          releaseName,
          fileId: attr?.files?.[0]?.file_id,
          downloadsCount,
          hearingImpaired: attr?.hearing_impaired,
          score: scoreSubtitleResult(
            {
              language,
              releaseName,
              downloadsCount,
              matchedImdb: Boolean(query.imdbId),
              matchedEpisode: Boolean(query.season && query.episode),
            },
            query
          ),
        };
      })
      .sort((a, b) => b.score - a.score);
  }
}

/**
 * Второй шаг OpenSubtitles.com REST API v1: обмен `file_id` на временную ссылку скачивания.
 */
export async function requestOpenSubtitlesDownloadUrl(
  apiKey: string,
  fileId: number
): Promise<string | null> {
  if (!apiKey || !fileId) {
    return null;
  }

  const response = await fetch('https://api.opensubtitles.com/api/v1/download', {
    method: 'POST',
    headers: {
      'Api-Key': apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'User-Agent': 'HDrezkaAir v0.3.0',
    },
    body: JSON.stringify({ file_id: fileId }),
  });

  if (!response.ok) {
    return null;
  }

  const payload = (await response.json()) as { link?: string };

  return payload.link ?? null;
}

/**
 * Провайдер SubDL API v1.
 */
export class SubDlProvider implements SubtitleProvider {
  readonly id: SubtitleProviderId = 'subdl';
  readonly displayName = 'SubDL';
  private readonly apiKey: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  async search(query: SubtitleSearchQuery): Promise<SubtitleSearchResult[]> {
    if (!this.apiKey) {
      return [];
    }

    const params = new URLSearchParams({
      api_key: this.apiKey,
      film_name: query.title,
    });
    if (query.imdbId) {
      params.set('imdb_id', query.imdbId);
    }
    if (query.season) {
      params.set('season_number', String(query.season));
    }
    if (query.episode) {
      params.set('episode_number', String(query.episode));
    }
    if (query.languages.length > 0) {
      params.set('languages', query.languages.join(',').toUpperCase());
    }

    const response = await fetch(`https://api.subdl.com/api/v1/subtitles?${params.toString()}`);

    if (!response.ok) {
      return [];
    }

    const payload = (await response.json()) as {
      subtitles?: {
        release_name?: string;
        lang?: string;
        url?: string;
      }[];
    };

    return (payload.subtitles ?? [])
      .map((item, idx) => {
        const language = (item.lang ?? 'en').toLowerCase();
        const releaseName = item.release_name ?? query.title;

        return {
          provider: this.id,
          id: `subdl-${idx}-${releaseName}`,
          language,
          releaseName,
          downloadUrl: item.url ? `https://dl.subdl.com${item.url}` : undefined,
          downloadsCount: 0,
          score: scoreSubtitleResult(
            {
              language,
              releaseName,
              downloadsCount: 0,
              matchedImdb: Boolean(query.imdbId),
              matchedEpisode: Boolean(query.season && query.episode),
            },
            query
          ),
        };
      })
      .sort((a, b) => b.score - a.score);
  }
}

/**
 * Агрегатор параллельного поиска по всем активным провайдерам.
 */
export async function searchAllSubtitleProviders(
  providers: readonly SubtitleProvider[],
  query: SubtitleSearchQuery
): Promise<SubtitleSearchResult[]> {
  const settled = await Promise.allSettled(providers.map((p) => p.search(query)));
  const results: SubtitleSearchResult[] = [];

  for (const item of settled) {
    if (item.status === 'fulfilled') {
      results.push(...item.value);
    }
  }

  return results.sort((a, b) => b.score - a.score);
}
