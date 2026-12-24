# Technical Specification

This specification describes the **0.2.0 archive snapshot**, public API version **2**. It is derived from the source tree, tests, and configuration included in this archive. The TypeScript interfaces and implementation remain authoritative.

## Status vocabulary

| Status | Meaning |
| --- | --- |
| Implemented | A working implementation exists and related tests or application usage are present. It still needs the relevant checks to be run in the current release process. |
| Partial | Useful implementation exists, but automated coverage, compatibility, completeness, or a defined feature subset remains limited. The notes state the gap. |
| Planned | No implementation exists in this archive. |

A source file is not proof that a feature works on every target device. Compilation, automated tests, browser tests, and human gameplay review are separate forms of evidence.

## 1. Technology and dependency set

| Concern | Choice | Pinned version / scope |
| --- | --- | --- |
| Language | TypeScript, strict mode | 5.9.3 |
| Renderer | Babylon.js `@babylonjs/core` | 9.40.0; WebGL 2 renderer |
| Rigid-body backend | Babylon.js Havok integration `@babylonjs/havok` | 1.3.14 |
| Build and dev server | Vite, single-file output | 7.3.8 |
| Unit tests | Vitest | 4.1.12 |
| Browser tests | Playwright / Chromium | 1.66.1 |
| Application shell | React and React DOM | 19.2.6 |
| CSS/build integration | Tailwind CSS and Vite plugin | 4.1.17 |
| Tooling runtime | Node.js | 20.19+ in the 20 line, or 22.12+ |

All dependency versions are pinned in `package.json` and `package-lock.json`. The Havok WebAssembly binary is vendored in `engine/physics/backend/babylon/havokWasm.data.ts`; `tools/vendor-havok.mjs` regenerates it from the installed package.

Babylon.js imports are permitted only in `engine/rendering/` and `engine/physics/backend/babylon/`. See ADR-001 and ADR-004.

## 2. Architecture

### Layers

```text
src/                         Application shell (menu, settings, error UI)
  ↓
game/ and examples/           Game composition and content
  ↓
engine/player, weapons,       Reusable gameplay framework
combat, enemies, interaction
  ↓
engine/core, input, physics,  Engine services and infrastructure
rendering, world, entities,
audio, interface, developer
  ↓
Babylon renderer / Havok adapter / browser APIs
```

The actual permitted dependency direction is defined in [ENGINE_CHARTER.md](ENGINE_CHARTER.md) and enforced by `tests/core/architecture.test.ts`.

### Composition

`EngineRuntime` runs an explicit ordered list of `System` objects. `createFirstPersonEngine` assembles the default parts and offers a `systems` callback for game-specific systems. Its standard order is:

`input → world → player → audio → bounds → render → physics → player-physics interaction → moving platforms → physics debug → [game systems] → level renderer → HUD → developer tools`

Physics is optional (`physics: false`). The renderer is required for the standard browser engine. A game can instead construct `EngineRuntime` from the public systems it needs.

`createCombatFramework` is a separate convenience composition for damage, weapons, projectiles, enemies, movers, feedback, effects, and optional physics bridges/destruction. It returns the systems to add through the engine's `systems` callback.

### Frame and simulation timing

```text
Browser animation frame
  beginFrame   input/view work that should respond immediately
  fixedUpdate  0..n simulation ticks (default 120 Hz)
  update       presentation updates and interpolation
  render       submit the Babylon scene
```

The runtime accumulator bounds catch-up work after a stall. The Havok backend is stepped by `PhysicsService` on the fixed tick, with a configurable substep count. It disables Babylon's ordinary frame-driven physics step so the engine has one simulation clock.

**Determinism is not guaranteed.** Havok is not configured as a deterministic lockstep backend, and the engine makes no deterministic replay or networking claim.

### Coordinate conventions

- Units: metres, seconds, radians in code.
- World: left-handed, Y up, +Z forward.
- Positive yaw turns right; positive pitch looks down.
- Player and authored prop positions are normally expressed at the base of the object. Physics-body poses use their body-origin convention as documented by the specific API.
- Authored level yaw and documented configuration fields may use degrees; check each field rather than assuming.

## 3. Subsystem specification

### 3.1 Core runtime

**Status: Implemented.**

`EngineRuntime`, `System`, `FixedStep`, `FrameDriver`, `Signal`, `Logger`, `EngineError`, configuration resolution, math and convex-shape utilities are in `engine/core/`.

Responsibilities include ordered initialization, frame callbacks, fixed ticks, pause/resume, error containment, lifecycle reporting, reverse-order disposal, and fixed-step timing. The default tick rate is 120 Hz and default maximum frame delta is 0.1 seconds.

