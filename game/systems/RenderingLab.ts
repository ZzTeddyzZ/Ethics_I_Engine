/**
 * The rendering laboratory's controls and moving parts. Controls are data, so the
 * pause menu and the developer command `lab` offer exactly the same ones.
 */
import {
  DEFAULT_SHADOWS,
  GeometryField,
  POST_EFFECTS,
  QUALITY_PROFILES,
  Transform,
  Visual,
  boxShape,
  prismShape,
  quatFromYaw,
  sphereShape,
  transformShape,
  vec3,
  type EntityManager,
  type FrameInfo,
  type FrameTiming,
  type MovingPlatforms,
  type PanoramaDefinition,
  type PhysicsService,
  type PlayerSystem,
  type PostSettings,
  type QualityProfile,
  type QualitySettings,
  type RenderSystem,
  type ShaderDefinition,
  type ShadowSettings,
  type System,
  type WorldSystem,
} from '../../engine';
import { SHOWN_SHADERS, STATIONS, STRESS_AREA, type StationId } from '../levels/facility/renderingLab';

export type LabControl = { readonly id: string; readonly label: string } & (
  | { readonly kind: 'slider'; readonly min: number; readonly max: number; readonly step: number; get(): number; set(value: number): void }
  | { readonly kind: 'toggle'; get(): boolean; set(value: boolean): void }
  | { readonly kind: 'choice'; readonly options: readonly string[]; get(): string; set(value: string): void }
  | { readonly kind: 'color'; get(): string; set(value: string): void }
  | { readonly kind: 'action'; run(): void }
);

export interface LabControlGroup {
  readonly id: StationId | 'quality';
  readonly label: string;
  /** Read again after every change: some controls depend on what is selected. */
  controls(): readonly LabControl[];
  /** Text shown under the controls, such as measurements. */
  readout?(): string;
}

const ENVIRONMENTS: Record<string, PanoramaDefinition | null> = {
  studio: {
    zenith: '#14171a', horizon: '#2a2f33', ground: '#0c0d0e',
    lamps: [
      { direction: vec3(-0.6, 0.7, -0.4), color: '#fff3df', strength: 26, size: 34 },
      { direction: vec3(0.9, 0.35, -0.2), color: '#a8d4ff', strength: 12, size: 26 },
      { direction: vec3(0.1, 0.5, 0.9), color: '#ffffff', strength: 8, size: 18 },
    ],
  },
  sunset: {
    zenith: '#2b3a5c', horizon: '#ff9a52', ground: '#3a2a22',
    lamps: [{ direction: vec3(-0.8, 0.12, 0.5), color: '#ffcf8a', strength: 60, size: 8 }],
  },
  none: null,
};

const BROKEN_SHADER: ShaderDefinition = {
  id: 'broken-example',
  description: 'Contains a mistake on purpose, to show how errors are reported',
  parameters: { glow: { type: 'float', default: 1 } },
  source: { webgl2: { fragment: 'vec4 shade(Surface s) {\n  vec3 color = vec3(glow);\n  return vec4(colour, 1.0);\n}' } },
};

const COUNTS = [250, 1000, 2000];

export interface RenderingLabDependencies {
  renderer: RenderSystem;
  player: PlayerSystem;
  world: WorldSystem;
  entities: EntityManager;
  physics?: PhysicsService;
  platforms?: MovingPlatforms;
  timing: () => Readonly<FrameTiming> | null;
}

export class RenderingLab implements System {
  readonly id = 'rendering-lab';
  readonly requires = ['render', 'world'];
  readonly groups: readonly LabControlGroup[];
  private readonly unsubscribe: (() => void)[] = [];

  private material = 'gallery paintedMetal';
  private light = 'spotlight';
  private shader: string = 'fresnel';
  private environment = 'sky';
  private autoDissolve = true;
  private seconds = 0;
  private stored: QualitySettings | null = null;
  private field: GeometryField[] = [];
  private stress = { count: 0, instanced: true, detail: true, shadows: false, mixed: false };
  private measuring: Measurement | null = null;
  private results = 'Choose "Measure" to step through nine set-ups and record each one.';

