import { isKidsFilmAllowed } from 'Air/ux/uxHelpers';
import { useAirUxSettings } from 'Air/ux/uxSettingsStore';
import { Page } from 'Component/Page';
import { Player } from 'Component/Player';
import { ThemedText } from 'Component/ThemedText';
import { t } from 'i18n/translate';
import { PLAYER_SCREEN } from 'Navigation/navigationRoutes';
import { useState } from 'react';
import RouterStore from 'Store/Router.store';

import { PlayerScreenComponentProps } from './PlayerScreen.type';

export const PlayerScreen = () => {
  const [data] = useState<PlayerScreenComponentProps | null>(() => RouterStore.popData(PLAYER_SCREEN));

  return data ? <PlayerScreenComponent { ...data } /> : null;
};

export function PlayerScreenComponent({
  video, film, voice, isOffline, quality, initialPosition,
}: PlayerScreenComponentProps) {
  const { kidsMode } = useAirUxSettings();
  if (kidsMode && !isKidsFilmAllowed(film)) {
    return <ThemedText>{ t('Restricted in kids mode') }</ThemedText>;
  }

  return (
    <Page
      fullscreen
      checkConnection={ false }
    >
      <Player
        video={ video }
        film={ film }
        voice={ voice }
        isOffline={ isOffline }
        quality={ quality }
        initialPosition={ initialPosition }
      />
    </Page>
  );
}

export default PlayerScreen;
