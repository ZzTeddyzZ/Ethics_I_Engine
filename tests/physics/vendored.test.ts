import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { HAVOK_VERSION, HAVOK_WASM_BYTES, HAVOK_WASM_SHA256 } from '../../engine/physics/backend/babylon/havokWasm.data';
import { inflateHavokBinary } from '../../engine/physics/backend/babylon/havokLoader';

describe('vendored Havok binary', () => {
  it('matches the installed @babylonjs/havok package byte for byte', async () => {
    const installed = readFileSync(path.resolve(import.meta.dirname, '../../node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm'));
    const pkg = JSON.parse(readFileSync(path.resolve(import.meta.dirname, '../../node_modules/@babylonjs/havok/package.json'), 'utf8'));
    expect(pkg.version).toBe(HAVOK_VERSION);
    expect(installed.length).toBe(HAVOK_WASM_BYTES);
    const inflated = Buffer.from(await inflateHavokBinary());
    expect(inflated.length).toBe(HAVOK_WASM_BYTES);
    expect(createHash('sha256').update(inflated).digest('hex')).toBe(HAVOK_WASM_SHA256);
  }, 60000);
});
