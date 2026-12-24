/**
 * Лёгкий ограничитель параллельных загрузок постеров HDrezka Air (Этап B).
 * Предотвращает HTTP-шторм и пики GC при быстрой прокрутке каталога на слабых ТВ.
 */

export interface PosterQueueStats {
  readonly active: number;
  readonly queued: number;
  readonly totalAcquired: number;
  readonly totalCancelled: number;
  readonly peakActive: number;
}

export interface PosterLoadLease {
  readonly promise: Promise<void>;
  readonly cancel: () => void;
  readonly release: () => void;
}

export class PosterLoadQueue {
  private active = 0;
  private totalAcquired = 0;
  private totalCancelled = 0;
  private peakActive = 0;
  private readonly waiters: { resolve: () => void; cancelled: boolean }[] = [];

  acquire(maxConcurrent: number): PosterLoadLease {
    const limit = Math.max(1, maxConcurrent);
    this.totalAcquired += 1;

    if (this.active < limit) {
      this.active += 1;
      if (this.active > this.peakActive) {
        this.peakActive = this.active;
      }

      let released = false;
      const releaseOnce = () => {
        if (released) {
          return;
        }
        released = true;
        this.release(limit);
      };

      return {
        promise: Promise.resolve(),
        cancel: releaseOnce,
        release: releaseOnce,
      };
    }

    let acquired = false;
    let released = false;
    let entry: { resolve: () => void; cancelled: boolean } = {
      resolve: () => {},
      cancelled: false,
    };

    const promise = new Promise<void>((resolve) => {
      entry = {
        resolve: () => {
          acquired = true;
          resolve();
        },
        cancelled: false,
      };
      this.waiters.push(entry);
    });

    const cancel = () => {
      if (acquired) {
        if (!released) {
          released = true;
          this.release(limit);
        }

        return;
      }
      if (entry.cancelled) {
        return;
      }
      entry.cancelled = true;
      this.totalCancelled += 1;
      const idx = this.waiters.indexOf(entry);
      if (idx !== -1) {
        this.waiters.splice(idx, 1);
      }
    };

    const release = () => {
      if (!acquired) {
        cancel();

        return;
      }
      if (released) {
        return;
      }
      released = true;
      this.release(limit);
    };

    return { promise, cancel, release };
  }

  release(maxConcurrent: number): void {
    this.active = Math.max(0, this.active - 1);
    const limit = Math.max(1, maxConcurrent);

    while (this.active < limit && this.waiters.length > 0) {
      const next = this.waiters.shift();
      if (next && !next.cancelled) {
        this.active += 1;
        if (this.active > this.peakActive) {
          this.peakActive = this.active;
        }
        next.resolve();
      }
    }
  }

  getStats(): PosterQueueStats {
    return {
      active: this.active,
      queued: this.waiters.length,
      totalAcquired: this.totalAcquired,
      totalCancelled: this.totalCancelled,
      peakActive: this.peakActive,
    };
  }

  get activeCount(): number {
    return this.active;
  }

  get queuedCount(): number {
    return this.waiters.length;
  }
}

export const airPosterQueue = new PosterLoadQueue();
