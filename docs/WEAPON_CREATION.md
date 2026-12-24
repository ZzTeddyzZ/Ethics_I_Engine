# Creating weapons

**Status: implemented.** The engine includes data-driven hitscan, projectile and melee behaviours, ammunition/reload/switching, feedback, and a physics bridge. This guide describes the current system rather than a proposed future design.

## Main files

- `engine/weapons/types.ts`: `WeaponDefinition`, ammo, fire modes, hitscan/projectile/melee specs, spread, recoil and effect types.
- `engine/weapons/Armory.ts`: weapon/behaviour registration and attack resolution.
- `engine/weapons/behaviours.ts`: built-in hitscan, projectile and melee behaviours.
- `engine/weapons/WeaponController.ts`: timing, ammo, selection, reload, spread and recoil.
- `engine/weapons/WeaponSystem.ts`: input binding and player aim integration.
- `engine/weapons/ProjectileSystem.ts`: projectile lifetime, motion, collision and detonation.
- `engine/weapons/physicsBridge.ts`: interaction with Havok bodies.
- `engine/combat/DamageSystem.ts`: shared target health and damage events.

## Data-driven definition

A weapon definition identifies its name, ammo configuration, and primary/alternate fire modes. Each fire mode selects a behaviour spec (`hitscan`, `projectile`, or `melee`) and can configure trigger type, rate, spread, recoil, wind-up and feedback. Consult `WeaponDefinition` and its nested types for required fields and validation rules.

The laboratory's examples are in `game/weapons/index.ts` and include a pistol, launcher and baton. They are game-layer content, not part of the engine's default loadout.

## Integrating the framework

Use `createCombatFramework(parts, { loadout, quickMelee })` inside `createFirstPersonEngine`'s `systems` callback. Add the returned `systems` array. This ensures that damage, movers, weapons, enemies, projectiles, feedback, effects and optional physics bridges enter the runtime in the expected order.

The smallest independent sample is `game/weapons/index.ts`; use it as a reference for loadout data. Do not hard-code a particular weapon into `engine/`.

## Current limitations

- Weapon presentation is a simple feedback/effect layer; there is no general animated first-person viewmodel or asset-driven animation system.
- Sounds are synthesized `SoundDefinition` values played by `AudioSystem`, not imported audio files.
- Weapon content, balancing and loadouts belong to each game.

## Tests

`tests/weapons/weapons.test.ts` covers hitscan, timing/ammo, projectiles and melee. `tests/combat/damage.test.ts` covers damage. `tests/integration/browser/run.mjs` includes browser checks for firing the pistol, destroying a target, reloading, launching a projectile and melee attacks.
