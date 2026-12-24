import { FlashList, FlashListRef } from '@shopify/flash-list';
import { FilmCard } from 'Component/FilmCard';
import { FilmCardThumbnail } from 'Component/FilmCard/FilmCard.thumbnail';
import { Loader } from 'Component/Loader';
import { ThemedSafeArea } from 'Component/ThemedSafeArea';
import { ThemedText } from 'Component/ThemedText';
import { useThemedStyles } from 'Hooks/useThemedStyles';
import { t } from 'i18n/translate';
import { ComponentType, memo, ReactElement, ReactNode, useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, RefreshControl, View } from 'react-native';
import { useAppTheme } from 'Theme/context';
import { ThemedStyles } from 'Theme/types';

import { componentStyles, ROW_GAP } from './FilmGrid.style';
import {
  FilmGridComponentProps,
  FilmGridHeaderProps,
  FilmGridItem,
  FilmGridItemProps,
  FilmGridItemType,
} from './FilmGrid.type';

type Styles = ThemedStyles<typeof componentStyles>;

const FilmGridHeader = ({
  header,
  styles,
}: FilmGridHeaderProps & { styles: Styles }) => (
  <View style={ styles.header }>
    <ThemedText style={ styles.headerText }>
      { header }
    </ThemedText>
  </View>
);

function FilmGridItemCard({
  item,
  visible,
  handleOnPress,
}: FilmGridItemProps & { visible: boolean }) {
  const { isPlaceholder, film } = item;
  const { scale } = useAppTheme();

  const style = useMemo(() => ({
    marginHorizontal: scale(ROW_GAP) / 2,
  }), [scale]);

  if (isPlaceholder) {
    return (
      <View style={ style }>
        <FilmCardThumbnail />
      </View>
    );
  }

  return (
    <Pressable
      style={ style }
      onPress={ () => handleOnPress(film) }
    >
      <FilmCard filmCard={ film } isFocused={ visible } />
    </Pressable>
  );
}

const MemoizedHeader = memo(FilmGridHeader);
const MemoizedGridItem = memo(FilmGridItemCard);

