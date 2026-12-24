import { AirLanBridgeOverlay } from 'Air/components/AirLanBridgeOverlay';
import {
  OpenSubtitlesProvider,
  requestOpenSubtitlesDownloadUrl,
  searchAllSubtitleProviders,
  SubDlProvider,
  SubtitleProvider,
  SubtitleSearchResult,
} from 'Air/subtitles/providers';
import { decodeSubtitleBytes } from 'Air/subtitles/subtitleCore';
import { AirFpsPreset, AirSubtitleCue, parseSubtitleCues } from 'Air/subtitles/subtitleCueParser';
import {
  AirEpisodeSubtitlePrefs,
  useAirSubtitleGlobalConfig,
} from 'Air/subtitles/subtitleStore';
import { extractSubtitleFromZipBytes, readSubtitleResponse } from 'Air/subtitles/zipExtractor';
import { ThemedButton } from 'Component/ThemedButton';
import { ThemedOverlay } from 'Component/ThemedOverlay';
import { ThemedOverlayRef } from 'Component/ThemedOverlay/ThemedOverlay.type';
import { ThemedText } from 'Component/ThemedText';
import { fetch as fetchStream } from 'expo/fetch';
import { File, Paths } from 'expo-file-system';
import { useThemedStyles } from 'Hooks/useThemedStyles';
import { t } from 'i18n/translate';
import { AirLanSubtitlePayload, extractAirZipSubtitle } from 'Modules/air-lan-bridge';
import { RefObject, useCallback, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Theme, ThemedStyles } from 'Theme/types';

export interface AirSubtitlesOverlayProps {
  overlayRef: RefObject<ThemedOverlayRef | null>;
  filmTitle: string;
  season?: number;
  episode?: number;
  prefs: AirEpisodeSubtitlePrefs;
  onUpdatePrefs: (patch: Partial<AirEpisodeSubtitlePrefs>) => void;
  onCuesLoaded: (slot: 'primary' | 'secondary', name: string, path: string, cues: AirSubtitleCue[]) => void;
  onClearCustom: () => void;
  onClose?: () => void;
}

function subtitleError(error: unknown) {
  const message = error instanceof Error ? error.message : '';
  if (message === 'SUBTITLE_SIZE_LIMIT') {
    return `${t('Subtitle file too large') } (5 MB)`;
  }

  if (message === 'SUBTITLE_DOWNLOAD_FAILED') {
    return t('Failed to download the file');
  }
  if (message === t('Air No subtitles in archive')) {
    return message;
  }

  return /zip/i.test(message) ? t('Subtitle archive error') : t('Air Could not read downloaded subtitles');
}

const FPS_PRESETS: readonly AirFpsPreset[] = ['1:1', '23.976->25', '25->23.976'];

const componentStyles = ({ scale, colors }: Theme) => ({
  modalCentered: {
    alignItems: 'center',
    paddingRight: scale(8),
  },
  overlay: {
    width: scale(560),
    maxWidth: '92%',
    maxHeight: '88%',
    padding: scale(18),
  },
  container: {
    gap: scale(10),
  },
  title: {
    fontSize: scale(18),
    fontWeight: '700',
  },
  subtitle: {
    fontSize: scale(12),
    color: colors.textSecondary,
  },
  row: {
    flexDirection: 'row',
    gap: scale(8),
    flexWrap: 'wrap',
  },
  btnFlex: {
    flex: 1,
    minWidth: scale(90),
  },
  sectionLabel: {
    fontSize: scale(12),
    color: colors.textSecondary,
    marginTop: scale(4),
  },
  resultsBox: {
    maxHeight: scale(140),
  },
  statusText: {
    fontSize: scale(12),
    color: '#34d399',
  },
} satisfies ThemedStyles);

/**
 * Продвинутое меню субтитров HDrezka Air (Этап 4):
 * - Загрузка SRT/VTT/ASS/SSA/ZIP с телефона или ПК по QR/LAN (UTF-8 / Windows-1251).
 * - Онлайн-поиск в OpenSubtitles.com и SubDL.
 * - Настройка задержки (±50 мс / ±500 мс) и коррекции FPS.
 * - Поддержка второго трека (двойные субтитры).
 */
