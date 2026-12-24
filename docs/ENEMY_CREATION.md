# Creating enemies

**Status: implemented.** The engine includes a reusable state-driven enemy framework, perception, grid navigation, and AI diagnostics.

## Main files

- `engine/enemies/types.ts`: `EnemyDefinition`, perception configuration and spawn data.
- `engine/enemies/Agent.ts`: runtime agent state and movement/target data.
- `engine/enemies/perception.ts`: range, field-of-view and line-of-sight tests.
- `engine/enemies/StateMachine.ts`: reusable state machine with enter/exit transitions.
- `engine/enemies/states.ts`: standard idle, patrol, investigate, pursue, engage and return states.
- `engine/enemies/NavGrid.ts`: grid pathfinding.
- `engine/enemies/EnemySystem.ts`: spawn, update, combat integration and cleanup.
- `engine/enemies/AIDebugSystem.ts`: labels and debug drawing.

## Behaviour model

The built-in framework follows:

```text
perceive → update awareness / last sighting → state transition → navigate / act
```

Sight checks use configured distance and field of view plus a collision-world line-of-sight query. The standard state set includes idle, patrol, investigate, pursue, engage and return-home behaviour. The system updates sensing and path planning at configured intervals rather than requiring every decision on every frame.

## Adding a game-specific enemy

Define an `EnemyDefinition` in the game layer with its health/team, movement tuning, perception settings, attack configuration and patrol/home information as supported by the type. Spawn it through `EnemySystem` and keep appearance, damage values, sounds and encounter rules in the game project.

The laboratory's enemy definitions and spawn list are in `game/enemies/` and `game/levels/facility/aiHall.ts`. They are examples, not mandatory engine defaults.

## Navigation

`NavGrid` provides grid-based pathfinding and obstacle-aware routes. The current system is not a general navmesh baking/editor tool. Game levels must configure suitable navigation bounds and grid resolution for their spaces.

## Tests

`tests/enemies/ai.test.ts` covers perception, navigation, state transitions, patrol/investigation/pursuit/engagement, attacks, damage and team filtering. `tests/enemies/aiLab.test.ts` covers the authored AI laboratory routes. Browser checks exercise enemy detection, attack and developer inspection.
