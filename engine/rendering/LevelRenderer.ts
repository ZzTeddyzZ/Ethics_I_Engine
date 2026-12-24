import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion } from '@babylonjs/core/Maths/math.vector';
import '@babylonjs/core/Rendering/outlineRenderer';
import type { ConvexShape } from '../core/ConvexShape';
import type { FrameInfo, System } from '../core/System';
import type { ShaderValues } from '../core/shaderValues';
import { Highlight, MaterialParameters, Transform, Visual, type Entity, type VisualData } from '../entities';
import type { BuiltLevel, WorldSystem } from '../world';
import { createDecals } from './decals';
import { createEnvironment, type LevelEnvironment } from './environment';
import { MaterialLibrary } from './MaterialLibrary';
import { skyPanorama } from './reflections';
import type { RenderSystem } from './RenderSystem';
import { createShapeMesh } from './shapeMesh';

interface LevelResources {
  readonly environment: LevelEnvironment;
  readonly materials: MaterialLibrary;
  readonly statics: Mesh[];
  readonly entityMeshes: Map<number, Mesh>;
}

/** Kept on each mesh. Shaders read a mesh's own parameter values from here. */
interface MeshInfo {
  material: string;
  parameters?: ShaderValues;
}

/** Draws whatever level the world has loaded. The world never refers to it. */
export class LevelRenderer implements System {
  readonly id = 'level-renderer';
  readonly requires = ['world', 'render'];
  private resources: LevelResources | null = null;
  private readonly subscriptions: (() => void)[] = [];

  constructor(
    private readonly world: WorldSystem,
    private readonly renderer: RenderSystem,
  ) {}

  initialize(): void {
    this.subscriptions.push(
      this.world.onLevelLoaded.subscribe((level) => this.show(level)),
      this.world.onLevelUnloading.subscribe(() => this.clear()),
      this.world.entities.onDestroying.subscribe((entity) => this.removeEntity(entity)),
    );
    if (this.world.level) this.show(this.world.level);
  }

  /** Adds meshes for new entities, moves dynamic ones and fades highlights. */
  update({ alpha, delta }: FrameInfo): void {
    if (!this.resources) return;
    let still = false;
    for (const entity of this.world.entities.withComponents(Transform, Visual)) {
      const visual = entity.get(Visual)!;
      let mesh = this.resources.entityMeshes.get(entity.id);
      if (!mesh) {
        mesh = this.createEntityMesh(entity, this.resources);
        still ||= !visual.dynamic;
      }
      // Materials can change at run time, for example when an object is damaged.
      const parameters = entity.get(MaterialParameters);
      this.dress(mesh, visual.material, parameters);
      (mesh.getChildMeshes() as Mesh[]).forEach((part, i) => this.dress(part, visual.parts![i].material, parameters));
      if (visual.dynamic) this.place(mesh, entity, alpha);
      this.highlight(mesh, entity, delta);
    }
    if (still) this.resources.environment.shadows.refresh();
  }

  /** Gives a mesh its material, and the parameter values that are its own. */
  private dress(mesh: Mesh, material: string, parameters?: ShaderValues): void {
    const info = mesh.metadata as MeshInfo | null;
    if (info?.material === material) {
      info.parameters = parameters;
      return;
    }
    mesh.metadata = { material, parameters } satisfies MeshInfo;
    mesh.material = this.resources!.materials.get(material).material;
    this.renderer.lights.adopt(mesh, material);
    if (this.resources!.materials.definition(material).indoor) {
      this.resources!.environment.sun.excludedMeshes.push(mesh);
      this.resources!.environment.ambient.excludedMeshes.push(mesh);
    }
  }

  dispose(): void {
    for (const unsubscribe of this.subscriptions.splice(0)) unsubscribe();
    this.clear();
  }

  private show(level: BuiltLevel): void {
    this.clear();
    const { scene } = this.renderer;
    const { definition } = level;
    const { shaders, lights, reflections, textures } = this.renderer;
    const environment = createEnvironment(definition.environment, scene);
    shaders.lighting = environment.lighting;
    const materials = new MaterialLibrary(scene, definition.materials, textures, shaders);
    const resources: LevelResources = { environment, materials, statics: [], entityMeshes: new Map() };
    this.resources = resources;
    this.renderer.materials = materials;
    this.renderer.shadows = environment.shadows;
    for (const light of definition.lights ?? []) lights.add(light);

    // Only physically based surfaces reflect anything, and preparing reflections takes time.
    if (Object.values(definition.materials).some(({ surface }) => surface)) {
      void reflections.use('sky', definition.environment.reflections ?? skyPanorama(definition.environment));
    }

    // One mesh per material keeps the static level to a handful of draw calls.
    const shapesByMaterial = new Map<string, ConvexShape[]>();
    for (const { material, shape } of level.solids) {
      const shapes = shapesByMaterial.get(material);
      if (shapes) shapes.push(shape);
      else shapesByMaterial.set(material, [shape]);
    }
    for (const [name, shapes] of shapesByMaterial) {
      const mesh = this.createMesh(`static-${name}`, shapes, name, false);
      mesh.freezeWorldMatrix();
      resources.statics.push(mesh);
    }
    resources.statics.push(...createDecals(definition.decals ?? [], scene));
    for (const entity of this.world.entities.withComponents(Transform, Visual)) this.createEntityMesh(entity, resources);
    environment.shadows.refresh();
  }

