# API reference

Public API overview for package version **0.2.0**, API version **2**. Import from `engine/index.ts`, or a documented subsystem index. TypeScript declarations in source are authoritative for exact signatures.

## Main factories

### `createFirstPersonEngine(options)`

Assembles the default browser first-person engine and returns a `Promise<FirstPersonEngine>` initially paused.

Important options:

| Option | Purpose |
| --- | --- |
| `container` | Positioned DOM element that receives canvas and HUD |
| `level` | Initial `LevelDefinition` |
| `movement`, `look`, `render`, `timing`, `bindings` | Player, camera, rendering, runtime and input configuration |
| `physics` | Physics options, or `false` to omit Havok physics |
| `developer` | Developer options, or `false` to omit developer tools |
| `systems(parts)` | Additional game systems; run after core/player/physics systems and before level rendering |
| `inputSource`, `collision`, `frameDriver`, `logger` | Replaceable service implementations |

`FirstPersonEngine` exposes `runtime`, `input`, `collision`, `entities`, `world`, `player`, `renderer`, `hud`, `audio`, optional `physics`, `platforms`, `physicsDebug`, `playerPhysics`, and optional developer tools. It also provides `enterPlay()`, `leavePlay()`, `respawn(spawnId?)`, and `dispose()`.

Call `enterPlay()` from a user gesture because it requests pointer capture and unlocks audio.

### `createCombatFramework(parts, options)`

Builds damage, weapons, enemies, projectiles, movers, effects and feedback around `FirstPersonParts`. It returns the component instances and an ordered `systems` array to add through the `systems` callback. Physics-dependent bridges and destruction are present when physics is enabled.

## Core (`engine/core/`)

- `EngineRuntime`: ordered system lifecycle, pause/resume, frame timing, state/error signals and disposal.
- `System`: optional `initialize`, `beginFrame`, `fixedUpdate`, `update`, `render`, `dispose` hooks; `id` and optional `requires` define identity/dependencies.
- `FixedStep`, `FrameDriver`, `ManualFrameDriver`, `AnimationFrameDriver`: fixed-step scheduling and frame source.
- `Signal<T>`: `subscribe`, `emit`, `clear`; subscription returns an unsubscribe function.
- `Logger`, `EngineError`, `resolveConfig`: logging, stable errors and validated configuration.
- Math and geometry helpers: plain-vector operations, quaternions, `ConvexShape`, shape creation/transforms and edge extraction.

## Input (`engine/input/`)

- `InputSystem`: `isDown`, `wasPressed`, `axis`, `onAction`, look configuration, key capture/rebinding, enable/disable and device-source integration.
- `InputBindings`: binding lookup, bind/rebind/reset, JSON load/save representation and change signal.
- `InputSource` / `BrowserInputSource`: browser keyboard/mouse, pointer lock and drag fallback abstractions.

Current built-in device support is keyboard and mouse. Gamepad and touch sources are not included.

## Player (`engine/player/`)

- `PlayerSystem`: player entity, position, view/aim, controller, teleportation, angle updates and movement events.
- `FirstPersonController`: fixed-tick movement, motion/config access, configuration, teleportation, movement-mode registration, and modifier registration/removal.
- `MovementMode`: replaceable movement style; included modes are walking and noclip.
- Movement modifiers and presets: sprinting, stance/crouch, sliding, air-control tuning and named profiles.
- `SupportTracker` / `SurfaceMotionProvider`: follow translational and rotating moving support surfaces and report surface velocity.
- `PlayerPhysicsInteraction`: the bridge between the kinematic player and selected dynamic physics bodies.

See `engine/player/MovementConfig.ts`, `presets.ts`, and `support.ts` for the exact configuration schema.

## Collision and physics (`engine/physics/`)

- `CollisionWorld`: engine-owned query contract for static/kinematic brush collision, including `traceBox`, `raycast`, overlap/push-out and collider registration.
- `BrushCollisionWorld`: convex static collision implementation.
- Kinematic movement helpers: slide, step-slide, ground probe, velocity clipping and overlap recovery.
- `PhysicsService`: owns backend lifecycle and advances physics on the fixed tick.
- `PhysicsWorld`: body, joint, material, transform synchronization, force/impulse, event, query and cleanup operations.
- `PhysicsBackend`: backend contract. Current adapter: `HavokBackend` using Babylon Physics V2.
- `PhysicsMaterialRegistry`: named surface properties and combination rules.
- `PhysicsLayer` / filters: collision categories and masks.
- `MovingPlatforms` / `PlatformHandle`: drives kinematic bodies along paths and/or spin axes.
- `linkTrigger`: connects a physics trigger to a platform activation/deactivation policy.
- `PhysicsDebugSystem`: debug geometry for body and contact categories.

