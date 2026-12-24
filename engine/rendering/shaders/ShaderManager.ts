/**
 * Registers shaders, builds materials from them and reports how they are doing.
 *
 * All materials made from one definition share a compiled program. A shader that
 * fails is replaced by a loud fallback, and its status says at which stage it
 * failed and why.
 */
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore';
import type { Effect } from '@babylonjs/core/Materials/effect';
import type { Material } from '@babylonjs/core/Materials/material';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector2, Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Scene } from '@babylonjs/core/scene';
import '@babylonjs/core/Shaders/ShadersInclude/instancesDeclaration';
import '@babylonjs/core/Shaders/ShadersInclude/instancesVertex';
import { EngineError, describeError } from '../../core/errors';
import { Signal } from '../../core/Signal';
import type { ShaderValue, ShaderValues, TextureRef } from '../../core/shaderValues';
import { ENGINE_UNIFORMS, assemble, explainErrors } from './glsl';
import { normalizeValue, validateShader } from './parameters';
import type { ShaderBackend, ShaderDefinition, ShaderFailure, ShaderReport, ShaderStatus } from './types';

/** Light that shaders apply themselves, taken from the level's sun and sky. */
export interface ShaderLighting {
  readonly sunDirection: Vector3;
  readonly sunColor: Color3;
  readonly skyColor: Color3;
  readonly groundColor: Color3;
}

export interface ShaderManagerOptions {
  /** Turns a texture reference into a texture. `failed` reports a load that did not work. */
  resolveTexture: (ref: TextureRef, failed: (message: string) => void) => BaseTexture;
  /** Overrides detection, for tests. */
  backend?: ShaderBackend | null;
}

export interface ShaderInstanceOptions {
  name?: string;
  parameters?: ShaderValues;
  /** Not lit by the sun or sky. */
  indoor?: boolean;
}

interface Registered {
  readonly definition: ShaderDefinition;
  /** Name of the assembled source in Babylon's shader store. Null when unsupported here. */
  readonly program: string | null;
  status: ShaderStatus;
  startedAt: number | null;
}

const DARK: ShaderLighting = {
  sunDirection: new Vector3(0, -1, 0), sunColor: Color3.Black(), skyColor: Color3.Black(), groundColor: Color3.Black(),
};
let programCount = 0;

export function detectBackend(engine: AbstractEngine): ShaderBackend | null {
  if (engine.isWebGPU) return 'webgpu';
  return (engine as unknown as { webGLVersion?: number }).webGLVersion === 2 ? 'webgl2' : null;
}

/** One material made from a shader, with its own parameter values. */
export class ShaderInstance {
  readonly values: Record<string, ShaderValue> = {};
  /** @internal Values of its own that the last mesh drawn had. */
  overrides: ShaderValues | undefined;

  constructor(
    readonly name: string,
    readonly definition: ShaderDefinition,
    /** The material itself. Use `drawn` when assigning it to a mesh. */
    readonly material: ShaderMaterial | null,
    private readonly manager: ShaderManager,
    readonly indoor: boolean,
  ) {}

  /** What meshes should use: the shader's material, or the fallback when it cannot be drawn. */
  get drawn(): Material {
    return this.manager.drawable(this);
  }

  /** Changes a parameter at once, without recompiling anything. */
  set(parameter: string, value: ShaderValue): void {
    this.manager.apply(this, parameter, value);
  }

  dispose(): void {
    this.manager.release(this);
  }
}

export class ShaderManager {
  /** Any shader changed stage. */
  readonly onStatus = new Signal<ShaderStatus>();
  readonly backend: ShaderBackend | null;
  lighting: ShaderLighting = DARK;

  private readonly registered = new Map<string, Registered>();
  private readonly instances = new Set<ShaderInstance>();
  private fallback: StandardMaterial | null = null;
  private seconds = 0;
  private instancesCreated = 0;

