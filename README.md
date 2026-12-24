# Ethics I Engine

**Ethics I Engine** is a modular, browser-based first-person game engine written in strict TypeScript and built on Babylon.js. The current archive snapshot is **0.2.0**, public API version **2**.

The project includes a reusable engine, an example FPS, and a connected development facility with five laboratories: Movement, Weapons, AI, Physics, and Rendering. The laboratories demonstrate and exercise the engine; they are not required by games that use the engine.

> This is a development snapshot, not yet a public release. See [Distribution status](docs/DISTRIBUTION_STATUS.md) for the remaining release work and [Milestone status](docs/MILESTONE_STATUS.md) for the audited source state.

## Quick start

Requirements:

- Node.js **20.19 or later in the 20.x line**, or **22.12 or later**.
- npm (the version bundled with the supported Node.js release is recommended).
- A desktop browser with WebGL 2.
- A WebAssembly-compatible browser for the Havok physics backend.

From the project root:

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. The main application is the laboratory facility. The independent minimal example is available at `/examples/basic_fps/`.

For a production build:

```sh
npm run build
npm run preview
```

The Vite single-file configuration produces `dist/index.html`. The current build targets WebGL 2; WebGPU rendering is not implemented in this snapshot.

## Common commands

| Command | Purpose |
| --- | --- |
| `npm ci` | Install the exact dependency set from `package-lock.json` |
| `npm run dev` | Start the Vite development server |
| `npm run typecheck` | Run TypeScript without emitting files |
| `npm test` | Run the Vitest headless suite |
| `npm run build` | Create the production build |
| `npm run test:browser` | Run Playwright acceptance checks in Chromium; build first |
| `npm run verify` | Run typecheck, headless tests, build, and browser checks |
| `npm run bench` | Run the simulation benchmark |
| `npm run package` | Create a source ZIP in `release/` |
| `npm run vendor:havok` | Regenerate the vendored Havok WebAssembly module after changing its dependency version |

Playwright's Chromium binary is installed separately on a new machine:

```sh
npx playwright install chromium
```

On Linux, if browser dependencies are missing:

```sh
npx playwright install --with-deps chromium
```

## Default controls in the laboratory application

Bindings can be changed in the menu. The table lists the current defaults.

| Input | Action |
| --- | --- |
| W A S D / arrow keys | Move |
| Mouse | Look / aim |
| Space | Jump |
| Shift | Sprint |
| C | Crouch; initiate or maintain slide where applicable |
| Mouse 1 | Fire |
| Mouse 2 | Alternate fire |
| R | Reload |
| F | Quick melee |
| 1–5 | Select weapon slot |
| Mouse wheel | Cycle weapons |
| Q | Return to previous weapon |
| Backspace | Respawn |
| V | Toggle noclip |
| F2 | Next developer-overlay page |
| F3 | Toggle developer overlay |
| F4 | Toggle collision wireframes |
| F6 | Toggle AI debug view |
| F7 | Toggle navigation debug view |
| F8 | Swap rendering comparison view |
| F9 | Toggle physics debug view |
| H | Toggle control guide |
| Escape | Pause / release pointer capture |

If an embedded page refuses pointer lock, the application supports drag-to-look. The game starts paused and audio is unlocked after the user enters play.

## Project layout

```text
engine/       Reusable engine systems and public APIs
 game/        The laboratory application: level, configuration and test systems
 examples/    Independent example projects
 src/         React-based menu, settings and error-screen shell
 tests/       Unit, simulation, integration and browser tests
docs/         Guides, API reference, milestone and architecture records
tools/        Packaging and dependency-vendoring tools
```

The public engine entry point is `engine/index.ts`. A standard FPS can use `createFirstPersonEngine`; a game can also assemble its own `EngineRuntime` from individual public systems.

## Start a separate game

See [the basic FPS example](examples/basic_fps/main.ts). It imports from the public engine entry point and does not import the laboratory or application shell.

Typical workflow:

1. Copy the project or use it as the basis for a new repository.
2. Keep game-specific level definitions, configuration, loadouts and systems in the game layer.
3. Import engine functionality through `engine/index.ts` or documented subsystem exports.
4. Add your systems through `createFirstPersonEngine`'s `systems` option, or assemble an `EngineRuntime` yourself.
5. Consult [System architecture](docs/SYSTEM_ARCHITECTURE.md), [API reference](docs/API_REFERENCE.md), and the relevant creation guide.

Do not copy laboratory-only game logic into the engine. Promote functionality into `engine/` only when it is reusable and its interface is documented.

## Documentation

- [Engine Charter](ENGINE_CHARTER.md) — mission, principles, and change rules.
- [Technical Specification](TECHNICAL_SPECIFICATION.md) — current architecture and capability status.
- [Arena / AI start guide](ARENA_START_HERE.md) — how to continue development from an archive.
- [Engine Manifest](ENGINE_MANIFEST.json) — machine-readable versions, dependencies, and capabilities.
- [API Reference](docs/API_REFERENCE.md) — exported systems and main interfaces.
- [System Architecture](docs/SYSTEM_ARCHITECTURE.md) — composition, frame order, and dependencies.
- [Testing Guide](docs/TESTING_GUIDE.md) — test commands and coverage map.
- [Performance Guide](docs/PERFORMANCE_GUIDE.md) — historical measurements and benchmarking method.
- [Rendering Guide](docs/RENDERING_GUIDE.md) — current renderer, materials, lighting, shaders and limitations.
- [Distribution Status](docs/DISTRIBUTION_STATUS.md) — release blockers and next steps.
- [Documentation Audit](docs/DOCUMENTATION_AUDIT.md) — scope and validation record for this documentation reconciliation.
- [Milestone Status](docs/MILESTONE_STATUS.md) — current archive snapshot and continuation record.

## Current limitations

- The renderer currently creates a WebGL 2 engine. WebGPU is not implemented.
- The shader system and built-in shader library currently provide WebGL 2 shader sources only.
- Gamepad and touch input are not implemented; keyboard and mouse are supported.
- There is no general-purpose interaction framework yet; the `engine/interaction/` folder is a design placeholder.
- There is no general model-import pipeline or built-in glTF loader. Procedural geometry and generated textures are used; the texture library can also cache image textures by URL.
- Audio currently synthesizes short sounds through Web Audio; it is not a general imported-audio asset pipeline.
- There is no general save-game system, multiplayer/networking layer, or visual level editor.
- Hardware performance is machine- and scene-dependent. The archived measurements use software rendering and are not a representative GPU benchmark.

See the manifest and technical specification for per-system detail.

## Licensing

No project license has been selected in this archive. Until one is adopted, the project's original code remains under ordinary copyright; do not assume that it is open source or freely redistributable. Third-party dependency terms must be reviewed before public distribution. See [Distribution Status](docs/DISTRIBUTION_STATUS.md).
