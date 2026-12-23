const KIDS_BLOCKED_KEYWORDS = [
  '18+',
  'ужасы',
  'horror',
  'эротика',
  'erotic',
  'триллер',
  'thriller',
  'криминал',
  'crime',
];

/**
 * Проверяет, допустим ли фильм/сериал в детском режиме по жанрам и возрастному рейтингу.
 */
export function isFilmAllowedInKidsMode(meta: {
  genres?: readonly string[];
  ageRating?: string;
  title?: string;
}): boolean {
  const combined = [
    ...(meta.genres ?? []),
    meta.ageRating ?? '',
    meta.title ?? '',
  ]
    .join(' ')
    .toLowerCase();

  return !KIDS_BLOCKED_KEYWORDS.some((kw) => combined.includes(kw));
}

/**
 * Маскирует описание/заголовок непросмотренной серии при включённом режиме скрытия спойлеров.
 */
export function maskSpoilerText(text: string, isWatched: boolean, spoilerShield: boolean): string {
  if (!spoilerShield || isWatched || !text.trim()) {
    return text;
  }

  return 'Спойлер скрыт (режим защиты от спойлеров HDrezka Air)';
}

/**
 * Проверяет, нужно ли показывать кнопку «Пропустить заставку» в текущий момент воспроизведения.
 */
export function shouldShowSkipIntro(
  currentTimeSec: number,
  durationSec: number,
  enabled: boolean,
  skipSeconds: number
): boolean {
  if (!enabled || skipSeconds <= 0 || durationSec < 180) {
    return false;
  }

  return currentTimeSec >= 5 && currentTimeSec <= 180 && currentTimeSec + skipSeconds < durationSec - 30;
}
