/**
 * Центральная конфигурация и feature-флаги HDrezka Air.
 * Все новые подсистемы изолированы в `src/air/` для минимизации конфликтов
 * при синхронизации с upstream-репозиторием Lumen.
 */

export type PerformanceProfile = 'auto' | 'ultra_lite' | 'lite' | 'balanced' | 'quality';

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
/** Ожидаемый SHA-256 отпечаток постоянного release-сертификата HDrezka Air (A4). */
export const AIR_RELEASE_CERT_SHA256 =
  'c543a3190198d1154101152bb06fd73c443bc257546d6e4338491e93613f53aa';

export const AIR_FEATURES: AirFeatureFlags = {
  enableVideoDownloads: false,
  enableFirebaseSync: false,
  requireHttpsForAuth: true,
};

export const DEFAULT_PERFORMANCE_PROFILE: PerformanceProfile = 'auto';
