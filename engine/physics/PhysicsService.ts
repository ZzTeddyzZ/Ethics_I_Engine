/**
 * The physics service: the engine System that owns the physics backend and
 * advances the physics world at the engine's fixed tick.
 *
 * Timing: the runtime's accumulator decides how many fixed ticks run each frame,
 * and physics runs once per tick (or `substeps` times within one, each with a
 * smaller step). Physics never reads the frame delta. Entity transforms keep the
 * previous and current tick, so rendering can interpolate between them.
 *
 * Determinism: not guaranteed. Havok is not configured for determinism, and the
 * engine makes no claim that identical inputs produce identical results.
 */
import { EngineError } from '../core/errors';
import { vec3, type Vec3 } from '../core/math';
import { quatFromYaw } from '../core/quaternion';
import { transformShape } from '../core/ConvexShape';
import type { System, SystemContext } from '../core/System';
import { ColliderRef, Transform, Visual, type Entity, type EntityManager } from '../entities';
import type { CollisionWorld } from './CollisionWorld';
import type { RenderSystem } from '../rendering/RenderSystem';
import type { BuiltLevel, BuiltProp, WorldSystem } from '../world';
import { HavokBackend } from './backend/babylon/HavokBackend';
import type { ShapeSpec, SurfaceProperties } from './backend/types';
import { PhysicsBodyRef } from './components';
import { PhysicsWorld } from './PhysicsWorld';
import { PhysicsMaterialRegistry } from './materials';

export interface PhysicsOptions {
  gravity?: Vec3;
  /** Physics steps per fixed tick. Raise it for fast bodies or thin shapes. */
  substeps?: number;
  /** Extra physics materials, or changes to the presets, by name. */
  materials?: Readonly<Record<string, Partial<SurfaceProperties>>>;
}

export interface PhysicsDependencies {
  renderer: RenderSystem;
  world: WorldSystem;
  collision: CollisionWorld;
  entities: EntityManager;
}

const MAX_SUBSTEPS = 8;

export class PhysicsService implements System {
  readonly id = 'physics';
  readonly requires = ['render'];
  private backend: HavokBackend | null = null;
  private physics: PhysicsWorld | null = null;
  private readonly unsubscribers: (() => void)[] = [];

  constructor(
    private readonly deps: PhysicsDependencies,
    readonly options: PhysicsOptions = {},
  ) {
    const substeps = options.substeps ?? 1;
    if (!Number.isInteger(substeps) || substeps < 1 || substeps > MAX_SUBSTEPS) {
      throw new EngineError('invalid-config', `physics.substeps must be an integer from 1 to ${MAX_SUBSTEPS}`);
    }
  }

  /** The physics world. Throws until the service has initialized. */
  get world(): PhysicsWorld {
    if (!this.physics) throw new EngineError('invalid-lifecycle', 'Physics is not initialized yet');
    return this.physics;
  }

  get ready(): boolean {
    return this.physics !== null;
  }

  get substeps(): number {
    return this.options.substeps ?? 1;
  }

  async initialize({ logger }: SystemContext): Promise<void> {
    const backend = await HavokBackend.create(this.deps.renderer.scene, {
      gravity: this.options.gravity ?? { x: 0, y: -9.81, z: 0 },
    });
    this.backend = backend;
    const materials = new PhysicsMaterialRegistry();
    for (const [name, values] of Object.entries(this.options.materials ?? {})) materials.define(name, values);
    this.physics = new PhysicsWorld(backend, this.deps.collision, this.deps.entities, materials);
    const { world } = this.deps;
    this.unsubscribers.push(
      world.onLevelLoaded.subscribe((built) => this.buildLevel(built)),
      world.onLevelUnloading.subscribe(() => this.unloadLevel()),
      world.onPropSpawned.subscribe(({ entity, prop }) => this.spawnProp(entity, prop)),
    );
    if (world.level) {
      throw new EngineError('invalid-lifecycle', 'Physics must initialize before a level is loaded');
    }
    logger.info(`physics backend "${backend.id}" ready, ${this.substeps} substep(s) per tick`);
  }

