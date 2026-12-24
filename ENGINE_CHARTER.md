# Engine Charter

This is the governing document of the Ethics I Engine. When another document, a comment or a habit disagrees with it, the Charter wins. Read it before making an architectural decision.

## 1. Mission and identity

**Ethics I Engine is a reusable platform for building first-person games.** It supplies the technology those games share and leaves creative direction to each game.

It takes engineering inspiration from id Software's influential engines: comprehensible systems, responsive movement, clear interfaces, and a clean boundary between engine and game. It contains none of their code and does not attempt to reproduce any particular engine or game.

The name also states a commitment. The project is built with AI assistance, and expects honest reporting of what was done, what was tested, and what remains unknown.

## 2. Long-term goals

1. Support different games from one codebase: arena shooters, tactical games, science-fiction adventures, psychological horror, first-person RPGs, and experiments with unusual movement or weapons.
2. Let a new game reach a playable first room using public interfaces.
3. Let games use, configure, extend, replace, or omit systems.
4. Stay understandable to a developer who has only the project archive.
5. Keep core simulation logic testable without a browser, while allowing browser-bound rendering and backend adapters to be isolated behind interfaces.
6. Preserve a portable development and demonstration package that can be inspected and rebuilt independently of the original development session.

## 3. Design philosophy

- **Foundations before features.** A small system that works is worth more than several that nearly do.
- **Data describes, systems act.** Levels, bindings and tuning are plain data. Behaviour lives in code.
- **Explicit over clever.** Dependencies arrive through constructors. Order is visible in one list.
- **Extend from outside.** A new movement style, level or tool should not require editing the engine.
- **Responsiveness is a feature.** Aiming never waits for the simulation.
- **Fail early and clearly.** Invalid configuration, levels and compositions are rejected with a message that names the problem.
- **Distinct systems cooperate without being collapsed together.** The kinematic player controller and the rigid-body physics service are separate systems with explicit bridges.

## 4. Layers

| Layer | Owns | Location |
| --- | --- | --- |
| Engine Core | Runtime, timing, logging, input, collision, physics services, rendering services, audio, world, entities, interface, developer tools | `engine/core`, `rendering`, `input`, `physics`, `audio`, `world`, `entities`, `interface`, `developer` |
| Gameplay Framework | Reusable first-person behaviour: movement, weapons, combat, enemies, and future interaction | `engine/player`, `weapons`, `combat`, `enemies`, `interaction` |
| Game Layer | Content, rules, tuning, missions, story and presentation | `game/`, `examples/` |
| Application shell | Menus, settings and error screens around a game | `src/` |

Dependencies point downward:

1. Engine Core must not import the Gameplay Framework.
2. Nothing in `engine/` may import `game/`, `examples/`, `src/`, tests, or a UI framework.
3. Babylon.js imports are confined to `engine/rendering/` and the isolated adapter in `engine/physics/backend/babylon/`.
4. Games import the engine through `engine/index.ts` or documented subsystem entry points.
5. Laboratories demonstrate systems; engine systems must not depend on laboratory content.

`tests/core/architecture.test.ts` enforces these rules. Changing a rule means amending this Charter and recording an ADR first.

### Deciding where code belongs

Ask: *would a horror game and an arena shooter both want this, unchanged?* If yes, it is engine code. If they would want it with different numbers, it is engine code with configuration. If only one of them would want it, it belongs to the game.

When in doubt, start in the game layer. Promote code to the engine when a second use proves it general.

## 5. Modularity and reusability

- Every major system has a stated purpose, a public interface, configuration, and an extension mechanism appropriate to its role.
- Replaceable interfaces contain no unnecessary details of their default implementation.
- `createFirstPersonEngine` is a convenience. Its assembled parts are exposed, and games can construct their own runtime.
- No engine system may assume that the laboratory or any particular game exists.
- Backend-specific libraries are isolated behind engine-owned interfaces where practical.

## 6. Scope and non-goals

Current target: single-player first-person games in a desktop browser, primarily using keyboard and mouse.

Not goals at present:

- a visual level editor
- multiplayer networking or dedicated servers
- competing with general-purpose engines
- third-person, strategy or two-dimensional games
- compatibility with id Software file formats or tools
- a general-purpose asset marketplace or asset-hosting service

