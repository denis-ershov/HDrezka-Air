import { buildEpisodeSubtitleKey } from 'Air/subtitles/subtitleCore';
import { AirFpsPreset } from 'Air/subtitles/subtitleCueParser';
import { useEffect, useState } from 'react';
import { storage } from 'Util/Storage';

export interface AirEpisodeSubtitlePrefs {
  primaryName?: string;
  primaryPath?: string;
  secondaryName?: string;
  secondaryPath?: string;
  offsetMs: number;
  fpsPreset: AirFpsPreset;
}

export interface AirSubtitleGlobalConfig {
  openSubtitlesApiKey: string;
  subDlApiKey: string;
  preferredLanguages: string[];
  dualSubtitlesEnabled: boolean;
}

const GLOBAL_CONFIG_KEY = 'air_subtitle_global_config';

const DEFAULT_GLOBAL_CONFIG: AirSubtitleGlobalConfig = {
  openSubtitlesApiKey: '',
  subDlApiKey: '',
  preferredLanguages: ['ru', 'en'],
  dualSubtitlesEnabled: false,
};

const DEFAULT_EPISODE_PREFS: AirEpisodeSubtitlePrefs = {
  offsetMs: 0,
  fpsPreset: '1:1',
};

type Listener = () => void;
const listeners = new Set<Listener>();

function emitChange(): void {
  listeners.forEach((fn) => fn());
}

function loadJson<T>(key: string): T | null {
  try {
    const raw = storage.getMiscStorage().loadString(key);

    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function saveJson<T>(key: string, value: T): void {
  try {
    storage.getMiscStorage().saveString(key, JSON.stringify(value));
  } catch {
    // ignore storage errors in non-native environments
  }
}

function saveSecureJson<T>(key: string, value: T): boolean {
  try {
    const raw = JSON.stringify(value);

    return storage.getSecureStorage().saveString(key, raw) && storage.readSecret(key) === raw;
  } catch {
    return false;
  }
}

function readGlobalConfig(): AirSubtitleGlobalConfig | null {
  const secure = storage.readSecret(GLOBAL_CONFIG_KEY);
  if (secure === undefined) {
    return null;
  }

  const misc = storage.getMiscStorage();
  const legacy = misc.loadString(GLOBAL_CONFIG_KEY);
  try {
    const raw = secure ?? legacy;
    const saved = raw === null ? {} : JSON.parse(raw);
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) {
      return null;
    }
    const config = { ...DEFAULT_GLOBAL_CONFIG, ...saved };
    if (legacy !== null) {
      if (secure === null && !saveSecureJson(GLOBAL_CONFIG_KEY, config)) {
        return null;
      }
      misc.remove(GLOBAL_CONFIG_KEY);
    }

    return config;
  } catch {
    return null;
  }
}

export function getAirSubtitleGlobalConfig(): AirSubtitleGlobalConfig {
  return readGlobalConfig() ?? { ...DEFAULT_GLOBAL_CONFIG };
}

export function updateAirSubtitleGlobalConfig(patch: Partial<AirSubtitleGlobalConfig>): boolean {
  const current = readGlobalConfig();
  if (!current) {
    return false;
  }
  const next = {
    ...current,
    ...patch,
  };
  if (!saveSecureJson(GLOBAL_CONFIG_KEY, next)) {
    return false;
  }
  emitChange();

  return true;
}

export function useAirSubtitleGlobalConfig(): AirSubtitleGlobalConfig {
  const [config, setConfig] = useState<AirSubtitleGlobalConfig>(() => getAirSubtitleGlobalConfig());

  useEffect(() => {
    const onUpdate = () => setConfig(getAirSubtitleGlobalConfig());
    listeners.add(onUpdate);

    return () => {
      listeners.delete(onUpdate);
    };
  }, []);

  return config;
}

export function getEpisodeSubtitlePrefs(
  filmId: string,
  voiceId: string,
  season?: string | number,
  episode?: string | number
): AirEpisodeSubtitlePrefs {
  const key = buildEpisodeSubtitleKey(filmId, voiceId, season, episode);
  const saved = loadJson<Partial<AirEpisodeSubtitlePrefs>>(key);

  return {
    ...DEFAULT_EPISODE_PREFS,
    ...(saved ?? {}),
  };
}

export function saveEpisodeSubtitlePrefs(
  filmId: string,
  voiceId: string,
  season: string | number | undefined,
  episode: string | number | undefined,
  patch: Partial<AirEpisodeSubtitlePrefs>
): AirEpisodeSubtitlePrefs {
  const key = buildEpisodeSubtitleKey(filmId, voiceId, season, episode);
  const next = {
    ...getEpisodeSubtitlePrefs(filmId, voiceId, season, episode),
    ...patch,
  };
  saveJson(key, next);
  emitChange();

  return next;
}
