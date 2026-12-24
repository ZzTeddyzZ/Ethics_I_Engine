import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateLineSystem } from '@babylonjs/core/Meshes/Builders/linesBuilder';
import type { LinesMesh } from '@babylonjs/core/Meshes/linesMesh';
import type { ReadonlyVec3 } from '../core/math';
import type { HexColor } from '../world';
import type { RenderSystem } from './RenderSystem';

export type LineSegment = readonly [ReadonlyVec3, ReadonlyVec3];

/** Named sets of line segments for developer visualizations. */
export class DebugDraw {
  private readonly sets = new Map<string, LinesMesh>();

  constructor(private readonly renderer: RenderSystem) {}

  /** Replaces the named set. Lines are hidden by geometry in front of them. */
  setLines(id: string, segments: readonly LineSegment[], color: HexColor): void {
    this.clear(id);
    if (segments.length === 0) return;
    const lines = CreateLineSystem(
      `debug-${id}`,
      { lines: segments.map((segment) => segment.map((p) => new Vector3(p.x, p.y, p.z))) },
      this.renderer.scene,
    );
    lines.color = Color3.FromHexString(color);
    lines.isPickable = false;
    lines.applyFog = false;
    // Pull lines toward the camera so edges are not lost inside their own surfaces.
    if (lines.material) lines.material.zOffset = -2;
    this.sets.set(id, lines);
  }

  has(id: string): boolean {
    return this.sets.has(id);
  }

  clear(id: string): void {
    this.sets.get(id)?.dispose();
    this.sets.delete(id);
  }

  dispose(): void {
    for (const id of [...this.sets.keys()]) this.clear(id);
  }
}