  constructor(private readonly deps: RenderingLabDependencies) {
    this.groups = [
      { id: 'quality', label: 'Graphics quality', controls: () => this.qualityControls(), readout: () => this.renderReadout() },
      { id: 'shaders', label: 'Shaders', controls: () => this.shaderControls(), readout: () => this.shaderReadout() },
      { id: 'materials', label: 'Materials', controls: () => this.materialControls() },
      { id: 'lights', label: 'Lights', controls: () => this.lightControls() },
      { id: 'shadows', label: 'Shadows', controls: () => this.shadowControls() },
      { id: 'reflections', label: 'Reflections', controls: () => this.reflectionControls(), readout: () => this.reflectionReadout() },
      { id: 'effects', label: 'Effects', controls: () => this.effectControls() },
      { id: 'performance', label: 'Performance', controls: () => this.stressControls(), readout: () => this.results },
    ];
  }

  initialize(): void {
    this.unsubscribe.push(
      this.deps.world.onLevelLoaded.subscribe(() => this.addTurningCross()),
      this.deps.world.onLevelUnloading.subscribe(() => this.clearField()),
    );
  }

  /** Puts the player at a chamber's fixed viewpoint. */
  visit(station: StationId): void {
    const { position, yaw, pitch } = STATIONS[station];
    this.deps.player.teleport(position, yaw, pitch);
  }

  /** Finds a control as "group.control". */
  find(path: string): LabControl {
    const [group, ...rest] = path.split('.');
    const controls = this.groups.find(({ id }) => id === group)?.controls();
    const control = controls?.find(({ id }) => id === rest.join('.'));
    if (control) return control;
    throw new Error(controls ? `"${group}" has ${controls.map(({ id }) => id).join(', ')}` : `groups are ${this.groups.map(({ id }) => id).join(', ')}`);
  }

  /** Sets a control from text, as the developer command does. */
  assign(path: string, text = ''): string {
    const control = this.find(path);
    switch (control.kind) {
      case 'action': control.run(); return `${path} done`;
      case 'slider': {
        const value = Number(text);
        if (!text || !Number.isFinite(value)) throw new Error(`${path} takes a number from ${control.min} to ${control.max}`);
        control.set(value);
        break;
      }
      case 'toggle': control.set(text ? ['on', 'true', '1'].includes(text) : !control.get()); break;
      case 'choice':
        if (!control.options.includes(text)) throw new Error(`${path} takes ${control.options.join(', ')}`);
        control.set(text);
        break;
      case 'color': control.set(text); break;
    }
    return `${path} = ${String((control as { get(): unknown }).get())}`;
  }

  update({ delta }: FrameInfo): void {
    this.seconds += delta;
    if (this.autoDissolve) {
      // Burns away, rests, and grows back.
      const phase = (this.seconds % 8) / 8;
      const progress = phase < 0.45 ? phase / 0.45 : phase < 0.55 ? 1 : 1 - (phase - 0.55) / 0.45;
      this.instance('dissolve')?.set('progress', progress);
    }
    this.measure();
  }

  dispose(): void {
    for (const unsubscribe of this.unsubscribe.splice(0)) unsubscribe();
    this.clearField();
  }

  private instance(id: string) {
    return this.deps.renderer.materials?.get(`shader ${id}`).shader;
  }

  // ---- Controls -----------------------------------------------------------

