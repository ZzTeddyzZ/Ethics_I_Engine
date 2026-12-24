import { Signal } from '../core/Signal';
import type { InputCode } from './InputSource';

export type ActionId = string;
export type BindingMap = Readonly<Record<ActionId, readonly InputCode[]>>;

/** Maps abstract actions to physical controls. */
export class InputBindings {
  readonly onChanged = new Signal();
  private bindings = new Map<ActionId, InputCode[]>();

  constructor(private readonly defaults: BindingMap) {
    this.reset();
  }

  get actions(): ActionId[] {
    return [...this.bindings.keys()];
  }

  codesFor(action: ActionId): readonly InputCode[] {
    return this.bindings.get(action) ?? [];
  }

  actionsFor(code: InputCode): ActionId[] {
    return this.actions.filter((action) => this.codesFor(action).includes(code));
  }

  /** Replaces every control bound to an action. */
  bind(action: ActionId, codes: readonly InputCode[]): void {
    this.bindings.set(action, [...new Set(codes)]);
    this.onChanged.emit();
  }

  /**
   * Sets an action's primary control, removing that control from other actions
   * so one key never does two things by accident. Returns the actions it was
   * taken from.
   */
  rebind(action: ActionId, code: InputCode): ActionId[] {
    const displaced = this.actionsFor(code).filter((other) => other !== action);
    for (const other of displaced) {
      this.bindings.set(other, this.codesFor(other).filter((existing) => existing !== code));
    }
    const secondary = this.codesFor(action).slice(1).filter((existing) => existing !== code);
    this.bindings.set(action, [code, ...secondary]);
    this.onChanged.emit();
    return displaced;
  }

  reset(): void {
    this.bindings = new Map(Object.entries(this.defaults).map(([id, codes]) => [id, [...codes]]));
    this.onChanged.emit();
  }

  toJSON(): Record<ActionId, InputCode[]> {
    return Object.fromEntries([...this.bindings].map(([id, codes]) => [id, [...codes]]));
  }

  /**
   * Applies saved bindings. Unknown actions and malformed values are ignored.
   * Saved choices win: a key they use is removed from actions not in the save,
   * so that actions added by an update do not collide with them.
   */
  load(saved: unknown): void {
    if (typeof saved !== 'object' || saved === null) return;
    const applied = new Set<ActionId>();
    for (const [action, codes] of Object.entries(saved)) {
      if (!this.bindings.has(action) || !Array.isArray(codes)) continue;
      this.bindings.set(action, codes.filter((code): code is string => typeof code === 'string'));
      applied.add(action);
    }
    const claimed = new Set([...applied].flatMap((action) => this.codesFor(action)));
    for (const [action, codes] of this.bindings) {
      if (!applied.has(action)) this.bindings.set(action, codes.filter((code) => !claimed.has(code)));
    }
    this.onChanged.emit();
  }
}

const NAMED_CODES: Record<InputCode, string> = {
  Space: 'Space',
  Backquote: '`',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  ShiftLeft: 'Left Shift',
  ShiftRight: 'Right Shift',
  ControlLeft: 'Left Ctrl',
  ControlRight: 'Right Ctrl',
  AltLeft: 'Left Alt',
  AltRight: 'Right Alt',
  Mouse0: 'Left mouse',
  Mouse1: 'Middle mouse',
  Mouse2: 'Right mouse',
  WheelUp: 'Wheel up',
  WheelDown: 'Wheel down',
};

/** Short label for a control, based on a US layout. */
export function labelForCode(code: InputCode): string {
  return NAMED_CODES[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');
}
