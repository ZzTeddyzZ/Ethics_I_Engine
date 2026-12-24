import type { Material } from '@babylonjs/core/Materials/material';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Scene } from '@babylonjs/core/scene';
import { EngineError } from '../core/errors';
import type { MaterialDefinition, SurfaceDefinition } from '../world';
import { PATTERNS } from './patterns';
import type { ShaderInstance, ShaderManager } from './shaders/ShaderManager';
import type { TextureLibrary } from './textures';

export interface LibraryMaterial {
  /** What meshes should be given. Read it again after a shader has failed. */
  readonly material: Material;
  /** Metres per texture repeat, or null when the texture is fitted to each face. */
  readonly tile: number | null;
  readonly kind: 'matte' | 'surface' | 'shader';
  readonly castsShadows: boolean;
  /** Present for materials drawn with a shader. */
  readonly shader?: ShaderInstance;
}

/** Creates and owns the materials used by a level. Each is built on first use and then shared. */
export class MaterialLibrary {
  private readonly built = new Map<string, LibraryMaterial>();
  private readonly painted = new Map<string, DynamicTexture>();
  private readonly definitions: Map<string, MaterialDefinition>;

  constructor(
    private readonly scene: Scene,
    definitions: Readonly<Record<string, MaterialDefinition>>,
    private readonly textures: TextureLibrary,
    private readonly shaders: ShaderManager,
  ) {
    this.definitions = new Map(Object.entries(definitions));
  }

  /** Adds a material at run time. An existing one of that name must not have been used yet. */
  define(name: string, definition: MaterialDefinition): void {
    if (this.built.has(name)) throw new EngineError('invalid-config', `Material "${name}" is already in use`);
    this.definitions.set(name, definition);
  }

  definition(name: string): MaterialDefinition {
    const definition = this.definitions.get(name);
    if (!definition) throw new EngineError('invalid-level', `Unknown material "${name}"`);
    return definition;
  }

  get names(): string[] {
    return [...this.definitions.keys()];
  }

  /** How many materials have been built, out of those defined. */
  get builtCount(): number {
    return this.built.size;
  }

  get(name: string): LibraryMaterial {
    let entry = this.built.get(name);
    if (!entry) {
      entry = this.build(name, this.definition(name));
      this.built.set(name, entry);
    }
    return entry;
  }

  /** The base colour texture of a material, for shaders that draw the same surface. */
  baseTexture(name: string): BaseTexture {
    const { surface, pattern } = this.definition(name);
    return surface?.maps?.base ? this.textures.file(surface.maps.base) : this.paint(name, pattern ?? 'plain');
  }

  /** Changes a physically based material while it is in use. */
  adjust(name: string, changes: Partial<SurfaceDefinition> & { color?: string }): void {
    const definition = this.definition(name);
    const { material } = this.get(name);
    if (!definition.surface || !(material instanceof PBRMaterial)) {
      throw new EngineError('invalid-config', `Material "${name}" is not physically based`);
    }
    const { color, ...surface } = changes;
    const next: MaterialDefinition = { ...definition, color: color ?? definition.color, surface: { ...definition.surface, ...surface } };
    this.definitions.set(name, next);
    this.applySurface(material, next.surface!);
    if (color) {
      const texture = this.painted.get(name);
      const style = PATTERNS[next.pattern ?? 'plain'];
      if (texture) style.paint(texture.getContext() as CanvasRenderingContext2D, style.resolution, next);
      texture?.update();
    }
  }

  dispose(): void {
    for (const entry of this.built.values()) {
      if (entry.shader) entry.shader.dispose();
      else entry.material.dispose(false, false);
    }
    for (const texture of this.painted.values()) texture.dispose();
    this.built.clear();
    this.painted.clear();
  }

