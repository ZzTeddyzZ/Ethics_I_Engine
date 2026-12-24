/**
 * Loads the Havok WebAssembly module used by Babylon's HavokPlugin.
 *
 * The binary is vendored (see tools/vendor-havok.mjs) as deflate-compressed
 * base64, because the application is delivered as one self-contained HTML file
 * and a separately served .wasm file might not be available.
 */
import HavokPhysics from '@babylonjs/havok';
import { HAVOK_WASM_DEFLATE_BASE64 } from './havokWasm.data';

let loading: Promise<unknown> | null = null;

/** Decodes the vendored binary. Uses the browser's built-in decompression streams. */
export async function inflateHavokBinary(base64: string = HAVOK_WASM_DEFLATE_BASE64): Promise<ArrayBuffer> {
  const packed = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  const stream = new Response(packed).body!.pipeThrough(new DecompressionStream('deflate'));
  return new Response(stream).arrayBuffer();
}

/**
 * Resolves to the Havok module instance. Only the first call loads anything;
 * later calls share the same instance. Pass `wasmBinary` to use another binary.
 */
export function loadHavok(wasmBinary?: ArrayBuffer | Uint8Array): Promise<unknown> {
  loading ??= (async () => {
    const bytes = wasmBinary ? toArrayBuffer(wasmBinary) : await inflateHavokBinary();
    return HavokPhysics({ wasmBinary: bytes });
  })();
  return loading;
}

function toArrayBuffer(bytes: ArrayBuffer | Uint8Array): ArrayBuffer {
  return bytes instanceof ArrayBuffer ? bytes : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

/** Forgets the cached module, so that a failed load can be retried. */
export function resetHavokLoader(): void {
  loading = null;
}
