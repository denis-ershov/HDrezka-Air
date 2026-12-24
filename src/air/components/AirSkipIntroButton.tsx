import { shouldShowSkipIntro, useAirUxSettings } from 'Air/ux/uxSettingsStore';
import { ThemedButton } from 'Component/ThemedButton';
import { usePlayerProgressContext } from 'Context/PlayerProgressContext';
import { useThemedStyles } from 'Hooks/useThemedStyles';
import { t } from 'i18n/translate';
import FastForward from 'lucide-react-native/icons/fast-forward';
import { memo } from 'react';
import { View } from 'react-native';
import { Theme, ThemedStyles } from 'Theme/types';

export interface AirSkipIntroButtonProps {
  onSkipSeconds: (seconds: number) => void;
}

const componentStyles = ({ scale }: Theme) => ({
  wrapper: {
    position: 'absolute',
    right: scale(36),
    bottom: scale(110),
    zIndex: 20,
  },
  button: {
    borderRadius: scale(12),
    backgroundColor: 'rgba(20, 22, 28, 0.88)',
  },
} satisfies ThemedStyles);

/**
 * Кнопка «Пропустить заставку» в плеере HDrezka Air.
 * Подписана напрямую на `PlayerProgressContext` (без polling-таймеров в плеере).
 */
export const AirSkipIntroButton = memo(({
  onSkipSeconds,
}: AirSkipIntroButtonProps) => {
  const styles = useThemedStyles(componentStyles);
  const { skipIntroEnabled, skipIntroSeconds } = useAirUxSettings();
  const { progressStatus } = usePlayerProgressContext();
  const currentTimeSec = progressStatus.currentTimeSec ?? 0;
  const durationSec = progressStatus.durationSec ?? 0;

  if (!shouldShowSkipIntro(currentTimeSec, durationSec, skipIntroEnabled, skipIntroSeconds)) {
    return null;
  }

  return (
    <View style={ styles.wrapper }>
      <ThemedButton
        title={ t('Air Skip intro (+{{v0}} s)', { v0: skipIntroSeconds }) }
        IconComponent={ FastForward }
        style={ styles.button }
        onPress={ () => onSkipSeconds(skipIntroSeconds) }
      />
    </View>
  );
});
