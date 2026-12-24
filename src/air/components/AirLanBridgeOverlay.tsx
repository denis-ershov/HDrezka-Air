import { AirQrCode } from 'Air/components/AirQrCode';
import { ThemedButton } from 'Component/ThemedButton';
import { ThemedOverlay } from 'Component/ThemedOverlay';
import { ThemedOverlayRef } from 'Component/ThemedOverlay/ThemedOverlay.type';
import { ThemedText } from 'Component/ThemedText';
import { useThemedStyles } from 'Hooks/useThemedStyles';
import { getCurrentLanguage } from 'i18n/index';
import { t } from 'i18n/translate';
import {
  AirLanBridgeMode,
  AirLanBridgeSession,
  AirLanHandoffPayload,
  AirLanLoginPayload,
  AirLanSubtitlePayload,
  startAirLanBridge,
  stopAirLanBridge,
  subscribeAirLanBridge,
} from 'Modules/air-lan-bridge';
import { RefObject, useCallback, useEffect, useState } from 'react';
import { AppState, View } from 'react-native';
import { useAppTheme } from 'Theme/context';
import { Theme, ThemedStyles } from 'Theme/types';

export interface AirLanBridgeOverlayProps {
  overlayRef: RefObject<ThemedOverlayRef | null>;
  mode: AirLanBridgeMode;
  onLoginReceived?: (payload: AirLanLoginPayload) => void;
  onSubtitleReceived?: (payload: AirLanSubtitlePayload) => void;
  onHandoffReceived?: (payload: AirLanHandoffPayload) => void;
}

function formatPin(pin: string): string {
  if (pin.length === 6) {
    return `${pin.slice(0, 3)} ${pin.slice(3)}`;
  }

  return pin;
}

