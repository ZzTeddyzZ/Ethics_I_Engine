import { EngineError, describeError } from './errors';
import { FixedStep, type FixedStepConfig } from './FixedStep';
import { AnimationFrameDriver, type FrameDriver } from './FrameDriver';
import { Logger } from './Logger';
import { Signal } from './Signal';
import type { FrameInfo, System } from './System';

export type RuntimeState =
  | 'created'
  | 'initializing'
  | 'ready'
  | 'running'
  | 'paused'
  | 'failed'
  | 'disposed';

export interface RuntimeOptions {
  systems: readonly System[];
  timing?: Partial<FixedStepConfig>;
  frameDriver?: FrameDriver;
  logger?: Logger;
}

/** CPU-side measurements of the most recent frame, in milliseconds. */
export interface FrameTiming {
  frameInterval: number;
  simulation: number;
  render: number;
  steps: number;
  /** Total real time discarded by the frame clamp since start. */
  droppedTotal: number;
}

/** Owns the system list, the lifecycle state machine and the main loop. */
export class EngineRuntime {
  readonly onStateChanged = new Signal<RuntimeState>();
  readonly onError = new Signal<EngineError>();
  readonly logger: Logger;
  readonly fixedStep: FixedStep;
  readonly timing: FrameTiming = {
    frameInterval: 0,
    simulation: 0,
    render: 0,
    steps: 0,
    droppedTotal: 0,
  };

  private readonly systems: readonly System[];
  private readonly driver: FrameDriver;
  private readonly initialized: System[] = [];
  private currentState: RuntimeState = 'created';
  private lastTimestamp: number | null = null;
  private simulationTime = 0;

  constructor(options: RuntimeOptions) {
    this.systems = [...options.systems];
    this.driver = options.frameDriver ?? new AnimationFrameDriver();
    this.logger = options.logger ?? new Logger();
    this.fixedStep = new FixedStep(options.timing);
    this.assertComposition();
  }

  get state(): RuntimeState {
    return this.currentState;
  }

  /** Initializes systems in order. On failure, those already started are disposed. */
  async initialize(): Promise<void> {
    this.expectState('initialize', 'created');
    this.setState('initializing');
    for (const system of this.systems) {
      try {
        // Recorded before awaiting so partially initialized systems are cleaned up too.
        this.initialized.push(system);
        await system.initialize?.({ logger: this.logger.child(system.id) });
      } catch (cause) {
        if (this.isDisposed()) throw this.disposedDuringStartup();
        const error =
          cause instanceof EngineError
            ? cause
            : new EngineError(
                'system-init-failed',
                `System "${system.id}" failed to initialize: ${describeError(cause)}`,
                { cause },
              );
        this.disposeSystems();
        this.setState('failed');
        this.onError.emit(error);
        throw error;
      }
      if (this.isDisposed()) throw this.disposedDuringStartup();
    }
    this.setState('ready');
  }

  /** Starts the loop. Pass `{ paused: true }` to render without simulating. */
  start(options: { paused?: boolean } = {}): void {
    this.expectState('start', 'ready');
    this.lastTimestamp = null;
    this.setState(options.paused ? 'paused' : 'running');
    this.driver.start((timestamp) => this.runFrame(timestamp));
  }

  /** Stops simulation ticks. Rendering and per-frame updates continue. */
  pause(): void {
    if (this.currentState === 'running') this.setState('paused');
  }

  resume(): void {
    if (this.currentState !== 'paused') return;
    this.fixedStep.reset();
    this.setState('running');
  }

  /** Safe to call at any time, including during initialization, and repeatedly. */
  dispose(): void {
    if (this.currentState === 'disposed') return;
    const initializing = this.currentState === 'initializing';
    this.driver.stop();
    this.setState('disposed');
    // A system may still be acquiring resources; initialize() cleans up once it settles.
    if (!initializing) this.disposeSystems();
    this.onStateChanged.clear();
    this.onError.clear();
  }

  private runFrame(timestamp: number): void {
    const elapsed = this.lastTimestamp === null ? 0 : (timestamp - this.lastTimestamp) / 1000;
    this.lastTimestamp = timestamp;
    const paused = this.currentState !== 'running';
    const delta = Math.min(Math.max(0, elapsed), this.fixedStep.config.maxFrameDelta);

    let active: System | null = null;
    try {
      for (active of this.systems) active.beginFrame?.({ delta, paused });

      const simulationStart = performance.now();
      const plan = paused ? null : this.fixedStep.advance(elapsed);
      for (let step = 0; step < (plan?.steps ?? 0); step++) {
        for (active of this.systems) active.fixedUpdate?.(this.fixedStep.tickDelta);
        this.simulationTime += this.fixedStep.tickDelta;
      }

      const renderStart = performance.now();
      // While paused the pose is held at the last completed tick.
      const frame: FrameInfo = {
        delta,
        alpha: plan?.alpha ?? 1,
        simulationTime: this.simulationTime,
        paused,
      };
      for (active of this.systems) active.update?.(frame);
      for (active of this.systems) active.render?.(frame);

      this.timing.frameInterval = elapsed * 1000;
      this.timing.simulation = renderStart - simulationStart;
      this.timing.render = performance.now() - renderStart;
      this.timing.steps = plan?.steps ?? 0;
      this.timing.droppedTotal += plan?.dropped ?? 0;
    } catch (cause) {
      this.failFrame(active, cause);
    }
  }

  private failFrame(system: System | null, cause: unknown): void {
    if (this.isDisposed()) return;
    this.driver.stop();
    const error = new EngineError(
      'system-frame-failed',
      `System "${system?.id ?? 'unknown'}" failed during a frame: ${describeError(cause)}`,
      { cause },
    );
    this.logger.error(error.message, cause);
    this.setState('failed');
    this.onError.emit(error);
  }

  private disposeSystems(): void {
    for (const system of this.initialized.splice(0).reverse()) {
      try {
        system.dispose?.();
      } catch (cause) {
        // One faulty system must not prevent the others from releasing resources.
        this.logger.error(`System "${system.id}" failed to dispose`, cause);
      }
    }
  }

  private assertComposition(): void {
    const seen = new Set<string>();
    for (const system of this.systems) {
      if (seen.has(system.id)) {
        throw new EngineError('missing-dependency', `Duplicate system id "${system.id}"`);
      }
      for (const dependency of system.requires ?? []) {
        if (!seen.has(dependency)) {
          throw new EngineError(
            'missing-dependency',
            `System "${system.id}" requires "${dependency}" to be registered before it`,
          );
        }
      }
      seen.add(system.id);
    }
  }

  private expectState(operation: string, expected: RuntimeState): void {
    if (this.currentState !== expected) {
      throw new EngineError(
        'invalid-lifecycle',
        `Cannot ${operation} while the runtime is ${this.currentState}`,
      );
    }
  }

  private isDisposed(): boolean {
    return this.currentState === 'disposed';
  }

  private disposedDuringStartup(): EngineError {
    this.disposeSystems();
    return new EngineError('disposed', 'The runtime was disposed during initialization');
  }

  private setState(state: RuntimeState): void {
    this.currentState = state;
    this.onStateChanged.emit(state);
  }
}