Supported shapes, motion types, constraints, body options, query results and event variants are declared in `engine/physics/backend/types.ts` and exported by `engine/physics/index.ts`.

The player controller's kinematic collision system remains separate from the Havok rigid-body system.

## Entities and world

- `EntityManager` / `Entity`: identities, tags, typed components, lookup/query, and lifecycle signals.
- `defineComponent<T>`: define a typed component key for game or engine data.
- Built-in components include transform, visual/collider references, physics-body reference, health, team, mover and destructible data.
- `LevelDefinition`, piece/prop definitions and validation: plain data for levels.
- `buildLevel`: expands level data into built geometry/props.
- `WorldSystem`: load/unload, spawn points, prop spawning and level/prop signals.
- `MoverSystem`: configured mover paths for supported entities.

See [Level creation](LEVEL_CREATION.md).

## Weapons and combat

- `Armory`: registers definitions and firing behaviours, resolves hits and applies damage.
- `WeaponController`: weapon selection, firing state, ammo, reload, spread, recoil and attack timing.
- `WeaponSystem`: binds weapon actions to input and player aim.
- `ProjectileSystem`: projectile update, collision, lifetime, bounce and detonation events.
- Built-in behaviours: hitscan, projectile and melee.
- `WeaponPhysicsBridge`: connects weapon/projectile interactions to rigid bodies.
- `DamageSystem`: health, teams, modifiers, damage/death events and liveness queries.
- `DestructionSystem`: staged material/destruction behaviour and physical fragments.
- Explosion helper: distance-aware damage and physical impulses.

See [Weapon creation](WEAPON_CREATION.md) and the declarations in `engine/weapons/types.ts`.

## Enemy AI

- `EnemySystem`: enemy spawn/update/clear and event integration.
- `Agent` and `EnemyDefinition`: per-enemy state and configuration.
- Perception helpers: range, field-of-view and line-of-sight result.
- `StateMachine` and standard states: idle, patrol, investigate, pursue, engage, return.
- `NavGrid`: grid-based pathfinding.
- `AIDebugSystem`: perception/state/path debug visualization.

See [Enemy creation](ENEMY_CREATION.md).

## Rendering and shaders (`engine/rendering/`)

- `RenderSystem`: Babylon.js WebGL 2 engine/scene/camera, canvas, render configuration, quality profile and rendering service access.
- `MaterialLibrary`, surface presets and generated textures.
- `LightRig`, `SunShadows`, `Reflections`, `PostProcessing`.
- `QualityProfile`: `low`, `medium`, `high`, `ultra`; `adjustQuality` creates a custom configuration.
- `TextureLibrary`: generated textures and cached image texture references.
- `ShaderManager`: register definitions, create instances, compile/probe, report statuses and dispose.
- `ShaderInstance`: `drawn` material, parameter `set`, values and `dispose`.
- `ShaderDefinition`: parameter schema and backend-specific source. Current library source is WebGL 2 only.
- Built-in shaders: `unlit`, `fresnel`, `hologram`, `dissolve`, `pulse`.
- `RenderDiagnostics`, `DebugDraw`, decals and geometry helpers.

See [Shader Guide](SHADER_GUIDE.md) and [Shader Authoring](SHADER_AUTHORING.md). The current `RenderSystem` does not implement WebGPU rendering.

## Audio

`AudioSystem` plays synthesized `SoundDefinition` waveforms after `unlock()` is called from a user gesture. It provides simple distance falloff, stereo panning, a voice limit and disposal. It is not an imported-audio pipeline.

## Interface and developer tools

- `HudSystem`: add/remove/query widgets, visibility, DOM root and disposal.
- Built-in HUD widgets: crosshair, control guide and notice.
- `DeveloperSystem`: overlay, frame statistics, probes and command registry.
- `CommandRegistry`: register, list and execute commands without throwing to the caller.
- Laboratory application adds AI, navigation, physics, rendering and comparison commands in `game/`.

## Not yet public implementations

A general-purpose `InteractionSystem`, gamepad/touch adapters, model import manager, save-game framework, network layer, and WebGPU renderer are not present in this archive. Do not write code against a hypothetical API for these systems.
