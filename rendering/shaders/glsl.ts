/**
 * The GLSL that surrounds an author's `shade` function.
 *
 * It supplies the surface, lighting that matches the engine's plain materials,
 * noise, fog and output encoding. Output is encoded here when materials draw
 * straight to the screen, and left linear when post-processing encodes it later,
 * so a shader looks the same either way.
 */
import type { ShaderDefinition, ShaderParameterType, ShaderSource } from './types';

const UNIFORM_TYPES: Record<ShaderParameterType, string> = {
  float: 'float', color: 'vec3', vec2: 'vec2', vec3: 'vec3', vec4: 'vec4', texture: 'sampler2D',
};

/** Set by the engine for every draw. */
export const ENGINE_UNIFORMS = [
  'world', 'viewProjection', 'e_time', 'e_eye', 'e_output', 'e_fog', 'e_fogColor',
  'e_sunDirection', 'e_sunColor', 'e_skyColor', 'e_groundColor',
];

const VARYINGS = `
varying vec3 v_world;
varying vec3 v_local;
varying vec3 v_normal;
varying vec2 v_uv;`;

const HELPERS = `
const float TAU = 6.28318530718;

struct Surface {
  vec3 world;   // position in the level
  vec3 local;   // position on the object, unaffected by its movement
  vec3 normal;
  vec3 view;    // unit vector toward the camera
  vec2 uv;
};

vec3 toLinear(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }
vec3 toGamma(vec3 c) { return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2)); }

float hash3(vec3 p) {
  p = fract(p * 0.3183099 + 0.1) * 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

// Value noise from 0 to 1.
float noise3(vec3 p) {
  vec3 cell = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash3(cell), hash3(cell + vec3(1, 0, 0)), f.x), mix(hash3(cell + vec3(0, 1, 0)), hash3(cell + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash3(cell + vec3(0, 0, 1)), hash3(cell + vec3(1, 0, 1)), f.x), mix(hash3(cell + vec3(0, 1, 1)), hash3(cell + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}

// Four octaves of noise, from 0 to 1.
float fbm3(vec3 p) {
  float sum = 0.0;
  float amplitude = 0.5333;
  for (int i = 0; i < 4; i++) {
    sum += amplitude * noise3(p);
    p = p * 2.03 + 11.7;
    amplitude *= 0.5;
  }
  return sum;
}

// 0 facing the camera, 1 at the silhouette.
float fresnel(Surface s, float power) {
  return pow(clamp(1.0 - abs(dot(s.normal, s.view)), 0.0, 1.0), power);
}

// Sun and sky light on a linear colour, matching the engine's plain materials.
vec3 lit(Surface s, vec3 color) {
  vec3 light = mix(e_groundColor, e_skyColor, s.normal.y * 0.5 + 0.5)
    + e_sunColor * max(dot(s.normal, -e_sunDirection), 0.0);
  return toLinear(toGamma(color) * light);
}`;

const OUTPUT = `
const mat3 E_ACES_IN = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
const mat3 E_ACES_OUT = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);

vec3 e_encode(vec3 c) {
  if (e_output.z < 0.5) return c;
  c *= e_output.x;
  if (e_output.y > 1.5) {
    c = E_ACES_IN * c;
    c = E_ACES_OUT * ((c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081));
  } else if (e_output.y > 0.5) {
    c = 1.0 - exp2(-1.590579 * c);
  }
  return toGamma(clamp(c, 0.0, 1.0));
}

void main() {
  Surface s;
  s.world = v_world;
  s.local = v_local;
  s.normal = normalize(v_normal);
  s.view = normalize(e_eye - v_world);
  s.uv = v_uv;
#ifdef DOUBLE_SIDED
  if (dot(s.normal, s.view) < 0.0) s.normal = -s.normal;
#endif
  vec4 shaded = shade(s);
  float clear = e_fog.z > 0.5 ? clamp((e_fog.y - distance(e_eye, v_world)) / (e_fog.y - e_fog.x), 0.0, 1.0) : 1.0;
  gl_FragColor = vec4(e_encode(mix(e_fogColor, shaded.rgb, clear)), shaded.a);
}`;

/**
 * Numbers an author's lines, so that compiler messages refer to their source and
 * not to the assembled program.
 */
const numbered = (source: string): string =>
  source
    .split('\n')
    .map((line, i) => (line.trim() && !line.trim().startsWith('#') ? `#line ${i + 1}\n${line}` : line))
    .join('\n');

export function assemble(definition: ShaderDefinition, source: ShaderSource): { vertex: string; fragment: string } {
  const entries = Object.entries(definition.parameters);
  const declare = (textures: boolean): string =>
    entries
      .filter(([, { type }]) => textures || type !== 'texture')
      .map(([name, { type }]) => `uniform ${UNIFORM_TYPES[type]} ${name};`)
      .join('\n');

  const vertex = `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
attribute vec2 uv;
#include<instancesDeclaration>
uniform mat4 viewProjection;
uniform float e_time;
${declare(false)}
${VARYINGS}
${source.vertex ? numbered(source.vertex) : 'vec3 displace(vec3 local, vec3 normal) { return local; }'}
void main() {
#include<instancesVertex>
  vec3 local = displace(position, normal);
  vec4 placed = finalWorld * vec4(local, 1.0);
  v_world = placed.xyz;
  v_local = position;
  v_normal = mat3(finalWorld) * normal;
  v_uv = uv;
  gl_Position = viewProjection * placed;
}`;

  const fragment = `
precision highp float;
${VARYINGS}
uniform float e_time;
uniform vec3 e_eye;
uniform vec4 e_output;
uniform vec3 e_fog;
uniform vec3 e_fogColor;
uniform vec3 e_sunDirection;
uniform vec3 e_sunColor;
uniform vec3 e_skyColor;
uniform vec3 e_groundColor;
${declare(true)}
${HELPERS}
${numbered(source.fragment)}
${OUTPUT}`;
  return { vertex, fragment };
}

/** Turns a compiler log into messages that name the author's lines. */
export function explainErrors(log: string): string {
  const messages = [...log.matchAll(/ERROR:\s*\d+:(\d+):\s*([^\n\r]+)/g)].map(([, line, text]) => `line ${line}: ${text.trim()}`);
  return messages.length > 0 ? [...new Set(messages)].join('; ') : log.trim().split('\n').slice(0, 3).join(' ');
}
