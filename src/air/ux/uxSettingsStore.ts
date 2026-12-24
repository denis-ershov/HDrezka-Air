import { bindKidsPinLockout, hashKidsPin, verifyKidsPin } from 'Air/privacy/privacyPolicy';
import { createPinSalt } from 'Modules/air-lan-bridge';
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
  compactEpisodes: boolean;
  tabsOnTop: boolean;
  bookmarkCounts: boolean;
  recentAlerts: boolean;
  accountAvatar: boolean;
  posterRatings?: boolean;
  accent?: string;
  homeOrder: string[];
  hiddenTabs: string[];
  bookmarkOrder: string[];
  incognitoMode: boolean;
  kidsMode: boolean;
  kidsPinHash: string;
  pinUnavailable: boolean;
  spoilerShield: boolean;
  skipIntroEnabled: boolean;
  skipIntroSeconds: number;
  skipOutroSeconds: number;
  activeProfileId: string;
  profiles: AirLocalProfile[];
  homeSections: AirHomeSectionConfig[];
  customCollections: AirCustomCollection[];
}

bindKidsPinLockout({
  read: () => storage.readSecret('air_pin_attempts'),
  write: (raw) => storage.getSecureStorage().saveString('air_pin_attempts', raw),
});

const UX_SETTINGS_KEY = 'air_ux_settings_v1';
const KIDS_PIN_HASH_KEY = 'air_kids_pin_hash_v1';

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
  compactEpisodes: false,
  tabsOnTop: false,
  bookmarkCounts: false,
  recentAlerts: false,
  accountAvatar: true,
  homeOrder: [],
  hiddenTabs: [],
  bookmarkOrder: [],
  incognitoMode: false,
  kidsMode: false,
  kidsPinHash: '',
  pinUnavailable: false,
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

function persistSettings(settings: AirUxSettings): boolean {
  // Не перезаписываем исходный JSON до подтверждения миграции.
  if (settings.pinUnavailable) {
    return false;
  }
  const data = { ...settings, kidsPinHash: undefined, kidsPin: undefined, pinUnavailable: undefined };

  return storage.getMiscStorage().saveString(UX_SETTINGS_KEY, JSON.stringify(data));
}

export function getAirUxSettings(): AirUxSettings {
  try {
    const raw = storage.getMiscStorage().loadString(UX_SETTINGS_KEY);
    const saved = raw ? (JSON.parse(raw) as Partial<AirUxSettings> & { kidsPin?: string }) : {};
    const { kidsPin, kidsPinHash, ...rest } = saved;
    const settings = { ...DEFAULT_UX_SETTINGS, ...rest, kidsPinHash: '', pinUnavailable: false };

    // Удаляем устаревшие копии PIN из обычных настроек только после переноса.
    let hash = storage.readSecret(KIDS_PIN_HASH_KEY);
    if (hash !== undefined && (kidsPinHash || 'kidsPin' in saved)) {
      const legacy = kidsPinHash || (typeof kidsPin === 'string' ? hashKidsPin(kidsPin, createPinSalt()) : '');
      if (hash === null && legacy && !setVerifiedHash(legacy)) {
        return { ...settings, kidsMode: true, pinUnavailable: true };
      }
      hash = hash ?? legacy;
      if (!persistSettings(settings)) {
        return { ...settings, kidsMode: true, pinUnavailable: true };
      }
    }

    return { ...settings, kidsPinHash: hash ?? '', pinUnavailable: hash === undefined };
  } catch {
    return { ...DEFAULT_UX_SETTINGS, kidsMode: true, incognitoMode: true, pinUnavailable: true };
  }
}

function setVerifiedHash(hash: string): boolean {
  return storage.getSecureStorage().saveString(KIDS_PIN_HASH_KEY, hash)
    && storage.readSecret(KIDS_PIN_HASH_KEY) === hash;
}

export function setAirKidsPin(newPin: string): boolean {
  try {
    if (getAirUxSettings().pinUnavailable || !setVerifiedHash(hashKidsPin(newPin, createPinSalt()))) {
      return false;
    }
    emitChange();

    return true;
  } catch {
    return false;
  }
}

export function updateAirUxSettings(patch: Partial<AirUxSettings>): AirUxSettings {
  const current = getAirUxSettings();
  if (current.pinUnavailable) {
    return current;
  }
  const next = { ...current, ...patch };
  if (!persistSettings(next)) {
    return current;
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

  if (current.kidsMode && !target.isKids && current.pinUnavailable) {
    return false;
  }

  if (current.kidsMode && !target.isKids && current.kidsPinHash) {
    if (!verifyKidsPin(pinAttempt ?? '', current.kidsPinHash)) {
      return false;
    }
  }

  const selected = updateAirUxSettings({
    activeProfileId: target.id,
    kidsMode: target.isKids,
  });

  return selected.activeProfileId === target.id && selected.kidsMode === target.isKids;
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
