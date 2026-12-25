export type Listener = (...args: any[]) => void;

/** Minimal event emitter. Listeners may add or remove listeners while an event is being emitted. */
export class Emitter {
  private listeners?: Map<string, Listener[]>;

  on(type: string, listener: Listener): this {
    this.listeners ??= new Map();
    this.listeners.set(type, [...this.listenersOf(type), listener]);
    return this;
  }

  once(type: string, listener: Listener): this {
    const wrapped = (...args: any[]) => {
      this.off(type, wrapped);
      listener.apply(this, args);
    };
    wrapped.original = listener;
    return this.on(type, wrapped);
  }

  off(type: string, listener: Listener): this {
    const isOther = (registered: Listener & { original?: Listener }) => registered !== listener && registered.original !== listener;
    this.listeners?.set(type, this.listenersOf(type).filter(isOther));
    return this;
  }

  /** A listener that throws does not stop the others: its error is reported asynchronously. */
  emit(type: string, ...args: any[]): void {
    for (const listener of this.listenersOf(type)) {
      try {
        listener.apply(this, args);
      } catch (error) {
        reportAsync(error);
      }
    }
  }

  private listenersOf(type: string): Listener[] {
    return this.listeners?.get(type) ?? [];
  }
}

export function reportAsync(error: unknown): void {
  setTimeout(() => {
    throw error;
  });
}
