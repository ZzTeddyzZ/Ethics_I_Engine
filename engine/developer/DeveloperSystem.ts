import { edgesOf } from '../core/ConvexShape';
import type { FrameTiming } from '../core/EngineRuntime';
import type { System } from '../core/System';
import type { ActionId, InputSystem } from '../input';
import type { HudSystem } from '../interface';
import { CollisionLayer, type CollisionWorld } from '../physics';
import type { DebugDraw } from '../rendering';
import { CommandRegistry } from './CommandRegistry';
import { DeveloperOverlay, type DeveloperProbe } from './DeveloperOverlay';
import { FrameStats } from './FrameStats';

export interface DeveloperDependencies {
  hud: HudSystem;
  input: InputSystem;
  collision: CollisionWorld;
  debugDraw: DebugDraw;
  /** Deferred because the runtime is created after its systems. */
  timing: () => Readonly<FrameTiming>;
}

export interface DeveloperOptions {
  overlayVisible?: boolean;
  /** Maps an input action to the command line it runs. */
  shortcuts?: Readonly<Record<ActionId, string>>;
}

/** Diagnostics: overlay, probes, commands and collision wireframes. */
export class DeveloperSystem implements System {
  readonly id = 'developer';
  readonly requires = ['input', 'hud', 'render'];
  readonly commands = new CommandRegistry();
  readonly stats = new FrameStats();
  private readonly probes = new Map<string, DeveloperProbe>();
  private readonly overlay: DeveloperOverlay;
  private unsubscribe: (() => void) | null = null;

  constructor(
    private readonly dependencies: DeveloperDependencies,
    private readonly options: DeveloperOptions = {},
  ) {
    this.overlay = new DeveloperOverlay(this.probes, this.stats);
    this.overlay.element.hidden = !(options.overlayVisible ?? false);
    this.addProbe('timing', { read: () => this.readTiming() });
    this.registerCommands();
  }

  initialize(): void {
    const { hud, input } = this.dependencies;
    hud.add('developer-overlay', this.overlay);
    this.unsubscribe = input.onAction.subscribe((action) => {
      const command = this.options.shortcuts?.[action];
      if (command) this.commands.execute(command);
    });
  }

  /** Adds a group of values to the overlay. Returns a function that removes it. */
  addProbe(id: string, probe: DeveloperProbe): () => void {
    this.probes.set(id, probe);
    return () => this.probes.delete(id);
  }

  get overlayVisible(): boolean {
    return !this.overlay.element.hidden;
  }

  update(): void {
    this.stats.record(this.dependencies.timing().frameInterval);
  }

  dispose(): void {
    this.unsubscribe?.();
    this.dependencies.debugDraw.dispose();
    this.dependencies.hud.remove('developer-overlay');
  }

  private readTiming(): [string, string][] {
    const { simulation, render, steps, droppedTotal } = this.dependencies.timing();
    const { fps, meanMs, p99Ms } = this.stats.summary();
    return [
      ['fps', fps.toFixed(0)],
      ['frame mean', `${meanMs.toFixed(1)} ms`],
      ['frame p99', `${p99Ms.toFixed(1)} ms`],
      ['simulation', `${simulation.toFixed(2)} ms, ${steps} ticks`],
      ['render (cpu)', `${render.toFixed(2)} ms`],
      ['time dropped', `${droppedTotal.toFixed(2)} s`],
    ];
  }

  private registerCommands(): void {
    this.commands.register({
      name: 'overlay',
      description: 'Show or hide the developer overlay, or show its next or a named page',
      usage: '[next | page]',
      run: ([page]) => {
        if (page) {
          this.overlay.element.hidden = false;
          if (page === 'next') return `overlay page: ${this.overlay.nextPage()}`;
          if (!this.overlay.pages.includes(page)) throw new Error(`pages are ${this.overlay.pages.join(', ')}`);
          this.overlay.page = page;
          return `overlay page: ${page}`;
        }
        this.overlay.element.hidden = !this.overlay.element.hidden;
        return this.overlayVisible ? 'overlay on' : 'overlay off';
      },
    });
    this.commands.register({
      name: 'collision',
      description: 'Show or hide collision wireframes',
      run: () => this.toggleCollision(),
    });
  }

  /** Draws colliders as they are now; toggle again after changing them. */
  private toggleCollision(): string {
    const { debugDraw, collision } = this.dependencies;
    if (debugDraw.has('collision-world') || debugDraw.has('collision-prop')) {
      debugDraw.clear('collision-world');
      debugDraw.clear('collision-prop');
      return 'collision wireframes off';
    }
    // The player's own box would only surround the camera.
    const colliders = [...collision.colliders].filter(
      ({ layer }) => (layer & CollisionLayer.Player) === 0,
    );
    const edges = (props: boolean): ReturnType<typeof edgesOf> =>
      colliders
        .filter(({ layer }) => ((layer & CollisionLayer.Prop) !== 0) === props)
        .flatMap(({ shape }) => edgesOf(shape));
    debugDraw.setLines('collision-world', edges(false), '#10e0c0');
    debugDraw.setLines('collision-prop', edges(true), '#ff3d6e');
    return 'collision wireframes on';
  }
}
