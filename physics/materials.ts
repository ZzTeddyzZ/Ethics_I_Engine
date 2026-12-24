/**
 * Physics materials: friction, restitution and density, independent of how a
 * surface looks. A metal crate may be drawn with a painted-metal render material
 * and simulated with the `metal` physics material; the two registries never refer
 * to each other.
 *
 * Combine rules decide the value used when two surfaces touch. Havok applies the
 * stricter rule of the two shapes, so set the same rule on both sides when a
 * surface pairing must behave predictably.
 */
import type { CombineRule, SurfaceProperties } from './backend/types';

export const PHYSICS_MATERIAL_PRESETS: Readonly<Record<string, SurfaceProperties>> = {
  concrete: { friction: 0.7, staticFriction: 0.8, restitution: 0.05, frictionCombine: 'geometric', restitutionCombine: 'minimum', density: 2300 },
  metal: { friction: 0.35, staticFriction: 0.45, restitution: 0.3, frictionCombine: 'average', restitutionCombine: 'average', density: 7800 },
  wood: { friction: 0.5, staticFriction: 0.6, restitution: 0.25, frictionCombine: 'average', restitutionCombine: 'average', density: 600 },
  rubber: { friction: 1.0, staticFriction: 1.1, restitution: 0.8, frictionCombine: 'maximum', restitutionCombine: 'maximum', density: 1100 },
  ice: { friction: 0.03, staticFriction: 0.05, restitution: 0.1, frictionCombine: 'minimum', restitutionCombine: 'average', density: 917 },
  stone: { friction: 0.6, staticFriction: 0.7, restitution: 0.15, frictionCombine: 'geometric', restitutionCombine: 'minimum', density: 2600 },
  glass: { friction: 0.4, staticFriction: 0.5, restitution: 0.4, frictionCombine: 'average', restitutionCombine: 'average', density: 2500 },
  plastic: { friction: 0.3, staticFriction: 0.35, restitution: 0.45, frictionCombine: 'average', restitutionCombine: 'average', density: 950 },
};

export const COMBINE_RULES: readonly CombineRule[] = ['average', 'geometric', 'minimum', 'maximum', 'multiply'];

/** Named physics materials. Games define their own with `define`. */
export class PhysicsMaterialRegistry {
  private readonly materials = new Map<string, SurfaceProperties>(Object.entries(PHYSICS_MATERIAL_PRESETS));

  /** Defines or replaces a material. Unspecified values come from `base`, or from concrete. */
  define(name: string, values: Partial<SurfaceProperties>, base = 'concrete'): SurfaceProperties {
    const start = this.materials.get(base) ?? PHYSICS_MATERIAL_PRESETS.concrete;
    const material = validate(name, { ...start, ...values });
    this.materials.set(name, material);
    return material;
  }

  get(name: string): SurfaceProperties {
    const material = this.materials.get(name);
    if (!material) throw new Error(`Unknown physics material "${name}"`);
    return material;
  }

  has(name: string): boolean {
    return this.materials.has(name);
  }

  names(): string[] {
    return [...this.materials.keys()];
  }
}

function validate(name: string, material: SurfaceProperties): SurfaceProperties {
  const problems: string[] = [];
  if (!(material.friction >= 0)) problems.push('friction must be zero or more');
  if (!(material.staticFriction >= 0)) problems.push('staticFriction must be zero or more');
  if (!(material.restitution >= 0 && material.restitution <= 1)) problems.push('restitution must be between 0 and 1');
  if (!(material.density > 0)) problems.push('density must be positive');
  for (const rule of [material.frictionCombine, material.restitutionCombine]) {
    if (!COMBINE_RULES.includes(rule)) problems.push(`unknown combine rule "${rule}"`);
  }
  if (problems.length) throw new Error(`Physics material "${name}": ${problems.join('; ')}`);
  return { ...material };
}
