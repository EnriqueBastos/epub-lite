import { reportAsync } from "./emitter";

export type HookTask = (...args: any[]) => unknown;

/** List of callbacks run together; `trigger` resolves when the ones that return a promise are done. */
export class Hook {
  private hooks: HookTask[] = [];

  constructor(private context?: unknown) {}

  register(...tasks: (HookTask | HookTask[])[]): void {
    this.hooks.push(...tasks.flat());
  }

  deregister(task: HookTask): void {
    this.hooks = this.hooks.filter((hook) => hook !== task);
  }

  /** One failing task neither rejects the trigger nor stops the others. */
  async trigger(...args: any[]): Promise<void> {
    // Started synchronously and all at once, as epub.js does: hooks that inject styles rely on it
    await Promise.all(this.hooks.map((task) => this.run(task, args)));
  }

  list(): HookTask[] {
    return this.hooks;
  }

  clear(): void {
    this.hooks = [];
  }

  private async run(task: HookTask, args: any[]): Promise<void> {
    try {
      await task.apply(this.context ?? this, args);
    } catch (error) {
      reportAsync(error);
    }
  }
}
