export type Priority = 'foreground' | 'background';

export class ForbiddenError extends Error {}

type Task = { start: () => void; priority: Priority };

export class RequestGuard {
  private active = 0;
  private queue: Task[] = [];
  private pending = new Map<string, { task: Task; promise: Promise<string> }>();
  private blockedUntil = new Map<string, number>();
  private generation = 0;

  constructor(private limit = 4, private cooldown = 30000, private now = Date.now) {}

  reset() {
    this.generation++;
    this.pending.clear();
    this.blockedUntil.clear();
  }

  get(host: string, key: string, load: () => Promise<string>, priority: Priority = 'foreground') {
    const id = JSON.stringify([host, key]);
    const current = this.pending.get(id);
    if (current) {
      if (priority === 'foreground') {
        current.task.priority = priority;
      }

      return current.promise;
    }
    const generation = this.generation;
    let task!: Task;
    const promise = new Promise<string>((resolve, reject) => {
      task = {
        priority,
        start: async () => {
          try {
            if (generation !== this.generation) {
              throw new Error('Session changed');
            }
            if ((this.blockedUntil.get(host) ?? 0) > this.now()) {
              reject(new ForbiddenError('HTTP 403'));

              return;
            }
            const result = await load();
            if (generation !== this.generation) {
              throw new Error('Session changed');
            }
            resolve(result);
          } catch (error) {
            if (error instanceof ForbiddenError && generation === this.generation) {
              this.blockedUntil.set(host, this.now() + this.cooldown);
            }
            reject(error);
          } finally {
            if (generation === this.generation) {
              this.pending.delete(id);
            }
            this.active--;
            this.drain();
          }
        },
      };
    });
    this.pending.set(id, { task, promise });
    this.queue.push(task);
    this.drain();

    return promise;
  }

  private drain() {
    while (this.active < this.limit && this.queue.length) {
      const index = this.queue.findIndex((task) => task.priority === 'foreground');
      const [next] = this.queue.splice(Math.max(0, index), 1);
      this.active++;
      next.start();
    }
  }
}

export const requestGuard = new RequestGuard();
