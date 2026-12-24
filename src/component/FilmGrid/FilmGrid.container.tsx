import { useNavigation } from '@react-navigation/native';
import { RatingContext } from 'Air/components/PosterBadges';
import { usePerformanceSettings } from 'Air/performance/usePerformanceSettings';
import { isKidsCardAllowed } from 'Air/ux/uxHelpers';
import { useAirUxSettings } from 'Air/ux/uxSettingsStore';
import { ThemedText } from 'Component/ThemedText';
import { useConfigContext, useHiddenCountries } from 'Context/ConfigContext';
import { t } from 'i18n/translate';
import { useCallback, useMemo, useRef, useState } from 'react';
import { FilmCardInterface } from 'Type/FilmCard.interface';
import { FilmType } from 'Type/FilmType.type';
import { isFilmCardHidden } from 'Util/Film';
import { openFilm } from 'Util/Router';

import FilmGridComponent from './FilmGrid.component';
import FilmGridComponentTV from './FilmGrid.component.atv';
import {
  SECTION_THUMBNAILS_ROWS,
  SECTION_THUMBNAILS_ROWS_TV,
  THUMBNAILS_ROWS,
  THUMBNAILS_ROWS_TV,
} from './FilmGrid.config';
import {
  FilmGridContainerProps,
  FilmGridItem,
  FilmGridItemType,
  FilmGridSection,
} from './FilmGrid.type';

const createPlaceholders = (amount: number): FilmCardInterface[] => (
  new Array(amount).fill(null).map((_, index) => ({
    id: `film-placeholder-${index}`,
    link: '',
    type: FilmType.FILM,
    poster: '',
    title: '',
    subtitle: '',
  }))
);

