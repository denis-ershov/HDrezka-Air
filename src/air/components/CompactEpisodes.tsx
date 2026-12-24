import { PlayerVideoSelectorComponentProps } from 'Component/PlayerVideoSelector/PlayerVideoSelector.type';
import { ThemedDropdown } from 'Component/ThemedDropdown';
import { t } from 'i18n/translate';

type Props = Pick<PlayerVideoSelectorComponentProps,
'seasons' | 'episodes' | 'selectedSeasonId' | 'selectedEpisodeId' | 'setSelectedSeasonId' | 'handleSelectEpisode'>;

export function CompactEpisodes({
  seasons, episodes, selectedSeasonId, selectedEpisodeId, setSelectedSeasonId, handleSelectEpisode,
}: Props) {
  return (
    <>
      <ThemedDropdown
        header={ t('Season') }
        inputLabel={ seasons.find((s) => s.seasonId === selectedSeasonId)?.name || t('Season') }
        value={ selectedSeasonId }
        data={ seasons.filter((s) => s.episodes.length).map((s) => ({ value: s.seasonId, label: s.name })) }
        onChange={ ({ value }) => setSelectedSeasonId(value) }
        closeOnChange
      />
      <ThemedDropdown
        header={ t('Episode') }
        inputLabel={ episodes.find((e) => e.episodeId === selectedEpisodeId)?.name || t('Episode') }
        value={ selectedEpisodeId }
        data={ episodes.map((e) => ({ value: e.episodeId, label: e.name })) }
        onChange={ ({ value }) => handleSelectEpisode(value) }
        closeOnChange
      />
    </>
  );
}
