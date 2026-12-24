import { EngineError } from '../core/errors';

export interface State<C> {
  readonly id: string;
  enter?(context: C): void;
  /** Return another state's id to change to it. */
  tick(context: C, dt: number): string | void;
  exit?(context: C): void;
}

/** Runs one state at a time. States are plain objects, so games can add their own. */
export class StateMachine<C> {
  private readonly states = new Map<string, State<C>>();
  private active: State<C>;
  private elapsed = 0;

  constructor(
    states: readonly State<C>[],
    initial: string,
    private readonly context: C,
    private readonly onChange?: (from: string, to: string) => void,
  ) {
    for (const state of states) this.states.set(state.id, state);
    this.active = this.require(initial);
  }

  get current(): string {
    return this.active.id;
  }

  /** Seconds spent in the current state. */
  get time(): number {
    return this.elapsed;
  }

  tick(dt: number): void {
    this.elapsed += dt;
    const next = this.active.tick(this.context, dt);
    if (next && next !== this.active.id) this.change(next);
  }

  change(id: string): void {
    const next = this.require(id);
    if (next === this.active) return;
    const from = this.active.id;
    this.active.exit?.(this.context);
    this.active = next;
    this.elapsed = 0;
    next.enter?.(this.context);
    this.onChange?.(from, next.id);
  }

  private require(id: string): State<C> {
    const state = this.states.get(id);
    if (!state) throw new EngineError('invalid-config', `Unknown state "${id}"`);
    return state;
  }
}
