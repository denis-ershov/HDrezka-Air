import {
  AirFpsPreset,
  AirSubtitleCue,
  findActiveSubtitleText,
} from 'Air/subtitles/subtitleCueParser';
import { ThemedText } from 'Component/ThemedText';
import { usePlayerProgressContext } from 'Context/PlayerProgressContext';
import { useThemedStyles } from 'Hooks/useThemedStyles';
import { memo, useMemo } from 'react';
import { View } from 'react-native';
import { Theme, ThemedStyles } from 'Theme/types';

export interface AirDualSubtitlesLayerProps {
  primaryCues: readonly AirSubtitleCue[];
  secondaryCues: readonly AirSubtitleCue[];
  offsetMs: number;
  fpsPreset: AirFpsPreset;
  dualEnabled: boolean;
}

const componentStyles = ({ scale }: Theme) => ({
  root: {
    position: 'absolute',
    left: scale(48),
    right: scale(48),
    bottom: scale(52),
    alignItems: 'center',
    gap: scale(6),
    pointerEvents: 'none',
  },
  bubble: {
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    paddingHorizontal: scale(12),
    paddingVertical: scale(5),
    borderRadius: scale(8),
    maxWidth: '90%',
  },
  primaryText: {
    color: '#FFFFFF',
    fontSize: scale(20),
    fontWeight: '600',
    textAlign: 'center',
  },
  secondaryText: {
    color: '#FDE68A',
    fontSize: scale(16),
    fontWeight: '500',
    textAlign: 'center',
  },
} satisfies ThemedStyles);

/**
 * Слой рендеринга пользовательских и двойных субтитров HDrezka Air.
 * Подписан напрямую на `PlayerProgressContext` (без polling-таймеров в основном плеере).
 */
export const AirDualSubtitlesLayer = memo(({
  primaryCues,
  secondaryCues,
  offsetMs,
  fpsPreset,
  dualEnabled,
}: AirDualSubtitlesLayerProps) => {
  const styles = useThemedStyles(componentStyles);
  const { progressStatus } = usePlayerProgressContext();
  const currentTimeSec = progressStatus.currentTimeSec ?? 0;

  const primaryText = useMemo(
    () => findActiveSubtitleText(primaryCues, currentTimeSec, offsetMs, fpsPreset),
    [primaryCues, currentTimeSec, offsetMs, fpsPreset]
  );

  const secondaryText = useMemo(
    () => (dualEnabled
      ? findActiveSubtitleText(secondaryCues, currentTimeSec, offsetMs, fpsPreset)
      : null),
    [dualEnabled, secondaryCues, currentTimeSec, offsetMs, fpsPreset]
  );

  if (!primaryText && !secondaryText) {
    return null;
  }

  return (
    <View style={ styles.root } pointerEvents="none">
      { secondaryText ? (
        <View style={ styles.bubble }>
          <ThemedText style={ styles.secondaryText }>{ secondaryText }</ThemedText>
        </View>
      ) : null }
      { primaryText ? (
        <View style={ styles.bubble }>
          <ThemedText style={ styles.primaryText }>{ primaryText }</ThemedText>
        </View>
      ) : null }
    </View>
  );
});
