/**
 * Staged destruction. A destructible entity changes appearance as its health
 * falls through stages, then breaks into pre-fractured pieces that are physics
 * bodies in their own right. Pieces expire, and the number alive is capped.
 *
 * Damage arrives through the shared DamageSystem; this module never decides
 * what damage means.
 */
import { Health, type DamageEvent, type DamageSystem } from './DamageSystem';
import { transformShape } from '../core/ConvexShape';
import { add, clone, lengthOf, normalize, scale, vec3, type Vec3 } from '../core/math';
import { quatRotate } from '../core/quaternion';
import { MaterialParameters, defineComponent, Transform, Visual, type Entity, type EntityManager } from '../entities';
import { Signal } from '../core/Signal';
import type { System } from '../core/System';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { PhysicsBodyRef } from '../physics/components';
import { centredBox } from '../physics/geometry';
import { PhysicsLayer } from '../physics/layers';

export interface DestructionStage {
  /** The stage begins when health falls to this fraction of its maximum. */
  readonly atHealth: number;
  /** Visual material used while in this stage. */
  readonly material: string;
}

export interface FragmentSpec {
  readonly halfExtents: Vec3;
  /** Centre of the piece relative to the destructible's centre. */
  readonly offset: Vec3;
  /** Material for the piece. Defaults to the destructible's fragment material. */
  readonly material?: string;
}

export interface DestructibleDefinition {
  /** Stages in order from intact (health above 1 - first atHealth) to the last. */
  readonly stages: readonly DestructionStage[];
  readonly fragments: readonly FragmentSpec[];
  readonly physicsMaterial: string;
  /** kg per fragment. */
  readonly fragmentMass: number;
  /** Seconds before a piece is removed. */
  readonly fragmentLifetime: number;
  /** Outward speed given to each piece when the object breaks, in m/s. */
  readonly burstSpeed: number;
  readonly fragmentMaterial: string;
  /** Pieces fade through this material, drawn with a shader that has a `progress` parameter. */
  readonly dissolve?: { readonly material: string; readonly seconds: number };
}

export interface DestructibleData {
  readonly definition: DestructibleDefinition;
  stage: number;
}

export const Destructible = defineComponent<DestructibleData>('destructible');
export interface ExpiryData {
  remaining: number;
  readonly dissolve?: DestructibleDefinition['dissolve'];
}

export const Expires = defineComponent<ExpiryData>('expires');

/** Splits a box into a regular grid of pieces: pre-fractured debris for simple objects. */
export function gridFragments(halfExtents: Vec3, cells: Vec3, material?: string): FragmentSpec[] {
  const pieces: FragmentSpec[] = [];
  const size = vec3(halfExtents.x * 2 / cells.x, halfExtents.y * 2 / cells.y, halfExtents.z * 2 / cells.z);
  for (let i = 0; i < cells.x; i++) for (let j = 0; j < cells.y; j++) for (let k = 0; k < cells.z; k++) {
    pieces.push({
      halfExtents: vec3(size.x / 2, size.y / 2, size.z / 2),
      offset: vec3(-halfExtents.x + size.x * (i + 0.5), -halfExtents.y + size.y * (j + 0.5), -halfExtents.z + size.z * (k + 0.5)),
      material,
    });
  }
  return pieces;
}

export interface DestructionDependencies {
  damage: DamageSystem;
  entities: EntityManager;
  physics: () => PhysicsWorld;
}

export class DestructionSystem implements System {
  readonly id = 'destruction';
  readonly requires = ['physics'];
  /** An entity changed stage. */
  readonly onStage = new Signal<{ entity: Entity; stage: number }>();
  /** An entity broke into pieces. */
  readonly onBroken = new Signal<{ entity: Entity; pieces: number[] }>();
  /** Most pieces that may exist at once. The oldest are removed first. */
  maxFragments = 48;
  private readonly fragments: number[] = [];
  private readonly unsubscribe: () => void;

  constructor(private readonly deps: DestructionDependencies) {
    this.unsubscribe = deps.damage.onDamaged.subscribe((event) => this.handleDamage(event));
  }

  /** Live fragment entities, oldest first. */
  get liveFragments(): readonly number[] {
    return this.fragments;
  }

