import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ENGINE_API_VERSION, ENGINE_NAME, ENGINE_VERSION } from '../../engine/core';

const root = path.resolve(import.meta.dirname, '../..');
const readJson = (file: string) => JSON.parse(readFileSync(path.join(root, file), 'utf8'));

interface Capability {
  id: string;
  status: 'implemented' | 'partial' | 'planned';
  verification: string[];
}

describe('ENGINE_MANIFEST.json', () => {
  const manifest = readJson('ENGINE_MANIFEST.json');
  const packageJson = readJson('package.json');
  const capabilities: Capability[] = manifest.capabilities;

  it('agrees with the code and package.json', () => {
    expect(manifest.name).toBe(ENGINE_NAME);
    expect(manifest.version).toBe(ENGINE_VERSION);
    expect(manifest.apiVersion).toBe(ENGINE_API_VERSION);
    expect(packageJson.version).toBe(ENGINE_VERSION);
    expect(manifest.dependencies.runtime).toEqual(packageJson.dependencies);
    expect(manifest.dependencies.development).toEqual(packageJson.devDependencies);
  });

  it('names existing evidence for everything it calls verified', () => {
    const evidence = capabilities.flatMap(({ verification }) => verification);
    expect(evidence.filter((file) => !existsSync(path.join(root, file)))).toEqual([]);
  });

  it('never marks planned work as verified, and never repeats an id', () => {
    const planned = capabilities.filter(({ status }) => status === 'planned');
    expect(planned.length).toBeGreaterThan(0);
    expect(planned.filter(({ verification }) => verification.length > 0)).toEqual([]);
    expect(new Set(capabilities.map(({ id }) => id)).size).toBe(capabilities.length);
  });
});