export function AirSubtitlesOverlay({
  overlayRef,
  filmTitle,
  season,
  episode,
  prefs,
  onUpdatePrefs,
  onCuesLoaded,
  onClearCustom,
  onClose,
}: AirSubtitlesOverlayProps) {
  const styles = useThemedStyles(componentStyles);
  const globalConfig = useAirSubtitleGlobalConfig();
  const lanRef = useRef<ThemedOverlayRef>(null);
  const [targetSlot, setTargetSlot] = useState<'primary' | 'secondary'>('primary');
  const [status, setStatus] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<SubtitleSearchResult[]>([]);

  const handleLanSubtitle = useCallback(async ({ filePath, filename }: AirLanSubtitlePayload) => {
    try {
      let targetUri = filePath.startsWith('file://') ? filePath : `file://${filePath}`;
      let targetName = filename;

      if (filename.toLowerCase().endsWith('.zip')) {
        const extracted = await extractAirZipSubtitle(filePath, season ?? 0, episode ?? 0);
        if (extracted) {
          targetUri = `file://${extracted.filePath}`;
          targetName = extracted.filename;
        } else {
          const zipBytes = await new File(targetUri).bytes();
          const fallback = extractSubtitleFromZipBytes(zipBytes, season, episode);
          if (!fallback) {
            setStatus(t('Air No compatible subtitles in {{v0}}', { v0: filename }));

            return;
          }
          const { text, encoding } = decodeSubtitleBytes(fallback.bytes);
          const cues = parseSubtitleCues(text, fallback.filename);
          onCuesLoaded(targetSlot, fallback.filename, targetUri, cues);
          setStatus(t('Air {{v0}} cues ({{v1}})', {
            v0: cues.length,
            v1: encoding.toUpperCase(),
            v2: fallback.filename,
          }));

          return;
        }
      }

      const bytes = await new File(targetUri).bytes();
      const { text, encoding } = decodeSubtitleBytes(bytes);
      const cues = parseSubtitleCues(text, targetName);

      if (cues.length === 0) {
        setStatus(t('Air Could not read subtitles in {{v0}}', { v0: targetName }));

        return;
      }

      onCuesLoaded(targetSlot, targetName, targetUri, cues);
      setStatus(t('Air Loaded {{v0}} cues ({{v1}})', { v0: cues.length, v1: encoding.toUpperCase(), v2: targetName }));
    } catch (error) {
      setStatus(t('Air File error', { v0: subtitleError(error) }));
    }
  }, [episode, onCuesLoaded, season, targetSlot]);

  const handleOnlineSearch = useCallback(async () => {
    const providers: SubtitleProvider[] = [];
    if (globalConfig.openSubtitlesApiKey) {
      providers.push(new OpenSubtitlesProvider(globalConfig.openSubtitlesApiKey));
    }
    if (globalConfig.subDlApiKey) {
      providers.push(new SubDlProvider(globalConfig.subDlApiKey));
    }

    if (providers.length === 0) {
      setStatus(t('Air Set an OpenSubtitles or SubDL API key in HDrezka Air settings'));

      return;
    }

    setSearching(true);
    setStatus(t('Air Searching for subtitles'));
    try {
      const found = await searchAllSubtitleProviders(providers, {
        title: filmTitle,
        season,
        episode,
        languages: globalConfig.preferredLanguages,
      });
      setResults(found.slice(0, 8));
      setStatus(found.length > 0 ? t('Air Found {{v0}} options', { v0: found.length }) : t('Air No subtitles found'));
    } catch {
      setStatus(t('Air Search error', { v0: t('Network error') }));
    } finally {
      setSearching(false);
    }
  }, [episode, filmTitle, globalConfig, season]);

  const handleDownloadResult = useCallback(async (item: SubtitleSearchResult) => {
    try {
      let downloadUrl = item.downloadUrl;
      if (!downloadUrl && item.provider === 'opensubtitles' && item.fileId) {
        downloadUrl = (await requestOpenSubtitlesDownloadUrl(
          globalConfig.openSubtitlesApiKey,
          item.fileId
        )) ?? undefined;
      }

      if (!downloadUrl) {
        setStatus(t('Air No download link from provider'));

        return;
      }

      const buffer = await readSubtitleResponse(await fetchStream(downloadUrl));
      let rawBytes: Uint8Array = buffer;
      let resolvedName = item.releaseName;

      if (buffer[0] === 0x50 && buffer[1] === 0x4b) {
        const tmpZip = new File(Paths.cache, `air_dl_${Date.now()}.zip`);
        let subtitle: File | undefined;
        try {
          tmpZip.write(buffer);
          const extracted = await extractAirZipSubtitle(tmpZip.uri, season ?? 0, episode ?? 0);
          if (extracted) {
            subtitle = new File(`file://${extracted.filePath}`);
            rawBytes = await subtitle.bytes();
            resolvedName = extracted.filename;
          } else {
            const fallback = extractSubtitleFromZipBytes(buffer, season, episode);
            if (!fallback) {
              throw new Error(t('Air No subtitles in archive'));
            }
            rawBytes = fallback.bytes;
            resolvedName = fallback.filename;
          }
        } finally {
          if (tmpZip.exists) {
            tmpZip.delete();
          }
          if (subtitle?.exists) {
            subtitle.delete();
          }
        }
      }

      const { text } = decodeSubtitleBytes(rawBytes);
      const cues = parseSubtitleCues(text, resolvedName);
      if (cues.length > 0) {
        onCuesLoaded(targetSlot, `${item.language.toUpperCase()} · ${resolvedName}`, downloadUrl, cues);
        setStatus(t('Air Applied subtitles', { v0: resolvedName }));
      } else {
        setStatus(t('Air Could not read downloaded subtitles'));
      }
    } catch (error) {
      setStatus(t('Air Download error', { v0: subtitleError(error) }));
    }
  }, [episode, globalConfig.openSubtitlesApiKey, onCuesLoaded, season, targetSlot]);

  const cycleFps = useCallback(() => {
    const idx = FPS_PRESETS.indexOf(prefs.fpsPreset);
    const next = FPS_PRESETS[(idx + 1) % FPS_PRESETS.length];
    onUpdatePrefs({ fpsPreset: next });
  }, [onUpdatePrefs, prefs.fpsPreset]);

  return (
    <>
      <ThemedOverlay
        ref={ overlayRef }
        onClose={ onClose }
        style={ styles.modalCentered }
        contentContainerStyle={ styles.overlay }
      >
        <View style={ styles.container }>
          <ThemedText style={ styles.title }>{ t('Air HDrezka Air subtitles') }</ThemedText>
          <ThemedText style={ styles.subtitle }>
            { t('Air Primary', { v0: prefs.primaryName ?? t('Built-in'), v1: prefs.secondaryName ?? t('Off') }) }
          </ThemedText>

          <View style={ styles.row }>
            <ThemedButton
              title={ t('Air Track', { v0: targetSlot === 'primary' ? t('Primary') : t('Secondary') }) }
              style={ styles.btnFlex }
              onPress={ () => setTargetSlot((prev) => (prev === 'primary' ? 'secondary' : 'primary')) }
            />
            <ThemedButton
              title={ t('Air Load via QR / LAN') }
              style={ styles.btnFlex }
              onPress={ () => lanRef.current?.open() }
            />
            <ThemedButton
              title={ searching ? t('Air Searching') : t('Air Search online') }
              style={ styles.btnFlex }
              disabled={ searching }
              onPress={ handleOnlineSearch }
            />
          </View>

          <ThemedText style={ styles.sectionLabel }>
            { t('Air Delay', { v0: prefs.offsetMs > 0 ? `+${prefs.offsetMs}` : prefs.offsetMs, v1: prefs.fpsPreset }) }
          </ThemedText>
          <View style={ styles.row }>
            <ThemedButton
              title={ t('Air −500 ms') }
              onPress={ () => onUpdatePrefs({ offsetMs: prefs.offsetMs - 500 }) }
            />
            <ThemedButton
              title={ t('Air −50 ms') }
              onPress={ () => onUpdatePrefs({ offsetMs: prefs.offsetMs - 50 }) }
            />
            <ThemedButton
              title={ t('Air Reset to zero') }
              onPress={ () => onUpdatePrefs({ offsetMs: 0, fpsPreset: '1:1' }) }
            />
            <ThemedButton
              title={ t('Air +50 ms') }
              onPress={ () => onUpdatePrefs({ offsetMs: prefs.offsetMs + 50 }) }
            />
            <ThemedButton
              title={ t('Air +500 ms') }
              onPress={ () => onUpdatePrefs({ offsetMs: prefs.offsetMs + 500 }) }
            />
            <ThemedButton title={ `FPS: ${prefs.fpsPreset}` } onPress={ cycleFps } />
          </View>

          { status ? <ThemedText style={ styles.statusText }>{ status }</ThemedText> : null }

          { results.length > 0 ? (
            <ScrollView style={ styles.resultsBox }>
              { results.map((item) => (
                <ThemedButton
                  key={ item.id }
                  title={ `[${item.language.toUpperCase()}] ${item.releaseName}` }
                  onPress={ () => handleDownloadResult(item) }
                />
              )) }
            </ScrollView>
          ) : null }

          <View style={ styles.row }>
            <ThemedButton
              title={ t('Air Disable external subtitles') }
              style={ styles.btnFlex }
              onPress={ onClearCustom }
            />
            <ThemedButton
              title={ t('Air Close') }
              autofocus
              style={ styles.btnFlex }
              onPress={ () => overlayRef.current?.close() }
            />
          </View>
        </View>
      </ThemedOverlay>

      <AirLanBridgeOverlay
        overlayRef={ lanRef }
        mode="subtitles"
        onSubtitleReceived={ handleLanSubtitle }
      />
    </>
  );
}
