import { useQuery } from '@tanstack/react-query';
import { ordered } from 'Air/ux/catalog';
import { useAirUxSettings } from 'Air/ux/uxSettingsStore';
import { PagerItemInterface } from 'Component/FilmPager/FilmPager.type';
import { useFilmPager } from 'Component/FilmPager/useFilmPager';
import { ThemedOverlayRef } from 'Component/ThemedOverlay/ThemedOverlay.type';
import { useConfigContext } from 'Context/ConfigContext';
import { useNetworkContext } from 'Context/NetworkContext';
import { useServiceContext } from 'Context/ServiceContext';
import { useLocalBookmarks } from 'Hooks/useLocalLibrary';
import { useCallback, useMemo, useRef } from 'react';
import { LocalBookmarksBlob } from 'Type/LocalLibrary.interface';
import { MenuItemInterface } from 'Type/MenuItem.interface';
import { getLocalFilmsForCategory } from 'Util/LocalLibrary';
import { queryKeys } from 'Util/Query';

import BookmarksScreenComponent from './BookmarksScreen.component';
import BookmarksScreenComponentTV from './BookmarksScreen.component.atv';

const buildLocalPagerItems = (blob: LocalBookmarksBlob): PagerItemInterface[] => (
  blob.categories.map((category) => ({
    menuItem: {
      id: category.id,
      title: category.title,
      path: '',
    },
    films: getLocalFilmsForCategory(blob, category.id),
    pagination: {
      currentPage: 1,
      totalPages: 1,
    },
  }))
);

export function BookmarksScreenContainer() {
  const { isTV, isLocalLibrary } = useConfigContext();
  const { isSignedIn, currentService } = useServiceContext();
  const { bookmarkOrder, bookmarkCounts } = useAirUxSettings();
  const localBookmarks = useLocalBookmarks();
  const manageCategoriesOverlayRef = useRef<ThemedOverlayRef | null>(null);
  const { isInternetAvailable } = useNetworkContext();

  const isRemote = isSignedIn && !isLocalLibrary;

  const {
    data: bookmarks,
    isLoading: isBookmarksLoading,
  } = useQuery({
    queryKey: queryKeys.bookmarks(),
    queryFn: () => currentService.getBookmarks(),
    enabled: isRemote && isInternetAvailable,
  });

  const menuItems = useMemo(
    () => ordered(bookmarks ?? [], bookmarkOrder).map(({ id, title }) => ({ id, title, path: '' })),
    [bookmarks, bookmarkOrder]
  );

  const getInitialFilms = useCallback(
    (menuItem: MenuItemInterface) => bookmarks?.find(({ id }) => id === menuItem.id)?.filmList,
    [bookmarks]
  );

  const { pagerItems, onPreLoad, onNextLoad } = useFilmPager({
    queryKey: queryKeys.films.bookmarks(),
    menuItems,
    fetchFilms: (menuItem, page) => currentService.getBookmarkedFilms({
      id: menuItem.id,
      title: menuItem.title,
    }, page),
    getInitialFilms,
    enabled: !isLocalLibrary,
  });

  // local items are purely derived, so FilmPager's paging round-trips can never
  // write duplicates back into them
  const localPagerItems = useMemo(
    () => (isLocalLibrary ? buildLocalPagerItems({
      ...localBookmarks, categories: ordered(localBookmarks.categories, bookmarkOrder),
    }) : []),
    [localBookmarks, isLocalLibrary, bookmarkOrder]
  );

  const openManageCategories = () => {
    manageCategoriesOverlayRef.current?.open();
  };

  const items = isLocalLibrary ? localPagerItems : pagerItems;
  const counted = useMemo(() => !bookmarkCounts ? items : items.map((item) => {
    if (!item.films) {
      return item;
    }
    const more = item.pagination.currentPage < item.pagination.totalPages ? '+' : '';
    const title = `${item.menuItem.title } (${ item.films.length }${more })`;

    return { ...item, menuItem: { ...item.menuItem, title } };
  }), [bookmarkCounts, items]);

  const containerProps = {
    isLoading: isLocalLibrary ? false : !isSignedIn || isBookmarksLoading,
    pagerItems: counted,
    isLocalLibrary,
    manageCategoriesOverlayRef,
    onPreLoad,
    onNextLoad,
    openManageCategories,
  };

  // eslint-disable-next-line max-len
  return isTV ? <BookmarksScreenComponentTV { ...containerProps } /> : <BookmarksScreenComponent { ...containerProps } />;
}

export default BookmarksScreenContainer;
