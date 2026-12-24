/**
 * Image-based light: what physically based surfaces reflect, and the soft light
 * they receive from all around.
 *
 * Every source goes through the same HDR loader. A painted panorama is encoded
 * as a Radiance .hdr file in memory, so a game that supplies a photographed one
 * uses exactly the path that is exercised here.
 */
import { HDRFiltering } from '@babylonjs/core/Materials/Textures/Filtering/hdrFiltering';
import { HDRCubeTexture } from '@babylonjs/core/Materials/Textures/hdrCubeTexture';
import type { Scene } from '@babylonjs/core/scene';
import { dot, normalize, vec3 } from '../core/math';
import type { EnvironmentDefinition, PanoramaDefinition } from '../world';

export interface HdrImage {
  readonly width: number;
  readonly height: number;
  /** Linear red, green and blue, row by row from the top. */
  readonly data: Float32Array;
}

export type ReflectionSource = PanoramaDefinition | { readonly url: string };

const linear = (hex: string): [number, number, number] => {
  const channel = (i: number): number => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2;
  return [channel(1), channel(3), channel(5)];
};

export function paintPanorama(panorama: PanoramaDefinition, width = 128): HdrImage {
  const height = width / 2;
  const data = new Float32Array(width * height * 3);
  const [zenith, horizon, ground] = [panorama.zenith, panorama.horizon, panorama.ground].map(linear);
  const lamps = (panorama.lamps ?? []).map((lamp) => ({
    direction: normalize(lamp.direction),
    color: linear(lamp.color).map((value) => value * lamp.strength),
    edge: Math.cos((lamp.size * Math.PI) / 360),
  }));
  for (let y = 0; y < height; y++) {
    const polar = ((y + 0.5) / height) * Math.PI;
    for (let x = 0; x < width; x++) {
      const around = ((x + 0.5) / width - 0.5) * Math.PI * 2;
      const direction = vec3(Math.sin(polar) * Math.cos(around), Math.cos(polar), Math.sin(polar) * Math.sin(around));
      const up = Math.max(0, direction.y) ** 0.6;
      const lamp = lamps.find((candidate) => dot(direction, candidate.direction) >= candidate.edge);
      const color = lamp
        ? lamp.color
        : direction.y < 0
          ? ground
          : zenith.map((value, i) => horizon[i] + (value - horizon[i]) * up);
      data.set(color, (y * width + x) * 3);
    }
  }
  return { width, height, data };
}

/** Encodes an image as an uncompressed Radiance .hdr file. */
export function encodeHdr({ width, height, data }: HdrImage): Uint8Array {
  const header = new TextEncoder().encode(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${height} +X ${width}\n`);
  const file = new Uint8Array(header.length + width * height * 4);
  file.set(header);
  for (let i = 0; i < width * height; i++) {
    const brightest = Math.max(data[i * 3], data[i * 3 + 1], data[i * 3 + 2]);
    if (brightest < 1e-32) continue;
    const exponent = Math.ceil(Math.log2(brightest) + 1e-6);
    const scale = 255.999 / 2 ** exponent;
    file.set([data[i * 3] * scale, data[i * 3 + 1] * scale, data[i * 3 + 2] * scale, exponent + 128], header.length + i * 4);
  }
  return file;
}

function toDataUrl(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return `data:application/octet-stream;base64,${btoa(text)}`;
}

/** A panorama that matches a level's own sky and sun. */
export function skyPanorama({ skyZenith, skyHorizon, sun, ambient }: EnvironmentDefinition): PanoramaDefinition {
  const { x, y, z } = sun.direction;
  return {
    zenith: skyZenith, horizon: skyHorizon, ground: ambient.ground,
    lamps: [{ direction: vec3(-x, -y, -z), color: sun.color, strength: 14 * sun.intensity, size: 9 }],
  };
}

export class Reflections {
  /** Name of the environment in use, 'none', or the one being loaded. */
  current = 'none';
  /** Set when the last environment could not be loaded. */
  error: string | null = null;
  private texture: HDRCubeTexture | null = null;
  private request = 0;
  private loadMs: number | null = null;

  constructor(
    private readonly scene: Scene,
    private readonly faceSize = 64,
  ) {}

  /** Milliseconds the last environment took to load and filter. */
  get lastLoadMs(): number | null {
    return this.loadMs;
  }

  get intensity(): number {
    return this.scene.environmentIntensity;
  }

  set intensity(value: number) {
    this.scene.environmentIntensity = value;
  }

  /** Switches environment. The old one stays until the new one is ready. */
  async use(name: string, source: ReflectionSource | null): Promise<void> {
    const request = ++this.request;
    this.current = name;
    this.error = null;
    if (!source) {
      this.replace(null);
      return;
    }
    const started = performance.now();
    try {
      const texture = await this.load('url' in source ? source.url : toDataUrl(encodeHdr(paintPanorama(source))));
      if (request !== this.request || this.scene.isDisposed) {
        texture.dispose();
        return;
      }
      this.loadMs = performance.now() - started;
      this.replace(texture);
    } catch (cause) {
      if (request !== this.request) return;
      this.error = `could not load environment "${name}": ${cause instanceof Error ? cause.message : String(cause)}`;
      this.current = 'none';
      this.replace(null);
    }
  }

  dispose(): void {
    this.request++;
    this.replace(null);
  }

  private async load(url: string): Promise<HDRCubeTexture> {
    const texture = await new Promise<HDRCubeTexture>((resolve, reject) => {
      const created: HDRCubeTexture = new HDRCubeTexture(url, this.scene, this.faceSize, false, true, false, false, () => resolve(created), (message) =>
        reject(new Error(message ?? 'the file could not be read')),
      );
    });
    // Blurred copies for rougher surfaces. Fewer samples than Babylon's default,
    // which takes seconds on slow hardware and looks the same at this size.
    const filter = new HDRFiltering(this.scene.getEngine());
    filter.quality = 64;
    await filter.prefilter(texture);
    return texture;
  }

  private replace(texture: HDRCubeTexture | null): void {
    this.scene.environmentTexture = texture;
    this.texture?.dispose();
    this.texture = texture;
  }
}
