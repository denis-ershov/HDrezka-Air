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
