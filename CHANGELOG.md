# Changelog

Follows [Keep a Changelog](https://keepachangelog.com) and [Semantic Versioning](https://semver.org). Before 1.0.0, minor versions may contain breaking changes; migration notes must accompany such changes.

## [0.2.0] - Archive snapshot; release date not recorded

API version 2. This entry describes the contents found in the supplied archive. It is not a claim that this snapshot has completed public release verification.

### Added

- **Advanced movement:** sprinting, crouching, sliding, air-control configuration, movement presets and moving-surface support.
- **Rigid-body physics:** Havok through Babylon Physics V2, engine-owned backend types, static/dynamic/kinematic bodies, shapes, physics materials, forces/impulses, constraints, collision/trigger events, queries and debug drawing.
- **Player/physics interaction:** dynamic-object pushing, moving-platform support, translational/rotational platform motion and surface-velocity inheritance.
- **Combat:** health, damage modifiers, teams, death events, explosions, destructible definitions and physical fragments.
- **Weapons:** data-driven hitscan, projectile and melee behaviours; fire modes, ammunition, reloading, switching, spread/recoil, feedback and physics bridge.
- **Enemy AI:** perception, line-of-sight, state machine, idle/patrol/investigate/pursue/engage/return behaviours, grid navigation and debug views.
- **Rendering services:** material library and PBR surface presets, texture generation/cache, light rig, configurable shadows, environment reflections, post-processing, quality profiles and diagnostics.
- **Custom shaders:** shader definitions, typed parameters, validation, manager/instances/status reporting and built-in unlit, Fresnel, hologram, dissolve and pulse shader definitions (WebGL 2 sources).
- **Audio:** synthesized Web Audio sound definitions with basic distance falloff and panning.
- **Laboratory facility:** Movement, Weapons, AI, Physics and Rendering areas, with developer controls and stress/diagnostic environments.
- **Tests:** dedicated physics, combat, weapons and enemy suites; expanded movement and browser integration checks.
- **Documentation:** updated current architecture and subsystem guides, shader authoring guide, physics/moving-platform notes, ADR-004 and ADR-005, and distribution status.

### Changed

- Package and engine identity are version 0.2.0 / API 2. The previous manifest and several guides still described 0.1.0; this archive documentation pass synchronizes them with the source snapshot.
- Babylon.js imports are allowed in `engine/rendering/` and the isolated `engine/physics/backend/babylon/` adapter, as enforced by the architecture test.
- The player remains a kinematic controller; Havok rigid-body simulation is a separate service connected through explicit bridges.

### Known limitations

- WebGPU renderer and WebGPU versions of the built-in shaders are not implemented.
- Gamepad and touch input are not implemented.
- General interaction framework, model-import pipeline, general resource manager, general save-game system, multiplayer and visual editor are not included.
- Audio is synthesized rather than a general imported-audio pipeline.
- No representative real-hardware GPU benchmark matrix is included.
- Project license and consolidated third-party notices have not been selected/completed in this archive.

## [0.1.0] - Initial foundation

API version 1.

### Added

- Runtime lifecycle, ordered systems, fixed 120 Hz simulation, interpolation, pause/error handling and cleanup.
- Babylon.js WebGL renderer, first-person camera, procedural materials, static shadows, sky, fog, labels and resizing.
- Keyboard/mouse input with rebinding, sensitivity, pointer lock and drag fallback.
- Convex brush collision, sweeps, raycasts, sliding, stepping and overlap recovery.
- Initial player movement with acceleration, friction, jumping, slopes, stairs and noclip.
- Level definitions, world system, entity registry, HUD, developer overlay and movement laboratory.
- Independent basic FPS example, Vitest suite, Playwright browser checks, benchmark and original architecture documentation.

### Decisions

- [ADR-001](docs/decisions/ADR-001-TECHNOLOGY.md): technology choices.
- [ADR-002](docs/decisions/ADR-002-ENGINE-ARCHITECTURE.md): runtime and engine architecture.
- [ADR-003](docs/decisions/ADR-003-ENTITY-SYSTEM.md): entity registry.
