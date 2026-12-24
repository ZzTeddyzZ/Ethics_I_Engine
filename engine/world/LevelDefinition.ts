import type { ReadonlyVec3 } from '../core/math';
import type { ShaderValues } from '../core/shaderValues';

/** "#rrggbb" */
export type HexColor = string;

/** A physically based surface: light behaves according to what it is made of. */
export interface SurfaceDefinition {
  /** 0 for everything but metal, 1 for metal. */
  metallic: number;
  /** 0 is a mirror, 1 is fully matte. */
  roughness: number;
  /** Fine shape, drawn with a normal map. Occlusion is generated with it. */
  relief?: 'grain' | 'brushed' | 'planks' | 'bumps' | 'ripples';
  /** Strength of the relief, 0 to 1. Default 0.5. */
  reliefDepth?: number;
  /** Metres covered by one repeat of the relief. Default 1. */
  reliefSize?: number;
  /** Below 1 the surface is see-through, and still reflects. */
  opacity?: number;
  emission?: HexColor;
  emissionStrength?: number;
  /** Strength of a thin glossy layer on top, 0 to 1. */
  coat?: number;
  /** Image files to use in place of generated textures, by URL. */
  maps?: {
    base?: string;
    normal?: string;
    /** Red occlusion, green roughness, blue metallic, as in glTF. */
    orm?: string;
    emission?: string;
  };
}

export interface MaterialDefinition {
  color: HexColor;
  /** Secondary colour used by patterns. */
  accent?: HexColor;
  /**
   * - `plain`: flat colour with faint surface variation.
   * - `grid`: measurement grid, 1 m lines with half-metre ticks.
   * - `hazard`: diagonal warning stripes.
   * - `fiducial`: quartered target disc stretched over each face.
   * - `wood`: planks with grain.
   * - `solid`: the colour alone.
   */
  pattern?: 'plain' | 'grid' | 'hazard' | 'fiducial' | 'wood' | 'solid';
  /** Makes the material physically based. Without it, a simple matte material is used. */
  surface?: SurfaceDefinition;
  /** Draws with a registered shader. `color` then only stands in for it elsewhere. */
  shader?: { id: string; parameters?: ShaderValues };
  /** Not lit by the sun or sky, for rooms with their own lights. */
  indoor?: boolean;
}

/** A light placed in the level. The sun and sky are part of the environment. */
export interface LightDefinition {
  id: string;
  kind: 'point' | 'spot' | 'directional';
  /** Not used by directional lights. */
  position?: ReadonlyVec3;
  /** Not used by point lights. */
  direction?: ReadonlyVec3;
  color: HexColor;
  intensity: number;
  /** Metres at which the light has faded to nothing. */
  range?: number;
  /** Full cone of a spotlight, in degrees. */
  angle?: number;
  /** Casts shadows from everything it lights. Point lights cannot. */
  shadows?: boolean;
  /** Materials the light affects. All of them when omitted, which costs more. */
  materials?: readonly string[];
  /** Defaults to true. */
  enabled?: boolean;
}

/** A painted sky used for reflections and image-based light. Strengths above 1 are true HDR. */
export interface PanoramaDefinition {
  zenith: HexColor;
  horizon: HexColor;
  ground: HexColor;
  lamps?: readonly {
    /** Where the lamp is, as seen from the centre. */
    direction: ReadonlyVec3;
    color: HexColor;
    strength: number;
    /** Diameter in degrees. */
    size: number;
  }[];
}

/**
 * Placement shared by all solids. `position` is the centre of the footprint at
 * the base, so an object at y = 0 stands on a floor at y = 0.
 */
interface Placed {
  name: string;
  material: string;
  /** Physics material for simulation. Defaults to concrete. Independent of `material`. */
  physicsMaterial?: string;
  position: ReadonlyVec3;
  /** Degrees, clockwise seen from above. */
  yaw?: number;
}

export interface BoxPiece extends Placed {
  kind: 'box';
  size: ReadonlyVec3;
}

/** Wedge rising toward local +Z. */
export interface RampPiece extends Placed {
  kind: 'ramp';
  size: ReadonlyVec3;
}

/** Solid flight rising toward local +Z. `size.y` is the total rise. */
export interface StairsPiece extends Placed {
  kind: 'stairs';
  size: ReadonlyVec3;
  steps: number;
}

export interface PrismPiece extends Placed {
  kind: 'prism';
  sides: number;
  height: number;
  radius: number;
  topRadius?: number;
}

export type LevelPiece = BoxPiece | RampPiece | StairsPiece | PrismPiece;

/** A solid that becomes an entity, so that later systems can act on it. */
/** A sphere prop. Its position is the centre of its base, so the sphere sits `radius` above it. */
export interface SpherePiece extends Placed {
  kind: 'sphere';
  radius: number;
}

/**
 * Makes a prop a physics body. Dynamic and kinematic bodies are re-origined to
 * their centre; see docs/PHYSICS_GUIDE.md.
 */
export interface PropPhysics {
  motion: 'static' | 'dynamic' | 'kinematic';
  /** kg. Derived from the material density when omitted. */
  mass?: number;
  /** Name of a physics material. Defaults to 'wood'. */
  material?: string;
  /** Reports overlaps as trigger events instead of colliding. */
  trigger?: boolean;
  /** Reports contact events for this body. */
  reportEvents?: boolean;
}

export type LevelProp = (BoxPiece | PrismPiece | SpherePiece) & { tags?: readonly string[]; physics?: PropPhysics };

/** Text painted on a surface. Position is the centre, just touching the surface. */
export interface DecalDefinition {
  text: string;
  /** Smaller second line. */
  caption?: string;
  position: ReadonlyVec3;
  surface: 'floor' | 'wall';
  /** Degrees. The heading of a viewer for whom the text reads upright. */
  yaw?: number;
  /** Height of the main line in metres. */
  height: number;
  color?: HexColor;
}

export interface SpawnPoint {
  id: string;
  position: ReadonlyVec3;
  /** Degrees. */
  yaw?: number;
}

export interface EnvironmentDefinition {
  skyZenith: HexColor;
  skyHorizon: HexColor;
  /** Distances at which fog begins and becomes opaque. */
  fog?: { start: number; end: number };
  sun: { direction: ReadonlyVec3; color: HexColor; intensity: number };
  ambient: { sky: HexColor; ground: HexColor; intensity: number };
  /** What physically based surfaces reflect. Painted from the sky and sun when omitted. */
  reflections?: PanoramaDefinition | { url: string };
}

/** Complete, serializable description of a level. Contains no engine objects. */
export interface LevelDefinition {
  id: string;
  name: string;
  /** Anything falling below this height has left the level. */
  killY: number;
  environment: EnvironmentDefinition;
  materials: Readonly<Record<string, MaterialDefinition>>;
  spawns: readonly SpawnPoint[];
  pieces: readonly LevelPiece[];
  props?: readonly LevelProp[];
  decals?: readonly DecalDefinition[];
  lights?: readonly LightDefinition[];
}
