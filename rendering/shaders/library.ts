/**
 * The engine's shader library. Each entry is an ordinary definition, written the
 * way a game would write its own, and doubles as a reference for authors.
 */
import type { ShaderDefinition } from './types';

export const unlitShader: ShaderDefinition = {
  id: 'unlit',
  description: 'A plain colour or texture that ignores lighting',
  blend: 'alpha',
  parameters: {
    color: { type: 'color', default: '#ffffff', label: 'Colour' },
    brightness: { type: 'float', default: 1, min: 0, max: 8, label: 'Brightness' },
    opacity: { type: 'float', default: 1, min: 0, max: 1, label: 'Opacity' },
    map: { type: 'texture', default: 'white' },
    tiling: { type: 'vec2', default: [1, 1] },
  },
  source: {
    webgl2: {
      fragment: `
vec4 shade(Surface s) {
  vec4 texel = texture2D(map, s.uv * tiling);
  return vec4(toLinear(texel.rgb) * color * brightness, texel.a * opacity);
}`,
    },
  },
};

export const fresnelShader: ShaderDefinition = {
  id: 'fresnel',
  description: 'Light that gathers at the silhouette: shields, outlines, energy',
  blend: 'alpha',
  parameters: {
    coreColor: { type: 'color', default: '#0b2a3a', label: 'Core colour' },
    rimColor: { type: 'color', default: '#63dcff', label: 'Rim colour' },
    power: { type: 'float', default: 2.6, min: 0.3, max: 8, label: 'Fresnel power' },
    intensity: { type: 'float', default: 2.2, min: 0, max: 8, label: 'Intensity' },
    falloff: { type: 'float', default: 0, min: 0, max: 0.9, label: 'Falloff start' },
    coreOpacity: { type: 'float', default: 0.25, min: 0, max: 1, label: 'Core opacity' },
    pulse: { type: 'float', default: 0.25, min: 0, max: 1, label: 'Pulse amount' },
    pulseSpeed: { type: 'float', default: 0.5, min: 0, max: 6, label: 'Pulses per second' },
    opacity: { type: 'float', default: 1, min: 0, max: 1, label: 'Opacity' },
  },
  source: {
    webgl2: {
      fragment: `
vec4 shade(Surface s) {
  // Falloff keeps the middle clear and squeezes the glow toward the edge.
  float rim = smoothstep(falloff, 1.0, fresnel(s, 1.0));
  rim = pow(rim, power);
  float beat = 1.0 + pulse * sin(e_time * pulseSpeed * TAU);
  vec3 glow = rimColor * rim * intensity * beat;
  return vec4(coreColor + glow, clamp(coreOpacity + rim * beat, 0.0, 1.0) * opacity);
}`,
    },
  },
};

export const hologramShader: ShaderDefinition = {
  id: 'hologram',
  description: 'A projected image with scanlines, a sweep and an unsteady signal',
  blend: 'additive',
  doubleSided: true,
  parameters: {
    color: { type: 'color', default: '#2fd6c3', label: 'Base colour' },
    glowColor: { type: 'color', default: '#c9fff6', label: 'Glow colour' },
    glow: { type: 'float', default: 1.4, min: 0, max: 6, label: 'Glow' },
    opacity: { type: 'float', default: 0.75, min: 0, max: 1, label: 'Opacity' },
    scanlines: { type: 'float', default: 28, min: 0, max: 120, label: 'Scanlines per metre' },
    scanSpeed: { type: 'float', default: 0.35, min: -3, max: 3, label: 'Scan speed' },
    scanDepth: { type: 'float', default: 0.55, min: 0, max: 1, label: 'Scanline depth' },
    edge: { type: 'float', default: 1.8, min: 0.2, max: 6, label: 'Edge power' },
    flicker: { type: 'float', default: 0.18, min: 0, max: 1, label: 'Flicker' },
    map: { type: 'texture', default: 'white' },
  },
  source: {
    webgl2: {
      fragment: `
vec4 shade(Surface s) {
  float line = 0.5 + 0.5 * sin((s.world.y * scanlines - e_time * scanSpeed * scanlines * 0.1) * TAU);
  float scan = 1.0 - scanDepth * line;
  // A bright band that climbs every few seconds.
  float sweep = smoothstep(0.93, 1.0, 1.0 - abs(fract(s.world.y * 0.4 - e_time * 0.22) - 0.5) * 2.0);
  float unsteady = 1.0 - flicker * noise3(vec3(e_time * 11.0, floor(s.world.y * 6.0), 3.0));
  float rim = fresnel(s, edge);
  vec3 image = toLinear(texture2D(map, s.uv).rgb);
  float strength = (0.35 + rim) * scan * unsteady + sweep * 0.6;
  return vec4(color * image * strength + glowColor * glow * rim * scan * unsteady, clamp(strength, 0.0, 1.0) * opacity);
}`,
    },
  },
};

