import { useQuery } from '@tanstack/react-query';
import { normalizeAccent, ordered } from 'Air/ux/catalog';
import { updateAirUxSettings, useAirUxSettings } from 'Air/ux/uxSettingsStore';
import { SettingLink } from 'Component/SettingLink';
import { SettingSelect } from 'Component/SettingSelect';
import { ThemedButton } from 'Component/ThemedButton';
import { ThemedInput } from 'Component/ThemedInput';
import { ThemedOverlay } from 'Component/ThemedOverlay';
import { ThemedOverlayRef } from 'Component/ThemedOverlay/ThemedOverlay.type';
import { ThemedScrollView } from 'Component/ThemedScrollView';
import { ThemedText } from 'Component/ThemedText';
import { useConfigContext } from 'Context/ConfigContext';
import { useServiceContext } from 'Context/ServiceContext';
import { useLocalBookmarks } from 'Hooks/useLocalLibrary';
import { t } from 'i18n/translate';
import { useRef, useState } from 'react';
import { useAppTheme } from 'Theme/context';
import { queryKeys } from 'Util/Query';

export function TabPreferences() {
  const ux = useAirUxSettings();
  const { scale } = useAppTheme();
  const { isLocalLibrary } = useConfigContext();
  const { isSignedIn, currentService } = useServiceContext();
  const local = useLocalBookmarks();
  const overlay = useRef<ThemedOverlayRef>(null);
  const [mode, setMode] = useState<'home' | 'bookmarks' | 'accent' | null>(null);
  const [color, setColor] = useState('');
  const remote = useQuery({
    queryKey: queryKeys.bookmarks(),
    queryFn: () => currentService.getBookmarks(),
    enabled: mode === 'bookmarks' && isSignedIn && !isLocalLibrary,
  });
  const home = mode === 'home';
  const categories = isLocalLibrary ? local.categories : remote.data ?? [];
  const all: { id: string; title: string }[] = home ? currentService.getHomeMenu() : categories;
  const items = ordered(all, home ? ux.homeOrder : ux.bookmarkOrder);
  const positions = items.map((_, i) => ({ value: String(i), label: String(i + 1) }));
  const visible = items.filter(({ id }) => !ux.hiddenTabs.includes(id));
  const open = (next: typeof mode) => {
    setMode(next);
    setColor(ux.accent ?? '');
    overlay.current?.open();
  };

  const move = (id: string, value: string) => {
    const ids = items.map((item) => item.id).filter((key) => key !== id);
    ids.splice(Number(value), 0, id);
    const hiddenTabs = ux.hiddenTabs.filter((key) => key !== id);
    if (value === 'hide') {
      updateAirUxSettings({ hiddenTabs: [...hiddenTabs, id] });
    } else {
      updateAirUxSettings(home ? { homeOrder: ids, hiddenTabs } : { bookmarkOrder: ids });
    }
  };

  return (
    <>
      <SettingLink title={ t('Home tabs') } onPress={ () => open('home') } />
      <SettingLink title={ t('Bookmark categories') } onPress={ () => open('bookmarks') } />
      <SettingLink
        title={ t('Accent color') }
        subtitle={ ux.accent || t('Default') }
        onPress={ () => open('accent') }
      />
      <ThemedOverlay
        ref={ overlay }
        contentContainerStyle={ { width: scale(420), maxWidth: '95%', maxHeight: '85%', padding: scale(12) } }
        onClose={ () => setMode(null) }
      >
        { mode === 'accent' ? (
          <>
            <ThemedInput placeholder="#RRGGBB" defaultValue={ ux.accent } onChangeText={ setColor } />
            { color.trim() && !normalizeAccent(color)
              ? <ThemedText>{ t('Invalid color') }</ThemedText>
              : (
                <ThemedButton
                  title={ t('Save') }
                  onPress={ () => {
                    updateAirUxSettings({ accent: normalizeAccent(color) });
                    overlay.current?.close();
                  } }
                />
              ) }
            <ThemedButton
              title={ t('Default') }
              onPress={ () => {
                updateAirUxSettings({ accent: '' });
                overlay.current?.close();
              } }
            />
          </>
        ) : (
          <ThemedScrollView>
            { !items.length && <ThemedText>{ t('No bookmarks group') }</ThemedText> }
            { items.map(({ id, title }, index) => {
              const hidden = home && ux.hiddenTabs.includes(id);

              return (
                <SettingSelect
                  key={ id }
                  title={ title }
                  value={ hidden ? 'hide' : String(index) }
                  options={ home && (hidden || visible.length > 1)
                    ? [...positions, { value: 'hide', label: t('Hidden') }] : positions }
                  onChange={ (value) => move(id, value) }
                />
              );
            }) }
          </ThemedScrollView>
        ) }
      </ThemedOverlay>
    </>
  );
}
