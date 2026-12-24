import { PerformanceProfile } from 'Air/config/airConfig';

export type ResolvedTier = Exclude<PerformanceProfile, 'auto'>;

const TIER_ORDER: readonly ResolvedTier[] = ['lite', 'balanced', 'quality'];

/** Минимальный стабильный интервал перед шагом восстановления уровня (60 сек). */
export const ADAPTIVE_RECOVERY_COOLDOWN_MS = 60_000;

type Listener = () => void;

/**
 * Контроллер динамического профиля `Auto` (Air Engine B2):
 * - при сигнале нехватки памяти снижает профиль на одну ступень (`quality -> balanced -> lite`);
 * - восстанавливает уровень по одной ступени вверх только после 60 секунд без новых сигналов;
 * - при ручном профиле (`lite` / `balanced` / `quality`) не вмешивается.
 */
export class AdaptiveAutoController {
  private downgradeSteps = 0;
  private lastPressureAt = 0;
  private readonly listeners = new Set<Listener>();

  getDowngradeSteps(): number {
    return this.downgradeSteps;
  }

  reportMemoryPressure(now = Date.now()): void {
    this.lastPressureAt = now;
    if (this.downgradeSteps < TIER_ORDER.length - 1) {
      this.downgradeSteps += 1;
      this.emit();
    }
  }

  /**
   * Пытается восстановить один уровень, если прошло >= `ADAPTIVE_RECOVERY_COOLDOWN_MS`
   * без новых сигналов нехватки памяти. Возвращает `true`, если уровень изменился.
   */
  tryRecover(now = Date.now()): boolean {
    if (this.downgradeSteps <= 0) {
      return false;
    }

    if (now - this.lastPressureAt < ADAPTIVE_RECOVERY_COOLDOWN_MS) {
      return false;
    }

    this.downgradeSteps -= 1;
    this.lastPressureAt = now;
    this.emit();

    return true;
  }

  applyToTier(requestedProfile: PerformanceProfile, baseTier: ResolvedTier): ResolvedTier {
    if (requestedProfile !== 'auto' || this.downgradeSteps <= 0 || baseTier === 'ultra_lite') {
      return baseTier;
    }

    const baseIndex = TIER_ORDER.indexOf(baseTier);
    if (baseIndex === -1) {
      return baseTier;
    }
    const nextIndex = Math.max(0, baseIndex - this.downgradeSteps);

    return TIER_ORDER[nextIndex];
  }

  reset(): void {
    if (this.downgradeSteps !== 0 || this.lastPressureAt !== 0) {
      this.downgradeSteps = 0;
      this.lastPressureAt = 0;
      this.emit();
    }
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);

    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    this.listeners.forEach((fn) => fn());
  }
}

export type MemoryPressureSeverity = 'none' | 'moderate' | 'severe';

export interface MemoryStateSample {
  readonly lowMemory: boolean;
  readonly availMemMb: number;
  readonly thresholdMb: number;
  readonly totalMemMb: number;
  readonly heapUsedRatio: number;
}

/**
 * Оценивает дефицит памяти по данным `ActivityManager.MemoryInfo` и JVM heap.
 * Работает на всех версиях Android, включая API 34–37+, где `onTrimMemory` ограничен.
 */
export function evaluateMemoryPressure(sample: MemoryStateSample): MemoryPressureSeverity {
  if (
    sample.lowMemory
    || sample.heapUsedRatio >= 0.88
    || (sample.thresholdMb > 0 && sample.availMemMb <= sample.thresholdMb)
  ) {
    return 'severe';
  }

  if (
    sample.heapUsedRatio >= 0.78
    || (sample.thresholdMb > 0 && sample.availMemMb <= sample.thresholdMb * 1.35)
  ) {
    return 'moderate';
  }

  return 'none';
}

export const airAdaptiveAuto = new AdaptiveAutoController();
