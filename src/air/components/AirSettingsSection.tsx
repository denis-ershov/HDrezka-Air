import { HDREZKA_MIRROR_EMAIL, HDREZKA_RULES_URL } from 'Air/compliance/serviceRules';
import { AirLanBridgeOverlay } from 'Air/components/AirLanBridgeOverlay';
import { PerformanceProfile } from 'Air/config/airConfig';
import {
  setAirPerformanceProfile,
  setAirShowPlayerStatsHud,
  useAirRuntimeSettings,
} from 'Air/performance/airSettingsStore';
import { usePerformanceSettings } from 'Air/performance/usePerformanceSettings';
import { getKidsPinLockoutRemainingMs, verifyKidsPin } from 'Air/privacy/privacyPolicy';
import {
  updateAirSubtitleGlobalConfig,
  useAirSubtitleGlobalConfig,
} from 'Air/subtitles/subtitleStore';
import { validateHandoffUrl } from 'Air/sync/progressSync';
import {
  selectAirLocalProfile,
  setAirKidsPin,
  updateAirUxSettings,
  useAirUxSettings,
} from 'Air/ux/uxSettingsStore';
import { parseDeepLink } from 'Api/linking';
import { SettingLink } from 'Component/SettingLink';
import { SettingSelect } from 'Component/SettingSelect';
import { SettingSwitch } from 'Component/SettingSwitch';
import { ThemedButton } from 'Component/ThemedButton';
import { ThemedInput } from 'Component/ThemedInput';
import { ThemedOverlay } from 'Component/ThemedOverlay';
import { ThemedOverlayRef } from 'Component/ThemedOverlay/ThemedOverlay.type';
import { ThemedText } from 'Component/ThemedText';
import { useThemedStyles } from 'Hooks/useThemedStyles';
import { t } from 'i18n/translate';
import Activity from 'lucide-react-native/icons/activity';
import Subtitles from 'lucide-react-native/icons/captions';
import EyeOff from 'lucide-react-native/icons/eye-off';
import FastForward from 'lucide-react-native/icons/fast-forward';
import Gauge from 'lucide-react-native/icons/gauge';
import KeyRound from 'lucide-react-native/icons/key-round';
import ShieldCheck from 'lucide-react-native/icons/shield-check';
import Smartphone from 'lucide-react-native/icons/smartphone';
import UserCheck from 'lucide-react-native/icons/user-check';
import Venues from 'lucide-react-native/icons/venetian-mask';
import { AirLanHandoffPayload } from 'Modules/air-lan-bridge';
import { FILM_SCREEN, HOME_TAB, TABS_SCREEN } from 'Navigation/navigationRoutes';
import { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';
import NotificationStore from 'Store/Notification.store';
import { Theme, ThemedStyles } from 'Theme/types';
import { openLinkInBrowser } from 'Util/Link';
import { navigate } from 'Util/Navigation';
import { storage } from 'Util/Storage';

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

const modalStyles = ({ scale, colors }: Theme) => ({
  modalCentered: {
    alignItems: 'center',
    paddingRight: scale(8),
  },
  overlay: {
    width: scale(460),
    maxWidth: '90%',
    maxHeight: '85%',
    padding: scale(18),
  },
  box: {
    gap: scale(10),
  },
  title: {
    fontSize: scale(17),
    fontWeight: '700',
  },
  subtitle: {
    fontSize: scale(12),
    color: colors.textSecondary,
  },
  row: {
    flexDirection: 'row',
    gap: scale(10),
  },
  flexBtn: {
    flex: 1,
  },
} satisfies ThemedStyles);

/**
 * Изолированный блок настроек HDrezka Air для экрана Settings (Этапы A–D).
 */
export function AirSettingsSection() {
  const styles = useThemedStyles(modalStyles);
  const { performanceProfile, showPlayerStatsHud } = useAirRuntimeSettings();
  const resolved = usePerformanceSettings();
  const ux = useAirUxSettings();
  const subConfig = useAirSubtitleGlobalConfig();

  const handoffOverlayRef = useRef<ThemedOverlayRef>(null);
  const apiKeysOverlayRef = useRef<ThemedOverlayRef>(null);
  const pinOverlayRef = useRef<ThemedOverlayRef>(null);

  const [pendingProfileId, setPendingProfileId] = useState<string | null>(null);
  const [pinStep, setPinStep] = useState<'verify_current' | 'set_new'>('set_new');
  const pinInputRef = useRef('');
  const osKeyRef = useRef(subConfig.openSubtitlesApiKey);
  const subDlKeyRef = useRef(subConfig.subDlApiKey);

  const profileSelectOptions = ux.profiles.map((p) => ({
    label: p.isKids ? `${p.name} (детский режим)` : p.name,
    value: p.id,
  }));

  const handleProfileChange = useCallback((profileId: string) => {
    if (ux.kidsMode && ux.pinUnavailable) {
      NotificationStore.displayMessage(t('Secure storage unavailable'));

      return;
    }
    if (ux.kidsMode && profileId !== ux.activeProfileId && ux.kidsPinHash) {
      setPendingProfileId(profileId);
      setPinStep('verify_current');
      pinInputRef.current = '';
      pinOverlayRef.current?.open();

      return;
    }

    const ok = selectAirLocalProfile(profileId);
    if (!ok) {
      NotificationStore.displayMessage('Не удалось сменить профиль.');
    }
  }, [ux.activeProfileId, ux.kidsMode, ux.kidsPinHash, ux.pinUnavailable]);

  const handlePinConfirm = useCallback(() => {
    const lockoutMs = getKidsPinLockoutRemainingMs();
    if (lockoutMs > 0) {
      NotificationStore.displayMessage(
        `Слишком много неверных попыток. Повторите через ${Math.ceil(lockoutMs / 1000)} сек.`
      );

      return;
    }

    if (pendingProfileId) {
      const ok = selectAirLocalProfile(pendingProfileId, pinInputRef.current);
      if (!ok) {
        NotificationStore.displayMessage('Неверный PIN-код.');

        return;
      }
      setPendingProfileId(null);
      pinOverlayRef.current?.close();

      return;
    }

    // При изменении/отключении уже установленного PIN сначала требуем проверку действующего PIN
    if (pinStep === 'verify_current' && ux.kidsPinHash) {
      if (!verifyKidsPin(pinInputRef.current, ux.kidsPinHash)) {
        NotificationStore.displayMessage('Неверный текущий PIN-код.');

        return;
      }
      pinInputRef.current = '';
      setPinStep('set_new');
      NotificationStore.displayMessage('Текущий PIN подтверждён. Введите новый PIN (или пусто для отключения).');

      return;
    }

    if (!storage.isSecureStorageAvailable()) {
      NotificationStore.displayMessage('Защищённое хранилище Android Keystore недоступно. PIN не сохранён.');

      return;
    }

    const pin = pinInputRef.current.trim();
    if (pin && !/^\d{4,6}$/.test(pin)) {
      NotificationStore.displayMessage(t('Enter 4 to 6 digits'));

      return;
    }
    if (ux.pinUnavailable || !setAirKidsPin(pin)) {
      NotificationStore.displayMessage(t('Secure storage unavailable'));

      return;
    }
    NotificationStore.displayMessage(
      pinInputRef.current.trim()
        ? 'PIN-код детского профиля сохранён в защищённом хранилище.'
        : 'PIN-код детского профиля отключён.'
    );
    pinOverlayRef.current?.close();
  }, [pendingProfileId, pinStep, ux.kidsPinHash, ux.pinUnavailable]);

  const handleSaveApiKeys = useCallback(() => {
    if (!storage.isSecureStorageAvailable()) {
      NotificationStore.displayMessage('Android Keystore недоступен: ключи не могут быть сохранены безопасно.');

      return;
    }

    const saved = updateAirSubtitleGlobalConfig({
      openSubtitlesApiKey: osKeyRef.current.trim(),
      subDlApiKey: subDlKeyRef.current.trim(),
    });
    if (!saved) {
      NotificationStore.displayMessage(t('Secure storage unavailable'));

      return;
    }
    NotificationStore.displayMessage('API-ключи субтитров сохранены в защищённом хранилище.');
    apiKeysOverlayRef.current?.close();
  }, []);

  const handleHandoffReceived = useCallback(({ url, positionSec }: AirLanHandoffPayload) => {
    const safeUrl = validateHandoffUrl(url);
    const target = safeUrl ? parseDeepLink(safeUrl) : null;
    if (target?.kind !== 'navigate' || target.screen !== FILM_SCREEN
        || !Number.isFinite(positionSec) || positionSec < 0 || positionSec > 86400) {
      NotificationStore.displayMessage(t('Invalid film link or time'));

      return;
    }

    // На ТВ используем только путь фильма и текущее зеркало пользователя.
    const episode = safeUrl?.match(/(?:^|[#&?])(?:t:\d+-)?s[:=](\d+)[-&]e[:=](\d+)/i);
    navigate(TABS_SCREEN, {
      screen: HOME_TAB,
      params: {
        screen: FILM_SCREEN,
        initial: false,
        params: {
          link: target.params.link,
          handoff: { positionSec, season: episode?.[1], episode: episode?.[2] },
        },
      },
    });
  }, []);

  return (
    <>
      <SettingSelect
        title="Профиль производительности"
        subtitle={ `Активный режим: ${resolved.profile.toUpperCase()} (анимации, постеры, буфер).` }
        IconComponent={ Gauge }
        value={ performanceProfile }
        options={ PROFILE_OPTIONS }
        onChange={ (value) => setAirPerformanceProfile(value as PerformanceProfile) }
      />
      <SettingSelect
        title="Локальный профиль"
        subtitle={
          ux.pinUnavailable ? t('Secure storage unavailable') : ux.kidsMode
            ? `Активен «Детский» (${ux.kidsPinHash ? 'защищён PIN' : 'без PIN'}).`
            : 'Стандартный профиль просмотра.'
        }
        IconComponent={ UserCheck }
        value={ ux.activeProfileId }
        options={ profileSelectOptions }
        onChange={ handleProfileChange }
      />
      <SettingLink
        title="PIN-код детского профиля"
        subtitle={
          ux.pinUnavailable ? t('Secure storage unavailable') : ux.kidsPinHash
            ? 'Установлен (защищённый хэш). Для смены нужен текущий PIN.'
            : 'Не задан — нажмите, чтобы задать.'
        }
        IconComponent={ KeyRound }
        onPress={ () => {
          setPendingProfileId(null);
          setPinStep(ux.kidsPinHash ? 'verify_current' : 'set_new');
          pinInputRef.current = '';
          pinOverlayRef.current?.open();
        } }
      />
      <SettingSwitch
        title="Режим инкогнито"
        subtitle="Не сохранять серверную/локальную историю и таймкоды во время сеанса."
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
      <SettingLink
        title="API-ключи субтитров (OpenSubtitles / SubDL)"
        subtitle={
          subConfig.openSubtitlesApiKey || subConfig.subDlApiKey
            ? 'Ключи сохранены в защищённом хранилище.'
            : 'Нажмите, чтобы указать ключи онлайн-поиска субтитров.'
        }
        IconComponent={ KeyRound }
        onPress={ () => {
          osKeyRef.current = subConfig.openSubtitlesApiKey;
          subDlKeyRef.current = subConfig.subDlApiKey;
          apiKeysOverlayRef.current?.open();
        } }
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
        subtitle="Передать HTTPS-ссылку и точную секунду просмотра с ПК или телефона на ТВ."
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

      <ThemedOverlay
        ref={ apiKeysOverlayRef }
        style={ styles.modalCentered }
        contentContainerStyle={ styles.overlay }
        useKeyboardAdjustment
      >
        <View style={ styles.box }>
          <ThemedText style={ styles.title }>API-ключи субтитров</ThemedText>
          <ThemedText style={ styles.subtitle }>
            Ключи хранятся локально в зашифрованном хранилище Android Keystore.
          </ThemedText>
          <ThemedInput
            placeholder="OpenSubtitles.com API Key"
            defaultValue={ subConfig.openSubtitlesApiKey }
            onChangeText={ (v) => { osKeyRef.current = v; } }
          />
          <ThemedInput
            placeholder="SubDL API Key"
            defaultValue={ subConfig.subDlApiKey }
            onChangeText={ (v) => { subDlKeyRef.current = v; } }
          />
          <View style={ styles.row }>
            <ThemedButton
              title="Сохранить"
              style={ styles.flexBtn }
              onPress={ handleSaveApiKeys }
            />
            <ThemedButton
              title="Отмена"
              style={ styles.flexBtn }
              onPress={ () => apiKeysOverlayRef.current?.close() }
            />
          </View>
        </View>
      </ThemedOverlay>

      <ThemedOverlay
        ref={ pinOverlayRef }
        style={ styles.modalCentered }
        contentContainerStyle={ styles.overlay }
        useKeyboardAdjustment
      >
        <View style={ styles.box }>
          <ThemedText style={ styles.title }>
            { pendingProfileId
              ? 'Введите PIN для выхода из детского режима'
              : pinStep === 'verify_current'
                ? 'Подтвердите текущий PIN'
                : 'Задать новый PIN детского профиля' }
          </ThemedText>
          <ThemedText style={ styles.subtitle }>
            { pendingProfileId || pinStep === 'verify_current'
              ? 'Введите действующий PIN-код.'
              : 'Оставьте пустым и нажмите «Подтвердить», чтобы отключить PIN.' }
          </ThemedText>
          <ThemedInput
            key={ pinStep }
            placeholder="4–6 цифр"
            secureTextEntry
            onChangeText={ (v) => { pinInputRef.current = v; } }
          />
          <View style={ styles.row }>
            <ThemedButton
              title="Подтвердить"
              style={ styles.flexBtn }
              onPress={ handlePinConfirm }
            />
            <ThemedButton
              title="Отмена"
              style={ styles.flexBtn }
              onPress={ () => {
                setPendingProfileId(null);
                pinOverlayRef.current?.close();
              } }
            />
          </View>
        </View>
      </ThemedOverlay>
    </>
  );
}