### 3.2 Input

**Status: Implemented for keyboard and mouse.**

`InputSystem`, `InputBindings`, `InputSource`, and `BrowserInputSource` separate actions from browser devices. Supports held/pressed action state, rebinding, pointer lock, drag-to-look fallback, sensitivity and Y inversion. Mouse-wheel weapon cycling is represented as input actions.

**Not implemented:** gamepad, touch, and analogue axes.

### 3.3 Player controller and movement

**Status: Implemented.**

`FirstPersonController`, `PlayerSystem`, walk/noclip modes, movement modifiers, stance, slide, presets, surface support, and player/physics interaction are in `engine/player/`.

Current behaviours include acceleration and friction, gravity, jumping, coyote time, jump buffering, slope and step handling, sprinting, crouching, sliding, air control, movement presets, noclip, and moving-surface support. The controller is kinematic and remains distinct from Havok rigid bodies.

Extension points include `MovementMode`, movement modifiers, `MoveCommand`, configurable `MovementConfig`, and `SurfaceMotionProvider` for supported moving surfaces.

### 3.4 Collision and physics

**Status: Implemented for the current engine scope.**

Two cooperating parts exist:

1. `CollisionWorld` / `BrushCollisionWorld` provide engine-owned convex brush queries and kinematic movement collision for the player. Helpers include box sweeps, rays, overlap recovery, slide movement, step-slide movement, ground probing, and velocity clipping.
2. `PhysicsService` / `PhysicsWorld` provide dynamic, static, and kinematic rigid bodies using the `PhysicsBackend` interface. The supplied backend is `HavokBackend`, implemented through Babylon Physics V2.

The rigid-body layer includes body shapes (box, sphere, capsule, cylinder, convex and compound/container shapes), materials and combination rules, mass, damping, gravity factor, velocity, forces/impulses, constraints, collision and trigger events, layers/filters, raycasts, shape casts, entity synchronization, and cleanup. The exact supported shape and constraint options are defined in `engine/physics/backend/types.ts` and the backend adapter.

`MovingPlatforms` drives kinematic bodies along paths and/or around an axis. `SupportTracker` applies the supporting surface's transform delta to the player and exposes surface velocity for take-off. `PlayerPhysicsInteraction` mediates pushing/interactions between the kinematic player and selected physics bodies.

Combat integration includes physical projectile/weapon bridging, explosion impulses, and destructible-object support.

The built-in collision brush system and Havok are not interchangeable implementations of the same player controller: they have separate responsibilities and communicate through explicit bridges. Havok is not claimed to be deterministic.

### 3.5 Entities and world

**Status: Implemented, with intentionally small entity scope.**

`EntityManager` provides identities, tags, typed components, queries, and destruction signals. `WorldSystem` loads validated `LevelDefinition` data, builds static solids, spawns props, and emits load/unload and prop events. `MoverSystem` updates configured moving entities. Physics-enabled props can be assigned static, dynamic, or kinematic bodies through level data.

**Not implemented:** a full archetype ECS, entity hierarchy, general save/load serialization, or general-purpose streaming world manager.

### 3.6 Weapons

**Status: Implemented.**

`Armory`, `WeaponController`, `WeaponSystem`, `ProjectileSystem`, behaviours, feedback, widgets and physics bridge live in `engine/weapons/`.

Supported attack types include hitscan, projectiles and melee. Weapon definitions are data-driven and can include fire modes, rate, ammo, reload, spread, recoil, wind-up, visual feedback and synthesized sound definitions. Projectiles can bounce, use gravity/lifetime, and apply splash damage where configured. Weapon slot and cycle actions are handled by the input abstraction.

### 3.7 Combat, damage, destruction and explosions

**Status: Implemented.**

`DamageSystem` owns health, teams, damage modifiers and death/damage events. `DestructionSystem` applies staged destructible definitions and physical fragments when physics is available. Explosion helpers apply distance-aware damage and physics impulses through the appropriate bridges.

### 3.8 Enemy AI

**Status: Implemented for the current state-driven framework.**

`EnemySystem`, `Agent`, perception, state machine, standard states, `NavGrid`, and AI debug drawing live in `engine/enemies/`.

The included behaviours cover idle, patrol, investigate, pursue, engage and return-home states. Perception uses range, field of view and line-of-sight queries. Navigation uses the included grid/pathfinding implementation. Enemy movement and attacks integrate with the shared collision and combat systems.

This is a foundational reusable AI framework, not a general behaviour-tree editor or a complete navmesh authoring system.

### 3.9 Rendering and materials

**Status: Implemented for WebGL 2, with backend and asset limitations.**

