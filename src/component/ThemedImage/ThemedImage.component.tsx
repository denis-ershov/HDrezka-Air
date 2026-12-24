import { airPosterQueue, PosterLoadLease } from 'Air/cache/posterQueue';
import { usePerformanceSettings } from 'Air/performance/usePerformanceSettings';
import { Image } from 'expo-image';
import { useThemedStyles } from 'Hooks/useThemedStyles';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';

import { componentStyles } from './ThemedImage.style';
import { ThemedImageProps } from './ThemedImage.type';

/**
 * Оптимизированный рендер постеров для FlashList (Air Engine B1):
 * - сохраняет нативный рециклинг `FlashList` + `expo-image` (`recyclingKey={src}`) без размонтирования View;
 * - выдаёт URI изображению только после фактического резервирования слота в `airPosterQueue`;
 * - каждый слот привязан к конкретному `src` и освобождается ровно один раз (защита от запоздалых `onLoadEnd`);
 * - мемоизирован через `memo` и `useMemo(imageSource)`, чтобы смена фокуса карточки не перерендеривала `Image`.
 */
export const ThemedImageComponent = memo(({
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

  // URI передаётся в `<Image>` только после фактического получения слота очереди.
  const [allowedSrc, setAllowedSrc] = useState<string | undefined>(undefined);
  const activeLeaseRef = useRef<{ src: string; lease: PosterLoadLease } | null>(null);

  useEffect(() => {
    if (!src) {
      return undefined;
    }

    let active = true;
    const lease = airPosterQueue.acquire(perf.posterMaxConcurrentLoads);
    const entry = { src, lease };

    lease.promise.then(() => {
      if (!active) {
        lease.release();

        return;
      }
      activeLeaseRef.current = entry;
      setAllowedSrc((prev) => (prev === src ? prev : src));
    });

    return () => {
      active = false;
      if (activeLeaseRef.current === entry) {
        activeLeaseRef.current = null;
      }
      lease.release();
    };
  }, [src, perf.posterMaxConcurrentLoads]);

  const handleLoadEnd = useCallback(() => {
    const current = activeLeaseRef.current;
    // Освобождаем только слот текущего `src`, чтобы запоздалый колбэк от предыдущей карточки не затронул новую.
    if (current && current.src === src) {
      activeLeaseRef.current = null;
      current.lease.release();
    }
    onLoadEnd?.();
  }, [onLoadEnd, src]);

  const activeUri = src && allowedSrc === src ? src : undefined;
  const imageSource = useMemo(
    () => (activeUri ? { uri: activeUri, width: perf.posterMaxDecodeWidth } : undefined),
    [activeUri, perf.posterMaxDecodeWidth]
  );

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
});

export default ThemedImageComponent;