const componentStyles = ({ scale, colors }: Theme) => ({
  modalCentered: {
    alignItems: 'center',
    paddingRight: scale(8),
  },
  overlay: {
    width: scale(520),
    maxWidth: '90%',
    maxHeight: '88%',
    padding: scale(20),
  },
  container: {
    gap: scale(12),
  },
  title: {
    fontSize: scale(18),
    fontWeight: '700',
  },
  subtitle: {
    fontSize: scale(12),
    color: colors.textSecondary,
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: scale(18),
    padding: scale(14),
    borderRadius: scale(12),
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  qrCol: {
    alignItems: 'center',
    gap: scale(6),
  },
  qrCaption: {
    fontSize: scale(11),
    color: colors.textSecondary,
  },
  infoCol: {
    flex: 1,
    gap: scale(4),
  },
  label: {
    fontSize: scale(11),
    color: colors.textSecondary,
    marginTop: scale(4),
  },
  urlText: {
    fontSize: scale(16),
    fontWeight: '700',
  },
  pinText: {
    fontSize: scale(24),
    fontWeight: '800',
    letterSpacing: scale(3),
  },
  hint: {
    fontSize: scale(11),
    color: colors.textSecondary,
    marginTop: scale(6),
  },
  errorText: {
    fontSize: scale(13),
    color: '#f87171',
  },
  closeBtn: {
    marginTop: scale(4),
  },
} satisfies ThemedStyles);

/**
 * Оверлей локального LAN-моста HDrezka Air:
 * показывает QR-код для телефона (вход в 1 шаг) и короткий адрес + 6-значный PIN-код для ПК
 * в локальной сети (без внешних серверов).
 */
export function AirLanBridgeOverlay({
  overlayRef,
  mode,
  onLoginReceived,
  onSubtitleReceived,
  onHandoffReceived,
}: AirLanBridgeOverlayProps) {
  const { scale } = useAppTheme();
  const styles = useThemedStyles(componentStyles);
  const [session, setSession] = useState<AirLanBridgeSession | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleOpen = useCallback(() => {
    setError(null);
    try {
      const started = startAirLanBridge(mode, {
        lang: getCurrentLanguage(),
        pin: t('Air TV PIN'),
        user: t('Login or email'),
        password: t('Password'),
        mirror: t('Air HTTPS mirror (optional)'),
        file: t('Air Subtitle file'),
        url: t('Air Movie or series link'),
        pos: t('Air Time in seconds or mm'),
        send: t('Air Send to TV'),
        sent: t('Air Sent Check your TV'),
        failed: t('Air Could not send Check the PIN and open a new QR code on the TV'),
        trust: t('Air Use only on a trusted network This page loads over HTTP'),
      });
      if (!started) {
        setError(t('Air LAN sharing requires Android'));
      }
      setSession(started);
    } catch {
      setError(t('Air Connect your TV and phone to the same Wi-Fi or Ethernet network'));
    }
  }, [mode]);

  const handleClose = useCallback(() => {
    stopAirLanBridge();
    setSession(null);
  }, []);

  useEffect(() => {
    if (!session) {
      return undefined;
    }

    const expires = setTimeout(() => {
      setSession(null);
      setError(t('Air Could not send Check the PIN and open a new QR code on the TV'));
    }, 5 * 60 * 1000);

    const loginSub = onLoginReceived
      ? subscribeAirLanBridge<AirLanLoginPayload>('onLoginReceived', (payload) => {
        onLoginReceived(payload);
        overlayRef.current?.close();
      })
      : null;

    const subSub = onSubtitleReceived
      ? subscribeAirLanBridge<AirLanSubtitlePayload>('onSubtitleReceived', (payload) => {
        onSubtitleReceived(payload);
        overlayRef.current?.close();
      })
      : null;

    const handoffSub = onHandoffReceived
      ? subscribeAirLanBridge<AirLanHandoffPayload>('onHandoffReceived', (payload) => {
        onHandoffReceived(payload);
        overlayRef.current?.close();
      })
      : null;

    return () => {
      clearTimeout(expires);
      loginSub?.remove();
      subSub?.remove();
      handoffSub?.remove();
    };
  }, [session, onLoginReceived, onSubtitleReceived, onHandoffReceived, overlayRef]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') {
        stopAirLanBridge();
        setSession(null);
      }
    });

    return () => {
      sub.remove();
      stopAirLanBridge();
    };
  }, []);

  const title = mode === 'subtitles'
    ? t('Air Subtitles from phone or PC (QR / LAN)')
    : mode === 'handoff'
      ? t('Air Continue on TV from browser (QR / LAN)')
      : t('Air Sign in via QR or LAN');

  return (
    <ThemedOverlay
      ref={ overlayRef }
      onOpen={ handleOpen }
      onClose={ handleClose }
      style={ styles.modalCentered }
      contentContainerStyle={ styles.overlay }
    >
      <View style={ styles.container }>
        <ThemedText style={ styles.title }>{ title }</ThemedText>
        <ThemedText style={ styles.subtitle }>
          { t('Air Scan with your phone or open the address on a PC on the same network') }
        </ThemedText>

        { error ? (
          <ThemedText style={ styles.errorText }>{ error }</ThemedText>
        ) : null }

        { session ? (
          <View style={ styles.contentRow }>
            <View style={ styles.qrCol }>
              <AirQrCode value={ session.qrUrl } size={ scale(148) } />
              <ThemedText style={ styles.qrCaption }>{ t('Air Phone (one step)') }</ThemedText>
            </View>

            <View style={ styles.infoCol }>
              <ThemedText style={ styles.label }>{ t('Air PC / browser address') }</ThemedText>
              <ThemedText style={ styles.urlText }>{ session.shortUrl }</ThemedText>

              <ThemedText style={ styles.label }>{ t('Air One-time PIN') }</ThemedText>
              <ThemedText style={ styles.pinText }>{ formatPin(session.pin) }</ThemedText>

              <ThemedText style={ styles.hint }>
                { t('Air Session expires in five minutes Check Wi-Fi client isolation if the page fails to load') }
              </ThemedText>
            </View>
          </View>
        ) : null }

        <ThemedButton
          title={ t('Air Close') }
          autofocus
          style={ styles.closeBtn }
          onPress={ () => overlayRef.current?.close() }
        />
      </View>
    </ThemedOverlay>
  );
}
