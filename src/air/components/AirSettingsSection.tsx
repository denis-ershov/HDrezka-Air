import { HDREZKA_MIRROR_EMAIL, HDREZKA_RULES_URL } from 'Air/compliance/serviceRules';
import { AirLanBridgeOverlay } from 'Air/components/AirLanBridgeOverlay';
import { PerformanceProfile } from 'Air/config/airConfig';
import {
  setAirPerformanceProfile,
  setAirShowPlayerStatsHud,
  useAirRuntimeSettings,
} from 'Air/performance/airSettingsStore';
import { usePerformanceSettings } from 'Air/performance/usePerformanceSettings';
import {
  updateAirSubtitleGlobalConfig,
  useAirSubtitleGlobalConfig,
} from 'Air/subtitles/subtitleStore';
import {
  selectAirLocalProfile,
  updateAirUxSettings,
  useAirUxSettings,
} from 'Air/ux/uxSettingsStore';
import { SettingLink } from 'Component/SettingLink';
import { SettingSelect } from 'Component/SettingSelect';
import { SettingSwitch } from 'Component/SettingSwitch';
import { ThemedOverlayRef } from 'Component/ThemedOverlay/ThemedOverlay.type';
import Activity from 'lucide-react-native/icons/activity';
import Subtitles from 'lucide-react-native/icons/captions';
import EyeOff from 'lucide-react-native/icons/eye-off';
import FastForward from 'lucide-react-native/icons/fast-forward';
import Gauge from 'lucide-react-native/icons/gauge';
import ShieldCheck from 'lucide-react-native/icons/shield-check';
import Smartphone from 'lucide-react-native/icons/smartphone';
import UserCheck from 'lucide-react-native/icons/user-check';
import Venues from 'lucide-react-native/icons/venetian-mask';
import { AirLanHandoffPayload } from 'Modules/air-lan-bridge';
import { useCallback, useRef } from 'react';
import NotificationStore from 'Store/Notification.store';
import { openLinkInBrowser } from 'Util/Link';

const PROFILE_OPTIONS = [
  { label: 'Auto (по объёму RAM)', value: 'auto' },
  { label: 'Lite (1–2 ГБ RAM)', value: 'lite' },
  { label: 'Balanced (2–3 ГБ RAM)', value: 'balanced' },
  { label: 'Quality (4+ ГБ RAM)', value: 'quality' },
];

const SKIP_INTRO_OPTIONS = [
  { label: 'Выключено', value: '0' },
  { label: '+60 сек', value: '60' },
  { label: '+85 сек (стандарт)', value: '85' },
  { label: '+90 сек', value: '90' },
  { label: '+120 сек', value: '120' },
];

/**
 * Изолированный блок настроек HDrezka Air для экрана Settings (Этапы 2–5).
 */
export function AirSettingsSection() {
  const { performanceProfile, showPlayerStatsHud } = useAirRuntimeSettings();
  const resolved = usePerformanceSettings();
  const ux = useAirUxSettings();
  const subConfig = useAirSubtitleGlobalConfig();
  const handoffOverlayRef = useRef<ThemedOverlayRef>(null);

  const profileSelectOptions = ux.profiles.map((p) => ({
    label: p.isKids ? `${p.name} (бета — без PIN-блокировки)` : p.name,
    value: p.id,
  }));

  const handleProfileChange = useCallback((profileId: string) => {
    const ok = selectAirLocalProfile(profileId);
    if (!ok) {
      NotificationStore.displayMessage('Для выхода из детского профиля требуется PIN.');
    }
  }, []);

  const handleHandoffReceived = useCallback(({ url, positionSec }: AirLanHandoffPayload) => {
    if (!url) {
      return;
    }
    NotificationStore.displayMessage(
      `Получен переход с браузера (${Math.floor(positionSec)}с): ${url}`
    );
  }, []);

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
      <SettingSelect
        title="Локальный профиль"
        subtitle={
          ux.kidsMode
            ? 'Активен профиль «Детский» (бета, без родительской блокировки).'
            : 'Стандартный профиль просмотра.'
        }
        IconComponent={ UserCheck }
        value={ ux.activeProfileId }
        options={ profileSelectOptions }
        onChange={ handleProfileChange }
      />
      <SettingSwitch
        title="Режим инкогнито"
        subtitle="Не сохранять историю и прогресс просмотра во время сеанса."
        IconComponent={ Venues }
        value={ ux.incognitoMode }
        onChange={ (value) => { updateAirUxSettings({ incognitoMode: value }); } }
      />
      <SettingSwitch
        title="Защита от спойлеров"
        subtitle="Скрывать описания непросмотренных серий."
        IconComponent={ EyeOff }
        value={ ux.spoilerShield }
        onChange={ (value) => { updateAirUxSettings({ spoilerShield: value }); } }
      />
      <SettingSelect
        title="Пропуск заставок в плеере"
        subtitle="Кнопка быстрого пропуска в начале серии."
        IconComponent={ FastForward }
        value={ ux.skipIntroEnabled ? String(ux.skipIntroSeconds) : '0' }
        options={ SKIP_INTRO_OPTIONS }
        onChange={ (value) => {
          const sec = Number(value);
          updateAirUxSettings({
            skipIntroEnabled: sec > 0,
            skipIntroSeconds: sec > 0 ? sec : ux.skipIntroSeconds,
          });
        } }
      />
      <SettingSwitch
        title="Двойные субтитры (2 языка)"
        subtitle="Одновременный показ основного и второго трека субтитров Air."
        IconComponent={ Subtitles }
        value={ subConfig.dualSubtitlesEnabled }
        onChange={ (value) => updateAirSubtitleGlobalConfig({ dualSubtitlesEnabled: value }) }
      />
      <SettingSwitch
        title="Статистика потока в плеере (HUD)"
        subtitle="Показывать кодек, FPS, битрейт, dropped frames, буфер и RAM."
        IconComponent={ Activity }
        value={ showPlayerStatsHud }
        onChange={ setAirShowPlayerStatsHud }
      />
      <SettingLink
        title="Продолжить с браузера (QR / LAN Handoff)"
        subtitle="Передать ссылку и точную секунду просмотра с ПК или телефона на ТВ."
        IconComponent={ Smartphone }
        onPress={ () => handoffOverlayRef.current?.open() }
      />
      <SettingLink
        title="Правила сервиса HDrezka"
        subtitle={ `Официальные правила и получение зеркала (${HDREZKA_MIRROR_EMAIL}).` }
        IconComponent={ ShieldCheck }
        onPress={ () => openLinkInBrowser(HDREZKA_RULES_URL) }
      />
      <AirLanBridgeOverlay
        overlayRef={ handoffOverlayRef }
        mode="handoff"
        onHandoffReceived={ handleHandoffReceived }
      />
    </>
  );
}
