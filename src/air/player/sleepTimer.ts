/**
 * Таймер сна плеера HDrezka Air (v0.5.0 P2):
 * позволяет задать отложенную паузу (15 / 30 / 45 / 60 / 90 мин) с автоматическим
 * сохранением позиции и отменой в любой момент.
 */

export const SLEEP_TIMER_PRESETS_MIN = [0, 15, 30, 45, 60, 90] as const;

export type SleepTimerMinutes = (typeof SLEEP_TIMER_PRESETS_MIN)[number];

export interface SleepTimerState {
  readonly expiresAtMs: number | null;
  readonly durationMin: SleepTimerMinutes;
}

type Listener = (state: SleepTimerState) => void;

export class AirSleepTimer {
  private expiresAtMs: number | null = null;
  private durationMin: SleepTimerMinutes = 0;
  private handle: ReturnType<typeof setTimeout> | null = null;
  private onExpireCallback: (() => void) | null = null;
  private readonly listeners = new Set<Listener>();

  getState(): SleepTimerState {
    return {
      expiresAtMs: this.expiresAtMs,
      durationMin: this.durationMin,
    };
  }

  getRemainingMs(now = Date.now()): number {
    if (this.expiresAtMs === null) {
      return 0;
    }

    return Math.max(0, this.expiresAtMs - now);
  }

  setOnExpire(cb: (() => void) | null): void {
    this.onExpireCallback = cb;
  }

  start(minutes: SleepTimerMinutes, now = Date.now()): void {
    this.clearTimerHandle();

    if (minutes <= 0) {
      this.expiresAtMs = null;
      this.durationMin = 0;
      this.emit();

      return;
    }

    const delayMs = minutes * 60 * 1000;
    this.durationMin = minutes;
    this.expiresAtMs = now + delayMs;
    this.handle = setTimeout(() => {
      this.handle = null;
      this.expiresAtMs = null;
      this.durationMin = 0;
      this.emit();
      this.onExpireCallback?.();
    }, delayMs);
    this.emit();
  }

  cancel(): void {
    this.start(0);
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);

    return () => {
      this.listeners.delete(listener);
    };
  }

  private clearTimerHandle(): void {
    if (this.handle !== null) {
      clearTimeout(this.handle);
      this.handle = null;
    }
  }

  private emit(): void {
    const snapshot = this.getState();
    this.listeners.forEach((fn) => fn(snapshot));
  }
}

export const airSleepTimer = new AirSleepTimer();
