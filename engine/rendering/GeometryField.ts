/**
 * Many copies of one shape, such as vegetation, rubble or crowd seating.
 *
 * Instanced copies are drawn together in one call per level of detail, and each is
 * still culled by itself when it is out of view.
 */
import '@babylonjs/core/Meshes/instancedMesh';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { ConvexShape } from '../core/ConvexShape';
import { EngineError } from '../core/errors';
import type { ReadonlyVec3 } from '../core/math';
import type { RenderSystem } from './RenderSystem';
import { createShapeMesh } from './shapeMesh';

export interface Placement {
  readonly position: ReadonlyVec3;
  /** Radians. */
  readonly yaw?: number;
  readonly scale?: number;
}

export interface GeometryFieldOptions {
  readonly shape: ConvexShape;
  /** Name of a material of the current level. */
  readonly material: string;
  readonly placements: readonly Placement[];
  /** Default true. False draws every copy separately, which is useful for comparison. */
  readonly instanced?: boolean;
  /** Simpler shapes for copies beyond a distance. Null stops drawing them. */
  readonly detail?: readonly { readonly beyond: number; readonly shape: ConvexShape | null }[];
  readonly castShadows?: boolean;
}

export class GeometryField {
  readonly count: number;
  private readonly sources: Mesh[] = [];
  private readonly copies: AbstractMesh[] = [];

  constructor(
    private readonly renderer: RenderSystem,
    options: GeometryFieldOptions,
  ) {
    const { materials, scene } = renderer;
    if (!materials) throw new EngineError('invalid-lifecycle', 'Geometry fields need a level to be loaded');
    const { material, placements, instanced = true, detail = [], castShadows = false } = options;
    const { tile, material: surface } = materials.get(material);
    const build = (shape: ConvexShape, name: string): Mesh => {
      const mesh = createShapeMesh(name, [shape], tile, scene);
      mesh.material = surface;
      mesh.metadata = { material };
      mesh.receiveShadows = true;
      this.sources.push(mesh);
      return mesh;
    };

    const source = build(options.shape, 'field');
    source.isVisible = false;
    const simpler = detail.map(({ beyond, shape }, i) => ({ beyond, mesh: shape && build(shape, `field-detail-${i + 1}`) }));
    for (const { beyond, mesh } of simpler) source.addLODLevel(beyond, mesh);

    for (const [i, { position, yaw = 0, scale = 1 }] of placements.entries()) {
      const copy = instanced ? source.createInstance(`field-${i}`) : source.clone(`field-${i}`, null, true)!;
      copy.position.set(position.x, position.y, position.z);
      copy.rotation.y = yaw;
      copy.scaling.setAll(scale);
      copy.isVisible = true;
      copy.isPickable = false;
      copy.freezeWorldMatrix();
      if (!instanced) for (const { beyond, mesh } of simpler) (copy as Mesh).addLODLevel(beyond, mesh && mesh.clone(`${copy.name}-far`, null, true));
      if (castShadows) renderer.shadows?.add(copy, false);
      this.copies.push(copy);
    }
    this.count = placements.length;
    if (castShadows) renderer.shadows?.refresh();
  }

  dispose(): void {
    for (const copy of this.copies.splice(0)) {
      this.renderer.shadows?.remove(copy);
      copy.dispose();
    }
    for (const source of this.sources.splice(0)) source.dispose();
    this.renderer.shadows?.refresh();
  }
}
