import type { HudWidget } from '../interface';
import type { HealthData } from './DamageSystem';

/** Health bar, with a red wash that fades after each hit. */
export function createHealthHud(read: () => Readonly<HealthData> | undefined): HudWidget & { flash(): void } {
  const element = document.createElement('div');
  element.className = 'ethics-vitals';
  const wash = document.createElement('div');
  wash.className = 'ethics-wash';
  const label = document.createElement('div');
  label.className = 'ethics-health';
  element.append(wash, label);
  let intensity = 0;
  return {
    element,
    flash: () => {
      intensity = 1;
    },
    update({ delta }) {
      intensity = Math.max(0, intensity - delta * 2);
      wash.style.opacity = String(intensity * 0.6);
      const vitals = read();
      if (!vitals) return;
      const text = `Health ${Math.ceil(vitals.current)}`;
      if (label.textContent !== text) label.textContent = text;
      label.style.setProperty('--ethics-fill', `${(vitals.current / vitals.max) * 100}%`);
    },
  };
}
