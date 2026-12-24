/** Places the range targets and brings back the ones that are destroyed. */
import {
  Health,
  Mover,
  createMover,
  health,
  type DamageSystem,
  type System,
  type WorldSystem,
} from '../../engine';
import type { TargetDefinition } from '../levels/facility/targets';

export class TargetSystem implements System {
  readonly id = 'targets';
  private readonly live = new Map<number, TargetDefinition>();
  private waiting: { definition: TargetDefinition; left: number }[] = [];
  private readonly unsubscribe: (() => void)[] = [];

  constructor(
    private readonly world: WorldSystem,
    private readonly damage: DamageSystem,
    private readonly definitions: readonly TargetDefinition[],
  ) {}

  initialize(): void {
    this.unsubscribe.push(
      this.world.onLevelLoaded.subscribe(() => this.reset()),
      this.damage.onDeath.subscribe(({ targetId }) => {
        const definition = this.live.get(targetId);
        if (!definition) return;
        this.live.delete(targetId);
        this.world.entities.destroy(targetId);
        this.waiting.push({ definition, left: definition.respawnSeconds });
      }),
    );
    if (this.world.level) this.reset();
  }

  get standing(): number {
    return this.live.size;
  }

  /** Puts every target back at full health. */
  reset(): void {
    for (const id of this.live.keys()) this.world.entities.destroy(id);
    this.live.clear();
    this.waiting = [];
    for (const definition of this.definitions) this.spawn(definition);
  }

  fixedUpdate(dt: number): void {
    this.waiting = this.waiting.filter((entry) => {
      entry.left -= dt;
      if (entry.left > 0) return true;
      this.spawn(entry.definition);
      return false;
    });
  }

  dispose(): void {
    for (const unsubscribe of this.unsubscribe.splice(0)) unsubscribe();
  }

  private spawn(definition: TargetDefinition): void {
    const { prop, path } = definition;
    const entity = this.world.spawnProp(prop, { dynamic: true });
    entity.set(Health, health(definition.health));
    if (path) entity.set(Mover, createMover(prop.position, path.points, path.speed));
    this.live.set(entity.id, definition);
  }
}
