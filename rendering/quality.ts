/** Graphics profiles: named bundles of settings that trade appearance for speed. */
import type { PostSettings } from './PostProcessing';
import type { ShadowSettings } from './shadows';

export type QualityProfile = 'low' | 'medium' | 'high' | 'ultra';

export interface QualitySettings {
  /** Share of the display's pixels that are drawn, before scaling up. */
  resolutionScale: number;
  /** Metres beyond which nothing is drawn. The sky needs at least 160. */
  drawDistance: number;
  shadows: Partial<ShadowSettings>;
  post: Partial<PostSettings>;
}

const NO_EFFECTS: Partial<PostSettings> = {
  fxaa: false, samples: 1, bloom: false, vignette: false, sharpen: false, occlusion: false,
  grading: false, depthOfField: false, grain: false, aberration: false, contrast: 1,
};

export const QUALITY_PROFILES: Readonly<Record<QualityProfile, QualitySettings>> = {
  /** Fewer pixels, small hard shadows, nothing after drawing. */
  low: {
    resolutionScale: 0.7,
    drawDistance: 170,
    shadows: { enabled: true, resolution: 1024, filter: 'hard', cascades: 1, distance: 45, moving: false },
    post: NO_EFFECTS,
  },
  /** Every pixel and soft shadows from still scenery. */
  medium: {
    resolutionScale: 1,
    drawDistance: 240,
    shadows: { enabled: true, resolution: 4096, filter: 'medium', cascades: 1, distance: 80, moving: false },
    post: NO_EFFECTS,
  },
  /** Moving objects cast shadows, edges are smoothed and highlights glow. */
  high: {
    resolutionScale: 1,
    drawDistance: 240,
    shadows: { enabled: true, resolution: 2048, filter: 'medium', cascades: 3, distance: 120, moving: true },
    post: { ...NO_EFFECTS, fxaa: true, bloom: true },
  },
  /** Finer cascades, multisampling and ambient occlusion. */
  ultra: {
    resolutionScale: 1,
    drawDistance: 400,
    shadows: { enabled: true, resolution: 4096, filter: 'high', cascades: 4, distance: 160, moving: true },
    post: { ...NO_EFFECTS, fxaa: true, samples: 4, bloom: true, occlusion: true },
  },
};
