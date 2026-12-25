/** Runs tasks one after another. Unlike epub.js it does not wait for a frame per task: page turns start at once. */
export class Queue {
  private tail: Promise<unknown> = Promise.resolve();
  private pending = 0;
  private generation = 0;

  constructor(private context?: unknown) {}

  /** Accepts a function or a promise to wait for. A task that fails rejects its own promise and the queue goes on. */
  enqueue<T>(task: ((...args: any[]) => T | PromiseLike<T>) | PromiseLike<T>, ...args: any[]): Promise<T> {
    const generation = this.generation;
    this.pending++;
    const run = this.tail.then(() => {
      if (generation !== this.generation) return undefined as T;
      return typeof task === "function" ? task.apply(this.context, args) : task;
    });
    this.tail = run.then(this.done, this.done);
    return run;
  }

  /** Drops what has not started yet; the promises of the dropped tasks resolve with undefined. */
  clear(): void {
    this.generation++;
  }

  length(): number {
    return this.pending;
  }

  stop(): void {
    this.clear();
  }

  private done = (): void => {
    this.pending--;
  };
}
