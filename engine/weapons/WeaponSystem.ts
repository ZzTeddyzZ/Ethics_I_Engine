import { degToRad, horizontalLength } from '../core/math';
import type { System } from '../core/System';
import type { BindingMap, InputSystem } from '../input';
import type { PlayerSystem } from '../player';
import type { Armory } from './Armory';
import type { WeaponDefinition } from './types';
import { WeaponController, type Aim, type Wielder } from './WeaponController';

export const WeaponAction = {
  Fire: 'weapon.fire',
  Alternate: 'weapon.alternate',
  Reload: 'weapon.reload',
  /** Attacks with the quick-melee weapon without switching to it. */
  Melee: 'weapon.melee',
  Next: 'weapon.next',
  Previous: 'weapon.previous',
  Last: 'weapon.last',
} as const;

/** Actions that select a weapon by its position in the loadout. */
export const SLOT_ACTIONS = ['weapon.slot1', 'weapon.slot2', 'weapon.slot3', 'weapon.slot4', 'weapon.slot5'];

export const DEFAULT_WEAPON_BINDINGS: BindingMap = {
  [WeaponAction.Fire]: ['Mouse0', 'Enter'],
  [WeaponAction.Alternate]: ['Mouse2'],
  [WeaponAction.Reload]: ['KeyR'],
  [WeaponAction.Melee]: ['KeyF'],
  [WeaponAction.Next]: ['WheelDown'],
  [WeaponAction.Previous]: ['WheelUp'],
  [WeaponAction.Last]: ['KeyQ'],
  ...Object.fromEntries(SLOT_ACTIONS.map((action, i) => [action, [`Digit${i + 1}`]])),
};

export interface WeaponSystemOptions {
  loadout: readonly WeaponDefinition[];
  /** Id of a loadout weapon used by the quick-melee action. */
  quickMelee?: string;
}

/** Connects the local player's input, view and recoil to a WeaponController. */
export class WeaponSystem implements System {
  readonly id = 'weapons';
  readonly requires = ['input', 'player'];
  readonly controller: WeaponController;
  readonly quickMelee: WeaponController | null;
  private readonly unsubscribe: (() => void)[] = [];

  constructor(
    private readonly input: InputSystem,
    private readonly player: PlayerSystem,
    armory: Armory,
    options: WeaponSystemOptions,
  ) {
    const wielder: Wielder = { entityId: player.entity.id, colliders: () => [player.colliderId] };
    this.controller = new WeaponController(armory, options.loadout, wielder);
    const quick = options.loadout.find(({ id }) => id === options.quickMelee);
    this.quickMelee = quick ? new WeaponController(armory, [quick], wielder, 2) : null;

    let side = 1;
    this.unsubscribe.push(
      this.controller.onFired.subscribe(({ recoil }) => {
        if (!recoil) return;
        // Alternating keeps the kick from drifting to one side.
        side = -side;
        player.kick(-degToRad(recoil.pitch), degToRad(recoil.yaw) * side, recoil.recovery);
      }),
    );
  }

  fixedUpdate(dt: number): void {
    const { input, controller } = this;
    const aim = this.aim();
    SLOT_ACTIONS.forEach((action, i) => {
      if (input.wasPressed(action)) controller.select(i);
    });
    if (input.wasPressed(WeaponAction.Next)) controller.cycle(1);
    if (input.wasPressed(WeaponAction.Previous)) controller.cycle(-1);
    if (input.wasPressed(WeaponAction.Last)) controller.selectPrevious();

    this.quickMelee?.tick({ primaryPressed: input.wasPressed(WeaponAction.Melee) }, aim, dt);
    controller.tick(
      {
        primaryHeld: input.isDown(WeaponAction.Fire),
        primaryPressed: input.wasPressed(WeaponAction.Fire),
        alternateHeld: input.isDown(WeaponAction.Alternate),
        alternatePressed: input.wasPressed(WeaponAction.Alternate),
        reload: input.wasPressed(WeaponAction.Reload),
      },
      aim,
      dt,
    );
  }

  dispose(): void {
    for (const unsubscribe of this.unsubscribe.splice(0)) unsubscribe();
  }

  private aim(): Aim {
    const { motion } = this.player.controller;
    return { ...this.player.aim(), speed: horizontalLength(motion.velocity), crouched: motion.crouched };
  }
}
