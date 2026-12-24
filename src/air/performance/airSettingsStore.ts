import { DEFAULT_PERFORMANCE_PROFILE, PerformanceProfile } from 'Air/config/airConfig';
import { useSyncExternalStore } from 'react';
import { storage } from 'Util/Storage';

const PROFILE_KEY = 'air_performance_profile';
const STATS_HUD_KEY = 'air_show_player_stats_hud';

export interface AirRuntimeSettings {
  readonly performanceProfile: PerformanceProfile;
  readonly showPlayerStatsHud: boolean;
}

type Listener = () => void;

const listeners = new Set<Listener>();

function loadInitialSettings(): AirRuntimeSettings {
  try {
    const misc = storage.getMiscStorage();
    const rawProfile = misc.loadString(PROFILE_KEY) as PerformanceProfile | undefined;
    const validProfiles: PerformanceProfile[] = ['auto', 'ultra_lite', 'lite', 'balanced', 'quality'];
    const performanceProfile =
      rawProfile && validProfiles.includes(rawProfile)
        ? rawProfile
        : DEFAULT_PERFORMANCE_PROFILE;
    const showPlayerStatsHud = misc.loadString(STATS_HUD_KEY) === '1';

    return { performanceProfile, showPlayerStatsHud };
  } catch {
    return {
      performanceProfile: DEFAULT_PERFORMANCE_PROFILE,
      showPlayerStatsHud: false,
    };
  }
}

let currentState: AirRuntimeSettings = loadInitialSettings();

function emitChange(): void {
  listeners.forEach((listener) => listener());
}

export function getAirRuntimeSettings(): AirRuntimeSettings {
  return currentState;
}

export function setAirPerformanceProfile(profile: PerformanceProfile): void {
  if (currentState.performanceProfile === profile) {
    return;
  }

  currentState = { ...currentState, performanceProfile: profile };
  try {
    storage.getMiscStorage().saveString(PROFILE_KEY, profile);
  } catch {
    // Игнорируем ошибку записи в тестовом/ограниченном окружении.
  }
  emitChange();
}

export function setAirShowPlayerStatsHud(enabled: boolean): void {
  if (currentState.showPlayerStatsHud === enabled) {
    return;
  }

  currentState = { ...currentState, showPlayerStatsHud: enabled };
  try {
    storage.getMiscStorage().saveString(STATS_HUD_KEY, enabled ? '1' : '0');
  } catch {
    // Игнорируем ошибку записи в тестовом/ограниченном окружении.
  }
  emitChange();
}

export function subscribeAirRuntimeSettings(listener: Listener): () => void {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

export function useAirRuntimeSettings(): AirRuntimeSettings {
  return useSyncExternalStore(
    subscribeAirRuntimeSettings,
    getAirRuntimeSettings,
    getAirRuntimeSettings
  );
}
