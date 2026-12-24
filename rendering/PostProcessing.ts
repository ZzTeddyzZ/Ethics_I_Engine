/**
 * Effects applied to the finished picture. Each can be used alone. With all of
 * them off, no extra pass is drawn and materials write straight to the screen.
 */
import { ColorCurves } from '@babylonjs/core/Materials/colorCurves';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline';
import { SSAO2RenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/ssao2RenderingPipeline';
import '@babylonjs/core/PostProcesses/RenderPipeline/postProcessRenderPipelineManagerSceneComponent';
import '@babylonjs/core/Rendering/depthRendererSceneComponent';
import '@babylonjs/core/Rendering/geometryBufferRendererSceneComponent';
import '@babylonjs/core/Engines/Extensions/engine.multiRender';
import type { Scene } from '@babylonjs/core/scene';
import { resolveConfig } from '../core/config';

export interface PostSettings {
  toneMapping: 'none' | 'standard' | 'aces' | 'neutral';
  exposure: number;
  contrast: number;
  /** Smooths edges after drawing. Cheap. */
  fxaa: boolean;
  /** Samples per pixel while drawing. 1 is off. Used only while another effect is on. */
  samples: number;
  bloom: boolean;
  /** Brightness at which bloom begins. Above 1 only true highlights glow. */
  bloomThreshold: number;
  bloomStrength: number;
  grading: boolean;
  /** -100 is grey, 0 unchanged. */
  saturation: number;
  /** -100 is cold, 100 warm. */
  warmth: number;
  vignette: boolean;
  vignetteStrength: number;
  sharpen: boolean;
  sharpenAmount: number;
  depthOfField: boolean;
  /** Metres to what is in focus. */
  focusDistance: number;
  /** Lower blurs more. */
  aperture: number;
  occlusion: boolean;
  occlusionStrength: number;
  occlusionRadius: number;
  grain: boolean;
  grainAmount: number;
  aberration: boolean;
  aberrationAmount: number;
}

export const DEFAULT_POST: Readonly<PostSettings> = {
  // The ACES curve darkens midtones; this exposure restores roughly the authored colours.
  toneMapping: 'aces', exposure: 1.3, contrast: 1,
  fxaa: false, samples: 1,
  bloom: false, bloomThreshold: 0.9, bloomStrength: 0.35,
  grading: false, saturation: 0, warmth: 0,
  vignette: false, vignetteStrength: 1.6,
  sharpen: false, sharpenAmount: 0.3,
  depthOfField: false, focusDistance: 6, aperture: 2,
  occlusion: false, occlusionStrength: 1.1, occlusionRadius: 1.4,
  grain: false, grainAmount: 9,
  aberration: false, aberrationAmount: 24,
};

/** The effects that need a pass of their own. */
export const POST_EFFECTS = [
  'fxaa', 'bloom', 'grading', 'vignette', 'sharpen', 'depthOfField', 'occlusion', 'grain', 'aberration',
] as const satisfies readonly (keyof PostSettings)[];

const TONE_MAPPING = {
  standard: ImageProcessingConfiguration.TONEMAPPING_STANDARD,
  aces: ImageProcessingConfiguration.TONEMAPPING_ACES,
  neutral: ImageProcessingConfiguration.TONEMAPPING_KHR_PBR_NEUTRAL,
};

export class PostProcessing {
  private current: PostSettings = { ...DEFAULT_POST };
  private pipeline: DefaultRenderingPipeline | null = null;
  private occlusion: SSAO2RenderingPipeline | null = null;

  constructor(private readonly scene: Scene) {
    this.apply();
  }

  get settings(): Readonly<PostSettings> {
    return this.current;
  }

  /** Names of the effects in use, or an empty list when the picture is drawn directly. */
  get active(): string[] {
    return POST_EFFECTS.filter((effect) => this.current[effect]);
  }

  /** Changes settings at once, without reloading anything. */
  configure(changes: Partial<PostSettings>): void {
    this.current = resolveConfig('post', this.current, changes, {
      exposure: [0.05, 8], contrast: [0.2, 3], samples: [1, 8], bloomThreshold: [0, 4], bloomStrength: [0, 3],
      saturation: [-100, 100], warmth: [-100, 100], vignetteStrength: [0, 8], sharpenAmount: [0, 2],
      focusDistance: [0.2, 200], aperture: [0.4, 32], occlusionStrength: [0, 4], occlusionRadius: [0.1, 10],
      grainAmount: [0, 80], aberrationAmount: [0, 200],
    });
    this.apply();
  }

  dispose(): void {
    this.occlusion?.dispose(true);
    this.pipeline?.dispose();
    this.occlusion = null;
    this.pipeline = null;
  }

  private apply(): void {
    const { scene, current } = this;
    const picture = scene.imageProcessingConfiguration;
    picture.toneMappingEnabled = current.toneMapping !== 'none';
    if (current.toneMapping !== 'none') picture.toneMappingType = TONE_MAPPING[current.toneMapping];
    picture.exposure = current.exposure;
    picture.contrast = current.contrast;
    picture.vignetteEnabled = current.vignette;
    picture.vignetteWeight = current.vignetteStrength;
    picture.colorCurvesEnabled = current.grading;
    if (current.grading) {
      const curves = new ColorCurves();
      curves.globalSaturation = current.saturation;
      // Orange or blue, by as much as the warmth is away from neutral.
      curves.globalHue = current.warmth >= 0 ? 32 : 210;
      curves.globalDensity = Math.abs(current.warmth);
      picture.colorCurves = curves;
    }

    const camera = scene.activeCamera;
    if (!camera) return;
    this.applyOcclusion();
    if (this.active.length === 0 && current.contrast === 1) {
      this.pipeline?.dispose();
      this.pipeline = null;
      return;
    }
    this.pipeline ??= new DefaultRenderingPipeline('ethics-post', true, scene, [camera]);
    const { pipeline } = this;
    pipeline.samples = current.samples;
    pipeline.fxaaEnabled = current.fxaa;
    pipeline.bloomEnabled = current.bloom;
    pipeline.bloomThreshold = current.bloomThreshold;
    pipeline.bloomWeight = current.bloomStrength;
    pipeline.bloomKernel = 64;
    pipeline.bloomScale = 0.5;
    pipeline.sharpenEnabled = current.sharpen;
    pipeline.sharpen.edgeAmount = current.sharpenAmount;
    pipeline.sharpen.colorAmount = 1;
    pipeline.depthOfFieldEnabled = current.depthOfField;
    // Babylon.js measures lenses in millimetres.
    pipeline.depthOfField.focusDistance = current.focusDistance * 1000;
    pipeline.depthOfField.fStop = current.aperture;
    pipeline.depthOfField.focalLength = 120;
    pipeline.grainEnabled = current.grain;
    pipeline.grain.intensity = current.grainAmount;
    pipeline.grain.animated = true;
    pipeline.chromaticAberrationEnabled = current.aberration;
    pipeline.chromaticAberration.aberrationAmount = current.aberrationAmount;
  }

  /** Ambient occlusion has to run before the other effects, so both are rebuilt when it is switched. */
  private applyOcclusion(): void {
    const { scene, current } = this;
    if (current.occlusion !== !!this.occlusion) {
      this.dispose();
      if (current.occlusion) {
        // A separate geometry pass, because shader materials cannot write the shared one.
        this.occlusion = new SSAO2RenderingPipeline('ethics-occlusion', scene, { ssaoRatio: 0.5, blurRatio: 1 }, [scene.activeCamera!], true);
        this.occlusion.samples = 12;
        this.occlusion.maxZ = 90;
        this.occlusion.expensiveBlur = true;
      }
    }
    if (!this.occlusion) return;
    this.occlusion.totalStrength = current.occlusionStrength;
    this.occlusion.radius = current.occlusionRadius;
  }
}