  constructor(
    private readonly scene: Scene,
    private readonly options: ShaderManagerOptions,
  ) {
    this.backend = options.backend === undefined ? detectBackend(scene.getEngine()) : options.backend;
  }

  /** Adds a shader. Throws when the definition is wrong, and records why. */
  register(definition: ShaderDefinition): void {
    const problems = validateShader(definition);
    if (this.registered.get(definition.id)?.program) problems.push('id is already registered');
    if (problems.length > 0) {
      const error = problems.join('; ');
      if (!this.registered.has(definition.id)) {
        const status: ShaderStatus = { id: definition.id, stage: 'failed', failedAt: 'registration', error, instances: 0 };
        this.registered.set(definition.id, { definition, program: null, status, startedAt: null });
        this.onStatus.emit(status);
      }
      throw new EngineError('invalid-config', `Shader "${definition.id}": ${error}`);
    }

    const source = this.backend === 'webgl2' ? definition.source.webgl2 : undefined;
    let program: string | null = null;
    if (source) {
      program = `ethics-${definition.id}-${++programCount}`;
      const { vertex, fragment } = assemble(definition, source);
      ShaderStore.ShadersStore[`${program}VertexShader`] = vertex;
      ShaderStore.ShadersStore[`${program}FragmentShader`] = fragment;
    }
    this.registered.set(definition.id, {
      definition,
      program,
      startedAt: null,
      status: source
        ? { id: definition.id, stage: 'registered', instances: 0 }
        : { id: definition.id, stage: 'unsupported', error: `no source for ${this.backend ?? 'this WebGL version'}`, instances: 0 },
    });
  }

  has(id: string): boolean {
    return this.registered.has(id);
  }

  definition(id: string): ShaderDefinition | undefined {
    return this.registered.get(id)?.definition;
  }

  status(id: string): ShaderStatus | undefined {
    return this.registered.get(id)?.status;
  }

  get ids(): string[] {
    return [...this.registered.keys()];
  }

  report(): ShaderReport {
    const shaders = [...this.registered.values()].map(({ status }) => status);
    return {
      backend: this.backend,
      registered: shaders.length,
      ready: shaders.filter(({ stage }) => stage === 'ready').length,
      failed: shaders.filter(({ stage }) => stage === 'failed').length,
      programs: shaders.filter(({ compileMs }) => compileMs !== undefined).length,
      instancesCreated: this.instancesCreated,
      shaders,
    };
  }

  /** Makes a material from a shader. Throws when the shader or a parameter does not exist. */
  create(id: string, options: ShaderInstanceOptions = {}): ShaderInstance {
    const entry = this.registered.get(id);
    if (!entry) throw new EngineError('invalid-config', `Unknown shader "${id}". Registered: ${this.ids.join(', ')}`);
    const { definition, program } = entry;
    const material = program ? this.createMaterial(entry, program, options.name ?? id) : null;
    const instance = new ShaderInstance(options.name ?? id, definition, material, this, options.indoor ?? false);

    for (const [name, parameter] of Object.entries(definition.parameters)) this.apply(instance, name, parameter.default);
    for (const [name, value] of Object.entries(options.parameters ?? {})) this.apply(instance, name, value);
    material?.onBindObservable.add((mesh) => this.bind(instance, material, mesh));

    this.instances.add(instance);
    this.instancesCreated++;
    this.setStatus(entry, { instances: entry.status.instances + 1 });
    return instance;
  }

  /** Compiles a shader now, instead of when something using it is first drawn. */
  async compile(id: string): Promise<ShaderStatus> {
    const instance = this.create(id, { name: `${id} (compile)` });
    const probe = CreateBox('shader-probe', { size: 0.01 }, this.scene);
    probe.setEnabled(false);
    try {
      if (instance.material) {
        probe.material = instance.material;
        await instance.material.forceCompilationAsync(probe).catch(() => {});
      }
    } finally {
      probe.dispose();
      instance.dispose();
    }
    return this.status(id)!;
  }

  /** Advances animation. Presentation only: the simulation never reads it. */
  update(delta: number): void {
    this.seconds += delta;
  }