  private build(name: string, definition: MaterialDefinition): LibraryMaterial {
    const tile = PATTERNS[definition.pattern ?? 'plain'].tile;
    if (definition.shader) {
      const shader = this.shaders.create(definition.shader.id, {
        name, parameters: definition.shader.parameters, indoor: definition.indoor,
      });
      // The getter picks up the fallback if the shader turns out not to compile.
      return { get material() { return shader.drawn; }, tile, kind: 'shader', castsShadows: !shader.definition.blend || shader.definition.blend === 'opaque', shader };
    }
    if (definition.surface) {
      return { material: this.createSurface(name, definition, definition.surface, tile), tile, kind: 'surface', castsShadows: (definition.surface.opacity ?? 1) > 0.5 };
    }
    const material = new StandardMaterial(name, this.scene);
    material.diffuseTexture = this.paint(name, definition.pattern ?? 'plain');
    material.specularColor = new Color3(0.06, 0.06, 0.06);
    material.specularPower = 24;
    return { material, tile, kind: 'matte', castsShadows: true };
  }

  private paint(name: string, pattern: NonNullable<MaterialDefinition['pattern']>): DynamicTexture {
    const known = this.painted.get(name);
    if (known) return known;
    const style = PATTERNS[pattern];
    const texture = new DynamicTexture(`${name}-texture`, style.resolution, this.scene, true);
    style.paint(texture.getContext() as CanvasRenderingContext2D, style.resolution, this.definition(name));
    texture.update();
    texture.wrapU = Texture.WRAP_ADDRESSMODE;
    texture.wrapV = Texture.WRAP_ADDRESSMODE;
    // Keeps floor markings legible at the grazing angles a first-person view produces.
    texture.anisotropicFilteringLevel = 8;
    this.painted.set(name, texture);
    return texture;
  }

  private createSurface(name: string, definition: MaterialDefinition, surface: SurfaceDefinition, tile: number | null): PBRMaterial {
    const { textures } = this;
    const { maps = {}, relief, reliefDepth = 0.5, reliefSize = 1 } = surface;
    const material = new PBRMaterial(name, this.scene);
    material.albedoTexture = this.baseTexture(name);
    // Lights fade by their range, as they do on plain materials.
    material.usePhysicalLightFalloff = false;
    if (definition.indoor) material.environmentIntensity = 0;

    const scaled = (texture: Texture): Texture => {
      // Shared textures keep their own scale, so each material scales a copy of the reference.
      const copy = texture.clone();
      copy.uScale = copy.vScale = (tile ?? 1) / reliefSize;
      return copy;
    };
    if (maps.normal) material.bumpTexture = textures.file(maps.normal);
    else if (relief) material.bumpTexture = scaled(textures.normal(relief, reliefDepth));
    if (maps.orm ?? relief) {
      material.metallicTexture = maps.orm ? textures.file(maps.orm) : scaled(textures.orm(relief!, reliefDepth));
      material.useRoughnessFromMetallicTextureAlpha = false;
      material.useRoughnessFromMetallicTextureGreen = true;
      material.useMetallnessFromMetallicTextureBlue = true;
      material.useAmbientOcclusionFromMetallicTextureRed = true;
    }
    if (maps.emission) material.emissiveTexture = textures.file(maps.emission);
    this.applySurface(material, surface);
    return material;
  }

  /** The values that can change while the material is in use. */
  private applySurface(material: PBRMaterial, surface: SurfaceDefinition): void {
    const { opacity = 1, emission, emissionStrength = 1, coat = 0 } = surface;
    material.metallic = surface.metallic;
    material.roughness = surface.roughness;
    material.alpha = opacity;
    material.transparencyMode = opacity < 1 ? PBRMaterial.PBRMATERIAL_ALPHABLEND : PBRMaterial.PBRMATERIAL_OPAQUE;
    material.emissiveColor = emission ? Color3.FromHexString(emission).toLinearSpace() : Color3.Black();
    material.emissiveIntensity = emissionStrength;
    material.clearCoat.isEnabled = coat > 0;
    material.clearCoat.intensity = coat;
    material.clearCoat.roughness = 0.08;
  }
}
