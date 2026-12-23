/**
 * Ядро собственной системы субтитров HDrezka Air (Этап 4).
 *
 * Покрывает:
 * - Определение формата/MIME (SRT, VTT, ASS, SSA, TTML) — паттерн Just Player (Unlicense).
 * - Автоопределение UTF-8 / Windows-1251 без сторонних библиотек.
 * - Сдвиг задержки (`offsetMs`) и пересчёт FPS (`23.976 <-> 25.000`) для SRT/VTT.
 * - Извлечение языка из имени файла и авто-матчинг файлов из ZIP-сезона с `(season, episode)`.
 * - Ключ запоминания субтитров и задержки per-episode.
 */

export type SubtitleFormat = 'srt' | 'vtt' | 'ass' | 'ssa' | 'ttml';

export const ALLOWED_SUBTITLE_EXTENSIONS = ['.srt', '.vtt', '.ass', '.ssa', '.ttml', '.zip'] as const;

export function detectSubtitleFormat(filenameOrUri: string): SubtitleFormat | null {
  const lower = filenameOrUri.toLowerCase().split('?')[0];

  if (lower.endsWith('.srt')) {
    return 'srt';
  }
  if (lower.endsWith('.vtt')) {
    return 'vtt';
  }
  if (lower.endsWith('.ass')) {
    return 'ass';
  }
  if (lower.endsWith('.ssa')) {
    return 'ssa';
  }
  if (lower.endsWith('.ttml') || lower.endsWith('.dfxp') || lower.endsWith('.xml')) {
    return 'ttml';
  }

  return null;
}

export function getSubtitleMimeType(format: SubtitleFormat): string {
  switch (format) {
    case 'vtt':
      return 'text/vtt';
    case 'ass':
    case 'ssa':
      return 'text/x-ssa';
    case 'ttml':
      return 'application/ttml+xml';
    case 'srt':
    default:
      return 'application/x-subrip';
  }
}

/**
 * Извлекает 2–3-буквенный код языка из имени файла (`Movie.2025.ru.srt` -> `'ru'`).
 */
export function extractLanguageFromFilename(filename: string): string | null {
  const clean = filename.split(/[\\/]/).pop() ?? filename;
  const match = clean.match(/\.([a-zA-Z]{2,3})(?:-[a-zA-Z]{2})?\.(?:srt|vtt|ass|ssa|ttml)$/i);

  return match ? match[1].toLowerCase() : null;
}

/**
 * Таблица декодирования верхних 128 байт Windows-1251 (0x80..0xFF) в Unicode.
 */
const CP1251_HIGH: readonly number[] = [
  0x0402, 0x0403, 0x201A, 0x0453, 0x201E, 0x2026, 0x2020, 0x2021,
  0x20AC, 0x2030, 0x0409, 0x2039, 0x040A, 0x040C, 0x040B, 0x040F,
  0x0452, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2013, 0x2014,
  0x0098, 0x2122, 0x0459, 0x203A, 0x045A, 0x045C, 0x045B, 0x045F,
  0x00A0, 0x040E, 0x045E, 0x0408, 0x00A4, 0x0490, 0x00A6, 0x00A7,
  0x0401, 0x00A9, 0x0404, 0x00AB, 0x00AC, 0x00AD, 0x00AE, 0x0407,
  0x00B0, 0x00B1, 0x0406, 0x0456, 0x0491, 0x00B5, 0x00B6, 0x00B7,
  0x0451, 0x2116, 0x0454, 0x00BB, 0x0458, 0x0405, 0x0455, 0x0457,
  0x0410, 0x0411, 0x0412, 0x0413, 0x0414, 0x0415, 0x0416, 0x0417,
  0x0418, 0x0419, 0x041A, 0x041B, 0x041C, 0x041D, 0x041E, 0x041F,
  0x0420, 0x0421, 0x0422, 0x0423, 0x0424, 0x0425, 0x0426, 0x0427,
  0x0428, 0x0429, 0x042A, 0x042B, 0x042C, 0x042D, 0x042E, 0x042F,
  0x0430, 0x0431, 0x0432, 0x0433, 0x0434, 0x0435, 0x0436, 0x0437,
  0x0438, 0x0439, 0x043A, 0x043B, 0x043C, 0x043D, 0x043E, 0x043F,
  0x0440, 0x0441, 0x0442, 0x0443, 0x0444, 0x0445, 0x0446, 0x0447,
  0x0448, 0x0449, 0x044A, 0x044B, 0x044C, 0x044D, 0x044E, 0x044F,
];

export function decodeWindows1251(bytes: Uint8Array): string {
  const chars: string[] = new Array(bytes.length);

  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i];
    chars[i] = b < 0x80 ? String.fromCharCode(b) : String.fromCharCode(CP1251_HIGH[b - 0x80]);
  }

  return chars.join('');
}

