export type Unsubscribe = () => void;

/**
 * A single typed event stream owned by the object that emits it.
 *
 * Signals are used instead of a global event bus so that a system's events are
 * part of its public interface and games can add their own without editing a
 * central engine-side event map (see ADR-002).
 */
export class Signal<T = void> {
  private readonly handlers = new Set<(payload: T) => void>();

  subscribe(handler: (payload: T) => void): Unsubscribe {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  /** Handlers run synchronously, in subscription order. Exceptions propagate. */
  emit(payload: T): void {
    for (const handler of [...this.handlers]) handler(payload);
  }

  clear(): void {
    this.handlers.clear();
  }

  get subscriberCount(): number {
    return this.handlers.size;
  }
}