`RenderSystem` owns the Babylon.js WebGL engine, scene, first-person camera, canvas sizing, quality profiles, and rendering services. Current services include:

- `MaterialLibrary` and PBR surface presets.
- Procedural pattern and texture generation through `TextureLibrary`.
- `LightRig` for configured lights.
- `SunShadows` and configurable shadow settings, including cascades and moving-shadow options.
- `Reflections` and generated/HDR-style environment panoramas.
- `PostProcessing` effects and named quality profiles (`low`, `medium`, `high`, `ultra`).
- Decals, debug drawing, level geometry rendering and rendering diagnostics.
- Custom shader manager and library (see below).

The renderer instantiates Babylon's WebGL `Engine`. WebGPU is **not implemented**. The shader type declarations recognize a `webgpu` source slot, but the current manager selects/compiles WebGL 2 sources only; all five built-in definitions contain WebGL 2 source only.

The asset system can generate and cache textures and can resolve texture images by URL. There is no general model-import pipeline or built-in glTF loader in this package.

### 3.10 Custom shaders

**Status: Implemented for WebGL 2.**

`ShaderDefinition`, parameter validation, source assembly, `ShaderManager`, `ShaderInstance`, compilation status/reporting, fallback material, parameter updates and disposal are in `engine/rendering/shaders/`.

Built-in definitions:

- `unlit`
- `fresnel`
- `hologram`
- `dissolve`
- `pulse` (animated emissive/pulsing bands)

Shader parameter types include float, color, vectors, and texture references. The library supplies shader source for WebGL 2 only. Unsupported source/backend combinations are reported and use a fallback rather than silently pretending to render the requested shader.

See [Shader Guide](docs/SHADER_GUIDE.md) and [Shader Authoring](docs/SHADER_AUTHORING.md).

### 3.11 Audio

**Status: Partial.**

`AudioSystem` synthesizes short wave/noise sounds through Web Audio, limits simultaneous voices, supports simple distance falloff and stereo panning, and waits for a user gesture to unlock the audio context. Weapon definitions can use these sound definitions.

**Not implemented:** general imported sound assets, mixer buses, a full spatial-audio scene, music streaming, or audio asset management.

### 3.12 Interface and HUD

**Status: Implemented for the engine HUD host and current application shell.**

`HudSystem` hosts DOM-based widgets and controls visibility/disposal. Built-in widgets include crosshair, control guide and notices. The `src/` React shell provides the start/pause menu, settings and startup error UI. React is not imported by the engine.

### 3.13 Developer tools

**Status: Implemented for the current overlay and command system; some tools remain planned.**

The developer system includes overlay pages, frame statistics, probes, command registry, collision wireframe drawing, physics diagnostics, AI/navigation debug displays, and laboratory commands. A full text-entry in-game console and generic entity inspector are not implemented.

### 3.14 Interaction framework

**Status: Planned.**

`engine/interaction/README.md` records the intended interface only. The engine currently has raycasts, collider entity IDs, triggers, HUD widgets and input actions that a future interaction framework can build upon, but no reusable `InteractionSystem` is exported.

### 3.15 Laboratory application

**Status: Implemented as a separate game-layer application.**

`game/game.ts` composes the facility and systems. The level includes Movement (plus annex), Weapons, AI, Physics and Rendering areas. Physics and rendering lab systems provide test objects, chamber controls, developer commands, parameter controls and repeatable comparison/stress scenes. The lab content remains in `game/`, not `engine/`.

## 4. Testing and evidence

The archive includes Vitest suites under `tests/core`, `movement`, `physics`, `combat`, `weapons`, `enemies`, and `integration`, plus Playwright browser acceptance checks in `tests/integration/browser/run.mjs`.

Run:

```sh
npm run typecheck
npm test
npm run build
npm run test:browser
```

`npm run verify` runs all four. Browser checks use Chromium with software WebGL flags in the provided harness; those results are not hardware GPU performance measurements. This archive review must record separately whether each command was actually executed successfully in the current environment.

## 5. Known limitations and release considerations

- WebGL 2 is the implemented renderer. WebGPU is not implemented.
- Built-in custom shader sources target WebGL 2 only.
- No gamepad or touch input.
- No general interaction framework.
- No general glTF/model import pipeline or streaming asset manager.
- Audio is synthesized; there is no full audio asset pipeline.
- No general save-game system or multiplayer/networking.
- Rendering performance on real hardware has not been characterized in a representative benchmark set.
- The archive is not yet a public release: no project license has been selected, and third-party notices/release packaging still need review. See `docs/DISTRIBUTION_STATUS.md`.
