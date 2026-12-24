import {
  DEFAULT_FIRST_PERSON_BINDINGS,
  DEFAULT_WEAPON_BINDINGS,
  DeveloperAction as EngineDeveloperAction,
  PlayerAction,
  SLOT_ACTIONS,
  WeaponAction,
  type ActionId,
  type BindingMap,
  type GuideEntry,
} from '../../engine';

export const GameAction = { ToggleGuide: 'laboratory.guide' } as const;

export const DeveloperAction = {
  ...EngineDeveloperAction,
  AI: 'developer.ai',
  Navigation: 'developer.navigation',
  Physics: 'developer.physics',
  Compare: 'developer.compare',
} as const;

export const bindings: BindingMap = {
  ...DEFAULT_FIRST_PERSON_BINDINGS,
  ...DEFAULT_WEAPON_BINDINGS,
  [DeveloperAction.AI]: ['F6'],
  [DeveloperAction.Navigation]: ['F7'],
  [DeveloperAction.Physics]: ['F9'],
  [DeveloperAction.Compare]: ['F8'],
  [GameAction.ToggleGuide]: ['KeyH'],
};

/** Shown in the corner during play. */
export const guideEntries: readonly GuideEntry[] = [
  {
    label: 'Move',
    actions: [PlayerAction.Forward, PlayerAction.Left, PlayerAction.Back, PlayerAction.Right],
  },
  { label: 'Sprint', actions: [PlayerAction.Sprint] },
  { label: 'Crouch, slide', actions: [PlayerAction.Crouch] },
  { label: 'Jump', actions: [PlayerAction.Jump] },
  { label: 'Fire, alternate', actions: [WeaponAction.Fire, WeaponAction.Alternate] },
  { label: 'Reload', actions: [WeaponAction.Reload] },
  { label: 'Weapons', actions: SLOT_ACTIONS.slice(0, 3) },
  { label: 'Quick melee', actions: [WeaponAction.Melee] },
  { label: 'Overlay, next page', actions: [DeveloperAction.Overlay, DeveloperAction.OverlayPage] },
  { label: 'Respawn, fly', actions: [DeveloperAction.Respawn, DeveloperAction.Noclip] },
  {
    label: 'Debug views',
    actions: [DeveloperAction.Collision, DeveloperAction.AI, DeveloperAction.Navigation, DeveloperAction.Physics],
  },
  { label: 'Hide guide, pause', keys: ['H', 'Esc'] },
];

/** Order and wording of the rebinding menu. */
export const bindableActions: readonly { action: ActionId; label: string }[] = [
  { action: PlayerAction.Forward, label: 'Move forward' },
  { action: PlayerAction.Back, label: 'Move back' },
  { action: PlayerAction.Left, label: 'Move left' },
  { action: PlayerAction.Right, label: 'Move right' },
  { action: PlayerAction.Jump, label: 'Jump, or rise when flying' },
  { action: PlayerAction.Sprint, label: 'Sprint' },
  { action: PlayerAction.Crouch, label: 'Crouch and slide' },
  { action: WeaponAction.Fire, label: 'Fire' },
  { action: WeaponAction.Alternate, label: 'Alternate fire' },
  { action: WeaponAction.Reload, label: 'Reload' },
  { action: WeaponAction.Melee, label: 'Quick melee' },
  { action: SLOT_ACTIONS[0], label: 'Weapon 1' },
  { action: SLOT_ACTIONS[1], label: 'Weapon 2' },
  { action: SLOT_ACTIONS[2], label: 'Weapon 3' },
  { action: WeaponAction.Next, label: 'Next weapon' },
  { action: WeaponAction.Previous, label: 'Previous weapon' },
  { action: WeaponAction.Last, label: 'Last weapon' },
  { action: DeveloperAction.Respawn, label: 'Respawn' },
  { action: DeveloperAction.Noclip, label: 'Fly through walls' },
  { action: DeveloperAction.Overlay, label: 'Developer overlay' },
  { action: DeveloperAction.OverlayPage, label: 'Next overlay page' },
  { action: DeveloperAction.Collision, label: 'Collision wireframes' },
  { action: DeveloperAction.AI, label: 'AI debug view' },
  { action: DeveloperAction.Navigation, label: 'Navigation grid' },
  { action: DeveloperAction.Physics, label: 'Physics debug view' },
  { action: DeveloperAction.Compare, label: 'Swap compared graphics' },
  { action: GameAction.ToggleGuide, label: 'Control guide' },
];
