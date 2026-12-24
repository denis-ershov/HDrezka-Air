import { useIsFocused } from '@react-navigation/native';
import { AirListCache } from 'Air/cache/listCache';
import { posterRating } from 'Air/ux/catalog';
import { useNetworkContext } from 'Context/NetworkContext';
import { useServiceContext } from 'Context/ServiceContext';
import { t } from 'i18n/translate';
import { createContext, memo, useContext, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useAppTheme } from 'Theme/context';
import type { FilmCardInterface } from 'Type/FilmCard.interface';

export const RatingContext = createContext(false);
const ratings = new AirListCache(200);
let queue = Promise.resolve();

/**
 * Внутренний загрузчик рейтинга: монтируется ТОЛЬКО на активной (сфокусированной) карточке
 * при включённом `RatingContext`, чтобы 25–30 неактивных карточек в каталоге не создавали
 * лишние подписки `useIsFocused()` и `useEffect()` при скролле.
 */
function ActiveRatingFetcher({
  link,
  cacheKey,
  onResolved,
}: {
  link: string;
  cacheKey: string;
  onResolved: (key: string, value: string) => void;
}) {
  const { currentService } = useServiceContext();
  const { isInternetAvailable } = useNetworkContext();
  const focused = useIsFocused();

  useEffect(() => {
    if (!focused || !isInternetAvailable || !link) {
      return undefined;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      queue = queue.then(async () => {
        if (cancelled || cacheKey !== `${currentService.getProvider()}|${link}`) {
          return;
        }
        const value = await ratings.getOrFetch(cacheKey, 6 * 3600000, async () => {
          const film = await currentService.getFilm(link, 'background');

          return posterRating(film?.ratings);
        });
        if (!cancelled) {
          onResolved(cacheKey, value);
        }
      }).catch(() => undefined);
    }, 1400);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [focused, isInternetAvailable, link, cacheKey, currentService, onResolved]);

  return null;
}

export const PosterBadges = memo(({
  card,
  active,
}: {
  card: FilmCardInterface;
  active: boolean;
}) => {
  const enabled = useContext(RatingContext);
  const { link, isPendingRelease } = card;

  // Быстрый выход без лишних подписок на контексты, если рейтинги выключены и фильм уже вышел.
  if (!isPendingRelease && !enabled) {
    return null;
  }

  return (
    <PosterBadgesInner
      link={ link }
      isPendingRelease={ Boolean(isPendingRelease) }
      enabled={ enabled }
      active={ active }
    />
  );
});

function PosterBadgesInner({
  link,
  isPendingRelease,
  enabled,
  active,
}: {
  link: string;
  isPendingRelease: boolean;
  enabled: boolean;
  active: boolean;
}) {
  const { currentService } = useServiceContext();
  const { scale } = useAppTheme();
  const key = `${currentService.getProvider()}|${link}`;
  const [result, setResult] = useState({ key: '', rating: '' });
  const rating = result.key === key ? result.rating : ratings.get<string>(key);
  const shouldFetch = active && enabled && !isPendingRelease && Boolean(link) && rating === undefined;
  const label = isPendingRelease ? t('Awaiting') : enabled && rating;

  return (
    <>
      { shouldFetch ? (
        <ActiveRatingFetcher
          link={ link }
          cacheKey={ key }
          onResolved={ (k, value) => setResult({ key: k, rating: value }) }
        />
      ) : null }
      { label ? (
        <View style={ { alignSelf: 'flex-start', backgroundColor: '#171717ed', paddingHorizontal: scale(4) } }>
          <Text numberOfLines={ 1 } style={ { color: '#ffda65', fontWeight: '700', fontSize: scale(11) } }>
            { label }
          </Text>
        </View>
      ) : null }
    </>
  );
}
