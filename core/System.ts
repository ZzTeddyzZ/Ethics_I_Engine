import type { Logger } from './Logger';

export interface FrameInfo {
  /** Real seconds since the previous frame, clamped to maxFrameDelta. */
  readonly delta: number;
  /** Interpolation factor between the previous and current simulation tick. */
  readonly alpha: number;
  /** Seconds of unpaused simulation time. */
  readonly simulationTime: number;
  readonly paused: boolean;
}

export interface SystemContext {
  readonly logger: Logger;
}

/**
 * A unit of engine or game functionality managed by the runtime.
 *
 * Each frame the runtime calls, for all systems in registration order:
 *   beginFrame -> fixedUpdate (0..n times) -> update -> render
 *
 * Systems receive collaborators through their constructors. `requires` only
 * declares ordering, letting the runtime reject an invalid composition early.
 */
export interface System {
  readonly id: string;
  readonly requires?: readonly string[];

  initialize?(context: SystemContext): void | Promise<void>;
  /** Consume per-frame input before simulation runs. Called while paused too. */
  beginFrame?(frame: Pick<FrameInfo, 'delta' | 'paused'>): void;
  /** Advance the simulation by exactly `tickDelta` seconds. Skipped while paused. */
  fixedUpdate?(tickDelta: number): void;
  /** Per-frame presentation work such as interpolation. Must not change simulation state. */
  update?(frame: FrameInfo): void;
  /** Submit the frame to the display. */
  render?(frame: FrameInfo): void;
  /** Release everything acquired since construction. Called at most once. */
  dispose?(): void;
}
