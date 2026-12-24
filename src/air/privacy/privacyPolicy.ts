import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, randomBytes } from '@noble/hashes/utils.js';

/**
 * Единая политика приватности и PIN-защиты HDrezka Air.
 * Все подсистемы (серверный saveWatch, локальная история, таймкоды, история поиска,
 * WebDAV-синхронизация) обязаны проверять этот модуль перед записью данных.
 */

export interface PrivacyPolicyState {
  readonly incognitoMode: boolean;
}

const LEGACY_PIN_SALT = 'hdrezka-air-kids-pin-v1:';
const PIN_ITERATIONS = 5000;
const PIN_MAX_FAILURES = 5;
const PIN_LOCKOUT_MS = 60_000;

let pinFailureCount = 0;
let pinLockedUntil = 0;

interface LockoutStore {
  read(): string | null | undefined;
  write(raw: string): boolean;
}

let lockoutStore: LockoutStore | undefined;

export function bindKidsPinLockout(store: LockoutStore): void {
  lockoutStore = store;
  const raw = store.read();
  if (raw) {
    try {
      const { failures, until } = JSON.parse(raw);
      if (Number.isInteger(failures) && failures >= 0 && Number.isFinite(until)) {
        pinFailureCount = failures;
        pinLockedUntil = until;
      }
    } catch {
      pinLockedUntil = Date.now() + PIN_LOCKOUT_MS;
    }
  }
}

function persistLockout(): void {
  lockoutStore?.write(JSON.stringify({ failures: pinFailureCount, until: pinLockedUntil }));
}

export function canPersistServerWatch(state: PrivacyPolicyState): boolean {
  return !state.incognitoMode;
}

export function canPersistLocalHistory(state: PrivacyPolicyState): boolean {
  return !state.incognitoMode;
}

export function canPersistPlaybackTime(state: PrivacyPolicyState): boolean {
  return !state.incognitoMode;
}

export function canPersistSearchHistory(state: PrivacyPolicyState): boolean {
  return !state.incognitoMode;
}

export function canSyncExternalProgress(state: PrivacyPolicyState): boolean {
  return !state.incognitoMode;
}

function iteratedSha256(saltHex: string, pin: string, rounds: number): string {
  const encoder = new TextEncoder();
  let digest = sha256(encoder.encode(`${saltHex}:${pin}`));
  for (let i = 1; i < rounds; i += 1) {
    digest = sha256(digest);
  }

  return bytesToHex(digest);
}

/**
 * Вычисляет хэш PIN-кода с индивидуальной случайной 16-байтной солью
 * и многократным итеративным SHA-256 (`v2:<saltHex>:<hashHex>`).
 */
export function hashKidsPin(pin: string, customSaltHex?: string): string {
  const normalized = pin.trim();
  if (!normalized) {
    return '';
  }

  const saltHex = customSaltHex ?? bytesToHex(randomBytes(16));
  const hashHex = iteratedSha256(saltHex, normalized, PIN_ITERATIONS);

  return `v2:${saltHex}:${hashHex}`;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }

  return diff === 0;
}

export function getKidsPinLockoutRemainingMs(now = Date.now()): number {
  return Math.max(0, pinLockedUntil - now);
}

export function resetKidsPinLockout(): void {
  pinFailureCount = 0;
  pinLockedUntil = 0;
  persistLockout();
}

/**
 * Проверяет введённый PIN против сохранённого хэша (поддерживает v2 и legacy v1)
 * с защитой от перебора (блокировка на 60 сек после 5 неверных попыток).
 */
export function verifyKidsPin(pinAttempt: string, storedHash: string, now = Date.now()): boolean {
  if (!storedHash) {
    return true;
  }

  if (now < pinLockedUntil) {
    return false;
  }

  const normalized = pinAttempt.trim();
  let isMatch = false;

  if (storedHash.startsWith('v2:')) {
    const parts = storedHash.split(':');
    if (parts.length === 3) {
      const expected = iteratedSha256(parts[1], normalized, PIN_ITERATIONS);
      isMatch = constantTimeEqual(expected, parts[2]);
    }
  } else {
    const legacyExpected = bytesToHex(sha256(new TextEncoder().encode(`${LEGACY_PIN_SALT}${normalized}`)));
    isMatch = constantTimeEqual(legacyExpected, storedHash);
  }

  if (isMatch) {
    resetKidsPinLockout();

    return true;
  }

  pinFailureCount += 1;
  if (pinFailureCount >= PIN_MAX_FAILURES) {
    pinLockedUntil = now + PIN_LOCKOUT_MS;
    pinFailureCount = 0;
  }
  persistLockout();

  return false;
}