  private qualityControls(): LabControl[] {
    const { renderer } = this.deps;
    const { profile, settings } = renderer.quality;
    return [
      { id: 'profile', label: 'Profile', kind: 'choice', options: [...Object.keys(QUALITY_PROFILES), ...(profile === 'custom' ? ['custom'] : [])], get: () => renderer.quality.profile, set: (value) => value !== 'custom' && renderer.setQuality(value as QualityProfile) },
      { id: 'resolution', label: 'Resolution scale', kind: 'slider', min: 0.25, max: 1.5, step: 0.05, get: () => settings.resolutionScale, set: (value) => renderer.adjustQuality({ resolutionScale: value }) },
      { id: 'distance', label: 'Draw distance (m)', kind: 'slider', min: 160, max: 600, step: 10, get: () => settings.drawDistance, set: (value) => renderer.adjustQuality({ drawDistance: value }) },
      { id: 'store', label: 'Store these settings for comparison', kind: 'action', run: () => (this.stored = settings) },
      { id: 'swap', label: this.stored ? 'Swap with stored settings' : 'Swap with stored settings (none yet)', kind: 'action', run: () => this.swap() },
    ];
  }

  /** Exchanges the current settings with the stored ones, without moving the camera. */
  swap(): void {
    const { renderer } = this.deps;
    const current = renderer.quality.settings;
    if (!this.stored) throw new Error('store settings first, with "lab quality.store"');
    renderer.adjustQuality(this.stored);
    this.stored = current;
  }

  private shaderControls(): LabControl[] {
    const instance = this.instance(this.shader);
    const parameters = instance ? Object.entries(instance.definition.parameters) : [];
    return [
      { id: 'shader', label: 'Shader', kind: 'choice', options: SHOWN_SHADERS, get: () => this.shader, set: (value) => (this.shader = value) },
      ...(this.shader === 'dissolve'
        ? [{ id: 'auto', label: 'Animate progress', kind: 'toggle', get: () => this.autoDissolve, set: (value) => (this.autoDissolve = value) } satisfies LabControl]
        : []),
      // Built from the shader's own description, so a new shader needs nothing here.
      ...parameters.flatMap(([name, { type, label, min = 0, max = 1 }]): LabControl[] => {
        const text = label ?? name;
        if (type === 'float') {
          return [{ id: name, label: text, kind: 'slider', min, max, step: (max - min) / 200, get: () => instance!.values[name] as number, set: (value) => {
            if (name === 'progress') this.autoDissolve = false;
            instance!.set(name, value);
          } }];
        }
        return type === 'color' ? [{ id: name, label: text, kind: 'color', get: () => instance!.values[name] as string, set: (value) => instance!.set(name, value) }] : [];
      }),
      { id: 'reset', label: 'Restore defaults', kind: 'action', run: () => {
        for (const [name, { type, default: value }] of parameters) if (type !== 'texture') instance!.set(name, value);
      } },
      { id: 'break', label: 'Compile a broken shader', kind: 'action', run: () => {
        const { shaders } = this.deps.renderer;
        if (!shaders.has(BROKEN_SHADER.id)) shaders.register(BROKEN_SHADER);
        void shaders.compile(BROKEN_SHADER.id);
      } },
    ];
  }

  private materialControls(): LabControl[] {
    const materials = this.deps.renderer.materials;
    if (!materials) return [];
    const { color, surface } = materials.definition(this.material);
    const slider = (id: 'roughness' | 'metallic' | 'opacity' | 'coat' | 'emissionStrength', label: string, fallback: number, max = 1): LabControl => ({
      id, label, kind: 'slider', min: 0, max, step: max / 100, get: () => surface?.[id] ?? fallback, set: (value) => materials.adjust(this.material, { [id]: value }),
    });
    return [
      { id: 'material', label: 'Material', kind: 'choice', options: materials.names.filter((name) => name.startsWith('gallery ') || name === 'mirror'), get: () => this.material, set: (value) => (this.material = value) },
      { id: 'color', label: 'Colour', kind: 'color', get: () => color, set: (value) => materials.adjust(this.material, { color: value }) },
      slider('roughness', 'Roughness', 0.5),
      slider('metallic', 'Metallic', 0),
      slider('coat', 'Glossy coat', 0),
      slider('opacity', 'Opacity', 1),
      ...(surface?.emission ? [slider('emissionStrength', 'Emission', 1, 10)] : []),
    ];
  }

