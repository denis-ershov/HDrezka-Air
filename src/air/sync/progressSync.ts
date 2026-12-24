import { canSyncExternalProgress, PrivacyPolicyState } from 'Air/privacy/privacyPolicy';

/**
 * Синхронизация прогресса просмотра HDrezka Air (браузер <-> ТВ <-> устройства).
 *
 * Комплаенс (docs/SERVICE_RULES.md):
 * - Никогда не передаёт учётные данные или cookies HDrezka сторонним серверам.
 * - Хранит и синхронизирует только обезличенные таймкоды просмотра.
 */

export interface AirWatchProgressRecord {
  readonly filmId: string;
  readonly filmLink: string;
  readonly voiceId?: string;
  readonly season?: number;
  readonly episode?: number;
  readonly positionSec: number;
  readonly durationSec: number;
  readonly updatedAt: number;
}

export type AirProgressMap = Record<string, AirWatchProgressRecord>;

export function buildProgressKey(
  filmId: string,
  season?: number,
  episode?: number
): string {
  return `${filmId}:${season ?? 0}:${episode ?? 0}`;
}

/**
 * Слияние локальных и удалённых таймкодов (Last-Write-Wins по `updatedAt`).
 */
export function mergeProgressMaps(
  local: AirProgressMap,
  remote: AirProgressMap
): AirProgressMap {
  const merged: AirProgressMap = { ...local };

  for (const [key, remoteRec] of Object.entries(remote)) {
    const localRec = merged[key];
    if (!localRec) {
      merged[key] = remoteRec;
      continue;
    }

    if (
      remoteRec.updatedAt > localRec.updatedAt
      || (remoteRec.updatedAt === localRec.updatedAt && remoteRec.positionSec > localRec.positionSec)
    ) {
      merged[key] = remoteRec;
    }
  }

  return merged;
}

/**
 * Валидирует URL, полученный по LAN Handoff: разрешает только HTTPS-ссылки
 * с непустым путём (защита от `javascript:`, `file:`, `intent:` и открытого HTTP).
 */
export function validateHandoffUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    const isInvalid = parsed.protocol !== 'https:'
      || !parsed.hostname
      || Boolean(parsed.username)
      || Boolean(parsed.password)
      || parsed.pathname === '/';
    if (isInvalid) {
      return null;
    }

    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Парсит строку времени (`12:34`, `1:02:15`, `754`) в секунды.
 */
export function parseTimeToSeconds(input: string): number {
  const trimmed = input.trim();
  if (!trimmed) {
    return 0;
  }

  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    return Math.max(0, Math.floor(Number(trimmed)));
  }

  const parts = trimmed.split(':').map((p) => Number(p));
  if (parts.some((n) => Number.isNaN(n) || n < 0)) {
    return 0;
  }

  if (parts.length === 2) {
    return Math.floor(parts[0] * 60 + parts[1]);
  }
  if (parts.length === 3) {
    return Math.floor(parts[0] * 3600 + parts[1] * 60 + parts[2]);
  }

  return 0;
}

/**
 * Генерирует компактный букмарклет для браузера ПК/телефона:
 * читает текущий URL и `<video>.currentTime` на открытой вкладке и отправляет
 * напрямую на ТВ по локальному маршруту `/api/handoff`.
 */
export function buildBrowserHandoffBookmarklet(shortUrl: string, pin: string): string {
  const cleanUrl = shortUrl.replace(/\/+$/, '');
  const code = [
    '(function(){',
    'var v=document.querySelector(\'video\');',
    'var t=v?Math.floor(v.currentTime||0):0;',
    `fetch('${cleanUrl}/api/handoff',{`,
    'method:\'POST\',',
    `headers:{'Content-Type':'application/json','X-Air-Pin':'${pin}'},`,
    'body:JSON.stringify({url:location.href,positionSec:t})',
    '}).then(function(r){alert(r.ok?\'Отправлено на ТВ (\'+t+\'с)\':\'Ошибка PIN\');})',
    '.catch(function(){alert(\'Нет связи с ТВ в локальной сети\');});',
    '})();',
  ].join('');

  return `javascript:${encodeURIComponent(code)}`;
}

export interface WebDavSyncConfig {
  readonly getPrivacy: () => PrivacyPolicyState;
  readonly endpointUrl: string;
  readonly username: string;
  readonly password: string;
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function encodeBase64(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let out = '';

  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triple = (a << 16) | (b << 8) | c;

    out += BASE64_CHARS[(triple >> 18) & 0x3f];
    out += BASE64_CHARS[(triple >> 12) & 0x3f];
    out += i + 1 < bytes.length ? BASE64_CHARS[(triple >> 6) & 0x3f] : '=';
    out += i + 2 < bytes.length ? BASE64_CHARS[triple & 0x3f] : '=';
  }

  return out;
}

function encodeBasicAuth(username: string, password: string): string {
  return `Basic ${encodeBase64(`${username}:${password}`)}`;
}

/**
 * Опциональный клиент синхронизации таймкодов через личный WebDAV (Nextcloud / Яндекс.Диск / др.).
 */
export class WebDavProgressSyncClient {
  private readonly fileUrl: string;
  private readonly authHeader: string;

  private readonly getPrivacy: () => PrivacyPolicyState;

  constructor(config: WebDavSyncConfig) {
    const url = new URL(config.endpointUrl);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
      throw new Error('WebDAV requires an HTTPS endpoint without credentials or query parameters');
    }
    this.getPrivacy = config.getPrivacy;
    const base = config.endpointUrl.replace(/\/+$/, '');
    this.fileUrl = base.endsWith('.json') ? base : `${base}/hdrezka-air-progress.json`;
    this.authHeader = encodeBasicAuth(config.username, config.password);
  }

  async pull(): Promise<AirProgressMap> {
    if (!canSyncExternalProgress(this.getPrivacy())) {
      throw new Error('WebDAV disabled in incognito mode');
    }
    const res = await fetch(this.fileUrl, {
      method: 'GET',
      headers: { Authorization: this.authHeader },
    });

    if (res.status === 404) {
      return {};
    }
    if (!res.ok) {
      throw new Error(`WebDAV pull failed: HTTP ${res.status}`);
    }

    const parsed = (await res.json()) as AirProgressMap;

    return parsed && typeof parsed === 'object' ? parsed : {};
  }

  async push(map: AirProgressMap): Promise<void> {
    if (!canSyncExternalProgress(this.getPrivacy())) {
      throw new Error('WebDAV disabled in incognito mode');
    }
    const res = await fetch(this.fileUrl, {
      method: 'PUT',
      headers: {
        Authorization: this.authHeader,
        'Content-Type': 'application/json; charset=utf-8',
      },
      body: JSON.stringify(map),
    });

    if (!res.ok) {
      throw new Error(`WebDAV push failed: HTTP ${res.status}`);
    }
  }

  async sync(local: AirProgressMap): Promise<AirProgressMap> {
    const remote = await this.pull();
    const merged = mergeProgressMaps(local, remote);
    await this.push(merged);

    return merged;
  }
}
