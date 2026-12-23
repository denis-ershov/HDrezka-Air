/**
 * Лёгкий ограничитель параллельных загрузок постеров HDrezka Air (Этап B).
 * Предотвращает HTTP-шторм и пики GC при быстрой прокрутке каталога на слабых ТВ.
 */

export class PosterLoadQueue {
  private active = 0;
  private readonly waiters: { resolve: () => void; cancelled: boolean }[] = [];

  acquire(maxConcurrent: number): { promise: Promise<void>; cancel: () => void } {
    const limit = Math.max(1, maxConcurrent);

    if (this.active < limit) {
      this.active += 1;

      return {
        promise: Promise.resolve(),
        cancel: () => {},
      };
    }

    let entry: { resolve: () => void; cancelled: boolean } = {
      resolve: () => {},
      cancelled: false,
    };

    const promise = new Promise<void>((resolve) => {
      entry = { resolve, cancelled: false };
      this.waiters.push(entry);
    });

    const cancel = () => {
      if (entry.cancelled) {
        return;
      }
      entry.cancelled = true;
      const idx = this.waiters.indexOf(entry);
      if (idx !== -1) {
        this.waiters.splice(idx, 1);
      }
    };

    return { promise, cancel };
  }

  release(maxConcurrent: number): void {
    this.active = Math.max(0, this.active - 1);
    const limit = Math.max(1, maxConcurrent);

    while (this.active < limit && this.waiters.length > 0) {
      const next = this.waiters.shift();
      if (next && !next.cancelled) {
        this.active += 1;
        next.resolve();
      }
    }
  }

  get activeCount(): number {
    return this.active;
  }

  get queuedCount(): number {
    return this.waiters.length;
  }
}

export const airPosterQueue = new PosterLoadQueue();
