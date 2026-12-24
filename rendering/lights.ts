/** Lights placed in a level, addressed by id so that games can change them while running. */
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { PointLight } from '@babylonjs/core/Lights/pointLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { SpotLight } from '@babylonjs/core/Lights/spotLight';
import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';
import { EngineError } from '../core/errors';
import { degToRad, vec3, type ReadonlyVec3 } from '../core/math';
import type { LightDefinition } from '../world';

interface Placed {
  definition: LightDefinition;
  readonly light: PointLight | SpotLight | DirectionalLight;
  shadows: ShadowGenerator | null;
}

const DOWN = vec3(0, -1, 0);
const vector = ({ x, y, z }: ReadonlyVec3): Vector3 => new Vector3(x, y, z);

export class LightRig {
  private readonly placed = new Map<string, Placed>();
  /** Every mesh drawn, with the name of its material. */
  private readonly meshes = new Map<AbstractMesh, string>();

  constructor(private readonly scene: Scene) {}

  get ids(): string[] {
    return [...this.placed.keys()];
  }

  /** The light as currently configured. */
  get(id: string): LightDefinition {
    return this.require(id).definition;
  }

  add(definition: LightDefinition): void {
    if (this.placed.has(definition.id)) throw new EngineError('invalid-config', `Light "${definition.id}" already exists`);
    const position = vector(definition.position ?? vec3());
    const direction = vector(definition.direction ?? DOWN);
    const light =
      definition.kind === 'point'
        ? new PointLight(definition.id, position, this.scene)
        : definition.kind === 'spot'
          ? new SpotLight(definition.id, position, direction, degToRad(definition.angle ?? 45), 2, this.scene)
          : new DirectionalLight(definition.id, direction, this.scene);
    const entry: Placed = { definition, light, shadows: null };
    this.placed.set(definition.id, entry);
    for (const [mesh, material] of this.meshes) this.include(entry, mesh, material);
    this.apply(entry);
  }

  /** Changes a light at once. Its kind and id are fixed. */
  update(id: string, changes: Partial<Omit<LightDefinition, 'id' | 'kind' | 'materials'>>): void {
    const entry = this.require(id);
    entry.definition = { ...entry.definition, ...changes };
    this.apply(entry);
  }

  remove(id: string): void {
    const entry = this.placed.get(id);
    if (!entry) return;
    entry.shadows?.dispose();
    entry.light.dispose();
    this.placed.delete(id);
  }

  /** Tells the rig about a mesh, so that lights limited to its material can reach it. */
  adopt(mesh: AbstractMesh, material: string): void {
    this.meshes.set(mesh, material);
    mesh.onDisposeObservable.addOnce(() => this.meshes.delete(mesh));
    for (const entry of this.placed.values()) this.include(entry, mesh, material);
  }

  clear(): void {
    for (const id of this.ids) this.remove(id);
  }

  private include({ definition, light, shadows }: Placed, mesh: AbstractMesh, material: string): void {
    if (!definition.materials?.includes(material)) return;
    light.includedOnlyMeshes.push(mesh);
    shadows?.addShadowCaster(mesh, false);
  }

  private apply(entry: Placed): void {
    const { definition, light } = entry;
    light.diffuse = Color3.FromHexString(definition.color);
    light.specular = light.diffuse;
    light.intensity = definition.intensity;
    light.range = definition.range ?? Number.MAX_VALUE;
    light.setEnabled(definition.enabled ?? true);
    if (definition.position) light.position = vector(definition.position);
    if (definition.direction && !(light instanceof PointLight)) light.direction = vector(definition.direction).normalize();
    if (light instanceof SpotLight) light.angle = degToRad(definition.angle ?? 45);

    const wanted = !!definition.shadows && !(light instanceof PointLight);
    if (wanted && !entry.shadows) {
      entry.shadows = new ShadowGenerator(1024, light as SpotLight | DirectionalLight);
      entry.shadows.usePercentageCloserFiltering = true;
      entry.shadows.bias = 0.002;
      for (const mesh of light.includedOnlyMeshes) entry.shadows.addShadowCaster(mesh, false);
    } else if (!wanted && entry.shadows) {
      entry.shadows.dispose();
      entry.shadows = null;
    }
    // Drawn again only when the light changes: what it lights here does not move.
    const map = entry.shadows?.getShadowMap();
    if (map) map.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
  }

  private require(id: string): Placed {
    const entry = this.placed.get(id);
    if (!entry) throw new EngineError('invalid-config', `Unknown light "${id}". Lights: ${this.ids.join(', ') || 'none'}`);
    return entry;
  }
}
