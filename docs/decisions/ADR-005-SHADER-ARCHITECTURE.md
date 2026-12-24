# ADR-005: Engine-owned shader definitions and manager

**Status:** Accepted in the 0.2.0 source snapshot.

## Context

The renderer needed reusable effects for future games without placing shader source inside the laboratory or specific game content. Developers also needed parameter validation, a way to inspect compilation failures, and a fallback when a shader was unsupported or failed.

## Decision

Define shaders as data (`ShaderDefinition`) with a stable ID, description, typed parameter schema, backend-specific source, optional blend mode and sidedness. Register definitions with `ShaderManager`, create disposable `ShaderInstance` objects, and change material parameters without recompiling the shader program.

The manager assembles author source with the engine's GLSL helper layer, validates parameter values, tracks lifecycle/error status, reuses a program across material instances, and exposes a conspicuous fallback material if a shader cannot be drawn.

The initial shader library contains `unlit`, `fresnel`, `hologram`, `dissolve`, and `pulse`.

## Current backend scope

The current `RenderSystem` creates Babylon's WebGL `Engine`. The manager assembles WebGL 2 source; all built-in definitions currently provide `webgl2` source only. The `ShaderBackend` type includes a `webgpu` value as an extension point, but this archive does not implement a WebGPU renderer or a WebGPU shader pipeline.

## Consequences

- Game-specific shaders can be registered without editing the built-in library.
- Parameter values are validated before being sent to a material.
- Compilation and unsupported-backend states are visible through status/report interfaces.
- Shader instances and manager resources require explicit disposal.
- WebGPU must not be advertised until the renderer and shader pipeline both implement and test that backend.
- A future shader language/backend expansion requires an ADR and authoring-guide updates.
