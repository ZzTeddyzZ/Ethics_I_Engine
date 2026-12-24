import { Engine } from '@babylonjs/core/Engines/engine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { resolveConfig } from '../core/config';
import { EngineError } from '../core/errors';
import { degToRad, type ReadonlyVec3 } from '../core/math';
import { Signal } from '../core/Signal';
import type { FrameInfo, System, SystemContext } from '../core/System';
import { projectPoint, type CameraPose } from './CameraPose';
import { LightRig } from './lights';
import type { MaterialLibrary } from './MaterialLibrary';
import { PostProcessing } from './PostProcessing';
import { QUALITY_PROFILES, type QualityProfile, type QualitySettings } from './quality';
import { Reflections } from './reflections';
import { RenderDiagnostics } from './RenderDiagnostics';
import { SHADER_LIBRARY } from './shaders/library';
import { ShaderManager } from './shaders/ShaderManager';
import type { SunShadows } from './shadows';
import { TextureLibrary } from './textures';

export interface RenderConfig {
  /** Vertical field of view in degrees. */
  fieldOfView: number;
  nearPlane: number;
  farPlane: number;
  /** Upper limit on device pixels per CSS pixel, to bound cost on dense displays. */
  maxPixelRatio: number;
  antialias: boolean;
  /** Graphics profile to start with. */
  quality: QualityProfile;
}

export const DEFAULT_RENDER: Readonly<RenderConfig> = {
  fieldOfView: 70,
  nearPlane: 0.05,
  farPlane: 400,
  maxPixelRatio: 1.5,
  antialias: true,
  quality: 'medium',
};

/** Everything built around a Babylon.js scene. Exists from initialization until disposal. */
interface RenderServices {
  readonly textures: TextureLibrary;
  readonly shaders: ShaderManager;
  readonly lights: LightRig;
  readonly post: PostProcessing;
  readonly reflections: Reflections;
  readonly diagnostics: RenderDiagnostics;
}

/**
 * Owns the canvas, the Babylon.js engine and scene, the first-person camera, and
 * the services that games use to control how things look.
 */
export class RenderSystem implements System {
  readonly id = 'render';
  readonly canvas: HTMLCanvasElement;
  readonly onContextLost = new Signal();
  readonly onContextRestored = new Signal();

  private config: RenderConfig;
  private babylon: Engine | null = null;
  private activeScene: Scene | null = null;
  private camera: FreeCamera | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private needsResize = false;
  private services: RenderServices | null = null;
  private qualityName: QualityProfile | 'custom';
  private qualitySettings: QualitySettings;
  /** Materials of the level being drawn. Null when there is no level. */
  materials: MaterialLibrary | null = null;
  /** Sun shadows of the level being drawn. */
  private sunShadows: SunShadows | null = null;

  constructor(
    private readonly container: HTMLElement,
    /** Supplies the view to draw, read once per frame. */
    private readonly view: () => CameraPose,
    config: Partial<RenderConfig> = {},
  ) {
    this.config = this.resolve(config);
    this.qualityName = this.config.quality;
    this.qualitySettings = QUALITY_PROFILES[this.config.quality];
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'ethics-canvas';
    this.canvas.tabIndex = -1;
  }

  /**
   * Babylon.js scene, for renderer-specific extensions. Code that uses it is
   * tied to this renderer, so prefer engine interfaces where one exists.
   */
  get scene(): Scene {
    if (!this.activeScene) {
      throw new EngineError('invalid-lifecycle', 'The scene is available only after initialization');
    }
    return this.activeScene;
  }

  private get ready(): RenderServices {
    if (!this.services) {
      throw new EngineError('invalid-lifecycle', 'Rendering services are available only after initialization');
    }
    return this.services;
  }

  get textures(): TextureLibrary {
    return this.ready.textures;
  }

  get shaders(): ShaderManager {
    return this.ready.shaders;
  }

  get lights(): LightRig {
    return this.ready.lights;
  }

  get post(): PostProcessing {
    return this.ready.post;
  }

  get reflections(): Reflections {
    return this.ready.reflections;
  }

  get diagnostics(): RenderDiagnostics {
    return this.ready.diagnostics;
  }

  get shadows(): SunShadows | null {
    return this.sunShadows;
  }

  set shadows(shadows: SunShadows | null) {
    this.sunShadows = shadows;
    shadows?.configure(this.qualitySettings.shadows);
  }

  /** The profile in use, or 'custom' once any part of it has been changed. */
  get quality(): { readonly profile: QualityProfile | 'custom'; readonly settings: Readonly<QualitySettings> } {
    return { profile: this.qualityName, settings: this.qualitySettings };
  }

  setQuality(profile: QualityProfile): void {
    this.qualityName = profile;
    this.applyQuality(QUALITY_PROFILES[profile]);
  }

  /** Changes individual settings, whatever profile they started from. */
  adjustQuality(changes: Partial<QualitySettings>): void {
    const { shadows, post } = this.qualitySettings;
    this.qualityName = 'custom';
    this.applyQuality(
      { ...this.qualitySettings, ...changes, shadows: { ...shadows, ...changes.shadows }, post: { ...post, ...changes.post } },
      changes,
    );
  }

  /** `changed` limits the work to parts that differ. */
  private applyQuality(settings: QualitySettings, changed: Partial<QualitySettings> = settings): void {
    this.qualitySettings = settings;
    if (changed.shadows) this.sunShadows?.configure(settings.shadows);
    if (changed.post) this.services?.post.configure(settings.post);
    this.applyConfig();
  }

