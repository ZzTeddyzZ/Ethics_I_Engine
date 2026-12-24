import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import type { EnvironmentDefinition } from '../world';
import type { ShaderLighting } from './shaders/ShaderManager';
import { SunShadows } from './shadows';

export interface LevelEnvironment {
  readonly sun: DirectionalLight;
  readonly ambient: HemisphericLight;
  readonly shadows: SunShadows;
  /** The same light, for shaders that apply it themselves. */
  readonly lighting: ShaderLighting;
  dispose(): void;
}

/** Creates the sky, fog, lights and shadow map for a level. */
export function createEnvironment(
  definition: EnvironmentDefinition,
  scene: Scene,
): LevelEnvironment {
  const { sun: sunSettings, ambient, fog } = definition;
  const horizon = Color3.FromHexString(definition.skyHorizon);
  scene.clearColor = Color4.FromColor3(horizon, 1);
  scene.ambientColor = Color3.Black();
  if (fog) {
    scene.fogMode = Scene.FOGMODE_LINEAR;
    scene.fogColor = horizon;
    scene.fogStart = fog.start;
    scene.fogEnd = fog.end;
  } else {
    scene.fogMode = Scene.FOGMODE_NONE;
  }

  const sky = createSky(definition, scene);
  const fill = new HemisphericLight('ambient', Vector3.Up(), scene);
  fill.diffuse = Color3.FromHexString(ambient.sky);
  fill.groundColor = Color3.FromHexString(ambient.ground);
  fill.specular = Color3.Black();
  fill.intensity = ambient.intensity;

  const { x, y, z } = sunSettings.direction;
  const direction = new Vector3(x, y, z).normalize();
  const sun = new DirectionalLight('sun', direction, scene);
  sun.diffuse = Color3.FromHexString(sunSettings.color);
  sun.intensity = sunSettings.intensity;

  const shadows = new SunShadows(sun);
  return {
    sun,
    ambient: fill,
    shadows,
    lighting: {
      sunDirection: direction,
      sunColor: sun.diffuse.scale(sun.intensity),
      skyColor: fill.diffuse.scale(fill.intensity),
      groundColor: fill.groundColor.scale(fill.intensity),
    },
    dispose() {
      shadows.dispose();
      sun.dispose();
      fill.dispose();
      sky.dispose(false, true);
    },
  };
}

function createSky(definition: EnvironmentDefinition, scene: Scene): Mesh {
  const size = 256;
  const texture = new DynamicTexture('sky-texture', { width: 4, height: size }, scene, false);
  const context = texture.getContext() as CanvasRenderingContext2D;
  const gradient = context.createLinearGradient(0, 0, 0, size);
  // The sphere's texture runs from the bottom up. Everything at and below the
  // horizon matches the fog colour.
  gradient.addColorStop(0, definition.skyHorizon);
  gradient.addColorStop(0.5, definition.skyHorizon);
  gradient.addColorStop(0.8, definition.skyZenith);
  gradient.addColorStop(1, definition.skyZenith);
  context.fillStyle = gradient;
  context.fillRect(0, 0, 4, size);
  texture.update();

  const material = new StandardMaterial('sky', scene);
  material.disableLighting = true;
  material.emissiveTexture = texture;
  material.backFaceCulling = false;
  material.fogEnabled = false;

  const sky = CreateSphere('sky', { diameter: 300, segments: 16 }, scene);
  sky.material = material;
  sky.applyFog = false;
  sky.infiniteDistance = true;
  sky.isPickable = false;
  return sky;
}
