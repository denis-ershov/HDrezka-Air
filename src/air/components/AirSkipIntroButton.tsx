import { shouldShowSkipIntro, useAirUxSettings } from 'Air/ux/uxSettingsStore';
import { ThemedButton } from 'Component/ThemedButton';
import { useThemedStyles } from 'Hooks/useThemedStyles';
import FastForward from 'lucide-react-native/icons/fast-forward';
import { memo } from 'react';
import { View } from 'react-native';
import { Theme, ThemedStyles } from 'Theme/types';

export interface AirSkipIntroButtonProps {
  currentTimeSec: number;
  durationSec: number;
  onSkip: (targetSec: number) => void;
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
 * Кнопка «Пропустить заставку» в плеере HDrezka Air (Этап 5).
 */
export const AirSkipIntroButton = memo(({
  currentTimeSec,
  durationSec,
  onSkip,
}: AirSkipIntroButtonProps) => {
  const styles = useThemedStyles(componentStyles);
  const { skipIntroEnabled, skipIntroSeconds } = useAirUxSettings();

  if (!shouldShowSkipIntro(currentTimeSec, durationSec, skipIntroEnabled, skipIntroSeconds)) {
    return null;
  }

  return (
    <View style={ styles.wrapper }>
      <ThemedButton
        title={ `Пропустить заставку (+${skipIntroSeconds}с)` }
        IconComponent={ FastForward }
        style={ styles.button }
        onPress={ () => onSkip(currentTimeSec + skipIntroSeconds) }
      />
    </View>
  );
});
