# Rendering Guide

This guide describes the rendering implementation present in the Ethics I Engine 0.2.0 archive. It is a source-level guide, not a claim that the rendering stack has passed a clean release build or GPU compatibility matrix.

## Current scope

`RenderSystem` owns the Babylon.js WebGL 2 engine, scene, camera, canvas integration, resize handling, quality configuration, and rendering-service lifecycle. The current renderer does **not** instantiate a WebGPU engine.

The rendering services are organized under `engine/rendering/`: materials, textures, lights, shadows, environment reflections, post-processing, custom shaders, diagnostics, debug drawing, decals, and geometry helpers. Consult the source exports for the exact public interface.

## Materials and textures

`MaterialLibrary` contains reusable surface presets and PBR material support. `TextureLibrary` supports generated/procedural texture assets and cached image textures referenced by URL. It is not a general asset database and does not provide a built-in glTF/GLB model-import pipeline in this archive. Model loading and broader asset lifecycle management remain future work.

Physics materials are separate from visual materials. A rendered metal surface does not automatically receive metal-like friction or restitution; define those properties in the physics material registry separately.

## Lighting and shadows

The lighting services include a light rig and configurable shadow support. The Rendering Laboratory contains light and shadow test areas. Lighting and shadow quality should be assessed on the target browser and GPU; a source definition or a successful scene initialization alone does not prove visual correctness on every device.

## Environment and post-processing

The rendering system includes environment/reflection support and a configurable post-processing service. The current laboratory provides comparison and diagnostic views. Expensive effects should be configured by quality profile or game settings rather than forced on every title.

## Quality profiles

The available profiles are `low`, `medium`, `high`, and `ultra`; custom configuration can be adjusted through the rendering configuration API. Inspect the current defaults before relying on a profile for performance guarantees. FPS depends on scene complexity, browser, driver, GPU, resolution, physics load, and post-processing.

## Custom shaders

`ShaderManager` registers `ShaderDefinition` objects, validates typed parameters, creates disposable `ShaderInstance` objects, tracks status, and exposes a fallback when compilation/drawing fails. Five built-ins are included: `unlit`, `fresnel`, `hologram`, `dissolve`, and `pulse`.

The current renderer and all five built-ins are WebGL 2 scoped. Although a shader-backend type includes a WebGPU slot for future extension, no WebGPU renderer or built-in WebGPU shader source is implemented in this archive. See [Shader Guide](SHADER_GUIDE.md), [Shader Authoring](SHADER_AUTHORING.md), and [ADR-005](decisions/ADR-005-SHADER-ARCHITECTURE.md).

## Diagnostics

The renderer exposes diagnostic data and the laboratory adds rendering comparison tools. Interpret metrics according to what the browser exposes: do not treat unavailable GPU timings or memory estimates as zero or as exact hardware measurements.

## Current limitations

- WebGL 2 is the implemented rendering backend; WebGPU is not implemented.
- Built-in shader sources are WebGL 2 only.
- There is no general model-import or asset-manager subsystem.
- Visual rendering quality and performance need target-device testing.
- Automated visual regression coverage is limited compared with the physics and gameplay unit tests.

For test commands and the evidence available in this archive, see [Testing Guide](TESTING_GUIDE.md) and [Milestone Status](MILESTONE_STATUS.md).
