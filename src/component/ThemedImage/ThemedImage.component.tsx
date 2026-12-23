import { airPosterQueue } from 'Air/cache/posterQueue';
import { usePerformanceSettings } from 'Air/performance/usePerformanceSettings';
import { Image } from 'expo-image';
import { useThemedStyles } from 'Hooks/useThemedStyles';
import { useCallback, useEffect, useRef, useState } from 'react';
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
  const [readyToLoad, setReadyToLoad] = useState(false);
  const acquiredRef = useRef(false);

  useEffect(() => {
    let active = true;
    const { promise, cancel } = airPosterQueue.acquire(perf.posterMaxConcurrentLoads);

    promise.then(() => {
      if (!active) {
        airPosterQueue.release(perf.posterMaxConcurrentLoads);

        return;
      }
      acquiredRef.current = true;
      setReadyToLoad(true);
    });

    return () => {
      active = false;
      cancel();
      if (acquiredRef.current) {
        acquiredRef.current = false;
        airPosterQueue.release(perf.posterMaxConcurrentLoads);
      }
    };
  }, [src, perf.posterMaxConcurrentLoads]);

  const handleLoadEnd = useCallback(() => {
    if (acquiredRef.current) {
      acquiredRef.current = false;
      airPosterQueue.release(perf.posterMaxConcurrentLoads);
    }
    onLoadEnd?.();
  }, [onLoadEnd, perf.posterMaxConcurrentLoads]);

  const imageSource = readyToLoad && src
    ? { uri: src, width: perf.posterMaxDecodeWidth }
    : undefined;

  return (
    <View style={ [styles.container, style] }>
      <Image
        style={ styles.image }
        source={ imageSource }
        transition={ effectiveTransition }
        recyclingKey={ src }
        blurRadius={ blurRadius }
        cachePolicy={ effectiveCachePolicy }
        allowDownscaling={ true }
        contentFit={ resizeMode }
        onLoadStart={ onLoadStart }
        onProgress={ onProgress }
        onLoad={ onLoad }
        onLoadEnd={ handleLoadEnd }
      />
    </View>
  );
};

export default ThemedImageComponent;