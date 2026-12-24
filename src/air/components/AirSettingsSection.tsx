import Clipboard from '@react-native-clipboard/clipboard';
import { HDREZKA_MIRROR_EMAIL, HDREZKA_RULES_URL } from 'Air/compliance/serviceRules';
import { AirLanBridgeOverlay } from 'Air/components/AirLanBridgeOverlay';
import { TabPreferences } from 'Air/components/TabPreferences';
import { PerformanceProfile } from 'Air/config/airConfig';
import { buildLocalDiagnosticsSnapshot, redactDiagnosticText } from 'Air/diagnostics/airDiagnostics';
import {
  setAirPerformanceProfile,
  setAirShowPlayerStatsHud,
  useAirRuntimeSettings,
} from 'Air/performance/airSettingsStore';
import { usePerformanceSettings } from 'Air/performance/usePerformanceSettings';
import {
  airSleepTimer,
  SLEEP_TIMER_PRESETS_MIN,
  SleepTimerMinutes,
} from 'Air/player/sleepTimer';
import { getKidsPinLockoutRemainingMs, verifyKidsPin } from 'Air/privacy/privacyPolicy';
import {
  updateAirSubtitleGlobalConfig,
  useAirSubtitleGlobalConfig,
} from 'Air/subtitles/subtitleStore';
import { resolveHandoff } from 'Air/sync/handoff';
import {
  selectAirLocalProfile,
  setAirKidsPin,
  updateAirUxSettings,
  useAirUxSettings,
} from 'Air/ux/uxSettingsStore';
import { SettingLink } from 'Component/SettingLink';
import { SettingSelect } from 'Component/SettingSelect';
import { SettingSwitch } from 'Component/SettingSwitch';
import { ThemedButton } from 'Component/ThemedButton';
import { ThemedInput } from 'Component/ThemedInput';
import { ThemedOverlay } from 'Component/ThemedOverlay';
import { ThemedOverlayRef } from 'Component/ThemedOverlay/ThemedOverlay.type';
import { ThemedText } from 'Component/ThemedText';
import { useServiceContext } from 'Context/ServiceContext';
import * as Application from 'expo-application';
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
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import NotificationStore from 'Store/Notification.store';
import { Theme, ThemedStyles } from 'Theme/types';
import { openLinkInBrowser } from 'Util/Link';
import { navigate } from 'Util/Navigation';
import { storage } from 'Util/Storage';

const profileOptions = () => [
  { label: t('Air Auto (based on RAM)'), value: 'auto' },
  { label: t('Air Ultra Lite (1 GB RAM)'), value: 'ultra_lite' },
  { label: t('Air Lite (1–2 GB RAM)'), value: 'lite' },
  { label: t('Air Balanced (2–3 GB RAM)'), value: 'balanced' },
  { label: t('Air Quality (4+ GB RAM)'), value: 'quality' },
];

const sleepTimerOptions = () => SLEEP_TIMER_PRESETS_MIN.map((min) => ({
  label: min === 0 ? t('Off') : `${min} min`,
  value: String(min),
}));

