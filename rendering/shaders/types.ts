import type { ShaderValue } from '../../core/shaderValues';

/** Rendering technologies a shader can have source for. The renderer currently creates WebGL 2 only. */
export type ShaderBackend = 'webgl2' | 'webgpu';

export type ShaderParameterType = 'float' | 'color' | 'vec2' | 'vec3' | 'vec4' | 'texture';

export interface ShaderParameter {
  readonly type: ShaderParameterType;
  readonly default: ShaderValue;
  /** Shown by tuning tools. */
  readonly label?: string;
  /** Limits for floats. Values outside are clamped. */
  readonly min?: number;
  readonly max?: number;
}

export interface ShaderSource {
  /**
   * Must define `vec4 shade(Surface s)`, returning linear colour and opacity.
   * Parameters are uniforms with the same names. See docs/SHADER_AUTHORING.md.
   */
  readonly fragment: string;
  /** May define `vec3 displace(vec3 local, vec3 normal)`, returning a new local position. */
  readonly vertex?: string;
}

export interface ShaderDefinition {
  /** Letters, digits and hyphens. */
  readonly id: string;
  readonly description: string;
  readonly parameters: Readonly<Record<string, ShaderParameter>>;
  /** Source per backend. A backend without source draws the fallback material and reports it. */
  readonly source: Partial<Record<ShaderBackend, ShaderSource>>;
  readonly blend?: 'opaque' | 'alpha' | 'additive';
  readonly doubleSided?: boolean;
}

export type ShaderStage = 'registered' | 'compiling' | 'ready' | 'failed' | 'unsupported';
/** Where a problem arose, so that nobody has to guess. */
export type ShaderFailure = 'registration' | 'loading' | 'compilation' | 'assignment' | 'rendering';

export interface ShaderStatus {
  readonly id: string;
  readonly stage: ShaderStage;
  readonly failedAt?: ShaderFailure;
  readonly error?: string;
  /** Milliseconds from first use until the program was ready. Includes waiting for a frame. */
  readonly compileMs?: number;
  /** Materials currently using this shader. */
  readonly instances: number;
}

export interface ShaderReport {
  readonly backend: ShaderBackend | null;
  readonly registered: number;
  readonly ready: number;
  readonly failed: number;
  /** Programs built, compared with materials that needed one. The difference was served from cache. */
  readonly programs: number;
  readonly instancesCreated: number;
  readonly shaders: readonly ShaderStatus[];
}
