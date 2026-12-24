import { EventSubscription, requireOptionalNativeModule } from 'expo-modules-core';

export interface AirPlayerStatsSnapshot {
  videoCodec: string;
  audioCodec: string;
  width: number;
  height: number;
  frameRate: number;
  videoBitrateBps: number;
  droppedFrames: number;
  bufferedAheadMs: number;
  usedMemoryMb: number;
  maxMemoryMb: number;
}

export interface AirMemoryState {
  lowMemory: boolean;
  availMemMb: number;
  thresholdMb: number;
  totalMemMb: number;
  heapUsedRatio: number;
}

export interface AirApkVerifyResult {
  packageName: string;
  versionCode: number;
  verified: boolean;
}

interface AirPlayerStatsNative {
  getStats(): AirPlayerStatsSnapshot;
  getMemoryState?(): AirMemoryState;
  computeFileSha256?(filePath: string): Promise<string>;
  verifyUpdateApk?(
    filePath: string,
    expectedPackage: string,
    currentVersionCode: number,
    expectedCertSha256: string
  ): Promise<AirApkVerifyResult>;
  addListener?(
    eventName: 'onMemoryPressure',
    listener: (event: { level: number; severe?: boolean }) => void
  ): EventSubscription;
}

const nativeModule = requireOptionalNativeModule<AirPlayerStatsNative>('AirPlayerStats');

export function getAirPlayerStats(): AirPlayerStatsSnapshot | null {
  if (!nativeModule) {
    return null;
  }

  return nativeModule.getStats();
}

export function getAirMemoryState(): AirMemoryState | null {
  if (!nativeModule?.getMemoryState) {
    return null;
  }

  return nativeModule.getMemoryState();
}

export async function computeAirFileSha256(filePath: string): Promise<string | null> {
  if (!nativeModule?.computeFileSha256) {
    return null;
  }

  return nativeModule.computeFileSha256(filePath);
}

export async function verifyAirUpdateApk(
  filePath: string,
  expectedPackage: string,
  currentVersionCode: number,
  expectedCertSha256: string
): Promise<AirApkVerifyResult | null> {
  if (!nativeModule?.verifyUpdateApk) {
    return null;
  }

  return nativeModule.verifyUpdateApk(
    filePath,
    expectedPackage,
    currentVersionCode,
    expectedCertSha256
  );
}

export function subscribeMemoryPressure(
  listener: (level: number, severe: boolean) => void
): () => void {
  if (!nativeModule?.addListener) {
    return () => {};
  }

  const sub = nativeModule.addListener('onMemoryPressure', ({ level, severe }) => {
    listener(level, Boolean(severe));
  });

  return () => {
    sub.remove();
  };
}