  /** @internal */
  apply(instance: ShaderInstance, name: string, value: ShaderValue): void {
    const parameter = instance.definition.parameters[name];
    const entry = this.registered.get(instance.definition.id)!;
    let checked: ShaderValue;
    try {
      if (!parameter) {
        throw new Error(`no parameter "${name}"; it has ${Object.keys(instance.definition.parameters).join(', ')}`);
      }
      checked = normalizeValue(name, parameter, value);
    } catch (error) {
      const message = `Material "${instance.name}": ${describeError(error)}`;
      this.note(entry, 'assignment', message);
      throw new EngineError('invalid-config', message);
    }
    instance.values[name] = checked;
    const { material } = instance;
    if (!material) return;
    switch (parameter.type) {
      case 'float': material.setFloat(name, checked as number); break;
      case 'color': material.setColor3(name, Color3.FromHexString(checked as string).toLinearSpace()); break;
      case 'vec2': material.setVector2(name, Vector2.FromArray(checked as number[])); break;
      case 'vec3': material.setVector3(name, Vector3.FromArray(checked as number[])); break;
      case 'vec4': material.setVector4(name, Vector4.FromArray(checked as number[])); break;
      case 'texture':
        material.setTexture(name, this.options.resolveTexture(checked as TextureRef, (message) => this.note(entry, 'loading', message)));
        break;
    }
  }

  /** @internal */
  drawable(instance: ShaderInstance): Material {
    const status = this.status(instance.definition.id);
    if (instance.material && status?.stage !== 'failed') return instance.material;
    if (!this.fallback) {
      this.fallback = new StandardMaterial('shader-fallback', this.scene);
      this.fallback.disableLighting = true;
      this.fallback.emissiveColor = Color3.FromHexString('#ff2bd6');
    }
    return this.fallback;
  }

  /** @internal */
  release(instance: ShaderInstance): void {
    if (!this.instances.delete(instance)) return;
    instance.material?.dispose();
    const entry = this.registered.get(instance.definition.id);
    if (entry) this.setStatus(entry, { instances: entry.status.instances - 1 });
  }

  dispose(): void {
    for (const instance of [...this.instances]) this.release(instance);
    for (const { program } of this.registered.values()) {
      if (!program) continue;
      delete ShaderStore.ShadersStore[`${program}VertexShader`];
      delete ShaderStore.ShadersStore[`${program}FragmentShader`];
    }
    this.registered.clear();
    this.fallback?.dispose();
    this.fallback = null;
    this.onStatus.clear();
  }

  private createMaterial(entry: Registered, program: string, name: string): ShaderMaterial {
    const { definition } = entry;
    const names = Object.entries(definition.parameters);
    const blended = definition.blend === 'alpha' || definition.blend === 'additive';
    const material = new ShaderMaterial(name, this.scene, { vertex: program, fragment: program }, {
      attributes: ['position', 'normal', 'uv'],
      uniforms: [...ENGINE_UNIFORMS, ...names.filter(([, p]) => p.type !== 'texture').map(([key]) => key)],
      samplers: names.filter(([, p]) => p.type === 'texture').map(([key]) => key),
      defines: definition.doubleSided ? ['#define DOUBLE_SIDED'] : [],
      needAlphaBlending: blended,
    });
    material.backFaceCulling = !definition.doubleSided;
    if (blended) material.disableDepthWrite = true;
    if (definition.blend === 'additive') material.alphaMode = Constants.ALPHA_ADD;

    material.onCompiled = () => {
      if (entry.status.stage === 'ready') return;
      this.setStatus(entry, {
        stage: 'ready',
        compileMs: performance.now() - (entry.startedAt ?? performance.now()),
        // A failed texture stays on record: the program is fine, its input is not.
        ...(entry.status.failedAt === 'loading' ? {} : { failedAt: undefined, error: undefined }),
      });
    };
    material.onError = (_effect, errors) => this.fail(entry, 'compilation', explainErrors(errors));
    if (entry.status.stage === 'registered') {
      entry.startedAt = performance.now();
      this.setStatus(entry, { stage: 'compiling' });
    }
    return material;
  }

