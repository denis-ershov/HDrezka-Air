import { normalizeAccent } from 'Air/ux/catalog';
import type { AirUxSettings } from 'Air/ux/uxSettingsStore';
import type { SavedTime, SavedTimeVoice } from 'Component/Player/Player.type';
import type { LocalHistoryItemInterface } from 'Type/LocalLibrary.interface';

export function migrateKeys(input: Record<string, unknown>) {
  const values = { ...input };
  for (const [old, key] of Object.entries({
    playerBufferTime: 'playerBufferTimeSetting',
    playerBackBufferTime: 'playerBackBufferTimeSetting',
    userAgent: 'userAgentNew',
  })) {
    if (!(key in values) && old in values) {
      values[key] = values[old];
    }
    delete values[old];
  }

  return values;
}

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown) => typeof v === 'string' ? v : undefined;
const id = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{1,128}$/.test(v) && !(v in Object.prototype);
const number = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

// Reject a damaged section as a whole before replacing any existing library data.
export function historySection(input: unknown): LocalHistoryItemInterface[] | undefined {
  if (!Array.isArray(input)) {
    return undefined;
  }
  const items: LocalHistoryItemInterface[] = [];
  for (const row of input) {
    if (!record(row)) {
      return undefined;
    }
    const { id: key, link, poster, title, updatedAt, isWatched } = row;
    if (!id(key) || typeof link !== 'string' || typeof poster !== 'string' || typeof title !== 'string'
      || !number(updatedAt) || typeof isWatched !== 'boolean') {
      return undefined;
    }
    items.push({
      id: key, link, poster, title, updatedAt, isWatched,
      voiceTitle: text(row.voiceTitle), seasonId: text(row.seasonId), episodeId: text(row.episodeId),
    });
  }

  return items;
}

export function progressSection(input: unknown): SavedTime[] | undefined {
  if (!Array.isArray(input)) {
    return undefined;
  }
  const items: SavedTime[] = [];
  for (const row of input) {
    if (!record(row) || !id(row.filmId) || !record(row.voices)
      || !(row.lastVoiceId === null || id(row.lastVoiceId))) {
      return undefined;
    }
    const voices: SavedTime['voices'] = {};
    for (const [key, voice] of Object.entries(row.voices)) {
      if (!id(key)) {
        return undefined;
      }
      if (voice === null) {
        voices[key] = null;
        continue;
      }
      if (!record(voice) || !record(voice.timestamps)) {
        return undefined;
      }
      const timestamps: SavedTimeVoice['timestamps'] = {};
      for (const [stamp, entry] of Object.entries(voice.timestamps)) {
        if (!id(stamp)) {
          return undefined;
        }
        if (entry === null) {
          timestamps[stamp] = null;
        } else if (record(entry) && number(entry.time) && number(entry.progress)) {
          timestamps[stamp] = { time: entry.time, progress: entry.progress };
        } else {
          return undefined;
        }
      }
      voices[key] = { timestamps, lastSeasonId: text(voice.lastSeasonId), lastEpisodeId: text(voice.lastEpisodeId) };
    }
    items.push({ filmId: row.filmId, lastVoiceId: row.lastVoiceId, voices });
  }

  return items;
}

export function displayPreferences(value: unknown) {
  const prefs: Partial<AirUxSettings> = {};
  if (record(value)) {
    for (const key of ['tabsOnTop', 'bookmarkCounts', 'recentAlerts', 'accountAvatar', 'posterRatings'] as const) {
      if (typeof value[key] === 'boolean') {
        prefs[key] = value[key];
      }
    }
    for (const key of ['homeOrder', 'hiddenTabs', 'bookmarkOrder'] as const) {
      const ids = value[key];
      if (Array.isArray(ids) && ids.every(id)) {
        prefs[key] = Array.from(new Set(ids));
      }
    }
    if (typeof value.accent === 'string' && (!value.accent || normalizeAccent(value.accent))) {
      prefs.accent = normalizeAccent(value.accent);
    }
  }

  return prefs;
}
