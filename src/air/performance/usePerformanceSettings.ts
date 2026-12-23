import { PerformanceProfile } from 'Air/config/airConfig';
import { useConfigContext } from 'Context/ConfigContext';
import * as Device from 'expo-device';
import { useMemo } from 'react';

import { useAirRuntimeSettings } from './airSettingsStore';
import { PerformanceSettings, resolvePerformanceSettings } from './performanceProfiles';

/**
 * Возвращает эффективные настройки производительности HDrezka Air для текущего устройства.
 * Учитывает выбранный профиль (`auto`/`lite`/`balanced`/`quality`), флаг `isLowMode`
 * и фактический объём RAM.
 */
export function usePerformanceSettings(
  overrideProfile?: PerformanceProfile
): PerformanceSettings {
  const { isLowMode } = useConfigContext();
  const { performanceProfile } = useAirRuntimeSettings();
  const activeProfile = overrideProfile ?? performanceProfile;

  return useMemo(
    () => resolvePerformanceSettings(activeProfile, Device.totalMemory, isLowMode),
    [activeProfile, isLowMode]
  );
}
