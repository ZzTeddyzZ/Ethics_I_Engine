import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateLines } from '@babylonjs/core/Meshes/Builders/linesBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { ReadonlyVec3 } from '../core/math';
import type { ShaderValue, ShaderValues } from '../core/shaderValues';
import type { FrameInfo, System } from '../core/System';
import type { HexColor } from '../world';
import type { RenderSystem } from './RenderSystem';
import type { ShaderInstance } from './shaders/ShaderManager';

/** A small glowing sphere that code can move, e.g. to show a projectile. */
export interface Marker {
  move(position: ReadonlyVec3): void;
  dispose(): void;
}

interface Effect {
  readonly mesh: Mesh;
  age: number;
  readonly seconds: number;
  animate?(progress: number): void;
}

/** Oldest effects are dropped beyond this, to bound cost during heavy fire. */
const MAX_EFFECTS = 160;

/** Short-lived visuals: tracers, impacts and blasts. */
export class EffectsSystem implements System {
  readonly id = 'effects';
  private readonly effects: Effect[] = [];
  private readonly materials = new Map<HexColor, StandardMaterial>();
  private readonly markers = new Set<Mesh>();
  /** Glowing materials, one per use and colour. */
  private readonly shaders = new Map<string, ShaderInstance>();

  constructor(private readonly renderer: RenderSystem) {}

  get activeCount(): number {
    return this.effects.length + this.markers.size;
  }

  tracer(from: ReadonlyVec3, to: ReadonlyVec3, color: HexColor, seconds = 0.07): void {
    const points = [new Vector3(from.x, from.y, from.z), new Vector3(to.x, to.y, to.z)];
    const mesh = CreateLines('tracer', { points }, this.renderer.scene);
    mesh.color = Color3.FromHexString(color);
    this.add({ mesh: mesh as unknown as Mesh, age: 0, seconds });
  }

  flash(point: ReadonlyVec3, color: HexColor, size = 0.14, seconds = 0.18): void {
    const mesh = CreateBox('flash', { size }, this.renderer.scene);
    this.place(mesh, point, color);
    mesh.rotation.set(0.7, 0.7, 0);
    this.add({ mesh, age: 0, seconds, animate: (t) => mesh.scaling.setAll(1 - t * 0.8) });
  }

  /** A shell of light that swells and fades, drawn with the Fresnel shader. */
  blast(point: ReadonlyVec3, radius: number, color: HexColor, seconds = 0.35): void {
    const mesh = CreateSphere('blast', { diameter: 2, segments: 16 }, this.renderer.scene);
    this.place(mesh, point, color);
    mesh.material = this.shader(`blast ${color}`, 'fresnel', {
      coreColor: color, rimColor: color, coreOpacity: 0.45, power: 1.4, intensity: 3, pulse: 0,
    }).drawn;
    const parameters: Record<string, ShaderValue> = { opacity: 1 };
    mesh.metadata = { parameters };
    this.add({
      mesh,
      age: 0,
      seconds,
      animate: (t) => {
        mesh.scaling.setAll(radius * (0.3 + 0.7 * t));
        parameters.opacity = 1 - t;
      },
    });
  }

  createMarker(color: HexColor, radius: number): Marker {
    const mesh = CreateSphere('marker', { diameter: radius * 2, segments: 6 }, this.renderer.scene);
    this.place(mesh, { x: 0, y: -1000, z: 0 }, color);
    mesh.material = this.shader(`marker ${color}`, 'pulse', {
      baseColor: color, glowColor: color, intensity: 4, speed: 6, pulse: 0.35, bands: 0,
    }).drawn;
    this.markers.add(mesh);
    return {
      move: (p) => void mesh.position.set(p.x, p.y, p.z),
      dispose: () => {
        this.markers.delete(mesh);
        mesh.dispose();
      },
    };
  }

  update({ delta }: FrameInfo): void {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const effect = this.effects[i];
      effect.age += delta;
      const progress = effect.age / effect.seconds;
      if (progress >= 1) {
        effect.mesh.dispose();
        this.effects.splice(i, 1);
      } else {
        effect.animate?.(progress);
      }
    }
  }

  dispose(): void {
    for (const effect of this.effects.splice(0)) effect.mesh.dispose();
    for (const mesh of this.markers) mesh.dispose();
    this.markers.clear();
    for (const material of this.materials.values()) material.dispose();
    this.materials.clear();
    for (const shader of this.shaders.values()) shader.dispose();
    this.shaders.clear();
  }

  private shader(key: string, id: string, parameters: ShaderValues): ShaderInstance {
    let shader = this.shaders.get(key);
    if (!shader) {
      shader = this.renderer.shaders.create(id, { name: key, parameters });
      this.shaders.set(key, shader);
    }
    return shader;
  }

  private add(effect: Effect): void {
    effect.mesh.isPickable = false;
    effect.animate?.(0);
    this.effects.push(effect);
    if (this.effects.length > MAX_EFFECTS) this.effects.shift()!.mesh.dispose();
  }

  private place(mesh: Mesh, point: ReadonlyVec3, color: HexColor): void {
    let material = this.materials.get(color);
    if (!material) {
      material = new StandardMaterial(`effect-${color}`, this.renderer.scene);
      material.disableLighting = true;
      material.emissiveColor = Color3.FromHexString(color);
      this.materials.set(color, material);
    }
    mesh.material = material;
    mesh.position.set(point.x, point.y, point.z);
    mesh.isPickable = false;
  }
}