export function FilmGridContainer({
  films,
  sections,
  isEmpty,
  hideGrid,
  onNextLoad,
  ...props
}: FilmGridContainerProps) {
  const navigation = useNavigation();
  const { isTV, numberOfColumnsMobile, numberOfColumnsTV } = useConfigContext();
  const hiddenCountries = useHiddenCountries();
  const { profile } = usePerformanceSettings();
  const { kidsMode, incognitoMode, posterRatings } = useAirUxSettings();
  const ratings = !kidsMode && !incognitoMode && (posterRatings ?? profile !== 'lite');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingNext, setIsLoadingNext] = useState(false);
  const updatingStateRef = useRef(false);

  const numberOfColumns = isTV ? numberOfColumnsTV : numberOfColumnsMobile;
  const isSectioned = sections !== undefined;

  const handleOnPress = useCallback((film: FilmCardInterface) => {
    // A hidden card is still focusable, so that the grid keeps its shape -- but
    // opening the film it covers would defeat the point of covering it.
    if (isFilmCardHidden(film, hiddenCountries)) {
      return;
    }

    if (kidsMode && !isKidsCardAllowed(film)) {
      return;
    }

    openFilm(film, navigation);
  }, [navigation, hiddenCountries, kidsMode]);

  // Flatten the films -- grouped or not -- into the mixed header/film list
  // FlashList wants for section lists, plus the positions of the headers
  // within it.
  const { data, stickyHeaderIndices, hasFilms, filteredEmpty } = useMemo(() => {
    const items: FilmGridItem[] = [];
    const headerIndices: number[] = [];

    if (isEmpty || hideGrid) {
      return { data: items, stickyHeaderIndices: headerIndices, hasFilms: false };
    }

    const rawSource: FilmGridSection[] = sections ?? [{ header: '', films: films ?? [] }];
    const source: FilmGridSection[] = kidsMode
      ? rawSource.map((sec) => ({
        ...sec,
        films: sec.films.filter(isKidsCardAllowed),
      })).filter((sec) => sec.films.length > 0)
      : rawSource;
    const isLoaded = source.some(({ films: sectionFilms }) => sectionFilms.length > 0);
    if (kidsMode && !isLoaded && rawSource.some((section) => section.films.length > 0)) {
      return { data: items, stickyHeaderIndices: headerIndices, hasFilms: false, filteredEmpty: true };
    }

    const thumbnailRows = isSectioned
      ? (isTV ? SECTION_THUMBNAILS_ROWS_TV : SECTION_THUMBNAILS_ROWS)
      : (isTV ? THUMBNAILS_ROWS_TV : THUMBNAILS_ROWS);

    // Nothing to show yet -- fill the grid with loading cards instead.
    const filledSource: FilmGridSection[] = isLoaded ? source : [{
      header: '',
      films: createPlaceholders(numberOfColumns * thumbnailRows),
      isPlaceholder: true,
    }];

    // Runs across sections: a section always starts on a fresh line, so the row
    // simply advances whenever a card lands in column 0.
    let row = -1;

    filledSource.forEach(({ header, films: sectionFilms, isPlaceholder = false }, sectionIndex) => {
      // Where the section starts: its header when it has one, otherwise its
      // first row -- what focus/scroll should reveal for that section.
      const sectionStart = items.length;

      if (header && !isPlaceholder) {
        headerIndices.push(sectionStart);
        items.push({
          type: FilmGridItemType.HEADER,
          key: `film-grid-header-${sectionIndex}`,
          header,
        });
      }

      // Each card is a separate item, laid out by FlashList's `numColumns`
      // grid -- what spatial navigation needs to focus a single card.
      sectionFilms.forEach((film, filmIndex) => {
        const column = filmIndex % numberOfColumns;
        // Index of the first card of the row this card lands in.
        const rowStart = items.length - column;

        if (column === 0) {
          row += 1;
        }

        items.push({
          type: FilmGridItemType.FILM,
          key: `film-grid-${sectionIndex}-${filmIndex}-${film.id}`,
          film,
          isPlaceholder,
          // Scroll the header into view together with the section's first row.
          scrollIndex: filmIndex < numberOfColumns ? sectionStart : rowStart,
          row,
          column,
        });
      });
    });

    return { data: items, stickyHeaderIndices: headerIndices, hasFilms: isLoaded };
  }, [films, sections, isSectioned, isEmpty, hideGrid, isTV, numberOfColumns, kidsMode]);

  const loadNextPage = async (onLoading: (state: boolean) => void, isRefresh = false) => {
    if (!updatingStateRef.current) {
      updatingStateRef.current = true;

      onLoading(true);

      try {
        if (onNextLoad) {
          await onNextLoad(isRefresh);
        }
      } finally {
        onLoading(false);
        requestAnimationFrame(() => {
          setTimeout(() => {
            updatingStateRef.current = false;
          }, 50);
        });
      }
    }
  };

  const handleScrollEnd = async () => {
    loadNextPage(setIsLoadingNext);
  };

  const handleRefresh = async () => {
    loadNextPage((state) => setIsRefreshing(state), true);
  };

  const containerProps = {
    data,
    stickyHeaderIndices,
    hasFilms,
    isSectioned,
    numberOfColumns,
    isRefreshing,
    isLoadingNext,
    isEmpty,
    hideGrid,
    handleOnPress,
    // A grid without a loader has nothing to paginate or to refresh.
    handleScrollEnd: onNextLoad ? handleScrollEnd : undefined,
    handleRefresh: onNextLoad ? handleRefresh : undefined,
    ...props,
    ...(filteredEmpty && {
      isEmpty: true,
      disableEmptyComponent: false,
      centerEmptyComponent: true,
      ListEmptyComponent: <ThemedText>{ t('No suitable films in this section') }</ThemedText>,
    }),
  };

  return (
    <RatingContext.Provider value={ ratings }>
      { isTV ? <FilmGridComponentTV { ...containerProps } /> : <FilmGridComponent { ...containerProps } /> }
    </RatingContext.Provider>
  );

}

export default FilmGridContainer;
