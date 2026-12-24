import type { FilmCardInterface } from 'Type/FilmCard.interface';

export function ordered<T extends { id: string }>(items: T[], order: string[], hidden: string[] = []) {
  const ranks = new Map(order.map((id, i) => [id, i]));
  const visible = items.filter(({ id }) => !hidden.includes(id));

  return (visible.length ? visible : items.slice(0, 1)).sort((a, b) => (
    (ranks.get(a.id) ?? order.length) - (ranks.get(b.id) ?? order.length)
  ));
}

export function uniqueCards(cards: FilmCardInterface[]) {
  const seen = new Set<string>();

  return cards.filter(({ id, link }) => {
    const key = id || link;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);

    return true;
  });
}

export type Filters = { from: string; to: string; include: string[]; exclude: string[] };
export const emptyFilters: Filters = { from: '', to: '', include: [], exclude: [] };

export function matchesFilters(card: FilmCardInterface, filters: Filters) {
  const year = Number((card.subtitle ?? '').match(/\b(?:19|20)\d{2}\b/)?.[0]);
  if ((filters.from || filters.to) && (!year || year < Number(filters.from) || year > Number(filters.to || 9999))) {
    return false;
  }
  const countries = (card.subtitle ?? '').split(/[,/·]/).map((part) => part.trim());

  return (!filters.include.length || filters.include.some((name) => countries.includes(name)))
    && !filters.exclude.some((name) => countries.includes(name));
}

export function yearOf(part: { year: string }) {
  return Number(part.year.match(/\d{4}/)?.[0] ?? 9999);
}

export function normalizeAccent(input: string) {
  const hex = input.trim().replace(/^#/, '').toUpperCase();
  const full = hex.length === 3 ? hex.split('').map((ch) => ch + ch).join('') : hex;

  return /^[\dA-F]{6}$/.test(full) ? `#${ full}` : '';
}

export function posterRating(ratings: { name?: string; text?: string; rating: number }[] = []) {
  for (const [pattern, prefix] of [[/imdb/i, 'IMDb'], [/кино\s*поиск|kinopoisk/i, 'КП']] as const) {
    const item = ratings.find(({ name, text, rating }) => (
      rating > 0 && rating <= 10 && pattern.test(name || text || '')
    ));
    if (item) {
      return `${prefix } ${ item.rating.toFixed(1)}`;
    }
  }

  return '';
}
