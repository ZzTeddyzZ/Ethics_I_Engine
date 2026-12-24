# Asset pipeline

**Status: partial.** The current engine can generate/cache procedural textures and resolve image textures by URL. It does not include a general imported-model pipeline or a general resource manager.

## What exists

- `TextureLibrary` creates shared white/noise textures and generated texture data.
- It caches image textures by URL so repeated references can reuse the same texture instance.
- Material definitions can refer to built-in generated textures or a URL texture through the shader/material texture-reference system.
- The current level geometry and laboratory props are primarily generated from TypeScript level definitions.
- The browser build is configured as a single-file output; Havok WebAssembly is vendored into source and inflated at runtime so a separate `.wasm` request is not required.

## What does not exist yet

- A general asset/resource manager with reference-counted ownership, load queues and progress reporting.
- A built-in glTF/GLB model loader. `@babylonjs/loaders` is not in the current runtime dependency list.
- A full import pipeline for skeletal animation, audio, or large streamed environments.
- KTX2/Basis texture transcoding.

## Current conventions

- Keep game-owned assets under `game/assets/` or the future game's own content directory; do not put game-specific content in `engine/`.
- Use metres, Y up and +Z forward for world content.
- Author collision shapes separately from detailed visual meshes when needed.
- Keep material definitions reusable and avoid duplicating large texture payloads.
- Record the source and licence of every third-party asset, including AI-generated assets where the tool or source terms require it.
- Do not assume a URL texture will be embedded in the single-file build. Cross-origin policy, availability and offline use must be tested.

## Build choice: single-file application

`vite-plugin-singlefile` produces `dist/index.html`. This is useful for the self-contained laboratory demonstration, but it is not a complete solution for games with large external assets. Embedding all models and textures in one HTML file can inflate the output and prevents efficient on-demand streaming.

Before a flagship game adopts substantial external content, choose and document an asset deployment strategy: bundled files, a directory-based build, or an explicit asset host. That change should be recorded in an ADR and tested in the intended distribution environment.