  private createMesh(name: string, shapes: readonly ConvexShape[], material: string, moving: boolean): Mesh {
    const { materials, environment } = this.resources!;
    const { tile, castsShadows } = materials.get(material);
    const mesh = createShapeMesh(name, shapes, tile, this.renderer.scene);
    this.dress(mesh, material);
    mesh.receiveShadows = true;
    if (castsShadows) environment.shadows.add(mesh, moving);
    return mesh;
  }

  private createEntityMesh(entity: Entity, resources: LevelResources): Mesh {
    const visual: VisualData = entity.get(Visual)!;
    const mesh = this.createMesh(entity.name, [visual.shape], visual.material, !!visual.dynamic);
    for (const part of visual.parts ?? []) this.createMesh(entity.name, [part.shape], part.material, !!visual.dynamic).parent = mesh;
    this.place(mesh, entity, 1);
    resources.entityMeshes.set(entity.id, mesh);
    return mesh;
  }

  private place(mesh: Mesh, entity: Entity, alpha: number): void {
    const { position, yaw, previous } = entity.get(Transform)!;
    const from = previous?.position ?? position;
    mesh.position.set(
      from.x + (position.x - from.x) * alpha,
      from.y + (position.y - from.y) * alpha,
      from.z + (position.z - from.z) * alpha,
    );
    const rotation = entity.get(Transform)!.rotation;
    if (rotation) {
      // Full orientations are interpolated along the shortest arc, as positions are.
      const to = new Quaternion(rotation.x, rotation.y, rotation.z, rotation.w);
      const prior = previous?.rotation;
      const from = prior ? new Quaternion(prior.x, prior.y, prior.z, prior.w) : to;
      mesh.rotationQuaternion = Quaternion.Slerp(from, to, alpha);
      return;
    }
    const turn = previous ? Math.atan2(Math.sin(yaw - previous.yaw), Math.cos(yaw - previous.yaw)) : 0;
    mesh.rotation.y = yaw - turn * (1 - alpha);
  }

  private highlight(mesh: Mesh, entity: Entity, delta: number): void {
    const highlight = entity.get(Highlight);
    if (!highlight && !mesh.renderOverlay) return;
    if (highlight) highlight.remaining -= delta;
    const active = !!highlight && highlight.remaining > 0;
    for (const target of [mesh, ...(mesh.getChildMeshes() as Mesh[])]) {
      target.renderOverlay = active;
      if (highlight) {
        target.overlayColor = Color3.FromHexString(highlight.color);
        target.overlayAlpha = 0.75;
      }
    }
    if (highlight && !active) entity.remove(Highlight);
  }

  private removeEntity(entity: Entity): void {
    const mesh = this.resources?.entityMeshes.get(entity.id);
    if (!mesh || !this.resources) return;
    const castsShadow = !entity.get(Visual)?.dynamic;
    const { sun, ambient, shadows } = this.resources.environment;
    for (const part of [mesh, ...(mesh.getChildMeshes() as Mesh[])]) {
      shadows.remove(part);
      for (const light of [sun, ambient]) {
        const index = light.excludedMeshes.indexOf(part);
        if (index >= 0) light.excludedMeshes.splice(index, 1);
      }
    }
    mesh.dispose();
    this.resources.entityMeshes.delete(entity.id);
    if (castsShadow) shadows.refresh();
  }

  private clear(): void {
    if (!this.resources) return;
    const { environment, materials, statics, entityMeshes } = this.resources;
    this.resources = null;
    // Decals own their materials; level materials are shared and freed by the library.
    for (const mesh of statics) mesh.dispose(false, mesh.name.startsWith('decal-'));
    for (const mesh of entityMeshes.values()) mesh.dispose();
    this.renderer.lights.clear();
    this.renderer.shadows = null;
    this.renderer.materials = null;
    void this.renderer.reflections.use('none', null);
    environment.dispose();
    materials.dispose();
  }
}
