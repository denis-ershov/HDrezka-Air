/**
 * Центральная конфигурация и feature-флаги HDrezka Air.
 * Все новые подсистемы изолированы в `src/air/` для минимизации конфликтов
 * при синхронизации с upstream-репозиторием Lumen.
 */

export type PerformanceProfile = 'auto' | 'lite' | 'balanced' | 'quality';

export interface AirFeatureFlags {
  /**
   * Загрузка/оффлайн-скачивание видео отключено по п. 1 и п. 3 правил сервиса HDrezka
   * (docs/SERVICE_RULES.md).
   */
  readonly enableVideoDownloads: boolean;
  /**
   * Firebase Firestore отключён по умолчанию (убираем Play Services overhead и внешнюю зависимость).
   */
  readonly enableFirebaseSync: boolean;
  /**
   * Запрещает отправку логина/пароля по незащищённому HTTP (идея из HDREZKA-Windows).
   */
  readonly requireHttpsForAuth: boolean;
}

export const AIR_APP_NAME = 'HDrezka Air';
export const AIR_APP_PACKAGE = 'com.hdrezkaair.app';

export const AIR_FEATURES: AirFeatureFlags = {
  enableVideoDownloads: false,
  enableFirebaseSync: false,
  requireHttpsForAuth: true,
};

export const DEFAULT_PERFORMANCE_PROFILE: PerformanceProfile = 'auto';
