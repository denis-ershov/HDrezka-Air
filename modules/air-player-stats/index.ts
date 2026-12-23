import { requireOptionalNativeModule } from 'expo-modules-core';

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

interface AirPlayerStatsNative {
  getStats(): AirPlayerStatsSnapshot;
}

const nativeModule = requireOptionalNativeModule<AirPlayerStatsNative>('AirPlayerStats');

export function getAirPlayerStats(): AirPlayerStatsSnapshot | null {
  if (!nativeModule) {
    return null;
  }

  return nativeModule.getStats();
}
