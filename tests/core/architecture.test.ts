import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '../..');

/** Every module specifier in a folder's TypeScript files, resolved to a project path. */
function importsIn(folder: string): { file: string; target: string }[] {
  return readdirSync(path.join(root, folder), { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.tsx?$/.test(name))
    .flatMap((name) => {
      const file = path.posix.join(folder, name.split(path.sep).join('/'));
      const source = readFileSync(path.join(root, file), 'utf8');
      const specifiers = source.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g);
      return [...specifiers].map(([, specifier]) => ({
        file,
        target: specifier.startsWith('.')
          ? path.posix.join(path.posix.dirname(file), specifier)
          : specifier,
      }));
    });
}

const violations = (folder: string, forbidden: RegExp): string[] =>
  importsIn(folder)
    .filter(({ target }) => forbidden.test(target))
    .map(({ file, target }) => `${file} -> ${target}`);

describe('layer boundaries', () => {
  it('scans real files', () => {
    expect(importsIn('engine').length).toBeGreaterThan(50);
  });

  it('keeps the engine independent of games, examples and the application shell', () => {
    expect(violations('engine', /^(game|examples|src|tests)\//)).toEqual([]);
    expect(violations('engine', /^react/)).toEqual([]);
  });

  it('keeps Babylon.js inside engine/rendering and the physics backend adapter (ADR-004)', () => {
    const outside = violations('engine', /^@babylonjs/).filter(
      (entry) => !entry.startsWith('engine/rendering/') && !entry.startsWith('engine/physics/backend/babylon/'),
    );
    expect(outside).toEqual([]);
    expect(violations('game', /^@babylonjs/)).toEqual([]);
  });

  it.each(['core', 'physics', 'entities', 'input', 'world', 'rendering', 'interface', 'developer'])(
    'keeps engine core system "%s" independent of the gameplay framework',
    (system) => {
      const gameplay = /^engine\/(player|weapons|combat|enemies|interaction)(\/|$)/;
      expect(violations(`engine/${system}`, gameplay)).toEqual([]);
    },
  );

  it('keeps engine/core free of other subsystems', () => {
    expect(violations('engine/core', /^engine\/(?!core\/)/)).toEqual([]);
  });

  it('keeps the game to the public engine entry point', () => {
    expect(violations('game', /^engine\/./)).toEqual([]);
  });

  it('keeps examples independent of the laboratory', () => {
    expect(violations('examples', /^(game|src)\//)).toEqual([]);
  });
});