  /** Sets what the engine supplies, and any values of the mesh's own, just before drawing. */
  private bind(instance: ShaderInstance, material: ShaderMaterial, mesh: AbstractMesh): void {
    const effect = material.getEffect();
    if (!effect) return;
    try {
      const { scene } = this;
      const { imageProcessingConfiguration: output, activeCamera } = scene;
      const toneMapping = output.toneMappingEnabled ? (output.toneMappingType === 1 ? 2 : 1) : 0;
      const light = instance.indoor ? DARK : this.lighting;
      effect.setFloat('e_time', this.seconds);
      if (activeCamera) effect.setVector3('e_eye', activeCamera.globalPosition);
      effect.setFloat4('e_output', output.exposure, toneMapping, output.applyByPostProcess ? 0 : 1, 0);
      const fogged = scene.fogEnabled && scene.fogMode === Scene.FOGMODE_LINEAR && mesh.applyFog;
      effect.setFloat3('e_fog', scene.fogStart, scene.fogEnd, fogged ? 1 : 0);
      // Additive light fades into fog, and does not add the fog's own colour.
      effect.setColor3('e_fogColor', instance.definition.blend === 'additive' ? Color3.Black() : scene.fogColor.toLinearSpace());
      effect.setVector3('e_sunDirection', light.sunDirection);
      effect.setColor3('e_sunColor', light.sunColor);
      effect.setColor3('e_skyColor', light.skyColor);
      effect.setColor3('e_groundColor', light.groundColor);
      this.bindOverrides(instance, effect, mesh);
    } catch (error) {
      this.fail(this.registered.get(instance.definition.id)!, 'rendering', describeError(error));
    }
  }

  /** Meshes may carry their own values. The material's are restored for the next mesh. */
  private bindOverrides(instance: ShaderInstance, effect: Effect, mesh: AbstractMesh): void {
    const overrides = (mesh.metadata as { parameters?: ShaderValues } | null)?.parameters;
    const previous = instance.overrides;
    if (!overrides && !previous) return;
    for (const [name, parameter] of Object.entries(instance.definition.parameters)) {
      const own = overrides && name in overrides;
      if (parameter.type === 'texture' || (!own && !(previous && name in previous))) continue;
      const value = own ? normalizeValue(name, parameter, overrides[name]) : instance.values[name];
      if (parameter.type === 'float') effect.setFloat(name, value as number);
      else if (parameter.type === 'color') effect.setColor3(name, Color3.FromHexString(value as string).toLinearSpace());
      else effect[parameter.type === 'vec2' ? 'setArray2' : parameter.type === 'vec3' ? 'setArray3' : 'setArray4'](name, value as number[]);
    }
    instance.overrides = overrides;
  }

  private fail(entry: Registered, failedAt: ShaderFailure, error: string): void {
    if (entry.status.stage === 'failed') return;
    this.setStatus(entry, { stage: 'failed', failedAt, error });
    const materials = new Set<Material | null>(
      [...this.instances].filter(({ definition }) => definition === entry.definition).map(({ material }) => material),
    );
    for (const mesh of this.scene.meshes) {
      if (!mesh.material || !materials.has(mesh.material)) continue;
      mesh.material = this.drawable([...this.instances].find(({ material }) => material === mesh.material)!);
    }
  }

  /** Records a problem that does not stop the shader from working. */
  private note(entry: Registered, failedAt: ShaderFailure, error: string): void {
    this.setStatus(entry, { failedAt, error });
  }

  private setStatus(entry: Registered, changes: Partial<ShaderStatus>): void {
    const before = entry.status;
    entry.status = { ...before, ...changes };
    if (before.stage !== entry.status.stage || before.error !== entry.status.error) this.onStatus.emit(entry.status);
  }
}
