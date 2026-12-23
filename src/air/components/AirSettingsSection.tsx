import { HDREZKA_MIRROR_EMAIL, HDREZKA_RULES_URL } from 'Air/compliance/serviceRules';
import { PerformanceProfile } from 'Air/config/airConfig';
import {
  setAirPerformanceProfile,
  setAirShowPlayerStatsHud,
  useAirRuntimeSettings,
} from 'Air/performance/airSettingsStore';
import { usePerformanceSettings } from 'Air/performance/usePerformanceSettings';
import { SettingLink } from 'Component/SettingLink';
import { SettingSelect } from 'Component/SettingSelect';
import { SettingSwitch } from 'Component/SettingSwitch';
import Activity from 'lucide-react-native/icons/activity';
import Gauge from 'lucide-react-native/icons/gauge';
import ShieldCheck from 'lucide-react-native/icons/shield-check';
import { openLinkInBrowser } from 'Util/Link';

const PROFILE_OPTIONS = [
  { label: 'Auto (по объёму RAM)', value: 'auto' },
  { label: 'Lite (1–2 ГБ RAM)', value: 'lite' },
  { label: 'Balanced (2–3 ГБ RAM)', value: 'balanced' },
  { label: 'Quality (4+ ГБ RAM)', value: 'quality' },
];

/**
 * Изолированный блок настроек HDrezka Air для экрана Settings.
 */
export function AirSettingsSection() {
  const { performanceProfile, showPlayerStatsHud } = useAirRuntimeSettings();
  const resolved = usePerformanceSettings();

  return (
    <>
      <SettingSelect
        title="Профиль производительности"
        subtitle={ `Активный режим: ${resolved.profile.toUpperCase()} (анимации, кэш постеров, буфер).` }
        IconComponent={ Gauge }
        value={ performanceProfile }
        options={ PROFILE_OPTIONS }
        onChange={ (value) => setAirPerformanceProfile(value as PerformanceProfile) }
      />
      <SettingSwitch
        title="Статистика потока в плеере (HUD)"
        subtitle="Показывать кодек, FPS, битрейт, dropped frames, буфер и RAM."
        IconComponent={ Activity }
        value={ showPlayerStatsHud }
        onChange={ setAirShowPlayerStatsHud }
      />
      <SettingLink
        title="Правила сервиса HDrezka"
        subtitle={ `Официальные правила и получение зеркала (${HDREZKA_MIRROR_EMAIL}).` }
        IconComponent={ ShieldCheck }
        onPress={ () => openLinkInBrowser(HDREZKA_RULES_URL) }
      />
    </>
  );
}
