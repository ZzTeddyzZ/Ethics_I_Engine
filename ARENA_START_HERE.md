# Start here: Ethics I Engine 0.2.0

This file is the entry point for an AI-assisted development session receiving only the project archive. It replaces the outdated 0.1.0 instructions. Read it before changing code.

## Project snapshot

- Name: **Ethics I Engine**
- Package version: **0.2.0**
- Public API version: **2**
- Language: strict TypeScript 5.9.3
- Renderer: Babylon.js 9.40.0, WebGL 2
- Rigid-body backend: Babylon.js Physics V2 with Havok 1.3.14
- Runtime: browser; Node.js is used for build and development tools

The archive contains a reusable engine and a separate laboratory application. The facility includes Movement, Weapons, AI, Physics, and Rendering areas. There is also an independent basic FPS example.

The current source includes player movement modes and modifiers, static collision, a Havok rigid-body backend, moving-platform support, entities, weapons, projectiles, damage, explosions, destruction, enemy perception/navigation/state machines, synthesized Web Audio, rendering services, and a WebGL 2 custom shader manager with five built-in shader definitions.

`engine/interaction/README.md` is a placeholder: a general reusable interaction subsystem is not implemented. WebGPU rendering, gamepad/touch input, a general model loader, a general asset manager, and general save-game support are also not implemented.

The source is authoritative when it conflicts with stale prose. Update the prose rather than reverting working code to match old documentation.

## First steps

Use the exact lockfile:

```sh
npm ci
npm run typecheck
npm test
npm run build
```

Then, if Chromium is installed:

```sh
npm run test:browser
```

`npm run verify` runs typecheck, headless tests, build, and browser tests in sequence. Do not claim any command passed unless it completed successfully in this session. If dependency installation fails due to network or environment limits, report that limitation explicitly.

## Governing documents

1. Read [ENGINE_CHARTER.md](ENGINE_CHARTER.md) before architectural changes.
2. Read [TECHNICAL_SPECIFICATION.md](TECHNICAL_SPECIFICATION.md) for current subsystem boundaries and limitations.
3. Read [docs/SYSTEM_ARCHITECTURE.md](docs/SYSTEM_ARCHITECTURE.md) for composition and frame order.
4. Read [docs/API_REFERENCE.md](docs/API_REFERENCE.md) and the relevant source exports.
5. Read [docs/MILESTONE_STATUS.md](docs/MILESTONE_STATUS.md) and [docs/DISTRIBUTION_STATUS.md](docs/DISTRIBUTION_STATUS.md) before planning the next milestone.
6. Read the relevant ADRs in `docs/decisions/` before changing an established design.

## Working rules

1. Inspect the current implementation and tests before proposing a replacement.
2. Preserve the engine/game boundary. Game-specific code belongs in `game/`; reusable systems belong in `engine/`.
3. Import engine APIs through `engine/index.ts` or subsystem index files. The architecture test checks this boundary.
4. Babylon.js imports are confined to `engine/rendering/` and the isolated `engine/physics/backend/babylon/` adapter.
5. Preserve the existing kinematic first-person controller. The Havok rigid-body simulation complements it; it does not replace it.
6. Extend established systems before adding parallel implementations.
7. Do not claim WebGPU support: the current renderer creates Babylon's WebGL 2 `Engine`, and built-in shader definitions contain WebGL 2 sources only.
8. Keep physics simulation on the engine's fixed tick. The Havok backend is explicitly stepped by `PhysicsService`; do not also enable a second frame-driven physics step.
9. Preserve the laboratories as regression and diagnostic environments, but do not make their content an engine dependency.
10. Add a test for behaviour changes. Do not weaken or delete a test simply to make a change pass.
11. Update `TECHNICAL_SPECIFICATION.md`, `API_REFERENCE.md`, `ENGINE_MANIFEST.json`, `CHANGELOG.md`, and the relevant guide when a public interface or capability changes.
12. Write an ADR for new runtime dependencies, changes to architectural boundaries, breaking public API changes, backend changes, or replacement of a working subsystem.
13. Distinguish source inspection, successful compilation, automated tests, and manual browser verification. They are different kinds of evidence.
14. Never invent performance numbers or report unrun commands as successful.
15. Report incomplete features and known problems plainly; a safe, documented stopping point is better than a rushed, broken project.