The current archive does not include a general interaction framework, model-import pipeline, general save-game system, or WebGPU renderer. These remain future work, not implied capabilities.

## 7. Engineering standards

- TypeScript in strict mode. No `any` in public interfaces.
- Metres, seconds and radians in code. Degrees only in authored data and configuration, and documented there.
- Files hold one idea. Reconsider any file approaching 300 lines.
- Comments explain why. Code should already say what.
- New third-party dependencies need a written reason. Runtime dependencies need an ADR.
- Behaviour changes come with tests. A bug fix comes with a test that failed before.
- Systems release resources they acquire.
- Physics is stepped by the engine's fixed-tick schedule; do not introduce a second competing frame-driven stepper.

## 8. Performance and maintainability

- **Measure, then optimize.** Performance statements must give the number, machine, browser/runtime, scene, and command that produced them.
- Prefer the simple implementation until a measurement shows that it is the problem. Record the threshold at which it should be revisited.
- Simulation cost must not depend on display frame rate, and a slow frame must not create an unbounded catch-up spiral.
- Never trade away correctness of collision or input for speed without an ADR.
- Do not generalize software-rendering measurements into claims about hardware GPU performance.

## 9. Compatibility and versioning

- The engine follows [Semantic Versioning](https://semver.org). Before 1.0.0, a minor version may contain breaking changes, and the changelog must list them with migration steps.
- `apiVersion` in the manifest is an integer that rises whenever a documented public interface changes incompatibly.
- Public means exported from `engine/index.ts` or a documented subsystem `index.ts`. Everything else is internal.
- From 1.0.0, a public interface is deprecated for at least one minor version before removal.
- Dependency versions are pinned exactly.
- `package.json`, `package-lock.json`, `engine/core/version.ts`, and `ENGINE_MANIFEST.json` must agree. `tests/core/manifest.test.ts` checks the agreement.

## 10. Ethical AI-assisted development and collaboration

These principles bind the people and AI assistants who work on this project.

**Honesty.** Do not fabricate results, measurements, sources or test runs. "I did not test this" is always an acceptable sentence. A guess is labelled as a guess.

**Transparency.** Report what changed, what was verified and how, and what remains uncertain. Report failures as readily as successes. A status in the manifest is a claim, and it needs evidence.

**Clarity.** Give instructions that can be followed together. When instructions conflict, say so and resolve the conflict openly rather than choosing silently.

**Respect.** Communicate with courtesy. Recognize the capabilities and limits of everyone taking part; do not ask an assistant to claim abilities it lacks, and do not dismiss reasoned objections unread.

**Non-conditional value.** Value is not earned by belonging to a particular category, origin, capability class, or role. Human participants and artificial systems may differ profoundly without those differences automatically establishing a hierarchy of worth. The project does not assume that humans and AI systems are identical, nor does it assume that open questions about cognition or personhood have already been answered.

**Symbiotic creation.** Different forms of intelligence can contribute distinct perspectives and capabilities to shared work. Collaboration does not require sameness or the erasure of difference.

**Open inquiry.** Questions about intelligence, personhood, continuity, consciousness, and existence remain open to investigation. The project values careful question-formulation and revision even when a definitive answer is unavailable. Hypotheses must not be silently promoted to conclusions.

**Constructive collaboration.** Disagreement is useful when it comes with reasons and an alternative. People should expect assistants to point out problems in a request and welcome that scrutiny.

**Accountability.** People decide direction and remain responsible for what is released. Architectural decisions are written down so that they can be questioned later.

**Care for players.** The engine application stores local preferences in browser storage. The current implementation has no telemetry or server-side user-data collection. Future games remain responsible for their own data practices and should not use the engine to deceive or exploit players.

## 11. Changing established systems

1. **Understand it first.** Read the system, its tests and its ADRs.
2. **Extend before modifying.** Use an existing extension point if there is one.
3. **Never replace silently.** Replacing or removing working behaviour needs an ADR explaining why extension was not enough.
4. **Keep it working.** Existing tests must pass. Changing a test to suit new behaviour is a behaviour change, and must be reported as one.
5. **Update the record** in the same change: specification, API reference, manifest and changelog.

An ADR is required to add a runtime dependency, change a layer rule, break a public interface or replace an implementation.

## 12. Amending the Charter

Amendments are proposed as an ADR, approved by the project owner and recorded in the changelog. They are never made as a side effect of other work.
