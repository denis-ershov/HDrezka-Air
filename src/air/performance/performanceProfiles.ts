/**
 * Профили производительности HDrezka Air (Этап 2).
 * Режим `auto` выбирает профиль на основе объёма оперативной памяти устройства.
 */

import { PerformanceProfile } from 'Air/config/airConfig';

export type ResolvedPerformanceProfile = Exclude<PerformanceProfile, 'auto'>;

export interface PlayerBufferProfile {
  readonly minBufferMs: number;
  readonly maxBufferMs: number;
  readonly bufferForPlaybackMs: number;
  readonly bufferForPlaybackAfterRebufferMs: number;
  readonly backBufferMs: number;
  readonly targetBufferBytes: number;
}

export interface PerformanceSettings {
  readonly profile: ResolvedPerformanceProfile;
  /** Отключает Animated.View и плавный скролл карточек в ТВ-каталоге. */
  readonly disableCardAnimations: boolean;
  /** Длительность fade-перехода постеров в expo-image (мс). */
  readonly imageTransitionMs: number;
  /** Политика кэширования постеров в expo-image. */
  readonly imageCachePolicy: 'disk' | 'memory-disk';
  /** Максимальная ширина декодирования постера (px). */
  readonly posterMaxDecodeWidth: number;
  /** Лимит одновременных HTTP-загрузок постеров при быстром скролле. */
  readonly posterMaxConcurrentLoads: number;
  /** Количество строк, которые FlashList держит предрендеренными за экраном. */
  readonly gridDrawDistanceRows: number;
  /** Размонтировать ли неактивные экраны вкладок навигатора. */
  readonly detachInactiveScreens: boolean;
  /** Очищать ли memory-кэш изображений при открытии видеоплеера (паттерн HDRC). */
  readonly clearImageMemoryOnPlayerOpen: boolean;
  /** Лимиты буфера Media3 (используются в Этапе 3). */
  readonly playerBuffer: PlayerBufferProfile;
}

const MB = 1024 * 1024;

export const PERFORMANCE_PROFILES: Record<ResolvedPerformanceProfile, PerformanceSettings> = {
  ultra_lite: {
    profile: 'ultra_lite',
    disableCardAnimations: true,
    imageTransitionMs: 0,
    imageCachePolicy: 'disk',
    posterMaxDecodeWidth: 180,
    posterMaxConcurrentLoads: 2,
    gridDrawDistanceRows: 0.75,
    detachInactiveScreens: true,
    clearImageMemoryOnPlayerOpen: true,
    playerBuffer: {
      minBufferMs: 8000,
      maxBufferMs: 18000,
      bufferForPlaybackMs: 1500,
      bufferForPlaybackAfterRebufferMs: 2500,
      backBufferMs: 5000,
      targetBufferBytes: 12 * MB,
    },
  },
  lite: {
    profile: 'lite',
    disableCardAnimations: true,
    imageTransitionMs: 0,
    imageCachePolicy: 'disk',
    posterMaxDecodeWidth: 260,
    posterMaxConcurrentLoads: 3,
    gridDrawDistanceRows: 1,
    detachInactiveScreens: true,
    clearImageMemoryOnPlayerOpen: true,
    playerBuffer: {
      minBufferMs: 10000,
      maxBufferMs: 25000,
      bufferForPlaybackMs: 1500,
      bufferForPlaybackAfterRebufferMs: 3000,
      backBufferMs: 10000,
      targetBufferBytes: 20 * MB,
    },
  },
  balanced: {
    profile: 'balanced',
    disableCardAnimations: false,
    imageTransitionMs: 0,
    imageCachePolicy: 'disk',
    posterMaxDecodeWidth: 360,
    posterMaxConcurrentLoads: 4,
    gridDrawDistanceRows: 1.5,
    detachInactiveScreens: true,
    clearImageMemoryOnPlayerOpen: true,
    playerBuffer: {
      minBufferMs: 15000,
      maxBufferMs: 45000,
      bufferForPlaybackMs: 2000,
      bufferForPlaybackAfterRebufferMs: 4000,
      backBufferMs: 20000,
      targetBufferBytes: 40 * MB,
    },
  },
  quality: {
    profile: 'quality',
    disableCardAnimations: false,
    imageTransitionMs: 250,
    imageCachePolicy: 'memory-disk',
    posterMaxDecodeWidth: 480,
    posterMaxConcurrentLoads: 10,
    gridDrawDistanceRows: 2,
    detachInactiveScreens: false,
    clearImageMemoryOnPlayerOpen: false,
    playerBuffer: {
      minBufferMs: 25000,
      maxBufferMs: 60000,
      bufferForPlaybackMs: 2500,
      bufferForPlaybackAfterRebufferMs: 5000,
      backBufferMs: 30000,
      targetBufferBytes: 64 * MB,
    },
  },
};

/**
 * Пороги автовыбора профиля по общему объёму RAM устройства.
 * <= 2.2 ГБ -> lite (бюджетные Android TV / приставки 1–2 ГБ)
 * <= 3.5 ГБ -> balanced (средние приставки 2–3 ГБ)
 * > 3.5 ГБ  -> quality (мощные приставки и смартфоны 4+ ГБ)
 */
const LITE_RAM_THRESHOLD_BYTES = 2200 * MB;
const BALANCED_RAM_THRESHOLD_BYTES = 3584 * MB;

export function detectAutoProfile(
  totalMemoryBytes: number | null | undefined,
  isLowModeFallback = false
): ResolvedPerformanceProfile {
  if (isLowModeFallback) {
    return 'lite';
  }

  if (typeof totalMemoryBytes !== 'number' || !Number.isFinite(totalMemoryBytes) || totalMemoryBytes <= 0) {
    return 'balanced';
  }

  if (totalMemoryBytes <= LITE_RAM_THRESHOLD_BYTES) {
    return 'lite';
  }

  if (totalMemoryBytes <= BALANCED_RAM_THRESHOLD_BYTES) {
    return 'balanced';
  }

  return 'quality';
}

export function resolvePerformanceSettings(
  requestedProfile: PerformanceProfile,
  totalMemoryBytes: number | null | undefined,
  isLowModeFallback = false
): PerformanceSettings {
  const resolved: ResolvedPerformanceProfile = requestedProfile === 'auto'
    ? detectAutoProfile(totalMemoryBytes, isLowModeFallback)
    : requestedProfile;

  return PERFORMANCE_PROFILES[resolved];
}
