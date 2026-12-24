import type { HudWidget } from '../interface';
import type { WeaponController } from './WeaponController';

/** Current weapon, ammunition and reload progress. */
export function createWeaponHud(controller: WeaponController): HudWidget {
  const element = document.createElement('div');
  element.className = 'ethics-weapon';
  const slots = document.createElement('div');
  slots.className = 'ethics-slots';
  const name = document.createElement('div');
  const count = document.createElement('div');
  count.className = 'ethics-ammo';
  const bar = document.createElement('div');
  bar.className = 'ethics-reload';
  element.append(slots, name, count, bar);
  let shown = '';

  return {
    element,
    update() {
      const { current, ammo, reloadProgress, weapons } = controller;
      const rounds = ammo ? `${ammo.magazine} / ${ammo.reserve}` : '∞';
      const reloading = reloadProgress !== null;
      const state = `${current.id}|${rounds}|${reloading}`;
      bar.style.transform = `scaleX(${reloadProgress ?? 0})`;
      if (state === shown) return;
      shown = state;
      name.textContent = reloading ? `${current.name}, reloading` : current.name;
      count.textContent = rounds;
      count.classList.toggle('ethics-ammo-empty', ammo?.magazine === 0);
      slots.replaceChildren(
        ...weapons.map((weapon, i) => {
          const slot = document.createElement('span');
          slot.textContent = `${i + 1} ${weapon.name}`;
          slot.classList.toggle('ethics-slot-active', weapon === current);
          return slot;
        }),
      );
    },
  };
}

/** Brief mark around the crosshair confirming a hit. */
export function createHitMarker(): HudWidget & { show(killed: boolean): void } {
  const element = document.createElement('div');
  element.className = 'ethics-hitmarker';
  let remaining = 0;
  return {
    element,
    show(killed) {
      remaining = killed ? 0.4 : 0.12;
      element.classList.toggle('ethics-hitmarker-kill', killed);
      element.style.opacity = '1';
    },
    update({ delta }) {
      if (remaining <= 0) return;
      remaining -= delta;
      if (remaining <= 0) element.style.opacity = '0';
    },
  };
}

/** Name and condition of whatever is under the crosshair. */
export function createTargetReadout(read: () => string | null): HudWidget {
  const element = document.createElement('div');
  element.className = 'ethics-target';
  let elapsed = 0;
  return {
    element,
    update({ delta }) {
      elapsed += delta;
      if (elapsed < 0.08) return;
      elapsed = 0;
      const text = read() ?? '';
      if (element.textContent !== text) element.textContent = text;
    },
  };
}