  fixedUpdate(dt: number): void {
    for (const entity of this.deps.entities.withComponents(Expires)) {
      const expiry = entity.get(Expires)!;
      expiry.remaining -= dt;
      if (expiry.remaining <= 0) {
        this.remove(entity.id);
        continue;
      }
      const { dissolve } = expiry;
      if (!dissolve || expiry.remaining > dissolve.seconds) continue;
      const visual = entity.get(Visual);
      if (visual && visual.material !== dissolve.material) entity.set(Visual, { ...visual, material: dissolve.material });
      entity.set(MaterialParameters, { progress: 1 - expiry.remaining / dissolve.seconds });
    }
  }

  dispose(): void {
    this.unsubscribe();
    for (const id of this.fragments.splice(0)) this.remove(id);
    this.onStage.clear();
    this.onBroken.clear();
  }

  /** Breaks an entity into its pieces now, without waiting for damage. */
  break(entity: Entity, impact?: Vec3): number[] {
    const data = entity.get(Destructible);
    const transform = entity.get(Transform);
    if (!data || !transform) return [];
    const { definition } = data;
    const physics = this.deps.physics();
    // The body's pose is the centre of the object, which the transform is not for static props.
    const bodyId = physics.bodyOfEntity(entity.id);
    const pose = bodyId !== undefined ? physics.poseOf(bodyId) : { position: transform.position, rotation: transform.rotation ?? { x: 0, y: Math.sin(transform.yaw / 2), z: 0, w: Math.cos(transform.yaw / 2) } };
    const rotation = pose.rotation;
    const centre = clone(pose.position);
    const pieces: number[] = [];
    for (const spec of definition.fragments) {
      const offset = quatRotate(rotation, spec.offset);
      const at = add(centre, offset);
      const piece = this.deps.entities.create(`${entity.name} piece`, ['debris']);
      const local = centredBox(spec.halfExtents);
      const bodyId = physics.createBody({
        name: piece.name,
        motion: 'dynamic',
        pose: { position: at, rotation },
        shapes: [{ kind: 'box', halfExtents: spec.halfExtents }],
        material: definition.physicsMaterial,
        mass: definition.fragmentMass,
        layer: PhysicsLayer.Debris,
        mask: PhysicsLayer.All & ~PhysicsLayer.Trigger,
        entityId: piece.id,
        scope: 'debris',
      });
      piece
        .set(Transform, { position: at, yaw: transform.yaw, rotation })
        .set(Visual, { shape: transformShape(local, vec3()), material: spec.material ?? definition.fragmentMaterial, dynamic: true })
        .set(PhysicsBodyRef, { bodyId })
        .set(Expires, { remaining: definition.fragmentLifetime, dissolve: definition.dissolve });
      const away = normalize(add(offset, impact ? vec3(centre.x - impact.x, 0.6, centre.z - impact.z) : vec3(0, 0.6, 0)));
      const speed = definition.burstSpeed * (0.7 + 0.3 * Math.min(1, lengthOf(offset) / 1.5));
      physics.setVelocity(bodyId, scale(lengthOf(away) > 0 ? away : vec3(0, 1, 0), speed), vec3());
      pieces.push(piece.id);
      this.fragments.push(piece.id);
    }
    this.deps.entities.destroy(entity.id);
    this.onBroken.emit({ entity, pieces });
    while (this.fragments.length > this.maxFragments) this.remove(this.fragments[0]);
    return pieces;
  }

  private handleDamage(event: DamageEvent): void {
    const entity = this.deps.entities.get(event.targetId);
    const data = entity?.get(Destructible);
    if (!entity || !data) return;
    const health = entity.get(Health);
    if (!health) return;
    if (event.killed) {
      this.break(entity, event.point);
      return;
    }
    const fraction = health.current / health.max;
    let stage = 0;
    data.definition.stages.forEach((candidate, index) => {
      if (fraction <= candidate.atHealth) stage = index;
    });
    if (stage !== data.stage) {
      data.stage = stage;
      const visual = entity.get(Visual);
      if (visual) entity.set(Visual, { ...visual, material: data.definition.stages[stage].material });
      this.onStage.emit({ entity, stage });
    }
  }

  private remove(id: number): void {
    const index = this.fragments.indexOf(id);
    if (index >= 0) this.fragments.splice(index, 1);
    const entity = this.deps.entities.get(id);
    if (entity) this.deps.entities.destroy(id);
  }
}