  private lightControls(): LabControl[] {
    const { lights } = this.deps.renderer;
    if (!lights.ids.includes(this.light)) return [];
    const light = lights.get(this.light);
    const move = (axis: 'x' | 'y' | 'z', label: string, min: number, max: number): LabControl => ({
      id: axis, label, kind: 'slider', min, max, step: 0.1, get: () => light.position![axis], set: (value) => lights.update(this.light, { position: { ...light.position!, [axis]: value } }),
    });
    return [
      { id: 'light', label: 'Light', kind: 'choice', options: lights.ids, get: () => this.light, set: (value) => (this.light = value) },
      { id: 'enabled', label: 'On', kind: 'toggle', get: () => light.enabled ?? true, set: (value) => lights.update(this.light, { enabled: value }) },
      { id: 'color', label: 'Colour', kind: 'color', get: () => light.color, set: (value) => lights.update(this.light, { color: value }) },
      { id: 'intensity', label: 'Intensity', kind: 'slider', min: 0, max: 30, step: 0.1, get: () => light.intensity, set: (value) => lights.update(this.light, { intensity: value }) },
      ...(light.position ? [
        { id: 'range', label: 'Range (m)', kind: 'slider', min: 1, max: 40, step: 0.5, get: () => light.range ?? 40, set: (value) => lights.update(this.light, { range: value }) } satisfies LabControl,
        move('x', 'Across', 9, 41), move('y', 'Height', 0.5, 5), move('z', 'Depth', 242, 260),
      ] : []),
      ...(light.kind === 'spot' ? [
        { id: 'angle', label: 'Cone (degrees)', kind: 'slider', min: 10, max: 120, step: 1, get: () => light.angle ?? 45, set: (value) => lights.update(this.light, { angle: value }) } satisfies LabControl,
        { id: 'shadows', label: 'Casts shadows', kind: 'toggle', get: () => !!light.shadows, set: (value) => lights.update(this.light, { shadows: value }) } satisfies LabControl,
      ] : []),
    ];
  }

  private shadowControls(): LabControl[] {
    const { renderer } = this.deps;
    const settings: ShadowSettings = { ...DEFAULT_SHADOWS, ...renderer.quality.settings.shadows };
    const change = (shadows: Partial<ShadowSettings>): void => renderer.adjustQuality({ shadows });
    return [
      { id: 'enabled', label: 'Sun shadows', kind: 'toggle', get: () => settings.enabled, set: (enabled) => change({ enabled }) },
      { id: 'resolution', label: 'Map resolution', kind: 'choice', options: ['512', '1024', '2048', '4096'], get: () => String(settings.resolution), set: (value) => change({ resolution: Number(value) }) },
      { id: 'filter', label: 'Edge softness', kind: 'choice', options: ['hard', 'low', 'medium', 'high'], get: () => settings.filter, set: (value) => change({ filter: value as ShadowSettings['filter'] }) },
      { id: 'cascades', label: 'Cascades', kind: 'slider', min: 1, max: 4, step: 1, get: () => settings.cascades, set: (cascades) => change({ cascades }) },
      { id: 'distance', label: 'Distance (m)', kind: 'slider', min: 15, max: 200, step: 5, get: () => settings.distance, set: (distance) => change({ distance }) },
      { id: 'bias', label: 'Bias', kind: 'slider', min: 0, max: 0.02, step: 0.0002, get: () => settings.bias, set: (bias) => change({ bias }) },
      { id: 'normalBias', label: 'Normal bias', kind: 'slider', min: 0, max: 0.2, step: 0.002, get: () => settings.normalBias, set: (normalBias) => change({ normalBias }) },
      { id: 'moving', label: 'Moving objects cast shadows', kind: 'toggle', get: () => settings.moving, set: (moving) => change({ moving }) },
    ];
  }

