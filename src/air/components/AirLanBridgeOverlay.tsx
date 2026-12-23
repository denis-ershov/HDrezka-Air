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
 * показывает короткий адрес и 6-значный PIN-код для ПК, а также ссылку для телефона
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
    ? 'Загрузка субтитров с телефона или ПК (LAN)'
    : 'Вход и зеркало с телефона или ПК (LAN)';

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
          Откройте адрес ниже в браузере на ПК или телефоне в той же Wi-Fi сети и введите PIN-код.
        </ThemedText>

        { error ? (
          <ThemedText style={ styles.errorText }>{ error }</ThemedText>
        ) : null }

        { session ? (
          <View style={ styles.box }>
            <ThemedText style={ styles.label }>Адрес в локальной сети (для ПК и телефона):</ThemedText>
            <ThemedText style={ styles.urlText }>{ session.shortUrl }</ThemedText>

            <ThemedText style={ styles.label }>Одноразовый PIN-код:</ThemedText>
            <ThemedText style={ styles.pinText }>{ formatPin(session.pin) }</ThemedText>

            <ThemedText style={ styles.hint }>
              Сервер работает локально без внешнего бэкенда и автоматически остановится через 5 минут.
            </ThemedText>
          </View>
        ) : null }

        <ThemedButton
          title="Закрыть"
          style={ styles.closeBtn }
          onPress={ () => overlayRef.current?.close() }
        />
      </View>
    </ThemedOverlay>
  );
}

const styles = StyleSheet.create({
  overlay: {
    maxWidth: 520,
    padding: 24,
  },
  container: {
    gap: 12,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 14,
    opacity: 0.8,
  },
  box: {
    padding: 16,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    gap: 6,
  },
  label: {
    fontSize: 12,
    opacity: 0.7,
    marginTop: 6,
  },
  urlText: {
    fontSize: 20,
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
    marginTop: 8,
  },
});
