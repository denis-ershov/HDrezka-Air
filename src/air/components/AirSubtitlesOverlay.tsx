import { AirLanBridgeOverlay } from 'Air/components/AirLanBridgeOverlay';
import {
  OpenSubtitlesProvider,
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
import { ThemedButton } from 'Component/ThemedButton';
import { ThemedOverlay } from 'Component/ThemedOverlay';
import { ThemedOverlayRef } from 'Component/ThemedOverlay/ThemedOverlay.type';
import { ThemedText } from 'Component/ThemedText';
import { File } from 'expo-file-system';
import { useThemedStyles } from 'Hooks/useThemedStyles';
import { AirLanSubtitlePayload } from 'Modules/air-lan-bridge';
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
      const uri = filePath.startsWith('file://') ? filePath : `file://${filePath}`;
      const bytes = await new File(uri).bytes();
      const { text, encoding } = decodeSubtitleBytes(bytes);
      const cues = parseSubtitleCues(text, filename);

      if (cues.length === 0) {
        setStatus(`Не удалось распознать реплики в ${filename}.`);

        return;
      }

      onCuesLoaded(targetSlot, filename, uri, cues);
      setStatus(`Загружено ${cues.length} реплик (${encoding.toUpperCase()}): ${filename}`);
    } catch (error) {
      setStatus(`Ошибка чтения файла: ${(error as Error).message}`);
    }
  }, [onCuesLoaded, targetSlot]);

  const handleOnlineSearch = useCallback(async () => {
    const providers: SubtitleProvider[] = [];
    if (globalConfig.openSubtitlesApiKey) {
      providers.push(new OpenSubtitlesProvider(globalConfig.openSubtitlesApiKey));
    }
    if (globalConfig.subDlApiKey) {
      providers.push(new SubDlProvider(globalConfig.subDlApiKey));
    }

    if (providers.length === 0) {
      setStatus('Укажите API-ключ OpenSubtitles или SubDL в Настройках -> HDrezka Air.');

      return;
    }

    setSearching(true);
    setStatus('Поиск субтитров...');
    try {
      const found = await searchAllSubtitleProviders(providers, {
        title: filmTitle,
        season,
        episode,
        languages: globalConfig.preferredLanguages,
      });
      setResults(found.slice(0, 8));
      setStatus(found.length > 0 ? `Найдено вариантов: ${found.length}` : 'Субтитры не найдены.');
    } catch (error) {
      setStatus(`Ошибка поиска: ${(error as Error).message}`);
    } finally {
      setSearching(false);
    }
  }, [episode, filmTitle, globalConfig, season]);

  const handleDownloadResult = useCallback(async (item: SubtitleSearchResult) => {
    if (!item.downloadUrl) {
      setStatus('Для этого провайдера требуется прямая ссылка скачивания.');

      return;
    }

    try {
      const response = await fetch(item.downloadUrl);
      const buffer = new Uint8Array(await response.arrayBuffer());
      const { text } = decodeSubtitleBytes(buffer);
      const cues = parseSubtitleCues(text, item.releaseName);
      if (cues.length > 0) {
        onCuesLoaded(targetSlot, `${item.language.toUpperCase()} · ${item.releaseName}`, item.downloadUrl, cues);
        setStatus(`Применены субтитры: ${item.releaseName}`);
      }
    } catch (error) {
      setStatus(`Ошибка загрузки: ${(error as Error).message}`);
    }
  }, [onCuesLoaded, targetSlot]);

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
          <ThemedText style={ styles.title }>Субтитры HDrezka Air</ThemedText>
          <ThemedText style={ styles.subtitle }>
            { `Основной: ${prefs.primaryName ?? 'штатные'} · Второй: ${prefs.secondaryName ?? 'выкл'}` }
          </ThemedText>

          <View style={ styles.row }>
            <ThemedButton
              title={ `Слот: ${targetSlot === 'primary' ? 'Основной' : 'Второй (Dual)'}` }
              style={ styles.btnFlex }
              onPress={ () => setTargetSlot((prev) => (prev === 'primary' ? 'secondary' : 'primary')) }
            />
            <ThemedButton
              title="Загрузить по QR / LAN"
              style={ styles.btnFlex }
              onPress={ () => lanRef.current?.open() }
            />
            <ThemedButton
              title={ searching ? 'Поиск...' : 'Найти онлайн' }
              style={ styles.btnFlex }
              disabled={ searching }
              onPress={ handleOnlineSearch }
            />
          </View>

          <ThemedText style={ styles.sectionLabel }>
            { `Задержка: ${prefs.offsetMs > 0 ? `+${prefs.offsetMs}` : prefs.offsetMs} мс · FPS: ${prefs.fpsPreset}` }
          </ThemedText>
          <View style={ styles.row }>
            <ThemedButton title="-500 мс" onPress={ () => onUpdatePrefs({ offsetMs: prefs.offsetMs - 500 }) } />
            <ThemedButton title="-50 мс" onPress={ () => onUpdatePrefs({ offsetMs: prefs.offsetMs - 50 }) } />
            <ThemedButton title="Сброс 0" onPress={ () => onUpdatePrefs({ offsetMs: 0, fpsPreset: '1:1' }) } />
            <ThemedButton title="+50 мс" onPress={ () => onUpdatePrefs({ offsetMs: prefs.offsetMs + 50 }) } />
            <ThemedButton title="+500 мс" onPress={ () => onUpdatePrefs({ offsetMs: prefs.offsetMs + 500 }) } />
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
              title="Отключить внешние"
              style={ styles.btnFlex }
              onPress={ onClearCustom }
            />
            <ThemedButton
              title="Закрыть"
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
