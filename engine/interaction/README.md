# Interaction framework

**Status: planned; no reusable `InteractionSystem` is exported in this archive.**

The current engine provides useful building blocks: `CollisionWorld.raycast`, collider `entityId` values, physics trigger events, input actions, HUD widgets, and entities/components. A future reusable interaction system can combine these without embedding game-specific effects in the engine.

Intended responsibilities:

- Find the nearest valid object under the player's aim and within a configurable interaction range.
- Respect collision/visibility occlusion.
- Expose focus and unfocus events.
- Display prompts through the HUD.
- Invoke a game-owned interaction behaviour through a documented interface.
- Support one-shot, hold, and trigger-based interactions where useful.

The object’s result remains game-specific: the engine can report that an object was activated, but a game decides whether that opens a door, starts a terminal, moves a lift, or triggers a mission.

See [Technical Specification §3.14](../../TECHNICAL_SPECIFICATION.md#314-interaction-framework). Do not import a hypothetical interaction API until it has been implemented and exported.
