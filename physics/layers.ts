/**
 * Collision categories shared by the physics world and the query world.
 *
 * The first four match `CollisionLayer` bit for bit, so a physics body mirrored
 * into the query world keeps the same meaning for player, AI and weapon queries.
 * Games may add categories from bit 8 upward.
 */
import type { CollisionFilter } from './backend/types';

export const PhysicsLayer = {
  World: 1 << 0,
  Prop: 1 << 1,
  Character: 1 << 2,
  Player: 1 << 3,
  Projectile: 1 << 4,
  Debris: 1 << 5,
  Trigger: 1 << 6,
  Hazard: 1 << 7,
  All: 0xffff,
} as const;

/** A filter for a shape of category `layer` that collides with categories in `mask`. */
export const filterFor = (layer: number, mask: number = PhysicsLayer.All): CollisionFilter => ({ layer, mask });
