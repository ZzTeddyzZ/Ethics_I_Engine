/**
 * Shadows from the sun.
 *
 * One map: covers a square around the viewer and is redrawn only when they have
 * walked far enough, which is nearly free for still scenery.
 * Cascades: several maps at increasing distances, redrawn every frame. Sharper
 * nearby and further reaching, and much more expensive.
 */
import type { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { CascadedShadowGenerator } from '@babylonjs/core/Lights/Shadows/cascadedShadowGenerator';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { resolveConfig } from '../core/config';
import type { ReadonlyVec3 } from '../core/math';

export interface ShadowSettings {
  enabled: boolean;
  /** Pixels along each side of a map. */
  resolution: number;
  filter: 'hard' | 'low' | 'medium' | 'high';
  /** Raise to remove stripes on lit surfaces. Too much detaches shadows from objects. */
  bias: number;
  normalBias: number;
  /** 1 uses a single map around the viewer. 2 to 4 use cascades. */
  cascades: number;
  /** Metres from the viewer that have shadows. */
  distance: number;
  /** Moving objects cast shadows too. Redraws every map every frame. */
  moving: boolean;
}

export const DEFAULT_SHADOWS: Readonly<ShadowSettings> = {
  enabled: true, resolution: 4096, filter: 'medium', bias: 0.0008, normalBias: 0.02, cascades: 1, distance: 80, moving: false,
};

const QUALITY = { low: ShadowGenerator.QUALITY_LOW, medium: ShadowGenerator.QUALITY_MEDIUM, high: ShadowGenerator.QUALITY_HIGH };
/** The single map is redrawn after the viewer has moved this share of its reach. */
const REFOCUS = 0.2;

export class SunShadows {
  private current: ShadowSettings = { ...DEFAULT_SHADOWS };
  private generator: ShadowGenerator | null = null;
  private readonly casters = new Map<AbstractMesh, { moving: boolean }>();
  private focus: Vector3 | null = null;

  constructor(private readonly sun: DirectionalLight) {
    this.rebuild();
  }

  get settings(): Readonly<ShadowSettings> {
    return this.current;
  }

  get casterCount(): number {
    return this.generator?.getShadowMap()?.renderList?.length ?? 0;
  }

  configure(changes: Partial<ShadowSettings>): void {
    this.current = resolveConfig('shadows', this.current, changes, {
      resolution: [256, 8192], bias: [0, 0.1], normalBias: [0, 1], cascades: [1, 4], distance: [5, 1000],
    });
    this.rebuild();
  }

  add(mesh: AbstractMesh, moving: boolean): void {
    this.casters.set(mesh, { moving });
    if (!moving || this.current.moving) this.generator?.addShadowCaster(mesh, false);
  }

  remove(mesh: AbstractMesh): void {
    this.casters.delete(mesh);
    this.generator?.removeShadowCaster(mesh, false);
  }

  /** Redraws after something that does not normally move has changed. */
  refresh(): void {
    const map = this.generator?.getShadowMap();
    if (map && !this.everyFrame) map.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
  }

  /** Keeps a single map around the viewer. Call once per frame. */
  follow(viewer: ReadonlyVec3): void {
    if (!this.generator || this.current.cascades > 1) return;
    const reach = this.current.distance;
    if (this.focus && Math.hypot(viewer.x - this.focus.x, viewer.z - this.focus.z) < reach * REFOCUS) return;
    this.focus = new Vector3(viewer.x, 0, viewer.z);
    this.sun.position = this.focus.subtract(this.sun.direction.scale(100));
    this.refresh();
  }

  dispose(): void {
    this.generator?.dispose();
    this.generator = null;
    this.casters.clear();
  }

  private get everyFrame(): boolean {
    return this.current.cascades > 1 || this.current.moving;
  }

  private rebuild(): void {
    const { sun, current } = this;
    this.generator?.dispose();
    this.generator = null;
    this.focus = null;
    if (!current.enabled) return;

    const size = Math.min(current.resolution, sun.getEngine().getCaps().maxTextureSize);
    if (current.cascades > 1) {
      const cascaded = new CascadedShadowGenerator(size, sun);
      cascaded.numCascades = current.cascades;
      cascaded.shadowMaxZ = current.distance;
      cascaded.lambda = 0.75;
      cascaded.stabilizeCascades = true;
      this.generator = cascaded;
    } else {
      sun.autoUpdateExtends = false;
      sun.shadowFrustumSize = current.distance * 2;
      sun.shadowMinZ = 1;
      sun.shadowMaxZ = 260;
      this.generator = new ShadowGenerator(size, sun);
    }
    if (current.filter !== 'hard') {
      this.generator.usePercentageCloserFiltering = true;
      this.generator.filteringQuality = QUALITY[current.filter];
    }
    this.generator.bias = current.bias;
    this.generator.normalBias = current.normalBias;
    for (const [mesh, { moving }] of this.casters) {
      if (!moving || current.moving) this.generator.addShadowCaster(mesh, false);
    }
    const map = this.generator.getShadowMap();
    if (map) map.refreshRate = this.everyFrame ? RenderTargetTexture.REFRESHRATE_RENDER_ONEVERYFRAME : RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
  }
}
