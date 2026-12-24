import {
  AIDebugSystem,
  DebugDraw,
  createCombatFramework,
  createControlGuide,
  createFirstPersonEngine,
  createNotice,
  type CaptureMode,
  type CombatFramework,
  type FirstPersonEngine,
  type FrameTiming,
} from '../engine';
import { DeveloperAction, GameAction, bindings, guideEntries } from './configuration/controls';
import { loadSettings, saveSettings, type Settings } from './configuration/settings';
import {
  addLaboratoryDeveloperTools,
  addLaboratoryHud,
  addPhysicsTools,
  addRenderingLabTools,
  applyMovementPreset,
  type Laboratories,
} from './laboratoryTools';
import { facility } from './levels/facility';
import { TARGETS } from './levels/facility/targets';
import { LabRules } from './systems/LabRules';
import { TargetSystem } from './systems/TargetSystem';
import { LOADOUT } from './weapons';
import { PhysicsLabSystem } from './systems/PhysicsLab';
import { RenderingLab } from './systems/RenderingLab';

/** The facility as seen by the application around it. */
export interface Game {
  readonly engine: FirstPersonEngine;
  readonly combat: CombatFramework;
  readonly labs: Laboratories;
  readonly settings: Readonly<Settings>;
  /** Must be called from a user gesture, because it captures the pointer. */
  play(): Promise<CaptureMode>;
  updateSettings(changes: Partial<Omit<Settings, 'bindings'>>): void;
  resetBindings(): void;
  dispose(): void;
}

/** Composition root: chooses the level, systems, tuning and controls. */
export async function startGame(container: HTMLElement): Promise<Game> {
  let settings = loadSettings();
  let labs!: Laboratories;
  let timing = (): FrameTiming | null => null;
  const engine = await createFirstPersonEngine({
    container,
    level: facility,
    bindings,
    look: { sensitivity: settings.sensitivity, invertY: settings.invertY },
    render: { fieldOfView: settings.fieldOfView, quality: settings.quality },
    developer: {
      overlayVisible: true,
      shortcuts: { [DeveloperAction.AI]: 'ai', [DeveloperAction.Navigation]: 'nav', [DeveloperAction.Physics]: 'physics debug', [DeveloperAction.Compare]: 'lab swap' },
    },
    systems: (parts) => {
      const combat = createCombatFramework(parts, { loadout: LOADOUT, quickMelee: 'baton' });
      const targets = new TargetSystem(parts.world, combat.damage, TARGETS);
      const rules = new LabRules(parts, combat);
      const aiDebug = new AIDebugSystem(combat.enemies, parts.renderer, parts.hud, new DebugDraw(parts.renderer));
      const physicsLab = parts.physics && parts.platforms
        ? new PhysicsLabSystem({
            platforms: parts.platforms,
            world: parts.world,
            entities: parts.entities,
            collision: parts.collision,
            damage: combat.damage,
            physics: parts.physics,
          })
        : undefined;
      const rendering = new RenderingLab({ ...parts, timing: () => timing() });
      labs = { combat, targets, rules, aiDebug, physicsLab, rendering };
      return [...combat.systems, targets, rules, aiDebug, ...(physicsLab ? [physicsLab] : []), rendering];
    },
  });
  const { hud, input, renderer, runtime } = engine;
  timing = () => runtime.timing;

  input.bindings.load(settings.bindings);
  input.bindings.onChanged.subscribe(() => {
    settings = { ...settings, bindings: input.bindings.toJSON() };
    saveSettings(settings);
  });

  applyMovementPreset(engine, settings.movement);
  addLaboratoryHud(engine, labs);
  addLaboratoryDeveloperTools(engine, labs);
  addPhysicsTools(engine, labs);
  addRenderingLabTools(engine, labs);

  const guide = createControlGuide(input.bindings, guideEntries);
  hud.add('control-guide', guide);
  input.onAction.subscribe((action) => {
    if (action === GameAction.ToggleGuide) {
      guide.element.toggleAttribute('hidden');
    }
  });

  // The pause menu covers the view, so the HUD appears only during play.
  hud.setVisible(false);
  runtime.onStateChanged.subscribe((state) => hud.setVisible(state === 'running'));

  return {
    engine,
    combat: labs.combat,
    labs,
    get settings() {
      return settings;
    },
    async play() {
      const mode = await engine.enterPlay();
      hud.remove('drag-notice');
      if (mode === 'drag') {
        hud.add(
          'drag-notice',
          createNotice('This page cannot lock the pointer. Drag to look, click or hold still to fire.'),
        );
      }
      return mode;
    },
    updateSettings(changes) {
      settings = { ...settings, ...changes };
      saveSettings(settings);
      input.configureLook({ sensitivity: settings.sensitivity, invertY: settings.invertY });
      renderer.configure({ fieldOfView: settings.fieldOfView });
      if (changes.movement) applyMovementPreset(engine, settings.movement);
      if (changes.quality) renderer.setQuality(settings.quality);
    },
    resetBindings: () => input.bindings.reset(),
    dispose: () => engine.dispose(),
  };
}
