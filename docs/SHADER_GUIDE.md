# Shader guide

The engine includes a WebGL 2 shader-management system and five built-in shader definitions. The shader API is exported from `engine/rendering/index.ts` and the top-level `engine/index.ts`.

## Current backend support

The current `RenderSystem` creates Babylon's WebGL `Engine`. The built-in shader library contains WebGL 2 (GLSL) sources. `ShaderBackend` also names `webgpu`, but a WebGPU renderer and WebGPU source implementation are not included in this archive. A definition without source for the active backend is reported as unsupported and uses the renderer's fallback material.

## Built-in library

| ID | Purpose | Typical use |
| --- | --- | --- |
| `unlit` | Color/texture without scene lighting | Displays and unlit surfaces |
| `fresnel` | View-angle rim emphasis | Shields, outlines, energy effects |
| `hologram` | Scanlines, sweep, flicker and glow | Holographic displays |
| `dissolve` | Noise/texture threshold with edge glow | Destruction and transitions |
| `pulse` | Animated glow and moving bands | Machinery, energy surfaces, indicators |

The source definitions are in `engine/rendering/shaders/library.ts`. The Rendering Laboratory presents them in its Shader control group and uses them on example materials.

## Manager lifecycle

`RenderSystem.shaders` exposes the `ShaderManager` after renderer initialization.

1. Register a `ShaderDefinition` with `register(definition)`.
2. Create a `ShaderInstance` with `create(id, options)`.
3. Assign `instance.drawn` to a mesh's material.
4. Change supported parameters with `instance.set(name, value)`.
5. Inspect `status(id)`, `report()`, and the `onStatus` signal.
6. Dispose the instance when it is no longer used; the manager releases its resources on renderer disposal.

`compile(id)` can compile/probe a registered shader before first visible use. Compilation is device/runtime dependent and must be tested in a browser.

## Failure handling

Definitions and parameter values are validated. Status stages distinguish registration, compilation, failure and unsupported-source conditions. Errors include the stage where they arose. If a shader cannot be drawn, the manager supplies a conspicuous fallback material rather than silently drawing an ordinary material as though the requested shader had succeeded.

See [Shader authoring](SHADER_AUTHORING.md) for the source contract.
