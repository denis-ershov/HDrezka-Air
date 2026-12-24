/**
 * Память D-Pad фокуса HDrezka Air (Этап 5, ориентир — HDrezka TV Astro).
 * Запоминает последний focusKey для каждого экрана/секции, чтобы при возврате
 * из карточки фильма или плеера фокус возвращался на ту же карточку, а не в начало списка.
 */

const focusMap = new Map<string, string>();

export function rememberFocusKey(screenId: string, focusKey: string): void {
  if (!screenId || !focusKey) {
    return;
  }

  focusMap.set(screenId, focusKey);
}

export function getRememberedFocusKey(screenId: string): string | undefined {
  return focusMap.get(screenId);
}

export function clearRememberedFocusKey(screenId?: string): void {
  if (!screenId) {
    focusMap.clear();

    return;
  }

  focusMap.delete(screenId);
}

/**
 * Находит индекс карточки для восстановления фокуса после возврата из плеера
 * или перефильтрации списка (Air Engine B3). Если исходная карточка исчезла,
 * возвращает ближайший доступный индекс в пределах списка (или -1 для пустого).
 */
export function resolveRestoredFocusIndex<T extends { id: string }>(
  items: readonly T[],
  rememberedId: string | undefined,
  lastKnownIndex = 0
): number {
  if (items.length === 0) {
    return -1;
  }

  if (rememberedId) {
    const exact = items.findIndex((item) => item.id === rememberedId);
    if (exact !== -1) {
      return exact;
    }
  }

  const clamped = Math.max(0, Math.min(lastKnownIndex, items.length - 1));

  return clamped;
}
