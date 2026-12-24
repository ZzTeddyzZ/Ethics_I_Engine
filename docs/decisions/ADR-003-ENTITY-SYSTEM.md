# ADR-003: Entity system

**Status:** Accepted; initial decision dates to 0.1.0. Enemy integration was added in 0.2.0; review only if the entity/component model is materially expanded.

## Context

**Historical context from 0.1.0:** the initial movement-only engine needed a small way to identify the player and level props without tying game state to Babylon.js nodes. At that point, weapons, combat and enemy systems had not yet been added, so the original decision anticipated their needs.

**0.2.0 state:** weapons, combat and enemy systems now use the entity registry and typed components. A general-purpose interaction framework remains unimplemented; see `engine/interaction/README.md`.

## Decision

A small registry of entities. An entity has an id, a name, fixed tags and a map of typed components. Components are data. Behaviour belongs to systems, which query the registry.

Component types are created with `defineComponent<T>(name)` and compared by reference, so games can define their own without conflicts or changes to the engine.

Level scenery is not made of entities. Only props and the player are, which keeps the registry small and scenery cheap.

## Alternatives considered

| Alternative | Why not |
| --- | --- |
| Class inheritance (`Entity → Actor → Enemy`) | Combinations such as an explosive that can be picked up fit badly into a tree, and games would have to extend engine classes |
| A full archetype ECS | It can be advantageous for very large homogeneous entity sets, but would add complexity across the current systems. Reconsider only if profiling demonstrates a need. |
| Babylon.js nodes as entities | Ties game state to the renderer and prevents headless simulation |

## Known gaps in the 0.2.0 snapshot

- There are no general parent/child entity relationships.
- There is no general save/load serialization framework.
- Registry queries scan the entity collection. This is appropriate for the current small-scale use, but should be measured if game content grows substantially.
- The entity registry is not a full archetype ECS and does not provide a general-purpose editor or reflection system.

## Consequences

The interface is small enough to keep if the storage behind it is replaced. Reconsider this decision if profiling shows queries to be significant, or if enemies need relationships that the registry cannot express.
