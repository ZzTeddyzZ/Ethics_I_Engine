# ADR-001: Technology

**Status:** Accepted; historical decision dated to 0.1.0, amended by ADR-004 for the 0.2.0 physics backend.

## Context

The project asked for TypeScript, Babylon.js, a browser runtime, and HTML and CSS for the interface. Versions had to be stable and compatible with each other. The hosting environment supplies a Vite template and requires `src/App.tsx` as the entry.

## Decisions

### Babylon.js rendering boundary (original 0.1.0 decision; amended)

The original 0.1.0 implementation used `@babylonjs/core` for rendering only, with imports confined to `engine/rendering/`. That kept the original player simulation independent of browser rendering and gave the engine control over first-person movement.

**Amendment in 0.2.0:** the engine now also uses Babylon.js in the isolated `engine/physics/backend/babylon/` adapter to integrate Physics V2/Havok. Gameplay systems continue to use engine-owned physics interfaces. This amendment is documented in [ADR-004](ADR-004-PHYSICS-BACKEND.md) and enforced by the architecture test. Babylon camera controls and its built-in player controller are still not the engine's movement implementation.

### WebGL 2 baseline; WebGPU deferred

The current `RenderSystem` creates Babylon.js WebGL `Engine`. WebGPU was not validated in the original project environment and remains unimplemented in this 0.2.0 snapshot. The shader manager and five built-in shader definitions currently provide WebGL 2 sources only. Do not advertise WebGPU support until both the renderer and shader pipeline are implemented and tested. See [ADR-005](ADR-005-SHADER-ARCHITECTURE.md).

### React for the menu shell only

The template mounts a React component. The start menu, settings and error screen in `src/` use React and Tailwind CSS. The in-game HUD is plain HTML and CSS, as requested, and the engine may not import React. `examples/basic_fps` runs without either.

### Vite 7, Vitest 4, TypeScript 5.9

Vite came with the template and was updated from 7.3.7 to 7.3.8 for a critical security advisory. Vitest 5 requires Node.js 22, so version 4 was chosen to keep Node.js 20 working. Newer major versions of Vite and TypeScript exist and were left alone, because nothing here needs them.

### Playwright for browser tests

Pointer lock, resizing and WebGL cannot be tested without a browser. It is a development dependency only, and its browser is downloaded separately.

### Exact versions

Dependencies are pinned, and the lock file is part of the project.

## Alternatives considered

| Alternative | Why not |
| --- | --- |
| Three.js | Capable, but Babylon.js was requested and nothing argued against it |
| Havok or Rapier physics | The original 0.1.0 decision deferred a rigid-body backend; Havok was later adopted behind an isolated adapter. See ADR-004. |
| No React at all | Possible, but the hosting environment expects it. Confining it to `src/` costs the engine nothing |

## Consequences

- Babylon.js makes up most of the browser build.
- Babylon imports are allowed in `engine/rendering/` and the isolated `engine/physics/backend/babylon/` adapter only; this supersedes the original renderer-only import rule.
- Some conveniences, such as Babylon's built-in camera controls, had to be written again.
- The single-file build will not suit games with large assets. See [ASSET_PIPELINE](../ASSET_PIPELINE.md).
