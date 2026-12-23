import { useEffect, useState } from 'react';
import { storage } from 'Util/Storage';

export { isFilmAllowedInKidsMode, maskSpoilerText, shouldShowSkipIntro } from 'Air/ux/uxHelpers';

export interface AirLocalProfile {
  readonly id: string;
  readonly name: string;
  readonly isKids: boolean;
  readonly accentColor: string;
}

export interface AirCustomCollection {
  readonly id: string;
  readonly title: string;
  readonly filmLinks: string[];
  readonly updatedAt: number;
}

export interface AirHomeSectionConfig {
  readonly id: string;
  readonly title: string;
  readonly visible: boolean;
}

export interface AirUxSettings {
  incognitoMode: boolean;
  kidsMode: boolean;
  kidsPin: string;
  spoilerShield: boolean;
  skipIntroEnabled: boolean;
  skipIntroSeconds: number;
  skipOutroSeconds: number;
  activeProfileId: string;
  profiles: AirLocalProfile[];
  homeSections: AirHomeSectionConfig[];
  customCollections: AirCustomCollection[];
}

const UX_SETTINGS_KEY = 'air_ux_settings_v1';

export const DEFAULT_PROFILES: AirLocalProfile[] = [
  { id: 'main', name: 'Основной', isKids: false, accentColor: '#fb531e' },
  { id: 'kids', name: 'Детский', isKids: true, accentColor: '#22c55e' },
];

export const DEFAULT_HOME_SECTIONS: AirHomeSectionConfig[] = [
  { id: 'continue', title: 'Продолжить просмотр', visible: true },
  { id: 'watching', title: 'Сейчас смотрят', visible: true },
  { id: 'popular', title: 'Популярное', visible: true },
  { id: 'latest', title: 'Новинки', visible: true },
  { id: 'collections', title: 'Мои подборки', visible: true },
];

export const DEFAULT_UX_SETTINGS: AirUxSettings = {
  incognitoMode: false,
  kidsMode: false,
  kidsPin: '0000',
  spoilerShield: false,
  skipIntroEnabled: true,
  skipIntroSeconds: 85,
  skipOutroSeconds: 60,
  activeProfileId: 'main',
  profiles: DEFAULT_PROFILES,
  homeSections: DEFAULT_HOME_SECTIONS,
  customCollections: [],
};

type Listener = () => void;
const listeners = new Set<Listener>();

function emitChange(): void {
  listeners.forEach((fn) => fn());
}

export function getAirUxSettings(): AirUxSettings {
  try {
    const raw = storage.getMiscStorage().loadString(UX_SETTINGS_KEY);
    const saved = raw ? (JSON.parse(raw) as Partial<AirUxSettings>) : null;

    return {
      ...DEFAULT_UX_SETTINGS,
      ...(saved ?? {}),
    };
  } catch {
    return DEFAULT_UX_SETTINGS;
  }
}

export function updateAirUxSettings(patch: Partial<AirUxSettings>): AirUxSettings {
  const next: AirUxSettings = {
    ...getAirUxSettings(),
    ...patch,
  };
  try {
    storage.getMiscStorage().saveString(UX_SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors in non-native environments
  }
  emitChange();

  return next;
}

export function useAirUxSettings(): AirUxSettings {
  const [settings, setSettings] = useState<AirUxSettings>(() => getAirUxSettings());

  useEffect(() => {
    const onUpdate = () => setSettings(getAirUxSettings());
    listeners.add(onUpdate);

    return () => {
      listeners.delete(onUpdate);
    };
  }, []);

  return settings;
}

/**
 * Переключение активного локального профиля (синхронизирует `kidsMode` с флагом профиля).
 */
export function selectAirLocalProfile(profileId: string, pinAttempt?: string): boolean {
  const current = getAirUxSettings();
  const target = current.profiles.find((p) => p.id === profileId);
  if (!target) {
    return false;
  }

  if (current.kidsMode && !target.isKids && current.kidsPin && pinAttempt !== current.kidsPin) {
    return false;
  }

  updateAirUxSettings({
    activeProfileId: target.id,
    kidsMode: target.isKids,
  });

  return true;
}

/**
 * Управление пользовательскими локальными подборками (MMKV).
 */
export function upsertCustomCollection(title: string, filmLinks: string[] = []): AirCustomCollection {
  const current = getAirUxSettings();
  const cleanTitle = title.trim();
  const existing = current.customCollections.find(
    (c) => c.title.toLowerCase() === cleanTitle.toLowerCase()
  );

  const nextCollection: AirCustomCollection = existing
    ? {
      ...existing,
      filmLinks: Array.from(new Set([...existing.filmLinks, ...filmLinks])),
      updatedAt: Date.now(),
    }
    : {
      id: `col_${Date.now()}`,
      title: cleanTitle,
      filmLinks: Array.from(new Set(filmLinks)),
      updatedAt: Date.now(),
    };

  const nextList = existing
    ? current.customCollections.map((c) => (c.id === existing.id ? nextCollection : c))
    : [nextCollection, ...current.customCollections];

  updateAirUxSettings({ customCollections: nextList });

  return nextCollection;
}
