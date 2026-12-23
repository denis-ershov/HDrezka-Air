/**
 * Константы и проверки соответствия правилам пользования сервисом HDrezka.
 * Источник: https://hdrezka.cm/rules/ (зафиксировано в docs/SERVICE_RULES.md).
 */

export const HDREZKA_RULES_URL = 'https://hdrezka.cm/rules/';
export const HDREZKA_MIRROR_EMAIL = 'mirror@hdrezka.org';
export const HDREZKA_PASSWORD_RESET_EMAIL = 'pswd@hdrezka.org';

export interface MirrorValidationResult {
  valid: boolean;
  reason?: 'empty' | 'invalid_url' | 'insecure_http';
  normalizedUrl?: string;
}

/**
 * Проверяет, безопасен ли адрес зеркала для отправки учётных данных (логин/пароль).
 * По правилам безопасности и опыту HDREZKA-Windows авторизация допускается только по HTTPS.
 */
export function validateMirrorForAuth(rawUrl: string): MirrorValidationResult {
  const trimmed = rawUrl.trim();

  if (!trimmed) {
    return { valid: false, reason: 'empty' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: 'invalid_url' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, reason: 'insecure_http' };
  }

  const normalizedUrl = `${parsed.protocol}//${parsed.host}${parsed.pathname.replace(/\/+$/, '')}`;

  return { valid: true, normalizedUrl };
}
