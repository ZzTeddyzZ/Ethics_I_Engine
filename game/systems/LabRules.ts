/**
 * The facility's rules: the player's health and respawn, and which enemies
 * live in the AI laboratory. None of this belongs in the engine.
 */
import {
  Health,
  Team,
  health,
  type CombatFramework,
  type FirstPersonParts,
  type ReadonlyVec3,
  type System,
} from '../../engine';
import { AI_LAB_SPAWNS } from '../enemies';
import { AI_NAV_BOUNDS } from '../levels/facility/aiHall';

const MAX_HEALTH = 100;
const REGEN_DELAY = 5;
const REGEN_PER_SECOND = 15;
const ENEMY_RESPAWN = 15;

/** The spawn point of whichever laboratory contains a position. */
export function areaOf({ x, z }: ReadonlyVec3): 'start' | 'annex' | 'weapons' | 'ai' | 'physics' | 'rendering' {
  if (z > 237) return 'rendering';
  if (z > 159) return 'physics';
  if (z > 99) return 'ai';
  if (z > 39) return 'weapons';
  return x < -31 ? 'annex' : 'start';
}

export class LabRules implements System {
  readonly id = 'lab-rules';
  /** The player takes no damage. */
  invulnerable = false;
  deaths = 0;
  private sinceHurt = 0;
  private fallen = false;
  private respawns: { index: number; left: number }[] = [];
  private readonly spawned = new Map<number, number>();
  private readonly unsubscribe: (() => void)[] = [];

  constructor(
    private readonly parts: FirstPersonParts,
    private readonly combat: CombatFramework,
  ) {}

  initialize(): void {
    const { world, player } = this.parts;
    const { damage, enemies } = this.combat;
    player.entity.set(Health, health(MAX_HEALTH)).set(Team, 'player');
    damage.setModifier('god-mode', (amount, _info, target) =>
      this.invulnerable && target === player.entity ? 0 : amount,
    );
    this.unsubscribe.push(
      world.onLevelLoaded.subscribe(() => {
        enemies.buildNavigation(AI_NAV_BOUNDS);
        this.resetEnemies();
      }),
      damage.onDamaged.subscribe(({ targetId }) => {
        if (targetId === player.entity.id) this.sinceHurt = 0;
      }),
      damage.onDeath.subscribe(({ targetId }) => {
        // Acted on in the next tick, outside the attack that is still running.
        if (targetId === player.entity.id) this.fallen = true;
      }),
      enemies.onKilled.subscribe((agent) => {
        const index = this.spawned.get(agent.entity.id);
        if (index !== undefined) this.respawns.push({ index, left: ENEMY_RESPAWN });
      }),
    );
  }

  resetEnemies(): void {
    this.combat.enemies.clear();
    this.combat.projectiles.clear();
    this.spawned.clear();
    this.respawns = [];
    AI_LAB_SPAWNS.forEach((_, index) => this.spawnEnemy(index));
  }

  fixedUpdate(dt: number): void {
    const vitals = this.parts.player.entity.get(Health)!;
    if (this.fallen) this.restorePlayer();
    this.sinceHurt += dt;
    if (this.sinceHurt > REGEN_DELAY) {
      vitals.current = Math.min(vitals.max, vitals.current + REGEN_PER_SECOND * dt);
    }
    this.respawns = this.respawns.filter((entry) => {
      entry.left -= dt;
      if (entry.left > 0) return true;
      this.spawnEnemy(entry.index);
      return false;
    });
  }

  dispose(): void {
    for (const unsubscribe of this.unsubscribe.splice(0)) unsubscribe();
    this.combat.damage.removeModifier('god-mode');
  }

  private spawnEnemy(index: number): void {
    const agent = this.combat.enemies.spawn(AI_LAB_SPAWNS[index]);
    this.spawned.set(agent.entity.id, index);
  }

  private restorePlayer(): void {
    const { player, world } = this.parts;
    const spawn = world.spawn(areaOf(player.position));
    this.fallen = false;
    this.deaths++;
    player.teleport(spawn.position, spawn.yaw);
    const vitals = player.entity.get(Health)!;
    vitals.current = vitals.max;
    this.combat.weapons.controller.refill();
    this.combat.projectiles.clear();
    this.resetEnemies();
  }
}
