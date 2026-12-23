import { requireOptionalNativeModule } from 'expo-modules-core';

export type AirLanBridgeMode = 'login' | 'subtitles' | 'handoff';

export interface AirLanBridgeSession {
  host: string;
  port: number;
  /** Одноразовый 6-значный PIN-код для удобного входа с ПК по `shortUrl`. */
  pin: string;
  /** Полный URL со встроенным токеном для QR-кода (вход с телефона в 1 шаг). */
  qrUrl: string;
  /** Короткий читаемый адрес (`http://192.168.x.x:port`) для ручного ввода на ПК. */
  shortUrl: string;
}

export interface AirLanLoginPayload {
  username: string;
  password: string;
  mirror: string;
}

export interface AirLanSubtitlePayload {
  filePath: string;
  filename: string;
}

export interface AirLanHandoffPayload {
  url: string;
  positionSec: number;
}

interface AirLanSubscription {
  remove: () => void;
}

interface AirLanBridgeNative {
  start(mode: AirLanBridgeMode): AirLanBridgeSession;
  stop(): void;
  addListener?: (eventName: string, listener: (payload: unknown) => void) => AirLanSubscription;
}

const nativeModule = requireOptionalNativeModule<AirLanBridgeNative>('AirLanBridge');

export function startAirLanBridge(mode: AirLanBridgeMode = 'login'): AirLanBridgeSession | null {
  if (!nativeModule) {
    return null;
  }

  return nativeModule.start(mode);
}

export function stopAirLanBridge(): void {
  nativeModule?.stop();
}

export function subscribeAirLanBridge<T>(
  eventName: 'onLoginReceived' | 'onSubtitleReceived' | 'onHandoffReceived',
  listener: (payload: T) => void
): AirLanSubscription | null {
  if (!nativeModule?.addListener) {
    return null;
  }

  return nativeModule.addListener(eventName, (payload) => {
    listener(payload as T);
  });
}