const introOptions = () => [
  { label: t('Off'), value: '0' },
  { label: t('Air +60 s'), value: '60' },
  { label: t('Air +85 s (default)'), value: '85' },
  { label: t('Air +90 s'), value: '90' },
  { label: t('Air +120 s'), value: '120' },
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
  const { currentService } = useServiceContext();
  const subConfig = useAirSubtitleGlobalConfig();

  const handoffOverlayRef = useRef<ThemedOverlayRef>(null);
  const apiKeysOverlayRef = useRef<ThemedOverlayRef>(null);
  const pinOverlayRef = useRef<ThemedOverlayRef>(null);

  const [pendingProfileId, setPendingProfileId] = useState<string | null>(null);
  const [pinStep, setPinStep] = useState<'verify_current' | 'set_new'>('set_new');
  const [sleepMinutes, setSleepMinutes] = useState<SleepTimerMinutes>(() => airSleepTimer.getState().durationMin);

  useEffect(() => airSleepTimer.subscribe((state) => {
    setSleepMinutes(state.durationMin);
  }), []);
  const pinInputRef = useRef('');
  const osKeyRef = useRef(subConfig.openSubtitlesApiKey);
  const subDlKeyRef = useRef(subConfig.subDlApiKey);

  const profileSelectOptions = ux.profiles.map((p) => ({
    label: p.isKids
      ? t('Air {{v0}} (kids mode)', { v0: t('Kids profile') }) : p.id === 'main' ? t('Main profile') : p.name,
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
      NotificationStore.displayMessage(t('Air Could not switch profiles'));
    }
  }, [ux.activeProfileId, ux.kidsMode, ux.kidsPinHash, ux.pinUnavailable]);

  const handlePinConfirm = useCallback(() => {
    const lockoutMs = getKidsPinLockoutRemainingMs();
    if (lockoutMs > 0) {
      NotificationStore.displayMessage(
        t('Air Too many attempts {{v0}}', { v0: Math.ceil(lockoutMs / 1000) })
      );

      return;
    }

    if (pendingProfileId) {
      const ok = selectAirLocalProfile(pendingProfileId, pinInputRef.current);
      if (!ok) {
        NotificationStore.displayMessage(t('Air Incorrect PIN'));

        return;
      }
      setPendingProfileId(null);
      pinOverlayRef.current?.close();

      return;
    }

    // При изменении/отключении уже установленного PIN сначала требуем проверку действующего PIN
    if (pinStep === 'verify_current' && ux.kidsPinHash) {
      if (!verifyKidsPin(pinInputRef.current, ux.kidsPinHash)) {
        NotificationStore.displayMessage(t('Air Current PIN is incorrect'));

        return;
      }
      pinInputRef.current = '';
      setPinStep('set_new');
      NotificationStore.displayMessage(t('Air PIN confirmed Enter a new PIN or leave blank to disable'));

      return;
    }

    if (!storage.isSecureStorageAvailable()) {
      NotificationStore.displayMessage(t('Air Android Keystore unavailable PIN was not saved'));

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
        ? t('Air Kids PIN saved securely')
        : t('Air Kids PIN disabled')
    );
    pinOverlayRef.current?.close();
  }, [pendingProfileId, pinStep, ux.kidsPinHash, ux.pinUnavailable]);

  const handleSaveApiKeys = useCallback(() => {
    if (!storage.isSecureStorageAvailable()) {
      NotificationStore.displayMessage(t('Air Android Keystore unavailable Unable to save keys securely'));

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
    NotificationStore.displayMessage(t('Air Subtitle API keys saved securely'));
    apiKeysOverlayRef.current?.close();
  }, []);

  const handleHandoffReceived = useCallback(({ url, positionSec }: AirLanHandoffPayload) => {
    const params = resolveHandoff(url, positionSec);
    if (!params) {
      NotificationStore.displayMessage(t('Invalid film link or time'));

      return;
    }

    navigate(TABS_SCREEN, {
      screen: HOME_TAB,
      params: {
        screen: FILM_SCREEN,
        initial: false,
        params,
      },
    });
  }, []);

  return (
    <>
      <TabPreferences />
      <SettingSwitch
        title={ t('Air Show ratings on posters') }
        value={ ux.posterRatings ?? (resolved.profile !== 'lite' && resolved.profile !== 'ultra_lite') }
        onChange={ (value) => { updateAirUxSettings({ posterRatings: value }); } }
      />
      <SettingSwitch
        title={ t('Air Show account avatar') }
        value={ ux.accountAvatar }
        onChange={ (value) => { updateAirUxSettings({ accountAvatar: value }); } }
      />
      <SettingSwitch
        title={ t('Air New episode alerts in Recent') }
        value={ ux.recentAlerts }
        onChange={ (value) => { updateAirUxSettings({ recentAlerts: value }); } }
      />
      <SettingSwitch
        title={ t('Air Bookmark counts') }
        value={ ux.bookmarkCounts }
        onChange={ (value) => { updateAirUxSettings({ bookmarkCounts: value }); } }
      />
      <SettingSwitch
        title={ t('Air Tabs at the top on mobile') }
        value={ ux.tabsOnTop }
        onChange={ (value) => { updateAirUxSettings({ tabsOnTop: value }); } }
      />
      <SettingSwitch
        title={ t('Air Compact season and episode picker') }
        value={ ux.compactEpisodes }
        onChange={ (value) => { updateAirUxSettings({ compactEpisodes: value }); } }
      />
      <SettingLink
        title={ t('Air Reset verification cookies') }
        IconComponent={ ShieldCheck }
        onPress={ async () => {
          await currentService.clearChallengeCookies();
          NotificationStore.displayMessage(t('Air Verification cookies cleared You remain signed in'));
        } }
      />
      <SettingSelect
        title={ t('Air Performance profile') }
        subtitle={ t('Air Active mode', { v0: resolved.profile.toUpperCase() }) }
        IconComponent={ Gauge }
        value={ performanceProfile }
        options={ profileOptions() }
        onChange={ (value) => setAirPerformanceProfile(value as PerformanceProfile) }
      />
      <SettingSelect
        title={ t('Air Sleep timer') }
        subtitle={ sleepMinutes > 0 ? `${sleepMinutes} min` : t('Off') }
        IconComponent={ FastForward }
        value={ String(sleepMinutes) }
        options={ sleepTimerOptions() }
        onChange={ (value) => airSleepTimer.start(Number(value) as SleepTimerMinutes) }
      />
      <SettingLink
        title={ t('Air Local diagnostics') }
        subtitle={ `${resolved.profile.toUpperCase()} · RAM guard` }
        IconComponent={ Activity }
        onPress={ () => {
          const snap = buildLocalDiagnosticsSnapshot({
            appVersion: Application.nativeApplicationVersion ?? '0.5.0',
            requestedProfile: performanceProfile,
            resolvedProfile: resolved.profile,
          });
          const report = redactDiagnosticText(JSON.stringify(snap, null, 2));
          Alert.alert(t('Air Local diagnostics'), report, [
            { text: t('Air Close'), style: 'cancel' },
            {
              text: t('Air Copy'),
              onPress: () => {
                Clipboard.setString(report);
                NotificationStore.displayMessage(t('Air Diagnostics copied'));
              },
            },
          ]);
        } }
      />
      <SettingSelect
        title={ t('Air Local profile') }
        subtitle={
          ux.pinUnavailable ? t('Secure storage unavailable') : ux.kidsMode
            ? t('Air Kids mode is active ({{v0}})', { v0: ux.kidsPinHash ? t('PIN protected') : t('No PIN') })
            : t('Air Standard viewing profile')
        }
        IconComponent={ UserCheck }
        value={ ux.activeProfileId }
        options={ profileSelectOptions }
        onChange={ handleProfileChange }
      />
      <SettingLink
        title={ t('Air Kids profile PIN') }
        subtitle={
          ux.pinUnavailable ? t('Secure storage unavailable') : ux.kidsPinHash
            ? t('Air Protected with a PIN Enter the current PIN to change it')
            : t('Air Tap to set a PIN')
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
        title={ t('Air Incognito mode') }
        subtitle={ t('Air Do not save history or progress locally or on the server') }
        IconComponent={ Venues }
        value={ ux.incognitoMode }
        onChange={ (value) => {
          if (updateAirUxSettings({ incognitoMode: value }).incognitoMode !== value) {
            NotificationStore.displayMessage(t('Secure storage unavailable'));
          }
        } }
      />
      <SettingSwitch
        title={ t('Air Spoiler protection') }
        subtitle={ t('Air Hide descriptions of unwatched episodes') }
        IconComponent={ EyeOff }
        value={ ux.spoilerShield }
        onChange={ (value) => { updateAirUxSettings({ spoilerShield: value }); } }
      />
      <SettingSelect
        title={ t('Air Skip intro') }
        subtitle={ t('Air Show a skip button at the start of each episode') }
        IconComponent={ FastForward }
        value={ ux.skipIntroEnabled ? String(ux.skipIntroSeconds) : '0' }
        options={ introOptions() }
        onChange={ (value) => {
          const sec = Number(value);
          updateAirUxSettings({
            skipIntroEnabled: sec > 0,
            skipIntroSeconds: sec > 0 ? sec : ux.skipIntroSeconds,
          });
        } }
      />
      <SettingSwitch
        title={ t('Air Dual subtitles') }
        subtitle={ t('Air Show two subtitle tracks at once') }
        IconComponent={ Subtitles }
        value={ subConfig.dualSubtitlesEnabled }
        onChange={ (value) => updateAirSubtitleGlobalConfig({ dualSubtitlesEnabled: value }) }
      />
      <SettingLink
        title={ t('Air Subtitle API keys (OpenSubtitles / SubDL)') }
        subtitle={
          subConfig.openSubtitlesApiKey || subConfig.subDlApiKey
            ? t('Air Keys are stored securely')
            : t('Air Set up API keys for online subtitle search')
        }
        IconComponent={ KeyRound }
        onPress={ () => {
          osKeyRef.current = subConfig.openSubtitlesApiKey;
          subDlKeyRef.current = subConfig.subDlApiKey;
          apiKeysOverlayRef.current?.open();
        } }
      />
      <SettingSwitch
        title={ t('Air Player statistics (HUD)') }
        subtitle={ t('Air Show codec, FPS, bitrate, dropped frames, buffer and RAM') }
        IconComponent={ Activity }
        value={ showPlayerStatsHud }
        onChange={ setAirShowPlayerStatsHud }
      />
      <SettingLink
        title={ t('Air Continue from browser (QR / LAN)') }
        subtitle={ t('Air Send an HTTPS link and playback position to your TV') }
        IconComponent={ Smartphone }
        onPress={ () => handoffOverlayRef.current?.open() }
      />
      <SettingLink
        title={ t('Air HDrezka rules') }
        subtitle={ t('Air Official rules and mirror requests ({{v0}})', { v0: HDREZKA_MIRROR_EMAIL }) }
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
          <ThemedText style={ styles.title }>{ t('Air Subtitle API keys') }</ThemedText>
          <ThemedText style={ styles.subtitle }>
            { t('Air Keys are encrypted locally with Android Keystore') }
          </ThemedText>
          <ThemedInput
            placeholder="OpenSubtitles.com"
            secureTextEntry
            defaultValue={ subConfig.openSubtitlesApiKey }
            onChangeText={ (v) => { osKeyRef.current = v; } }
          />
          <ThemedInput
            placeholder="SubDL"
            secureTextEntry
            defaultValue={ subConfig.subDlApiKey }
            onChangeText={ (v) => { subDlKeyRef.current = v; } }
          />
          <View style={ styles.row }>
            <ThemedButton
              title={ t('Save') }
              style={ styles.flexBtn }
              onPress={ handleSaveApiKeys }
            />
            <ThemedButton
              title={ t('Cancel') }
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
              ? t('Air Enter your PIN to leave kids mode')
              : pinStep === 'verify_current'
                ? t('Air Confirm current PIN')
                : t('Air Enter a new kids PIN') }
          </ThemedText>
          <ThemedText style={ styles.subtitle }>
            { pendingProfileId || pinStep === 'verify_current'
              ? t('Air Enter the current PIN')
              : t('Air Leave blank and confirm to disable the PIN') }
          </ThemedText>
          <ThemedInput
            key={ pinStep }
            placeholder={ t('Air 4–6 digits') }
            secureTextEntry
            onChangeText={ (v) => { pinInputRef.current = v; } }
          />
          <View style={ styles.row }>
            <ThemedButton
              title={ t('Confirm') }
              style={ styles.flexBtn }
              onPress={ handlePinConfirm }
            />
            <ThemedButton
              title={ t('Cancel') }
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
