/** Overlay pages and commands for rendering and shaders. */
import type { ShaderValue } from '../core/shaderValues';
import { QUALITY_PROFILES, type QualityProfile, type RenderSystem } from '../rendering';
import type { DeveloperSystem } from './DeveloperSystem';

export function addRenderingTools(
  developer: DeveloperSystem,
  renderer: RenderSystem,
  /** Name of the material under the crosshair, if any. */
  materialInView: () => string | null,
): void {
  developer.addProbe('rendering', {
    page: 'rendering',
    read: () => {
      const { drawCalls, triangles, meshes, lights, textures, estimatedTextureMegabytes, gpuMs, width, height } = renderer.diagnostics.read();
      const { profile, settings } = renderer.quality;
      const effects = renderer.post.active;
      return [
        ['backend, profile', `${renderer.shaders.backend ?? 'WebGL 1'}, ${profile}`],
        ['resolution', `${width} x ${height}, scale ${settings.resolutionScale.toFixed(2)}`],
        ['draw calls', String(drawCalls)],
        ['triangles', triangles.toLocaleString('en')],
        ['meshes drawn', `${meshes.drawn}, ${meshes.culled} culled, ${meshes.total} total`],
        ['lights', `${lights.on} on, ${lights.withShadows} with shadows`],
        ['textures', `${textures}, about ${estimatedTextureMegabytes.toFixed(0)} MB`],
        ['gpu time', gpuMs === null ? 'not available' : `${gpuMs.toFixed(2)} ms`],
        ['effects', effects.length ? effects.join(', ') : 'none'],
        ['reflections', renderer.reflections.error ?? renderer.reflections.current],
        ['material', materialInView() ?? 'none'],
      ];
    },
  });
  developer.addProbe('shaders', {
    page: 'shaders',
    read: () => {
      const { shaders } = renderer;
      const report = shaders.report();
      return [
        ['ready', `${report.ready} of ${report.registered}, ${report.failed} failed`],
        ['programs, materials', `${report.programs}, ${report.instancesCreated}`],
        ...report.shaders.map(({ id, stage, failedAt, compileMs, instances }): [string, string] => [
          id,
          `${stage}${failedAt ? ` at ${failedAt}` : ''}${compileMs !== undefined ? `, ${compileMs.toFixed(0)} ms` : ''}, ${instances} in use`,
        ]),
        ...report.shaders.filter(({ error }) => error).map(({ id, error }): [string, string] => [`${id} error`, error!]),
      ];
    },
  });

  developer.commands.register({
    name: 'render',
    description: 'Graphics profile, or rendering statistics',
    usage: '[profile | stats]',
    run: ([word]) => {
      if (word === 'stats' || !word) return JSON.stringify({ quality: renderer.quality.profile, ...renderer.diagnostics.read() });
      if (!Object.hasOwn(QUALITY_PROFILES, word)) throw new Error(`profiles are ${Object.keys(QUALITY_PROFILES).join(', ')}`);
      renderer.setQuality(word as QualityProfile);
      return `profile: ${word}`;
    },
  });
  developer.commands.register({
    name: 'shader',
    description: 'List shaders, or change a parameter of a material drawn with one',
    usage: '[list | set <material, _ for spaces> <parameter> <value>]',
    run: ([action = 'list', material = '', parameter = '', ...value]) => {
      if (action === 'list') {
        return renderer.shaders.report().shaders.map(({ id, stage, error }) => `${id}: ${stage}${error ? ` (${error})` : ''}`).join('\n');
      }
      const name = material.replaceAll('_', ' ');
      const shader = renderer.materials?.get(name).shader;
      if (!shader) throw new Error(`"${name}" is not drawn with a shader`);
      const numbers = value.map(Number);
      const parsed: ShaderValue = numbers.every(Number.isFinite) ? (numbers.length === 1 ? numbers[0] : numbers) : value.join(' ');
      shader.set(parameter, parsed);
      return `${name}: ${parameter} = ${JSON.stringify(shader.values[parameter])}`;
    },
  });
}
