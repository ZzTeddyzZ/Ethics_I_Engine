import { resolveConfig } from './config';

export interface FixedStepConfig {
  /** Simulation ticks per second. */
  tickRate: number;
  /** Longest frame, in seconds, the simulation will try to catch up on. */
  maxFrameDelta: number;
}

export const DEFAULT_FIXED_STEP: Readonly<FixedStepConfig> = {
  tickRate: 120,
  maxFrameDelta: 0.1,
};

export interface StepPlan {
  /** Whole simulation ticks to run this frame. */
  readonly steps: number;
  /** Fraction of a tick left over, for render interpolation. Always in [0, 1). */
  readonly alpha: number;
  /** Real time discarded because the frame exceeded maxFrameDelta. */
  readonly dropped: number;
}

/**
 * Converts variable frame times into a whole number of fixed ticks.
 *
 * Long frames are clamped: after a stall the game slows down briefly instead of
 * spending ever-longer frames catching up (the "spiral of death").
 */
export class FixedStep {
  readonly config: Readonly<FixedStepConfig>;
  readonly tickDelta: number;
  private accumulator = 0;

  constructor(config: Partial<FixedStepConfig> = {}) {
    this.config = resolveConfig('fixedStep', DEFAULT_FIXED_STEP, config, {
      tickRate: [10, 1000],
      maxFrameDelta: [0.001, 1],
    });
    this.tickDelta = 1 / this.config.tickRate;
  }

  advance(frameDelta: number): StepPlan {
    const safeDelta = Math.max(0, frameDelta);
    const used = Math.min(safeDelta, this.config.maxFrameDelta);
    this.accumulator += used;

    // The small bias stops rounding error from postponing a tick that is due.
    const steps = Math.floor(this.accumulator / this.tickDelta + 1e-9);
    this.accumulator = Math.max(0, this.accumulator - steps * this.tickDelta);
    return {
      steps,
      alpha: Math.min(this.accumulator / this.tickDelta, 1 - 1e-9),
      dropped: safeDelta - used,
    };
  }

  reset(): void {
    this.accumulator = 0;
  }
}
