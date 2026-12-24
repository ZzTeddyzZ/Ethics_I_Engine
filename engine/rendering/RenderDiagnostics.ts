/** Counts and timings of the last frame. Anything that cannot be measured is null, never zero. */
// Babylon.js 9.40.0 registers getGPUFrameTimeCounter on AbstractEngine here.
// engine.query registers captureGPUFrameTime, which calls that method.
import '@babylonjs/core/Engines/AbstractEngine/abstractEngine.timeQuery';
import '@babylonjs/core/Engines/Extensions/engine.query';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import { EngineInstrumentation } from '@babylonjs/core/Instrumentation/engineInstrumentation';
import { SceneInstrumentation } from '@babylonjs/core/Instrumentation/sceneInstrumentation';
import type { Scene } from '@babylonjs/core/scene';

export interface RenderStats {
  /** Pixels actually drawn. */
  readonly width: number;
  readonly height: number;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly meshes: { readonly drawn: number; readonly culled: number; readonly total: number };
  readonly lights: { readonly on: number; readonly withShadows: number };
  readonly textures: number;
  /** Worked out from sizes and formats, not reported by the graphics driver. */
  readonly estimatedTextureMegabytes: number;
  /** Null when the browser does not provide GPU timers. */
  readonly gpuMs: number | null;
}

/** Bytes per pixel for Babylon.js texture types, assuming four channels. */
const TYPE_BYTES: Record<number, number> = { 0: 1, 1: 4, 2: 2 };

export class RenderDiagnostics {
  private readonly sceneMeasure: SceneInstrumentation;
  private readonly engineMeasure: EngineInstrumentation | null;

  constructor(
    private readonly engine: AbstractEngine,
    private readonly scene: Scene,
  ) {
    this.sceneMeasure = new SceneInstrumentation(scene);
    // GPU timing is an optional diagnostic. Engines or drivers without usable
    // timer queries must not prevent the renderer from initializing.
    let engineMeasure: EngineInstrumentation | null = null;
    if (engine.getCaps().timerQuery && typeof engine.getGPUFrameTimeCounter === 'function') {
      try {
        engineMeasure = new EngineInstrumentation(engine);
        engineMeasure.captureGPUFrameTime = true;
      } catch {
        engineMeasure?.dispose();
        engineMeasure = null;
      }
    }
    this.engineMeasure = engineMeasure;
  }

  read(): RenderStats {
    const { engine, scene } = this;
    const enabled = scene.meshes.filter((mesh) => mesh.isEnabled() && mesh.getTotalVertices() > 0).length;
    const drawn = scene.getActiveMeshes().length;
    const lights = scene.lights.filter((light) => light.isEnabled());
    const textures = engine.getLoadedTexturesCache();
    let bytes = 0;
    for (const { width, height, isCube, generateMipMaps, type, samples } of textures) {
      const pixel = 4 * (TYPE_BYTES[type] ?? 1) * Math.max(1, samples);
      bytes += width * height * pixel * (isCube ? 6 : 1) * (generateMipMaps ? 4 / 3 : 1);
    }
    let gpuMs: number | null = null;
    if (this.engineMeasure) {
      try {
        const nanoseconds = this.engineMeasure.gpuFrameTimeCounter.lastSecAverage;
        if (nanoseconds > 0) gpuMs = nanoseconds / 1e6;
      } catch {
        // A driver may advertise timer queries without returning usable samples.
      }
    }
    return {
      width: engine.getRenderWidth(true),
      height: engine.getRenderHeight(true),
      drawCalls: this.sceneMeasure.drawCallsCounter.current,
      triangles: Math.round(scene.getActiveIndices() / 3),
      meshes: { drawn, culled: Math.max(0, enabled - drawn), total: scene.meshes.length },
      lights: { on: lights.length, withShadows: lights.filter((light) => light.getShadowGenerator()).length },
      textures: textures.length,
      estimatedTextureMegabytes: bytes / 1048576,
      gpuMs,
    };
  }

  dispose(): void {
    this.sceneMeasure.dispose();
    this.engineMeasure?.dispose();
  }
}
