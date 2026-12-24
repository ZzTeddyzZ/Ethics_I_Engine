import { add, clamp, lengthOf, sub, vec3, type ReadonlyVec3 } from '../core/math';
import { Signal } from '../core/Signal';
import type { System } from '../core/System';
import { ColliderRef, Hull, Transform, defineComponent, type Entity, type EntityManager } from '../entities';
import { CollisionLayer, type ColliderId, type CollisionWorld } from '../physics';

export interface HealthData {
  current: number;
  max: number;
}

/** Multiplier per damage type: 0 is immune, 2 doubles. Unlisted types are unchanged. */
export type ResistanceData = Readonly<Record<string, number>>;

export const Health = defineComponent<HealthData>('health');
export const Resistances = defineComponent<ResistanceData>('resistances');
export const health = (max: number): HealthData => ({ current: max, max });

/** Members of a team cannot harm each other. Anything may harm itself. */
export const Team = defineComponent<string>('team');

export function areAllies(a: Entity | undefined, b: Entity | undefined): boolean {
  return !!a && !!b && a !== b && a.has(Team) && a.get(Team) === b.get(Team);
}

export interface DamageInfo {
  amount: number;
  /** Free-form category such as "bullet", "explosive" or "melee". */
  type: string;
  /** Entity responsible, when there is one. */
  sourceId?: number;
  point?: ReadonlyVec3;
  /** Direction of travel of whatever did the damage. */
  direction?: ReadonlyVec3;
}

export interface DamageEvent extends Readonly<DamageInfo> {
  readonly targetId: number;
  /** Health actually removed. */
  readonly applied: number;
  readonly remaining: number;
  readonly killed: boolean;
}

/** Returns the new amount. Runs after resistances, in the order first added. */
export type DamageModifier = (amount: number, info: Readonly<DamageInfo>, target: Entity) => number;

/** The centre of an entity, used for aiming at it and for blast distances. */
export function entityCenter(entity: Entity): ReadonlyVec3 | null {
  const transform = entity.get(Transform);
  if (!transform) return null;
  const rise = entity.get(Hull)?.halfExtents.y ?? shapeHalfHeight(entity);
  return add(transform.position, vec3(0, rise, 0));
}

function shapeHalfHeight(entity: Entity): number {
  const vertices = entity.get(ColliderRef)?.localShape?.vertices ?? [];
  return vertices.length ? Math.max(...vertices.map((v) => v.y)) / 2 : 0;
}

/**
 * The single path for all damage. Weapons, hazards and enemies call it; anything
 * with a Health component can be harmed. It never destroys entities: listeners
 * decide what death means.
 */
export class DamageSystem implements System {
  readonly id = 'combat';
  readonly onDamaged = new Signal<DamageEvent>();
  /** Emitted once, after onDamaged, when health first reaches zero. */
  readonly onDeath = new Signal<DamageEvent>();
  private readonly modifiers = new Map<string, DamageModifier>();

  constructor(private readonly entities: EntityManager) {}

  setModifier(id: string, modifier: DamageModifier): void {
    this.modifiers.set(id, modifier);
  }

  removeModifier(id: string): boolean {
    return this.modifiers.delete(id);
  }

  isAlive(entityId: number): boolean {
    return (this.entities.get(entityId)?.get(Health)?.current ?? 0) > 0;
  }

  /** Returns null when the target cannot be harmed or is already dead. */
  apply(targetId: number, info: DamageInfo): DamageEvent | null {
    const target = this.entities.get(targetId);
    const vitals = target?.get(Health);
    if (!target || !vitals || vitals.current <= 0) return null;
    if (info.sourceId !== undefined && areAllies(this.entities.get(info.sourceId), target)) return null;

    let amount = info.amount * (target.get(Resistances)?.[info.type] ?? 1);
    for (const modifier of this.modifiers.values()) amount = modifier(amount, info, target);
    const applied = clamp(amount, 0, vitals.current);
    if (!(applied > 0)) return null;

    vitals.current -= applied;
    const killed = vitals.current <= 1e-9;
    if (killed) vitals.current = 0;
    const event: DamageEvent = { ...info, targetId, applied, remaining: vitals.current, killed };
    this.onDamaged.emit(event);
    if (killed) this.onDeath.emit(event);
    return event;
  }

  /**
   * Blast damage with linear falloff from the centre to `radius`, measured to
   * the nearest point of each target. Level geometry shields.
   */
  applyRadial(
    collision: CollisionWorld,
    center: ReadonlyVec3,
    radius: number,
    info: DamageInfo,
    excludeId?: number,
  ): DamageEvent[] {
    const events: DamageEvent[] = [];
    for (const entity of this.entities.withComponents(Health, Transform)) {
      if (entity.id === excludeId) continue;
      const middle = entityCenter(entity)!;
      const hull = entity.get(Hull)?.halfExtents;
      const offset = sub(middle, center);
      const reach = lengthOf(offset) - (hull ? Math.min(hull.x, hull.y) : 0.4);
      if (reach >= radius) continue;
      if (this.shielded(collision, center, middle, entity)) continue;
      const scale = 1 - Math.max(0, reach) / radius;
      const event = this.apply(entity.id, {
        ...info,
        amount: info.amount * scale,
        point: middle,
        direction: offset,
      });
      if (event) events.push(event);
    }
    return events;
  }

  private shielded(
    collision: CollisionWorld,
    from: ReadonlyVec3,
    to: ReadonlyVec3,
    target: Entity,
  ): boolean {
    const own = target.get(ColliderRef)?.colliderId;
    const ignore = new Set<ColliderId>(own === undefined ? [] : [own]);
    const offset = sub(to, from);
    const trace = collision.raycast(from, offset, lengthOf(offset), {
      mask: CollisionLayer.World,
      ignore,
    });
    return trace.fraction < 1;
  }

  dispose(): void {
    this.onDamaged.clear();
    this.onDeath.clear();
  }
}