  private reflectionControls(): LabControl[] {
    const { reflections, materials } = this.deps.renderer;
    return [
      { id: 'environment', label: 'Environment', kind: 'choice', options: ['sky', ...Object.keys(ENVIRONMENTS)], get: () => this.environment, set: (value) => this.setEnvironment(value) },
      { id: 'intensity', label: 'Environment light', kind: 'slider', min: 0, max: 3, step: 0.05, get: () => reflections.intensity, set: (value) => (reflections.intensity = value) },
      { id: 'mirror', label: 'Mirror roughness', kind: 'slider', min: 0, max: 1, step: 0.01, get: () => materials?.definition('mirror').surface?.roughness ?? 0, set: (roughness) => materials?.adjust('mirror', { roughness }) },
      { id: 'glass', label: 'Glass opacity', kind: 'slider', min: 0.02, max: 1, step: 0.01, get: () => materials?.definition('gallery clearGlass').surface?.opacity ?? 1, set: (opacity) => materials?.adjust('gallery clearGlass', { opacity }) },
    ];
  }

  private setEnvironment(name: string): void {
    const { reflections } = this.deps.renderer;
    const level = this.deps.world.level?.definition;
    this.environment = name;
    if (name === 'sky' && level) {
      const { skyZenith, skyHorizon, sun, ambient } = level.environment;
      const { x, y, z } = sun.direction;
      void reflections.use('sky', { zenith: skyZenith, horizon: skyHorizon, ground: ambient.ground, lamps: [{ direction: vec3(-x, -y, -z), color: sun.color, strength: 14 * sun.intensity, size: 9 }] });
    } else {
      void reflections.use(name, ENVIRONMENTS[name] ?? null);
    }
  }

  private effectControls(): LabControl[] {
    const { renderer } = this.deps;
    const settings = renderer.post.settings;
    const change = (post: Partial<PostSettings>): void => renderer.adjustQuality({ post });
    const toggle = (id: (typeof POST_EFFECTS)[number], label: string): LabControl => ({ id, label, kind: 'toggle', get: () => settings[id], set: (value) => change({ [id]: value }) });
    const slider = (id: keyof PostSettings, label: string, min: number, max: number, step = (max - min) / 100): LabControl => ({ id, label, kind: 'slider', min, max, step, get: () => settings[id] as number, set: (value) => change({ [id]: value }) });
    return [
      { id: 'toneMapping', label: 'Tone mapping', kind: 'choice', options: ['none', 'standard', 'aces', 'neutral'], get: () => settings.toneMapping, set: (value) => change({ toneMapping: value as PostSettings['toneMapping'] }) },
      slider('exposure', 'Exposure', 0.2, 4), slider('contrast', 'Contrast', 0.4, 2),
      toggle('bloom', 'Bloom'), ...(settings.bloom ? [slider('bloomStrength', 'Bloom strength', 0, 1.5), slider('bloomThreshold', 'Bloom threshold', 0, 2)] : []),
      toggle('occlusion', 'Ambient occlusion'), ...(settings.occlusion ? [slider('occlusionStrength', 'Occlusion strength', 0, 3), slider('occlusionRadius', 'Occlusion radius (m)', 0.1, 5)] : []),
      toggle('depthOfField', 'Depth of field'), ...(settings.depthOfField ? [slider('focusDistance', 'Focus distance (m)', 0.5, 30), slider('aperture', 'Aperture (f-stop)', 0.5, 16)] : []),
      toggle('grading', 'Colour grading'), ...(settings.grading ? [slider('saturation', 'Saturation', -100, 100, 1), slider('warmth', 'Warmth', -100, 100, 1)] : []),
      toggle('vignette', 'Vignette'), ...(settings.vignette ? [slider('vignetteStrength', 'Vignette strength', 0, 6)] : []),
      toggle('fxaa', 'Edge smoothing (FXAA)'),
      toggle('sharpen', 'Sharpen'), ...(settings.sharpen ? [slider('sharpenAmount', 'Sharpen amount', 0, 1.5)] : []),
      toggle('grain', 'Film grain'), ...(settings.grain ? [slider('grainAmount', 'Grain amount', 0, 50)] : []),
      toggle('aberration', 'Chromatic aberration'), ...(settings.aberration ? [slider('aberrationAmount', 'Aberration amount', 0, 150)] : []),
    ];
  }

