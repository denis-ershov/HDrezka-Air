/**
 * Запоминание предпочтительной озвучки по сериалу и локальному профилю (Air Player C2).
 * Учитывает политику приватности (`canPersistLocalHistory` — не сохраняет в инкогнито).
 */

import { canPersistLocalHistory } from 'Air/privacy/privacyPolicy';
import { getAirUxSettings } from 'Air/ux/uxSettingsStore';
import { storage } from 'Util/Storage';

const VOICE_MEMORY_KEY = 'air_preferred_voices_v1';
const MAX_ENTRIES = 200;

interface VoiceMemoryMap {
  [profileAndFilmKey: string]: {
    voiceId: string;
    updatedAt: number;
  };
}

function makeKey(profileId: string, filmId: string): string {
  return `${profileId || 'main'}::${filmId}`;
}

function readMap(): VoiceMemoryMap {
  try {
    const raw = storage.getMiscStorage().loadString(VOICE_MEMORY_KEY);

    return raw ? (JSON.parse(raw) as VoiceMemoryMap) : {};
  } catch {
    return {};
  }
}

export function getPreferredVoiceForProfile(filmId: string, profileId?: string): string | null {
  if (!filmId) {
    return null;
  }

  const resolvedProfile = profileId ?? getAirUxSettings().activeProfileId;
  const entry = readMap()[makeKey(resolvedProfile, filmId)];

  return entry?.voiceId ?? null;
}

export function savePreferredVoiceForProfile(
  filmId: string,
  voiceId: string,
  profileId?: string
): boolean {
  if (!filmId || !voiceId) {
    return false;
  }

  const ux = getAirUxSettings();
  if (!canPersistLocalHistory(ux)) {
    return false;
  }

  const resolvedProfile = profileId ?? ux.activeProfileId;
  const map = readMap();
  map[makeKey(resolvedProfile, filmId)] = {
    voiceId,
    updatedAt: Date.now(),
  };

  const keys = Object.keys(map);
  if (keys.length > MAX_ENTRIES) {
    keys
      .sort((a, b) => (map[a].updatedAt ?? 0) - (map[b].updatedAt ?? 0))
      .slice(0, keys.length - MAX_ENTRIES)
      .forEach((oldest) => {
        delete map[oldest];
      });
  }

  return storage.getMiscStorage().saveString(VOICE_MEMORY_KEY, JSON.stringify(map));
}