  get settings(): Readonly<RenderConfig> {
    return this.config;
  }

  initialize({ logger }: SystemContext): void {
    this.container.prepend(this.canvas);
    if (!Engine.isSupported()) {
      throw new EngineError('webgl-unavailable', 'This browser or device does not provide WebGL.');
    }
    this.babylon = new Engine(this.canvas, this.config.antialias, {
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
    this.babylon.onContextLostObservable.add(() => {
      logger.warn('WebGL context lost');
      this.onContextLost.emit();
    });
    this.babylon.onContextRestoredObservable.add(() => {
      logger.info('WebGL context restored');
      this.onContextRestored.emit();
    });

    // Matches the simulation's left-handed, Y-up convention.
    const scene = new Scene(this.babylon);
    this.activeScene = scene;
    // The engine does its own aiming and picking, so skip Babylon's pointer work.
    scene.skipPointerMovePicking = true;
    scene.detachControl();
    this.camera = new FreeCamera('first-person', Vector3.Zero(), scene);
    this.camera.inputs.clear();
    const textures = new TextureLibrary(scene);
    const shaders = new ShaderManager(scene, {
      resolveTexture: (ref, failed) => {
        if (ref === 'white' || ref === 'noise') return textures[ref];
        if ('url' in ref) return textures.file(ref.url, failed);
        return this.materials?.baseTexture(ref.material) ?? textures.white;
      },
    });
    for (const definition of SHADER_LIBRARY) shaders.register(definition);
    shaders.onStatus.subscribe(({ id, stage, failedAt, error }) => {
      if (stage === 'failed') logger.error(`shader "${id}" failed at ${failedAt}: ${error}`);
      else if (failedAt) logger.warn(`shader "${id}", ${failedAt}: ${error}`);
    });
    this.services = {
      textures, shaders, lights: new LightRig(scene), post: new PostProcessing(scene),
      reflections: new Reflections(scene), diagnostics: new RenderDiagnostics(this.babylon, scene),
    };
    this.applyQuality(this.qualitySettings);

    this.resizeObserver = new ResizeObserver(() => {
      this.needsResize = true;
    });
    this.resizeObserver.observe(this.container);
  }

  /** Where a world point appears over the canvas, in CSS pixels, or null. */
  project(point: ReadonlyVec3): { x: number; y: number; depth: number } | null {
    const { clientWidth, clientHeight } = this.canvas;
    return projectPoint(point, this.view(), degToRad(this.config.fieldOfView), clientWidth, clientHeight);
  }

  configure(changes: Partial<RenderConfig>): void {
    this.config = this.resolve({ ...this.config, ...changes });
    this.applyConfig();
  }

  /** Advances shader animation and keeps the shadow map around the viewer. */
  update({ delta }: FrameInfo): void {
    this.services?.shaders.update(delta);
    this.sunShadows?.follow(this.view().position);
  }

  render(): void {
    const { babylon, camera, activeScene } = this;
    if (!babylon || !camera || !activeScene) return;
    // Resizing clears the canvas, so do it in the frame that redraws it.
    if (this.needsResize || this.pixelRatioChanged()) {
      this.needsResize = false;
      this.applyPixelRatio();
    }

    const { position, yaw, pitch } = this.view();
    camera.position.set(position.x, position.y, position.z);
    camera.rotation.set(pitch, yaw, 0);

    babylon.beginFrame();
    activeScene.render();
    babylon.endFrame();
  }

  dispose(): void {
    this.resizeObserver?.disconnect();
    if (this.services) {
      const { diagnostics, post, reflections, lights, shaders, textures } = this.services;
      for (const service of [diagnostics, post, reflections, shaders, textures]) service.dispose();
      lights.clear();
      this.services = null;
    }
    this.activeScene?.dispose();
    this.babylon?.dispose();
    this.canvas.remove();
    this.resizeObserver = null;
    this.activeScene = null;
    this.babylon = null;
    this.camera = null;
    this.onContextLost.clear();
    this.onContextRestored.clear();
  }

  private get scaling(): number {
    const ratio = Math.min(window.devicePixelRatio || 1, this.config.maxPixelRatio);
    return 1 / (ratio * this.qualitySettings.resolutionScale);
  }

  /** Moving a window between displays changes the ratio without resizing the element. */
  private pixelRatioChanged(): boolean {
    return Math.abs((this.babylon?.getHardwareScalingLevel() ?? 0) - this.scaling) > 1e-6;
  }

  private applyPixelRatio(): void {
    this.babylon?.setHardwareScalingLevel(this.scaling);
    this.babylon?.resize();
  }

  private applyConfig(): void {
    if (!this.camera) return;
    this.camera.fov = degToRad(this.config.fieldOfView);
    this.camera.minZ = this.config.nearPlane;
    this.camera.maxZ = Math.min(this.config.farPlane, this.qualitySettings.drawDistance);
    this.applyPixelRatio();
  }

  private resolve(config: Partial<RenderConfig>): RenderConfig {
    return resolveConfig('render', DEFAULT_RENDER, config, {
      fieldOfView: [30, 130],
      nearPlane: [0.001, 10],
      farPlane: [1, 100000],
      maxPixelRatio: [0.25, 4],
    });
  }
}