export const dissolveShader: ShaderDefinition = {
  id: 'dissolve',
  description: 'A lit surface that burns away along a glowing edge',
  parameters: {
    progress: { type: 'float', default: 0, min: 0, max: 1, label: 'Progress' },
    threshold: { type: 'float', default: 0, min: -0.5, max: 0.5, label: 'Threshold' },
    edgeWidth: { type: 'float', default: 0.07, min: 0.005, max: 0.4, label: 'Edge width' },
    edgeColor: { type: 'color', default: '#ff7a1f', label: 'Edge colour' },
    edgeGlow: { type: 'float', default: 6, min: 0, max: 20, label: 'Edge glow' },
    noiseScale: { type: 'float', default: 3.5, min: 0.3, max: 20, label: 'Pattern size' },
    maskAmount: { type: 'float', default: 0, min: 0, max: 1, label: 'Texture mask' },
    mask: { type: 'texture', default: 'noise' },
    tint: { type: 'color', default: '#ffffff', label: 'Surface colour' },
    map: { type: 'texture', default: 'white' },
    tiling: { type: 'vec2', default: [1, 1] },
  },
  source: {
    webgl2: {
      fragment: `
vec4 shade(Surface s) {
  float pattern = mix(fbm3(s.local * noiseScale), texture2D(mask, s.uv * tiling).r, maskAmount);
  // Reaches past both ends of the noise, so 0 shows everything and 1 nothing.
  float cut = mix(-edgeWidth, 1.001, clamp(progress + threshold * step(0.001, progress), 0.0, 1.0));
  if (pattern < cut) discard;
  float burning = (1.0 - smoothstep(0.0, edgeWidth, pattern - cut)) * step(0.001, progress);
  vec3 body = lit(s, toLinear(texture2D(map, s.uv * tiling).rgb) * tint);
  return vec4(body * (1.0 - burning) + edgeColor * burning * edgeGlow, 1.0);
}`,
    },
  },
};

export const pulseShader: ShaderDefinition = {
  id: 'pulse',
  description: 'A lit surface with a glow that beats and moving bands of light',
  parameters: {
    baseColor: { type: 'color', default: '#20262a', label: 'Base colour' },
    glowColor: { type: 'color', default: '#ffb02e', label: 'Glow colour' },
    intensity: { type: 'float', default: 3, min: 0, max: 16, label: 'Glow' },
    speed: { type: 'float', default: 0.8, min: 0, max: 8, label: 'Beats per second' },
    pulse: { type: 'float', default: 0.5, min: 0, max: 1, label: 'Beat depth' },
    bands: { type: 'float', default: 2, min: 0, max: 20, label: 'Bands per metre' },
    bandWidth: { type: 'float', default: 0.35, min: 0.02, max: 1, label: 'Band width' },
    scroll: { type: 'float', default: 0.6, min: -6, max: 6, label: 'Scroll speed' },
    direction: { type: 'vec3', default: [0, 1, 0] },
  },
  source: {
    webgl2: {
      fragment: `
vec4 shade(Surface s) {
  float beat = 1.0 - pulse * (0.5 + 0.5 * sin(e_time * speed * TAU));
  float across = abs(fract(dot(s.local, direction) * bands - e_time * scroll) - 0.5) * 2.0;
  // With no bands, or full width, the whole surface glows.
  float band = bands < 0.01 ? 1.0 : smoothstep(1.0 - bandWidth, 1.0 - bandWidth * 0.5, 1.0 - across + step(0.999, bandWidth));
  return vec4(lit(s, baseColor) + glowColor * intensity * beat * band, 1.0);
}`,
    },
  },
};

export const SHADER_LIBRARY: readonly ShaderDefinition[] = [
  unlitShader,
  fresnelShader,
  hologramShader,
  dissolveShader,
  pulseShader,
];
