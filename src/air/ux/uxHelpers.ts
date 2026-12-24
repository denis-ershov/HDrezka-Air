import type { FilmInterface } from 'Type/Film.interface';
import type { FilmCardInterface } from 'Type/FilmCard.interface';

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

  const restricted = /(?:^|\D)(?:16|18|21)\s*\+/.test(combined)
    || /^(?:16|18|21)(?:\D|$)/.test(meta.ageRating?.trim() ?? '');

  return !restricted && !KIDS_BLOCKED_KEYWORDS.some((kw) => combined.includes(kw));
}

export function isKidsCardAllowed(card: FilmCardInterface): boolean {
  const metadata = [card.subtitle, card.info ?? ''].join(' ');
  if (!isFilmAllowedInKidsMode({ title: card.title, genres: [metadata] })) {
    return false;
  }
  const ratings = Array.from(metadata.matchAll(/(?:^|\D)(\d{1,2})\s*\+/g));
  if (ratings.length) {
    return ratings.every((match) => Number(match[1]) <= 12);
  }

  return /(?:^|[\s,/])(?:детск|семейн|дитяч|сімейн|family\b|kids\b)/i.test(metadata);
}

// В сетке могут отсутствовать метаданные. Решение о просмотре принимаем по полной карточке.
export function isKidsFilmAllowed(film: FilmInterface): boolean {
  const genres = film.genres?.map((genre) => genre.name) ?? [];
  if (!isFilmAllowedInKidsMode({ title: film.title, genres, ageRating: film.age })) {
    return false;
  }

  const rating = film.age?.match(/(?:^|\D)(\d{1,2})(?:\D|$)/);
  if (rating) {
    return Number(rating[1]) <= 12;
  }

  return genres.some((genre) => /^(детск|семейн|дитяч|сімейн|family|kids)/i.test(genre.trim()));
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
