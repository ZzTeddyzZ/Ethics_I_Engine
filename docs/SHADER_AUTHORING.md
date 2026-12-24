# Shader authoring

This guide describes the current shader-definition contract. The built-in examples in `engine/rendering/shaders/library.ts` are the most complete reference.

## Definition shape

A `ShaderDefinition` contains:

- `id`: lowercase letters, digits and hyphens.
- `description`: short human-readable purpose.
- `parameters`: named typed parameters with defaults and optional labels/ranges.
- `source`: a backend-to-source map. The current renderer uses `webgl2` source only.
- optional blend mode (`opaque`, `alpha`, `additive`) and `doubleSided` flag.

Supported parameter types are `float`, `color`, `vec2`, `vec3`, `vec4`, and `texture`. Texture references can be `white`, `noise`, `{ url }`, or `{ material }`.

## Fragment contract

A WebGL 2 fragment source defines:

```glsl
vec4 shade(Surface s) {
  return vec4(vec3(1.0), 1.0);
}
```

The manager assembles the author's `shade` function into an engine shader program. The provided `Surface` includes world/local position, normal, view direction and UV coordinates. The engine GLSL helper layer provides lighting, Fresnel/noise helpers, fog and output encoding; consult `engine/rendering/shaders/glsl.ts` for the exact current symbols and semantics.

An optional vertex source may define `vec3 displace(vec3 local, vec3 normal)` to modify the local vertex position. Keep displacement modest and ensure the mesh bounds remain appropriate for culling.

## Parameter rules

Parameter names must be valid identifiers and cannot collide with reserved shader helper names. Float values are finite and clamped to declared `min`/`max`; colors use `#rrggbb`; vector values must contain the exact number of finite values; texture values must match `TextureRef`.

Set parameters at runtime through `ShaderInstance.set`. Parameter changes do not require recompiling the program.

## Backend rules

- Supply `source.webgl2` for the current renderer.
- Do not claim WebGPU support based only on the `ShaderBackend` type union. The current `ShaderManager` only assembles WebGL 2 source and `RenderSystem` creates a WebGL engine.
- If adding WebGPU later, implement and test both the renderer backend and the corresponding shader compilation/material path, then record an ADR and update the manifest.

## Testing checklist

1. Validate definition IDs and parameter defaults.
2. Test invalid values and unknown parameter names.
3. Compile in an actual WebGL 2 browser.
4. Confirm the material appears on the intended mesh.
5. Change each exposed parameter at runtime.
6. Confirm the fallback and error report work for a deliberately invalid shader.
7. Check resize, quality-profile changes, disposal and repeated material creation for resource leaks.
8. Inspect the result at more than one viewport size and on a representative hardware GPU before release.
