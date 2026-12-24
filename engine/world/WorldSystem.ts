import { transformShape } from '../core/ConvexShape';
import { EngineError } from '../core/errors';
import { degToRad, type ReadonlyVec3 } from '../core/math';
import { Signal } from '../core/Signal';
import type { System } from '../core/System';
import { ColliderRef, Transform, Visual, type Entity, type EntityManager } from '../entities';
import { CollisionLayer, type ColliderId, type CollisionWorld } from '../physics';
import { buildLevel, buildProp, type BuiltLevel, type BuiltProp } from './buildLevel';
import type { LevelDefinition, LevelProp } from './LevelDefinition';

export interface ResolvedSpawn {
  readonly position: ReadonlyVec3;
  readonly yaw: number;
}

/** Loads one level at a time, owning its colliders and prop entities. */
export class WorldSystem implements System {
  readonly id = 'world';
  /** Emitted once colliders and entities exist. */
  readonly onLevelLoaded = new Signal<BuiltLevel>();
  /** Emitted before the level's colliders and entities are removed. */
  readonly onLevelUnloading = new Signal<BuiltLevel>();
  /** Emitted after a prop's entity and collider exist. Physics uses it to make bodies. */
  readonly onPropSpawned = new Signal<{ entity: Entity; prop: BuiltProp }>();

  private current: BuiltLevel | null = null;
  private colliderIds: ColliderId[] = [];
  private entityIds: number[] = [];
  private readonly stopListening: () => void;

  constructor(
    readonly collision: CollisionWorld,
    readonly entities: EntityManager,
  ) {
    this.stopListening = entities.onDestroying.subscribe((entity) => {
      const reference = entity.get(ColliderRef);
      if (reference) collision.remove(reference.colliderId);
    });
  }

  get level(): BuiltLevel | null {
    return this.current;
  }

  /** Replaces the current level. An invalid definition leaves it untouched. */
  loadLevel(definition: LevelDefinition): BuiltLevel {
    const built = buildLevel(definition);
    this.unloadLevel();

    for (const solid of built.solids) {
      this.colliderIds.push(this.collision.add(solid.shape, { name: solid.name }));
    }
    for (const prop of built.props) this.createProp(prop);

    this.current = built;
    this.onLevelLoaded.emit(built);
    return built;
  }

  /**
   * Adds a prop to the loaded level at run time. Destroying the entity removes
   * its collider and mesh.
   */
  spawnProp(prop: LevelProp, options: { dynamic?: boolean } = {}): Entity {
    if (!this.current) throw new EngineError('invalid-lifecycle', 'No level is loaded');
    return this.createProp(buildProp(prop), options.dynamic);
  }

  unloadLevel(): void {
    if (!this.current) return;
    this.onLevelUnloading.emit(this.current);
    for (const id of this.entityIds.splice(0)) this.entities.destroy(id);
    for (const id of this.colliderIds.splice(0)) this.collision.remove(id);
    this.current = null;
  }

  /** Finds a spawn by id, or the first one when no id is given. */
  spawn(id?: string): ResolvedSpawn {
    const spawns = this.current?.definition.spawns ?? [];
    const spawn = id === undefined ? spawns[0] : spawns.find((candidate) => candidate.id === id);
    if (!spawn) {
      throw new EngineError('invalid-level', id ? `Unknown spawn "${id}"` : 'No level is loaded');
    }
    return { position: spawn.position, yaw: degToRad(spawn.yaw ?? 0) };
  }

  isOutOfBounds(position: ReadonlyVec3): boolean {
    return this.current !== null && position.y < this.current.definition.killY;
  }

  private createProp(prop: BuiltProp, dynamic = false): Entity {
    const entity = this.entities.create(prop.name, prop.tags);
    const colliderId = this.collision.add(
      transformShape(prop.colliderShape, prop.position, prop.yaw),
      { name: prop.name, layer: CollisionLayer.Prop, entityId: entity.id },
    );
    entity
      .set(Transform, { position: prop.position, yaw: prop.yaw })
      .set(Visual, { shape: prop.localShape, material: prop.material, dynamic })
      .set(ColliderRef, { colliderId, localShape: prop.colliderShape });
    this.entityIds.push(entity.id);
    this.onPropSpawned.emit({ entity, prop });
    return entity;
  }

  dispose(): void {
    this.unloadLevel();
    this.stopListening();
    this.onLevelLoaded.clear();
    this.onLevelUnloading.clear();
    this.onPropSpawned.clear();
  }
}
