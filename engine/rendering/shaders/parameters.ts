/** Checks shader definitions and values. Pure, so it can be tested without a GPU. */
import type { ShaderValue, TextureRef } from '../../core/shaderValues';
import type { ShaderDefinition, ShaderParameter } from './types';

const VECTOR_SIZE = { vec2: 2, vec3: 3, vec4: 4 } as const;
const IDENTIFIER = /^[a-z][A-Za-z0-9]*$/;
/** Names the engine's own GLSL uses. */
const RESERVED = new Set([
  'shade', 'displace', 'lit', 'noise3', 'fbm3', 'fresnel', 'toLinear', 'toGamma', 'position', 'normal', 'uv',
  'world', 'viewProjection', 'texture', 'main', 'discard', 'float', 'int', 'bool', 'mix', 'step', 'pow',
]);

const isTexture = (value: ShaderValue): value is TextureRef =>
  value === 'white' || value === 'noise' ||
  (typeof value === 'object' && !Array.isArray(value) && ('url' in value || 'material' in value));

/** Returns the value ready for use, or throws an explanation. */
export function normalizeValue(name: string, parameter: ShaderParameter, value: ShaderValue): ShaderValue {
  const reject = (expected: string): never => {
    throw new Error(`parameter "${name}" expects ${expected}, received ${JSON.stringify(value)}`);
  };
  switch (parameter.type) {
    case 'float': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return reject('a number');
      return Math.min(parameter.max ?? Infinity, Math.max(parameter.min ?? -Infinity, value));
    }
    case 'color':
      return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : reject('a "#rrggbb" colour');
    case 'texture':
      return isTexture(value) ? value : reject('"white", "noise", { url } or { material }');
    default: {
      const size = VECTOR_SIZE[parameter.type];
      const valid = Array.isArray(value) && value.length === size && value.every((n) => Number.isFinite(n));
      return valid ? [...(value as readonly number[])] : reject(`${size} numbers`);
    }
  }
}

/** Every problem with a definition, or an empty list. */
export function validateShader(definition: ShaderDefinition): string[] {
  const problems: string[] = [];
  if (!/^[a-z][a-z0-9-]*$/.test(definition.id)) problems.push('id must be lower-case letters, digits and hyphens');
  if (Object.keys(definition.source).length === 0) problems.push('no source for any backend');
  for (const [backend, source] of Object.entries(definition.source)) {
    if (backend === 'webgl2' && !/\bvec4\s+shade\s*\(\s*Surface\b/.test(source.fragment)) {
      problems.push('the webgl2 fragment source must define "vec4 shade(Surface s)"');
    }
  }
  for (const [name, parameter] of Object.entries(definition.parameters)) {
    if (!IDENTIFIER.test(name) || RESERVED.has(name)) {
      problems.push(`"${name}" cannot be used as a parameter name`);
      continue;
    }
    try {
      normalizeValue(name, parameter, parameter.default);
    } catch (error) {
      problems.push(`default of ${(error as Error).message}`);
    }
  }
  return problems;
}
