import { PerformanceProfile } from 'Air/config/airConfig';
import { useConfigContext } from 'Context/ConfigContext';
import * as Device from 'expo-device';
import { Image } from 'expo-image';
import { getAirMemoryState, subscribeMemoryPressure } from 'Modules/air-player-stats';
import { useMemo, useSyncExternalStore } from 'react';
import { AppState, AppStateStatus } from 'react-native';

import { airAdaptiveAuto, evaluateMemoryPressure } from './adaptiveAuto';
import {
  getAirRuntimeSettings,
  subscribeAirRuntimeSettings,
  useAirRuntimeSettings,
} from './airSettingsStore';
import { PerformanceSettings, resolvePerformanceSettings } from './performanceProfiles';

const MEMORY_POLL_INTERVAL_MS = 30_000;

let activeSubscribers = 0;
let isAppForeground = AppState.currentState === 'active' || AppState.currentState === 'unknown';
let autoMonitorTimer: ReturnType<typeof setInterval> | null = null;
let unsubscribeNativeMemory: (() => void) | null = null;
let unsubscribeSettings: (() => void) | null = null;
let memoryWarningSub: { remove: () => void } | null = null;
let appStateSub: { remove: () => void } | null = null;

function handleSystemMemoryPressure(severe = false): void {
  airAdaptiveAuto.reportMemoryPressure();
  if (severe) {
    airAdaptiveAuto.reportMemoryPressure();
  }
  Image.clearMemoryCache().catch(() => {});
}

function stopPollTimer(): void {
  if (autoMonitorTimer !== null) {
    clearInterval(autoMonitorTimer);
    autoMonitorTimer = null;
  }
}

function syncMemoryMonitorState(): void {
  const shouldPoll =
    activeSubscribers > 0 &&
    isAppForeground &&
    getAirRuntimeSettings().performanceProfile === 'auto';

  if (shouldPoll && autoMonitorTimer === null) {
    autoMonitorTimer = setInterval(() => {
      if (!isAppForeground || getAirRuntimeSettings().performanceProfile !== 'auto') {
        stopPollTimer();

        return;
      }
      const sample = getAirMemoryState();
      if (sample) {
        const severity = evaluateMemoryPressure(sample);
        if (severity !== 'none') {
          handleSystemMemoryPressure(severity === 'severe');

          return;
        }
      }
      airAdaptiveAuto.tryRecover();
    }, MEMORY_POLL_INTERVAL_MS);
  } else if (!shouldPoll) {
    stopPollTimer();
  }
}

function attachGlobalMemoryListeners(): void {
  if (!unsubscribeNativeMemory) {
    unsubscribeNativeMemory = subscribeMemoryPressure((_level, severe) => {
      if (getAirRuntimeSettings().performanceProfile === 'auto') {
        handleSystemMemoryPressure(severe);
      }
    });
  }

  if (!memoryWarningSub) {
    memoryWarningSub = AppState.addEventListener('memoryWarning', () => {
      if (getAirRuntimeSettings().performanceProfile === 'auto') {
        handleSystemMemoryPressure(false);
      }
    });
  }

  if (!appStateSub) {
    appStateSub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      isAppForeground = nextState === 'active';
      syncMemoryMonitorState();
    });
  }

  if (!unsubscribeSettings) {
    unsubscribeSettings = subscribeAirRuntimeSettings(() => {
      syncMemoryMonitorState();
    });
  }
}

function detachGlobalMemoryListeners(): void {
  stopPollTimer();
  unsubscribeNativeMemory?.();
  unsubscribeNativeMemory = null;
  memoryWarningSub?.remove();
  memoryWarningSub = null;
  appStateSub?.remove();
  appStateSub = null;
  unsubscribeSettings?.();
  unsubscribeSettings = null;
}

/**
 * Подписка для `useSyncExternalStore`: React вызывает её после коммита (не во время рендера),
 * поэтому управление единым таймером памяти работает без побочных эффектов в рендере карточек
 * и немедленно останавливается в фоне, при ручном профиле или при размонтировании всех потребителей.
 */
function subscribeDowngrade(listener: () => void): () => void {
  const unsubscribeStore = airAdaptiveAuto.subscribe(listener);
  activeSubscribers += 1;
  if (activeSubscribers === 1) {
    attachGlobalMemoryListeners();
  }
  syncMemoryMonitorState();

  return () => {
    unsubscribeStore();
    activeSubscribers = Math.max(0, activeSubscribers - 1);
    if (activeSubscribers === 0) {
      detachGlobalMemoryListeners();
    }
  };
}

const getDowngradeSnapshot = () => airAdaptiveAuto.getDowngradeSteps();

/**
 * Возвращает эффективные настройки производительности HDrezka Air.
 * Использует лёгкий `useSyncExternalStore` без `useState`/`useEffect` в каждой карточке каталога.
 */
export function usePerformanceSettings(
  overrideProfile?: PerformanceProfile
): PerformanceSettings {
  const { isLowMode } = useConfigContext();
  const { performanceProfile } = useAirRuntimeSettings();
  const activeProfile = overrideProfile ?? performanceProfile;
  const downgradeSteps = useSyncExternalStore(
    subscribeDowngrade,
    getDowngradeSnapshot,
    getDowngradeSnapshot
  );

  return useMemo(() => {
    const base = resolvePerformanceSettings(activeProfile, Device.totalMemory, isLowMode);
    if (activeProfile !== 'auto' || downgradeSteps <= 0) {
      return base;
    }

    const effectiveTier = airAdaptiveAuto.applyToTier(activeProfile, base.profile);

    return effectiveTier === base.profile
      ? base
      : resolvePerformanceSettings(effectiveTier, Device.totalMemory, isLowMode);
  }, [activeProfile, isLowMode, downgradeSteps]);
}