  // ---- Stress test --------------------------------------------------------

  private stressControls(): LabControl[] {
    const option = (id: 'instanced' | 'detail' | 'shadows' | 'mixed', label: string): LabControl => ({ id, label, kind: 'toggle', get: () => this.stress[id], set: (value) => this.setStress({ [id]: value }) });
    return [
      { id: 'count', label: 'Objects', kind: 'slider', min: 0, max: 2000, step: 50, get: () => this.stress.count, set: (count) => this.setStress({ count }) },
      option('instanced', 'Hardware instancing'), option('detail', 'Level of detail'), option('shadows', 'Cast shadows'), option('mixed', 'Metal and glass too'),
      { id: 'measure', label: this.measuring ? 'Measuring…' : 'Measure', kind: 'action', run: () => (this.measuring ??= new Measurement({ ...this.stress })) },
    ];
  }

  private setStress(changes: Partial<RenderingLab['stress']>): void {
    this.stress = { ...this.stress, ...changes };
    this.clearField();
    const { count, instanced, detail, shadows, mixed } = this.stress;
    if (count === 0) return;
    const { x: [x0, x1], z: [z0, z1] } = STRESS_AREA;
    const columns = Math.ceil(Math.sqrt((count * (x1 - x0)) / (z1 - z0)));
    const rows = Math.ceil(count / columns);
    // The same count always gives the same arrangement, so that runs can be compared.
    const placements = Array.from({ length: count }, (_, i) => ({
      position: vec3(x0 + ((i % columns) + 0.5) * ((x1 - x0) / columns), 0, z0 + (Math.floor(i / columns) + 0.5) * ((z1 - z0) / rows)),
      yaw: i * 2.4,
      scale: 0.75 + ((i * 7) % 10) / 18,
    }));
    const kinds = mixed ? ['stress block', 'stress metal', 'stress glass'] : ['stress block'];
    this.field = kinds.map((material, k) => new GeometryField(this.deps.renderer, {
      shape: sphereShape(0.28, 20, 12), material, instanced, castShadows: shadows && material !== 'stress glass',
      placements: placements.filter((_, i) => i % kinds.length === k),
      detail: detail ? [{ beyond: 9, shape: sphereShape(0.28, 8, 5) }, { beyond: 16, shape: transformShape(prismShape({ sides: 5, height: 0.5, bottomRadius: 0.26 }), vec3()) }] : [],
    }));
  }

  private clearField(): void {
    for (const field of this.field.splice(0)) field.dispose();
  }

  private measure(): void {
    const run = this.measuring;
    if (!run) return;
    const wanted = run.next(this.deps.timing(), () => this.deps.renderer.diagnostics.read());
    if (wanted) this.setStress(wanted);
    this.results = run.table;
    if (run.done) this.measuring = null;
  }

  // ---- Readouts -----------------------------------------------------------

  private renderReadout(): string {
    const { drawCalls, triangles, meshes, width, height, gpuMs } = this.deps.renderer.diagnostics.read();
    const gpu = gpuMs === null ? 'GPU time not available' : `GPU ${gpuMs.toFixed(1)} ms`;
    return `${width} × ${height}, ${drawCalls} draw calls, ${triangles.toLocaleString('en')} triangles, ${meshes.drawn} meshes drawn. ${gpu}.`;
  }

