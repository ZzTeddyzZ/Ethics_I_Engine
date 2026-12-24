import {
  boxShape,
  prismShape,
  rampShape,
  sphereShape,
  transformShape,
  type ConvexShape,
} from '../core/ConvexShape';
import { EngineError } from '../core/errors';
import { add, degToRad, rotateYaw, vec3, type ReadonlyVec3 } from '../core/math';
import type { LevelDefinition, LevelPiece, LevelProp } from './LevelDefinition';
import type { Vec3 } from '../core/math';

export interface BuiltSolid {
  readonly name: string;
  readonly physicsMaterial?: string;
  /** Set for boxes, so that physics can use an exact box instead of a hull. */
  readonly box?: { readonly center: Vec3; readonly halfExtents: Vec3; readonly yaw: number };
  readonly material: string;
  /** World-space geometry. */
  readonly shape: ConvexShape;
}

export interface BuiltProp {
  readonly name: string;
  /** The definition the prop was built from. */
  readonly definition: LevelProp;
  readonly material: string;
  readonly tags: readonly string[];
  readonly position: ReadonlyVec3;
  readonly yaw: number;
  /** Geometry relative to position and yaw. */
  readonly localShape: ConvexShape;
  /** Simpler geometry for collision, where the drawn shape has too many faces. */
  readonly colliderShape: ConvexShape;
}

export interface BuiltLevel {
  readonly definition: LevelDefinition;
  readonly solids: readonly BuiltSolid[];
  readonly props: readonly BuiltProp[];
}

/** Returns a description of every problem found, or an empty list. */
export function validateLevel(level: LevelDefinition): string[] {
  const problems: string[] = [];
  if (level.spawns.length === 0) problems.push('level has no spawn points');

  const solids: readonly (LevelPiece | LevelProp)[] = [...level.pieces, ...(level.props ?? [])];
  for (const piece of solids) {
    const report = (message: string): number => problems.push(`"${piece.name}": ${message}`);
    if (!(piece.material in level.materials)) report(`unknown material "${piece.material}"`);
    if (piece.kind === 'prism') {
      if (!Number.isInteger(piece.sides) || piece.sides < 3) report('needs at least 3 sides');
      if (!(piece.height > 0) || !(piece.radius > 0)) report('height and radius must be positive');
      if ((piece.topRadius ?? 0) < 0) report('topRadius must not be negative');
    } else if (piece.kind === 'sphere') {
      if (!(piece.radius > 0)) report('radius must be positive');
    } else if (!(piece.size.x > 0 && piece.size.y > 0 && piece.size.z > 0)) {
      report('size must be positive on every axis');
    }
    if (piece.kind === 'stairs' && (!Number.isInteger(piece.steps) || piece.steps < 1)) {
      report('needs at least one step');
    }
  }
  return problems;
}

/** Expands a level description into world-space geometry. Pure and headless. */
export function buildLevel(level: LevelDefinition): BuiltLevel {
  const problems = validateLevel(level);
  if (problems.length > 0) {
    throw new EngineError(
      'invalid-level',
      `Level "${level.id}" is invalid:\n- ${problems.join('\n- ')}`,
    );
  }
  return {
    definition: level,
    solids: level.pieces.flatMap(buildPiece),
    props: (level.props ?? []).map(buildProp),
  };
}

export function buildProp(prop: LevelProp): BuiltProp {
  return {
    definition: prop,
    name: prop.name,
    material: prop.material,
    tags: prop.tags ?? [],
    position: prop.position,
    yaw: degToRad(prop.yaw ?? 0),
    localShape: localShape(prop),
    colliderShape: prop.kind === 'sphere' ? sphereShape(prop.radius, 8, 4) : localShape(prop),
  };
}

function buildPiece(piece: LevelPiece): BuiltSolid[] {
  const yaw = degToRad(piece.yaw ?? 0);
  if (piece.kind === 'box') {
    const half = vec3(piece.size.x / 2, piece.size.y / 2, piece.size.z / 2);
    const center = add(piece.position, vec3(0, half.y, 0));
    return [{ name: piece.name, material: piece.material, physicsMaterial: piece.physicsMaterial, box: { center, halfExtents: half, yaw }, shape: transformShape(localShape(piece), piece.position, yaw) }];
  }
  if (piece.kind !== 'stairs') {
    return [
      {
        name: piece.name,
        material: piece.material,
        physicsMaterial: piece.physicsMaterial,
        shape: transformShape(localShape(piece), piece.position, yaw),
      },
    ];
  }

  const { size, steps } = piece;
  const run = size.z / steps;
  const rise = size.y / steps;
  return Array.from({ length: steps }, (_, i) => {
    const offset = rotateYaw(vec3(0, 0, -size.z / 2 + run * (i + 0.5)), yaw);
    const height = rise * (i + 1);
    return {
      name: `${piece.name} step ${i + 1}`,
      material: piece.material,
      physicsMaterial: piece.physicsMaterial,
      box: { center: add(add(piece.position, offset), vec3(0, height / 2, 0)), halfExtents: vec3(size.x / 2, height / 2, run / 2), yaw },
      shape: transformShape(
        boxShape(vec3(size.x, rise * (i + 1), run)),
        add(piece.position, offset),
        yaw,
      ),
    };
  });
}

function localShape(piece: Exclude<LevelPiece | LevelProp, { kind: 'stairs' }>): ConvexShape {
  switch (piece.kind) {
    case 'box':
      return boxShape(piece.size);
    case 'ramp':
      return rampShape(piece.size);
    case 'sphere':
      return sphereShape(piece.radius);
    case 'prism':
      return prismShape({
        sides: piece.sides,
        height: piece.height,
        bottomRadius: piece.radius,
        topRadius: piece.topRadius,
      });
  }
}
