import { useAirUxSettings } from 'Air/ux/uxSettingsStore';
import { ThemedButton } from 'Component/ThemedButton';
import { useIsTV } from 'Context/ConfigContext';
import { useServiceContext } from 'Context/ServiceContext';
import { t } from 'i18n/translate';
import { ACCOUNT_TAB, NOTIFICATIONS_SCREEN, NOTIFICATIONS_TAB, TABS_SCREEN } from 'Navigation/navigationRoutes';
import { navigate } from 'Util/Navigation';

export function RecentAlerts() {
  const tab = useIsTV() ? NOTIFICATIONS_TAB : ACCOUNT_TAB;
  const { badgeData } = useServiceContext();
  const { recentAlerts } = useAirUxSettings();

  return recentAlerts ? (
    <ThemedButton
      title={ `${t('Notifications') } (${ badgeData[tab] || 0 })` }
      onPress={ () => navigate(TABS_SCREEN, { screen: tab, params: { screen: NOTIFICATIONS_SCREEN } }) }
    />
  ) : null;
}