  private shaderReadout(): string {
    return this.deps.renderer.shaders.report().shaders
      .map(({ id, stage, failedAt, error, compileMs }) => `${id}: ${stage}${failedAt ? ` at ${failedAt}` : ''}${error ? `, ${error}` : ''}${compileMs !== undefined ? ` (${compileMs.toFixed(0)} ms)` : ''}`)
      .join('\n');
  }

  private reflectionReadout(): string {
    const { current, error, lastLoadMs } = this.deps.renderer.reflections;
    return error ?? `${current}${lastLoadMs === null ? '' : `, prepared in ${lastLoadMs.toFixed(0)} ms`}`;
  }

  /** Something that moves, to show whether moving objects cast shadows. */
  private addTurningCross(): void {
    const { physics, platforms, entities } = this.deps;
    if (!physics || !platforms) return;
    const bar = (x: number, z: number) => transformShape(boxShape(vec3(x, 0.16, z)), vec3(0, -0.08, 0));
    const position = vec3(-33, 1.7, 279);
    const entity = entities.create('turning cross', ['rendering-lab']);
    const bodyId = physics.world.createBody({
      name: 'turning cross', motion: 'kinematic', pose: { position, rotation: quatFromYaw(0) }, entityId: entity.id, scope: 'level',
      shapes: [{ kind: 'box', halfExtents: vec3(1.8, 0.08, 0.1) }, { kind: 'box', halfExtents: vec3(0.1, 0.08, 1.8) }],
    });
    entity.set(Transform, { position, yaw: 0 }).set(Visual, { shape: bar(3.6, 0.2), material: 'hazard', parts: [{ shape: bar(0.2, 3.6), material: 'hazard' }], dynamic: true });
    platforms.attach(bodyId, { spin: 0.9 });
  }
}

type Stress = { count: number; instanced: boolean; detail: boolean; shadows: boolean; mixed: boolean };
interface Reading { drawCalls: number; triangles: number }

/** Steps through fixed set-ups, letting each settle before it is timed. */
class Measurement {
  done = false;
  table = 'Measuring…';
  private readonly plan: Stress[];
  private readonly rows: string[] = [];
  private index = -1;
  private frames = 0;
  private startedAt = 0;
  private submit = 0;

  constructor(private readonly original: Stress) {
    const base = { shadows: false, mixed: false };
    this.plan = COUNTS.flatMap((count) => [
      { count, instanced: false, detail: false, ...base }, { count, instanced: true, detail: false, ...base }, { count, instanced: true, detail: true, ...base },
    ]);
  }

  /** Called every frame. Returns the set-up to show next, when it changes. */
  next(timing: Readonly<FrameTiming> | null, read: () => Reading): Stress | null {
    if (this.index < 0) return this.advance();
    this.frames++;
    const settle = 8;
    if (this.frames === settle) {
      this.startedAt = performance.now();
      this.submit = 0;
      return null;
    }
    if (this.frames < settle) return null;
    this.submit += timing?.render ?? 0;
    const counted = this.frames - settle;
    const elapsed = performance.now() - this.startedAt;
    if (counted < 60 && elapsed < 4000) return null;

    const { count, instanced, detail } = this.plan[this.index];
    const { drawCalls, triangles } = read();
    this.rows.push(`${String(count).padStart(4)} ${instanced ? 'instanced' : 'separate '} ${detail ? 'LOD' : '   '} ${(elapsed / counted).toFixed(1).padStart(7)} ms/frame ${(this.submit / counted).toFixed(1).padStart(6)} ms cpu ${String(drawCalls).padStart(5)} calls ${String(triangles).padStart(8)} tris`);
    this.table = this.rows.join('\n');
    return this.advance();
  }

  private advance(): Stress {
    this.index++;
    this.frames = 0;
    if (this.index < this.plan.length) return this.plan[this.index];
    this.done = true;
    return this.original;
  }
}