export function FilmGridComponent({
  data,
  stickyHeaderIndices,
  hasFilms,
  numberOfColumns,
  disableEmptyComponent,
  hideGrid,
  disableStatusbarSafeArea,
  isRefreshing,
  isLoadingNext,
  hasMorePages,
  ListHeaderComponent,
  ListEmptyComponent,
  centerEmptyComponent,
  handleOnPress,
  handleScrollEnd,
  handleRefresh,
}: FilmGridComponentProps) {
  const styles = useThemedStyles(componentStyles);
  const { scale } = useAppTheme();

  const [visible, setVisible] = useState(new Set<string>());
  const onVisible = useCallback(({ viewableItems }: { viewableItems: { item: FilmGridItem }[] }) => {
    setVisible(new Set(viewableItems.map(({ item }) => item.key)));
  }, []);

  const renderItem = useCallback(({ item }: { item: FilmGridItem }) => {
    if (item.type === FilmGridItemType.HEADER) {
      return (
        <MemoizedHeader
          header={ item.header }
          styles={ styles }
        />
      );
    }

    return (
      <MemoizedGridItem
        item={ item }
        visible={ visible.has(item.key) }
        handleOnPress={ handleOnPress }
      />
    );
  }, [styles, handleOnPress, visible]);

  // Headers and cards differ wildly in height, so recycle them separately --
  // and so do real cards and their loading placeholders.
  const getItemType = useCallback((item: FilmGridItem) => {
    if (item.type !== FilmGridItemType.FILM) {
      return item.type;
    }

    return item.isPlaceholder ? 'placeholder' : FilmGridItemType.FILM;
  }, []);

  // Cards take one grid column; a header takes the whole width, which also
  // pushes the next section onto a fresh row.
  const overrideItemLayout = useCallback((
    layout: { span?: number },
    item: FilmGridItem
  ) => {
    layout.span = item.type === FilmGridItemType.HEADER ? numberOfColumns : 1;
  }, [numberOfColumns]);

  const keyExtractor = useCallback((item: FilmGridItem) => item.key, []);

  const ItemSeparator = useCallback(() => (
    <View style={ { height: scale(ROW_GAP) } } />
  ), [scale]);

  const renderSafeArea = useCallback((children?: ComponentType<any> | ReactElement | null) => {
    if (disableStatusbarSafeArea) {
      return children;
    }

    return (
      <ThemedSafeArea>
        { children as ReactNode }
      </ThemedSafeArea>
    );
  }, [disableStatusbarSafeArea]);

  // A caller-supplied header replaces the status bar spacer -- it is expected
  // to carry the inset itself.
  const listHeader = useMemo(
    () => renderSafeArea(ListHeaderComponent),
    [ListHeaderComponent, renderSafeArea]
  );

  // Tells a list that is still growing apart from one that has ended: a long
  // grid otherwise just stops, with nothing to say whether the bottom is the
  // bottom or the next page is on its way.
  const listFooter = useMemo(() => {
    // Nothing to page through, or nothing but loading placeholders so far.
    if (!handleScrollEnd || !hasFilms) {
      return null;
    }

    // `hasMorePages` knows about the page after this one before it is asked for;
    // without it all the grid can report is the request it has in flight.
    if (!(hasMorePages ?? isLoadingNext)) {
      return null;
    }

    return (
      <View style={ styles.footer }>
        <Loader />
      </View>
    );
  }, [handleScrollEnd, hasFilms, hasMorePages, isLoadingNext, styles]);

  const contentContainerStyle = useMemo(() => (
    centerEmptyComponent && !data.length ? styles.centeredEmpty : undefined
  ), [centerEmptyComponent, data.length, styles]);

  const refreshControl = useMemo(() => (handleRefresh ? (
    <RefreshControl
      refreshing={ isRefreshing }
      onRefresh={ handleRefresh }
    />
  ) : undefined), [isRefreshing, handleRefresh]);

  const list = useRef<FlashListRef<FilmGridItem>>(null);
  const [deep, setDeep] = useState(false);

  return (
    <View style={ { flex: 1 } }>
      <FlashList
        ref={ list }
        onViewableItemsChanged={ onVisible }
        extraData={ visible }
        onScroll={ ({ nativeEvent }) => setDeep(nativeEvent.contentOffset.y > nativeEvent.layoutMeasurement.height) }
        data={ data }
        renderItem={ renderItem }
        keyExtractor={ keyExtractor }
        getItemType={ getItemType }
        onEndReached={ handleScrollEnd }
        onEndReachedThreshold={ 0.25 }
        numColumns={ numberOfColumns }
        overrideItemLayout={ overrideItemLayout }
        ItemSeparatorComponent={ ItemSeparator }
        stickyHeaderIndices={ stickyHeaderIndices.length ? stickyHeaderIndices : undefined }
        ListHeaderComponent={ listHeader }
        ListEmptyComponent={ disableEmptyComponent || hideGrid ? undefined : ListEmptyComponent }
        ListFooterComponent={ listFooter }
        contentContainerStyle={ contentContainerStyle }
        refreshControl={ refreshControl }
        showsVerticalScrollIndicator={ false }
        removeClippedSubviews={ true }
      />
      { deep && (
        <Pressable
          accessibilityLabel={ t('Back to top') }
          onPress={ () => list.current?.scrollToOffset({ offset: 0, animated: true }) }
          style={ { position: 'absolute', right: 16, bottom: 24, borderRadius: 24, backgroundColor: '#30323a' } }
        >
          <ThemedText style={ { padding: 14, color: 'white' } }>↑</ThemedText>
        </Pressable>
      ) }
    </View>
  );
}

export default FilmGridComponent;
