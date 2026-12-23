import { usePerformanceSettings } from 'Air/performance/usePerformanceSettings';
import { Image } from 'expo-image';
import { useThemedStyles } from 'Hooks/useThemedStyles';
import { View } from 'react-native';

import { componentStyles } from './ThemedImage.style';
import { ThemedImageProps } from './ThemedImage.type';

export const ThemedImageComponent = ({
  src,
  style,
  blurRadius,
  transition,
  cachePolicy,
  resizeMode = 'cover',
  onLoadStart,
  onProgress,
  onLoad,
  onLoadEnd,
}: ThemedImageProps) => {
  const styles = useThemedStyles(componentStyles);
  const perf = usePerformanceSettings();
  const effectiveTransition = transition ?? perf.imageTransitionMs;
  const effectiveCachePolicy = cachePolicy ?? perf.imageCachePolicy;

  return (
    <View style={ [styles.container, style] }>
      <Image
        style={ styles.image }
        source={ src }
        transition={ effectiveTransition }
        recyclingKey={ src }
        blurRadius={ blurRadius }
        cachePolicy={ effectiveCachePolicy }
        allowDownscaling={ true }
        contentFit={ resizeMode }
        onLoadStart={ onLoadStart }
        onProgress={ onProgress }
        onLoad={ onLoad }
        onLoadEnd={ onLoadEnd }
      />
    </View>
  );
};

export default ThemedImageComponent;