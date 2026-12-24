import { useAirRuntimeSettings } from 'Air/performance/airSettingsStore';
import { usePerformanceSettings } from 'Air/performance/usePerformanceSettings';
import { t } from 'i18n/translate';
import { AirPlayerStatsSnapshot, getAirPlayerStats } from 'Modules/air-player-stats';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

/**
 * Лёгкий HUD-оверлей статистики потока и памяти для плеера HDrezka Air (Этап 3).
 * Обновляется 1 раз в секунду и активен только при включённом флаге в настройках.
 */
export function AirPlayerStatsHud() {
  const { showPlayerStatsHud } = useAirRuntimeSettings();
  const perf = usePerformanceSettings();
  const [stats, setStats] = useState<AirPlayerStatsSnapshot | null>(null);

  useEffect(() => {
    if (!showPlayerStatsHud) {
      return undefined;
    }

    const timer = setInterval(() => {
      setStats(getAirPlayerStats());
    }, 1000);

    return () => clearInterval(timer);
  }, [showPlayerStatsHud]);

  if (!showPlayerStatsHud || !stats) {
    return null;
  }

  const bitrateMbps = stats.videoBitrateBps > 0
    ? `${(stats.videoBitrateBps / 1_000_000).toFixed(1)} Mbps`
    : '—';
  const fpsText = stats.frameRate > 0 ? `${stats.frameRate.toFixed(1)} fps` : '—';
  const bufferSec = (stats.bufferedAheadMs / 1000).toFixed(1);

  const titleLine = `HDrezka Air • ${perf.profile.toUpperCase()}`;
  const videoLine =
    `${t('Video')}: ${stats.width}x${stats.height} @ ${fpsText} • ${bitrateMbps} (${stats.videoCodec || '—'})`;
  const dropped = t('Dropped frames');
  const audioLine =
    `${t('Audio')}: ${stats.audioCodec || '—'} • ${dropped}: ${stats.droppedFrames} • ${t('Buffer')}: ${bufferSec}s`;
  const ramLine = `${t('Memory')}: ${stats.usedMemoryMb} / ${stats.maxMemoryMb} MB`;

  return (
    <View style={ styles.container } pointerEvents="none">
      <Text style={ styles.title }>{ titleLine }</Text>
      <Text style={ styles.line }>{ videoLine }</Text>
      <Text style={ styles.line }>{ audioLine }</Text>
      <Text style={ styles.line }>{ ramLine }</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 16,
    left: 16,
    zIndex: 50,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  title: {
    color: '#60a5fa',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 2,
  },
  line: {
    color: '#f3f4f6',
    fontSize: 11,
  },
});