  fixedUpdate(dt: number): void {
    this.world.step(dt, this.substeps);
  }

  dispose(): void {
    for (const unsubscribe of this.unsubscribers.splice(0)) unsubscribe();
    this.physics?.dispose();
    this.backend?.dispose();
    this.physics = null;
    this.backend = null;
  }

  /** Static level geometry: one body, so that moving bodies collide with the floor and walls. */
  private buildLevel(built: BuiltLevel): void {
    const physics = this.world;
    // One static body per physics material, so that surfaces can differ in friction.
    const groups = new Map<string, ShapeSpec[]>();
    for (const solid of built.solids) {
      const material = solid.physicsMaterial ?? 'concrete';
      const shape: ShapeSpec = solid.box
        ? { kind: 'box', halfExtents: solid.box.halfExtents, center: solid.box.center, rotation: quatFromYaw(solid.box.yaw) }
        : { kind: 'convex', points: solid.shape.vertices.map((v) => ({ x: v.x, y: v.y, z: v.z })) };
      const group = groups.get(material) ?? [];
      group.push(shape);
      groups.set(material, group);
    }
    for (const [material, shapes] of groups) {
      physics.createBody({
        name: `${built.definition.id} geometry (${material})`,
        motion: 'static',
        shapes,
        material,
        mirror: false,
        scope: 'level',
      });
    }
  }

  private unloadLevel(): void {
    const physics = this.physics;
    if (!physics) return;
    for (const id of physics.bodiesInScope('level')) physics.destroyBody(id);
  }

  /**
   * Gives a prop physics when its definition asks for it. Dynamic and kinematic
   * bodies take over the prop's transform and visual and are re-origined to their
   * centre. Static props keep their brush collider and gain a fixed body.
   */
  private spawnProp(entity: Entity, prop: BuiltProp): void {
    const physics = this.physics;
    const spec = prop.definition.physics;
    if (!physics || !spec) return;
    const { position } = prop;
    const rotation = quatFromYaw(prop.yaw);
    const definition = prop.definition;
    let shape: ShapeSpec;
    let centre: Vec3;
    switch (definition.kind) {
      case 'box': {
        const half = { x: definition.size.x / 2, y: definition.size.y / 2, z: definition.size.z / 2 };
        shape = { kind: 'box', halfExtents: half };
        centre = vec3(position.x, position.y + half.y, position.z);
        break;
      }
      case 'sphere':
        shape = { kind: 'sphere', radius: definition.radius };
        centre = vec3(position.x, position.y + definition.radius, position.z);
        break;
      case 'prism': {
        const rise = definition.height / 2;
        shape = { kind: 'convex', points: prop.localShape.vertices.map((v) => ({ x: v.x, y: v.y - rise, z: v.z })), faces: prop.localShape.faces };
        centre = vec3(position.x, position.y + rise, position.z);
        break;
      }
    }

    if (spec.motion === 'static') {
      // Entity-linked so that a static prop can be destroyed, which removes its body.
      physics.createBody({
        name: entity.name,
        motion: 'static',
        pose: { position: centre, rotation },
        shapes: [shape],
        material: spec.material ?? 'wood',
        mirror: false,
        entityId: entity.id,
        scope: 'level',
      });
      return;
    }

    const brush = entity.get(ColliderRef);
    if (brush) {
      this.deps.collision.remove(brush.colliderId);
      entity.remove(ColliderRef);
    }
    const bodyId = physics.createBody({
      name: entity.name,
      motion: spec.motion,
      pose: { position: centre, rotation },
      shapes: [shape],
      material: spec.material ?? 'wood',
      mass: spec.mass,
      trigger: spec.trigger,
      reportEvents: spec.reportEvents,
      entityId: entity.id,
      scope: 'level',
    });
    const yaw = prop.yaw;
    entity
      .set(Transform, { position: centre, yaw, rotation })
      .set(Visual, {
        shape: transformShape(prop.localShape, vec3(0, -(centre.y - position.y), 0)),
        material: prop.material,
        dynamic: true,
      })
      .set(PhysicsBodyRef, { bodyId });
  }
}
