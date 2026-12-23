import { AirQrCode } from 'Air/components/AirQrCode';
import { ThemedButton } from 'Component/ThemedButton';
import { ThemedOverlay } from 'Component/ThemedOverlay';
import { ThemedOverlayRef } from 'Component/ThemedOverlay/ThemedOverlay.type';
import { ThemedText } from 'Component/ThemedText';
import {
  AirLanBridgeMode,
  AirLanBridgeSession,
  AirLanLoginPayload,
  AirLanSubtitlePayload,
  startAirLanBridge,
  stopAirLanBridge,
  subscribeAirLanBridge,
} from 'Modules/air-lan-bridge';
import { RefObject, useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

export interface AirLanBridgeOverlayProps {
  overlayRef: RefObject<ThemedOverlayRef | null>;
  mode: AirLanBridgeMode;
  onLoginReceived?: (payload: AirLanLoginPayload) => void;
  onSubtitleReceived?: (payload: AirLanSubtitlePayload) => void;
}

function formatPin(pin: string): string {
  if (pin.length === 6) {
    return `${pin.slice(0, 3)} ${pin.slice(3)}`;
  }

  return pin;
}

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
}: AirLanBridgeOverlayProps) {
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

    return () => {
      loginSub?.remove();
      subSub?.remove();
    };
  }, [session, onLoginReceived, onSubtitleReceived, overlayRef]);

  useEffect(() => () => stopAirLanBridge(), []);

  const title = mode === 'subtitles'
    ? 'Субтитры с телефона или ПК (QR / LAN)'
    : 'Вход по QR-коду или с ПК (LAN)';

  return (
    <ThemedOverlay
      ref={ overlayRef }
      onOpen={ handleOpen }
      onClose={ handleClose }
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
              <AirQrCode value={ session.qrUrl } size={ 192 } />
              <ThemedText style={ styles.qrCaption }>Телефон (1 шаг)</ThemedText>
            </View>

            <View style={ styles.infoCol }>
              <ThemedText style={ styles.label }>Адрес для ПК / браузера:</ThemedText>
              <ThemedText style={ styles.urlText }>{ session.shortUrl }</ThemedText>

              <ThemedText style={ styles.label }>Одноразовый PIN-код:</ThemedText>
              <ThemedText style={ styles.pinText }>{ formatPin(session.pin) }</ThemedText>

              <ThemedText style={ styles.hint }>
                Локальное подключение без внешних серверов. Сессия закроется автоматически через 5 минут.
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

const styles = StyleSheet.create({
  overlay: {
    maxWidth: 640,
    padding: 24,
  },
  container: {
    gap: 14,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 14,
    opacity: 0.8,
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 20,
    padding: 16,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  qrCol: {
    alignItems: 'center',
    gap: 8,
  },
  qrCaption: {
    fontSize: 12,
    opacity: 0.75,
  },
  infoCol: {
    flex: 1,
    gap: 6,
  },
  label: {
    fontSize: 12,
    opacity: 0.7,
    marginTop: 4,
  },
  urlText: {
    fontSize: 18,
    fontWeight: '700',
  },
  pinText: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: 4,
  },
  hint: {
    fontSize: 12,
    opacity: 0.65,
    marginTop: 8,
  },
  errorText: {
    fontSize: 14,
    color: '#f87171',
  },
  closeBtn: {
    marginTop: 4,
  },
});