## Where to look

| Task | Primary code | Related tests / guide |
| --- | --- | --- |
| Runtime and frame timing | `engine/core/` | `tests/core/`, `docs/SYSTEM_ARCHITECTURE.md` |
| Player movement | `engine/player/` | `tests/movement/` |
| Static collision and kinematic movement | `engine/physics/CollisionWorld.ts`, `KinematicMover.ts`, `BrushCollisionWorld.ts` | `tests/core/collision.test.ts`, `tests/movement/` |
| Havok physics and bodies | `engine/physics/PhysicsService.ts`, `PhysicsWorld.ts`, `backend/` | `tests/physics/` |
| Moving platforms | `engine/physics/platforms.ts`, `engine/player/support.ts` | `tests/physics/platforms.test.ts`, browser acceptance test |
| Weapons and projectiles | `engine/weapons/` | `tests/weapons/` |
| Damage, explosions and destruction | `engine/combat/` | `tests/combat/`, `tests/physics/phase3.test.ts` |
| Enemy AI and navigation | `engine/enemies/` | `tests/enemies/` |
| Materials, lights and shadows | `engine/rendering/` | `game/systems/RenderingLab.ts` |
| Custom shaders | `engine/rendering/shaders/` | `docs/SHADER_GUIDE.md`, `docs/SHADER_AUTHORING.md` |
| Level definitions | `engine/world/`, `game/levels/` | `tests/integration/`, `docs/LEVEL_CREATION.md` |
| Developer overlay and commands | `engine/developer/` | `tests/core/developer.test.ts` |
| Application shell | `src/` | `src/App.tsx`, `src/Menu.tsx` |
| Laboratory composition | `game/game.ts`, `game/systems/`, `game/laboratoryTools.ts` | `tests/integration/`, browser tests |
| Packaging | `tools/package.mjs` | `docs/DISTRIBUTION_STATUS.md` |

## Runtime notes

- Fixed simulation ticks default to 120 Hz; the frame driver handles interpolation and bounds work after stalls.
- The player position is defined at the base of the hull. Level placement uses metres, +Y up, +Z forward, and yaw is authored in degrees.
- Code uses radians for angles unless an API or level field explicitly documents degrees.
- `RenderSystem` is WebGL 2-based. `ShaderManager` detects WebGL 2 and reports unsupported definitions when the selected backend has no source.
- Havok WebAssembly is vendored as compressed Base64 in `engine/physics/backend/babylon/havokWasm.data.ts`. If the `@babylonjs/havok` package version changes, run `npm run vendor:havok` and verify the vendored-binary test.
- The lab stores sensitivity, inversion, FOV, movement preset, quality preset, and bindings in browser `localStorage`; this is settings persistence, not a save-game system.
- Software rendering can be very slow. Do not use SwiftShader frame rate as a proxy for a hardware GPU.

## Before finishing a change

- [ ] Existing implementation inspected before editing
- [ ] Relevant tests added or updated
- [ ] `npm run typecheck` completed, or failure and reason recorded
- [ ] `npm test` completed, or failure and reason recorded
- [ ] `npm run build` completed, or failure and reason recorded
- [ ] Browser checks run where relevant, or environment limitation recorded
- [ ] Manifest status and verification paths updated
- [ ] Changelog and relevant guides updated
- [ ] Milestone status records the exact next step

## Required report format

```text
Changed:       files and behaviour
Verified:      commands/tests/browser checks actually completed and their results
Not verified:  what could not be tested and why
Known issues:  incomplete or broken functionality
Next:          one recommended next step
```
