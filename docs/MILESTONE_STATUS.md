# Milestone status

This is the continuation record for the **archive currently being audited**. Read this file, then the Charter and Technical Specification, before continuing development.

## Current archive identity

| Item | Value |
| --- | --- |
| Project | Ethics I Engine |
| Package version | 0.2.0 |
| Public API version | 2 |
| Rendering | Babylon.js 9.40.0, WebGL 2 |
| Physics backend | Babylon.js Physics V2 / Havok 1.3.14 |
| Node.js range | 20.19+ in 20.x, or 22.12+ |

`package.json`, `package-lock.json` and `engine/core/version.ts` agree on 0.2.0 / API 2. The previous copy of this file was stale: it said the shader framework and Rendering Laboratory were still the next step even though the archive contains those implementations. It also referred to two physics reports that were not present. Those gaps are addressed by the guide files added in this documentation pass.

## Source inventory

The archive contains the following major systems:

- Core runtime, fixed-step scheduler, errors, logging, math and signals.
- Keyboard/mouse input and rebinding.
- Kinematic first-person controller with sprint, crouch, slide, air-control and movement presets.
- Brush collision and a separate Havok rigid-body service/backend.
- Dynamic props, physics materials, constraints, events, queries, explosions, destruction, moving platforms and player/physics interaction.
- Typed entity registry and level/world management.
- Hitscan, projectile and melee weapon framework; damage/health/team systems.
- Enemy perception, state machine, grid navigation and debug views.
- Synthesized Web Audio.
- WebGL 2 renderer, PBR surface material support, texture library, lights, shadows, environment reflections, post-processing, quality profiles, diagnostics and custom shader manager.
- Five built-in shader definitions: unlit, fresnel, hologram, dissolve and pulse.
- Laboratory application with Movement, Weapons, AI, Physics and Rendering areas; plus a standalone basic FPS example.

## Milestone 4: physics refinement and shader integration

The source and test files indicate the following implementation status.

| Work area | Archive status | Evidence present |
| --- | --- | --- |
| Rectangular-box/player interaction repair | Implemented; tests present | `tests/physics/boxInteraction.test.ts`, browser check in `tests/integration/browser/run.mjs` |
| Moving-platform player support | Implemented; tests present | `engine/player/support.ts`, `engine/physics/platforms.ts`, `tests/physics/platforms.test.ts`, browser check |
| Physics world/backend and rigid bodies | Implemented; tests present | `engine/physics/`, `tests/physics/` |
| Shader definition/parameter system | Implemented in source | `engine/rendering/shaders/types.ts`, `parameters.ts`, `ShaderManager.ts` |
| Built-in shader library | Five WebGL 2 definitions present | `engine/rendering/shaders/library.ts` |
| Rendering laboratory controls and chambers | Present in game layer | `game/levels/facility/renderingLab.ts`, `game/systems/RenderingLab.ts` |
| Automated shader compilation/visual regression | Not established by a dedicated test suite | No dedicated rendering/shader tests in `tests/` |
| WebGPU renderer and WebGPU versions of built-in shaders | Not implemented | Current `RenderSystem` creates Babylon WebGL `Engine`; built-ins supply `webgl2` source only |

The previous milestone file recorded these physics measurements from the prior Arena run:

- Box collision: 53 of 436 walking approaches reportedly ended permanently stuck before the repair; 0 of 1,308 after, across three tested speeds.
- Rotating platforms: player carry reportedly improved from no movement to less than 5 mm drift at up to 3 rad/s.
- Physics laboratory tick cost reportedly improved from 727 to 211 microseconds after collision-plane construction was restricted to queries that needed it.

These values are preserved as recorded milestone results, not newly reproduced measurements from this documentation audit. See [Physics refinement](PHYSICS_REFINEMENT.md) and [Moving platforms](MOVING_PLATFORMS.md).

## Documentation audit findings

The archive's older prose described version 0.1.0 movement-only functionality and contradicted the code. This pass updates the README, Arena instructions, Technical Specification, Manifest, API Reference, subsystem guides, architecture guide, Changelog and this file. It also adds ADR-004/005 and the missing physics/shader guides.

## Validation performed during this audit

- Archive unpacked and source tree inspected.
- `npm run typecheck` was attempted but stopped before source checking because the local `node_modules` tree lacks the `@types/node` and `vite/client` type definitions required by `tsconfig.json`.
- `npm test` was attempted separately but could not start because the local install has no `vitest` executable (`vitest: not found`).
- The clean `npm ci` attempt could not complete because the audit environment could not reach the npm registry.
- `npm run build`, `npm run test:browser`, and `npm run verify` were not claimed as passing. They require the missing dependencies and a complete validation environment.

The archive contains the relevant tests; their existence is not a claim that they were executed during this audit. Re-run the full verification sequence in a network-enabled clean environment before creating a release candidate.

## Next step

Continue the distribution audit in [docs/DISTRIBUTION_STATUS.md](DISTRIBUTION_STATUS.md): validate a clean install/build/test run, separate the engine SDK from the laboratory app and starter template, review the packaging script, and settle licensing/third-party notices. Do not start the flagship game until the distributable engine baseline is agreed.