/**
 * Автоматически декодирует байты субтитров в UTF-8 строку:
 * - Если валидный UTF-8 (включая BOM) -> декодирует как UTF-8.
 * - При невалидных UTF-8 последовательностях -> декодирует как Windows-1251.
 */
export function decodeSubtitleBytes(bytes: Uint8Array): {
  text: string;
  encoding: 'utf-8' | 'windows-1251';
} {
  const hasUtf8Bom = bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF;
  const slice = hasUtf8Bom ? bytes.subarray(3) : bytes;

  try {
    const decoder = new TextDecoder('utf-8', { fatal: true });

    return {
      text: decoder.decode(slice),
      encoding: 'utf-8',
    };
  } catch {
    return {
      text: decodeWindows1251(bytes),
      encoding: 'windows-1251',
    };
  }
}

const TIMESTAMP_REGEX = /(\d{2}):(\d{2}):(\d{2})([,.])(\d{3})/g;

function formatTimestamp(totalMs: number, sep: string): string {
  const clamped = Math.max(0, Math.round(totalMs));
  const hours = Math.floor(clamped / 3_600_000);
  const minutes = Math.floor((clamped % 3_600_000) / 60_000);
  const seconds = Math.floor((clamped % 60_000) / 1000);
  const ms = clamped % 1000;

  return (
    `${String(hours).padStart(2, '0')}:`
    + `${String(minutes).padStart(2, '0')}:`
    + `${String(seconds).padStart(2, '0')}`
    + `${sep}${String(ms).padStart(3, '0')}`
  );
}

/**
 * Сдвигает все таймкоды SRT/VTT на `offsetMs` миллисекунд (положительный или отрицательный сдвиг).
 */
export function shiftSrtOrVttTimestamps(content: string, offsetMs: number): string {
  if (offsetMs === 0) {
    return content;
  }

  return content.replace(TIMESTAMP_REGEX, (_match, hh, mm, ss, sep, ms) => {
    const currentMs =
      Number(hh) * 3_600_000
      + Number(mm) * 60_000
      + Number(ss) * 1000
      + Number(ms);

    return formatTimestamp(currentMs + offsetMs, sep);
  });
}

/**
 * Пересчитывает таймкоды SRT/VTT при рассинхронизации FPS (например, 23.976 -> 25.000).
 */
export function rescaleSrtOrVttFps(content: string, fromFps: number, toFps: number): string {
  if (fromFps <= 0 || toFps <= 0 || fromFps === toFps) {
    return content;
  }

  const ratio = fromFps / toFps;

  return content.replace(TIMESTAMP_REGEX, (_match, hh, mm, ss, sep, ms) => {
    const currentMs =
      Number(hh) * 3_600_000
      + Number(mm) * 60_000
      + Number(ss) * 1000
      + Number(ms);

    return formatTimestamp(currentMs * ratio, sep);
  });
}

/**
 * Автоматически подбирает файл субтитров из списка (например, ZIP-архива сезона)
 * для заданных `season` и `episode`.
 */
export function matchEpisodeSubtitleFile(
  filenames: readonly string[],
  season: number,
  episode: number
): string | null {
  const candidates = filenames.filter((name) => detectSubtitleFormat(name) !== null);

  if (candidates.length === 0) {
    return null;
  }

  const sPad = String(season).padStart(2, '0');
  const ePad = String(episode).padStart(2, '0');

  const strictPatterns = [
    new RegExp(`s0?${season}[._\\s-]*e0?${episode}(?!\\d)`, 'i'),
    new RegExp(`\\b0?${season}x0?${episode}(?!\\d)`, 'i'),
    new RegExp(`s${sPad}e${ePad}`, 'i'),
  ];

  for (const pattern of strictPatterns) {
    const match = candidates.find((name) => pattern.test(name));

    if (match) {
      return match;
    }
  }

  const episodeOnlyPatterns = [
    new RegExp(`(?:ep?|episode)[._\\s-]*0?${episode}(?!\\d)`, 'i'),
    new RegExp(`(?:^|[\\s._-])0?${episode}(?:[\\s._-]|\\.[^.]+$)`, 'i'),
  ];

  for (const pattern of episodeOnlyPatterns) {
    const match = candidates.find((name) => pattern.test(name));

    if (match) {
      return match;
    }
  }

  return null;
}

export function buildEpisodeSubtitleKey(
  filmId: string,
  voiceId: string,
  season?: string | number,
  episode?: string | number
): string {
  return `air_sub:${filmId}:${voiceId}:${season ?? '0'}:${episode ?? '0'}`;
}
