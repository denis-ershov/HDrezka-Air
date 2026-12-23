import { AirQrCode } from 'Air/components/AirQrCode';
import { ThemedButton } from 'Component/ThemedButton';
import { ThemedOverlay } from 'Component/ThemedOverlay';
import { ThemedOverlayRef } from 'Component/ThemedOverlay/ThemedOverlay.type';
import { ThemedText } from 'Component/ThemedText';
import { useThemedStyles } from 'Hooks/useThemedStyles';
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
      const started = startAirLanBridge(mode);
      if (!started) {
        setError('Модуль LAN-моста доступен только на Android-устройстве.');
      }
      setSession(started);
    } catch (err) {
      setError((err as Error).message || 'Не удалось запустить локальный сервер.');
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
    ? 'Субтитры с телефона или ПК (QR / LAN)'
    : mode === 'handoff'
      ? 'Продолжить на ТВ с браузера (QR / LAN)'
      : 'Вход по QR-коду или с ПК (LAN)';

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
          Отсканируйте QR-код телефоном или откройте адрес на ПК в той же Wi-Fi сети.
        </ThemedText>

        { error ? (
          <ThemedText style={ styles.errorText }>{ error }</ThemedText>
        ) : null }

        { session ? (
          <View style={ styles.contentRow }>
            <View style={ styles.qrCol }>
              <AirQrCode value={ session.qrUrl } size={ scale(148) } />
              <ThemedText style={ styles.qrCaption }>Телефон (1 шаг)</ThemedText>
            </View>

            <View style={ styles.infoCol }>
              <ThemedText style={ styles.label }>Адрес для ПК / браузера:</ThemedText>
              <ThemedText style={ styles.urlText }>{ session.shortUrl }</ThemedText>

              <ThemedText style={ styles.label }>Одноразовый PIN-код:</ThemedText>
              <ThemedText style={ styles.pinText }>{ formatPin(session.pin) }</ThemedText>

              <ThemedText style={ styles.hint }>
                Локальное подключение без внешних серверов. Сессия закроется через 5 минут.
              </ThemedText>
            </View>
          </View>
        ) : null }

        <ThemedButton
          title="Закрыть"
          autofocus
          style={ styles.closeBtn }
          onPress={ () => overlayRef.current?.close() }
        />
      </View>
    </ThemedOverlay>
  );
}
