import { resolveConfig } from '../core/config';
import { degToRad } from '../core/math';
import { Signal } from '../core/Signal';
import type { System } from '../core/System';
import type { ActionId, InputBindings } from './InputBindings';
import type { InputCode, InputSink, InputSource } from './InputSource';

export interface LookConfig {
  /** Degrees of rotation per pointer count. */
  sensitivity: number;
  invertY: boolean;
}

export const DEFAULT_LOOK: Readonly<LookConfig> = { sensitivity: 0.09, invertY: false };

export interface LookDelta {
  /** Radians, positive to the right. */
  readonly yaw: number;
  /** Radians, positive downward. */
  readonly pitch: number;
}

/**
 * Turns device events into actions.
 *
 * Simulation code polls `isDown` / `wasPressed`; interface code subscribes to
 * `onAction`. Presses are latched until the next simulation tick, so a tap is
 * neither lost on frames that run no tick nor repeated on frames that run several.
 */
export class InputSystem implements System {
  readonly id = 'input';
  /** Emitted immediately when a bound control is pressed while input is enabled. */
  readonly onAction = new Signal<ActionId>();

  private readonly held = new Set<InputCode>();
  private pendingPresses = new Set<ActionId>();
  private tickPresses = new Set<ActionId>();
  private lookX = 0;
  private lookY = 0;
  private lookConfig: LookConfig;
  private active = false;
  private nextCode: ((code: InputCode | null) => void) | null = null;

  constructor(
    readonly source: InputSource,
    readonly bindings: InputBindings,
    look: Partial<LookConfig> = {},
  ) {
    this.lookConfig = this.resolveLook(look);
  }

  initialize(): void {
    this.source.connect(this.createSink());
  }

  fixedUpdate(): void {
    this.tickPresses = this.pendingPresses;
    this.pendingPresses = new Set();
  }

  dispose(): void {
    this.cancelCapture();
    this.source.releaseCapture();
    this.source.disconnect();
    this.reset();
    this.onAction.clear();
  }

  get enabled(): boolean {
    return this.active;
  }

  /** Disabled input ignores actions and look, and forgets held controls. */
  setEnabled(enabled: boolean): void {
    this.active = enabled;
    this.reset();
  }

  get look(): Readonly<LookConfig> {
    return this.lookConfig;
  }

  configureLook(changes: Partial<LookConfig>): void {
    this.lookConfig = this.resolveLook({ ...this.lookConfig, ...changes });
  }

  isDown(action: ActionId): boolean {
    return this.bindings.codesFor(action).some((code) => this.held.has(code));
  }

  /** -1, 0 or 1 from a pair of opposing actions. */
  axis(negative: ActionId, positive: ActionId): number {
    return Number(this.isDown(positive)) - Number(this.isDown(negative));
  }

  /** True for exactly one simulation tick per press. Call from fixedUpdate. */
  wasPressed(action: ActionId): boolean {
    return this.tickPresses.has(action);
  }

  /** Returns and clears the look movement gathered since the last call. */
  consumeLook(): LookDelta {
    const perCount = degToRad(this.lookConfig.sensitivity);
    const delta = {
      yaw: this.lookX * perCount,
      pitch: this.lookY * perCount * (this.lookConfig.invertY ? -1 : 1),
    };
    this.lookX = 0;
    this.lookY = 0;
    return delta;
  }

  /**
   * Resolves with the next control pressed, for rebinding menus. That press
   * triggers no action. Escape, or a second call, resolves the wait with null.
   */
  captureNextCode(): Promise<InputCode | null> {
    this.cancelCapture();
    return new Promise((resolve) => {
      this.nextCode = resolve;
    });
  }

  cancelCapture(): void {
    this.nextCode?.(null);
    this.nextCode = null;
  }

  private createSink(): InputSink {
    return {
      codeDown: (code) => {
        if (this.nextCode) {
          this.nextCode(code === 'Escape' ? null : code);
          this.nextCode = null;
          return true;
        }
        if (!this.active) return false;
        const alreadyHeld = this.held.has(code);
        this.held.add(code);
        const actions = this.bindings.actionsFor(code);
        if (!alreadyHeld) {
          for (const action of actions) {
            this.pendingPresses.add(action);
            this.onAction.emit(action);
          }
        }
        return actions.length > 0;
      },
      codeUp: (code) => this.held.delete(code) && this.bindings.actionsFor(code).length > 0,
      look: (x, y) => {
        if (!this.active) return;
        this.lookX += x;
        this.lookY += y;
      },
      releaseAll: () => this.reset(),
    };
  }

  private reset(): void {
    this.held.clear();
    this.pendingPresses.clear();
    this.tickPresses.clear();
    this.lookX = 0;
    this.lookY = 0;
  }

  private resolveLook(look: Partial<LookConfig>): LookConfig {
    return resolveConfig('look', DEFAULT_LOOK, look, { sensitivity: [0.001, 2] });
  }
}
