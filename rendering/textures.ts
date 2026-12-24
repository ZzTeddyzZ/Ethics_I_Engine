/** Textures that are shared: generated ones, and image files cached by address. */
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import type { Scene } from '@babylonjs/core/scene';
import type { SurfaceDefinition } from '../world';

export type Relief = NonNullable<SurfaceDefinition['relief']>;
const SIZE = 256;

/** Value noise from 0 to 1 that repeats after `period` cells in each direction. */
function tilingNoise(periodU: number, periodV: number, seed: number): (u: number, v: number) => number {
  const cell = (x: number, y: number): number => {
    const n = Math.imul(((x % periodU) + periodU) % periodU, 374761393) + Math.imul(((y % periodV) + periodV) % periodV, 668265263) + seed * 1442695041;
    const mixed = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((mixed ^ (mixed >>> 16)) >>> 0) / 4294967295;
  };
  const smooth = (t: number): number => t * t * (3 - 2 * t);
  return (u, v) => {
    const x = u * periodU;
    const y = v * periodV;
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [s, t] = [smooth(x - i), smooth(y - j)];
    const top = cell(i, j) * (1 - s) + cell(i + 1, j) * s;
    const bottom = cell(i, j + 1) * (1 - s) + cell(i + 1, j + 1) * s;
    return top * (1 - t) + bottom * t;
  };
}

/** Heights from 0 to 1 over one repeat of a relief. */
export function heightField(relief: Relief, size = SIZE): Float32Array {
  const heights = new Float32Array(size * size);
  const coarse = tilingNoise(8, 8, 1);
  const fine = tilingNoise(48, 48, 2);
  const streaks = tilingNoise(3, 128, 3);
  const grain = tilingNoise(4, 64, 4);
  const at: Record<Relief, (u: number, v: number) => number> = {
    grain: (u, v) => {
      const pit = coarse(u + 0.37, v + 0.11);
      return 0.45 * coarse(u, v) + 0.55 * fine(u, v) - (pit > 0.86 ? (pit - 0.86) * 4 : 0);
    },
    brushed: (u, v) => 0.5 + 0.5 * (streaks(u, v) - 0.5),
    planks: (u, v) => {
      const across = (v * 4) % 1;
      const gap = Math.min(across, 1 - across) < 0.02 ? 0 : 1;
      return gap * (0.75 + 0.25 * grain(u, v));
    },
    bumps: (u, v) => {
      const x = ((u * 16) % 1) - 0.5;
      const y = ((v * 16) % 1) - 0.5;
      return Math.max(0, 1 - Math.hypot(x, y) * 2.6);
    },
    ripples: (u, v) =>
      0.5 + 0.25 * Math.sin((u * 3 + v) * Math.PI * 2 + coarse(u, v) * 3) + 0.25 * Math.sin((v * 4 - u) * Math.PI * 2 + coarse(v, u) * 3),
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) heights[y * size + x] = Math.min(1, Math.max(0, at[relief](x / size, y / size)));
  }
  return heights;
}

/** A tangent-space normal map from heights. `depth` runs from 0 to 1. */
export function normalPixels(heights: Float32Array, size: number, depth: number): Uint8Array {
  const pixels = new Uint8Array(size * size * 4);
  const height = (x: number, y: number): number => heights[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (height(x - 1, y) - height(x + 1, y)) * depth * 5;
      const dy = (height(x, y - 1) - height(x, y + 1)) * depth * 5;
      const length = Math.hypot(dx, dy, 1);
      pixels.set([((dx / length) * 0.5 + 0.5) * 255, ((dy / length) * 0.5 + 0.5) * 255, ((1 / length) * 0.5 + 0.5) * 255, 255], (y * size + x) * 4);
    }
  }
  return pixels;
}

/** Occlusion, roughness and metallic channels: low places are darker and slightly rougher. */
export function ormPixels(heights: Float32Array, size: number, depth: number): Uint8Array {
  const pixels = new Uint8Array(size * size * 4);
  heights.forEach((height, i) => pixels.set([255 * (1 - depth * 0.7 * (1 - height)), 255 * (1 - depth * 0.15 * height), 255, 255], i * 4));
  return pixels;
}

export class TextureLibrary {
  private readonly cache = new Map<string, Texture>();

  constructor(private readonly scene: Scene) {}

  /** How many distinct textures are held. */
  get size(): number {
    return this.cache.size;
  }

  get white(): Texture {
    return this.generate('white', () => ({ pixels: new Uint8Array([255, 255, 255, 255]), size: 1 }));
  }

  get noise(): Texture {
    return this.generate('noise', () => {
      const heights = heightField('grain');
      const pixels = new Uint8Array(SIZE * SIZE * 4);
      heights.forEach((height, i) => pixels.fill(height * 255, i * 4, i * 4 + 3).fill(255, i * 4 + 3, i * 4 + 4));
      return { pixels, size: SIZE };
    });
  }

  normal(relief: Relief, depth: number): Texture {
    return this.generate(`normal:${relief}:${depth}`, () => ({ pixels: normalPixels(heightField(relief), SIZE, depth), size: SIZE }));
  }

  orm(relief: Relief, depth: number): Texture {
    return this.generate(`orm:${relief}:${depth}`, () => ({ pixels: ormPixels(heightField(relief), SIZE, depth), size: SIZE }));
  }

  /** An image file. The same address is loaded once, however many materials use it. */
  file(url: string, failed: (message: string) => void = () => {}): Texture {
    const known = this.cache.get(url);
    if (known) return known;
    const texture = new Texture(url, this.scene, {
      onError: (message) => failed(`could not load texture "${url.slice(0, 80)}"${message ? `: ${message}` : ''}`),
    });
    this.cache.set(url, texture);
    return texture;
  }

  dispose(): void {
    for (const texture of this.cache.values()) texture.dispose();
    this.cache.clear();
  }

  private generate(key: string, paint: () => { pixels: Uint8Array; size: number }): Texture {
    const known = this.cache.get(key);
    if (known) return known;
    const { pixels, size } = paint();
    const texture = RawTexture.CreateRGBATexture(pixels, size, size, this.scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
    texture.name = key;
    texture.wrapU = Texture.WRAP_ADDRESSMODE;
    texture.wrapV = Texture.WRAP_ADDRESSMODE;
    texture.anisotropicFilteringLevel = 8;
    this.cache.set(key, texture);
    return texture;
  }
}
