import {
  DEFAULT_LOOK,
  DEFAULT_RENDER,
  MOVEMENT_PRESETS,
  QUALITY_PROFILES,
  clamp,
  type MovementPresetName,
  type QualityProfile,
} from '../../engine';

/** Player preferences. Saved in the browser. */
export interface Settings {
  sensitivity: number;
  invertY: boolean;
  fieldOfView: number;
  movement: MovementPresetName;
  quality: QualityProfile;
  bindings: Record<string, string[]>;
}

export const SETTING_LIMITS = {
  sensitivity: { min: 0.01, max: 0.3, step: 0.005 },
  fieldOfView: { min: 50, max: 100, step: 1 },
} as const;

export const DEFAULT_SETTINGS: Readonly<Settings> = {
  sensitivity: DEFAULT_LOOK.sensitivity,
  invertY: DEFAULT_LOOK.invertY,
  fieldOfView: DEFAULT_RENDER.fieldOfView,
  movement: 'standard',
  quality: DEFAULT_RENDER.quality,
  bindings: {},
};

const STORAGE_KEY = 'ethics-i-engine.laboratory.settings';

/** Accepts anything, since stored data may be outdated or edited by hand. */
export function parseSettings(data: unknown): Settings {
  const saved = (typeof data === 'object' && data !== null ? data : {}) as Partial<Settings>;
  const number = (key: keyof typeof SETTING_LIMITS): number => {
    const value = saved[key];
    const { min, max } = SETTING_LIMITS[key];
    return typeof value === 'number' && Number.isFinite(value)
      ? clamp(value, min, max)
      : DEFAULT_SETTINGS[key];
  };
  return {
    sensitivity: number('sensitivity'),
    fieldOfView: number('fieldOfView'),
    invertY: saved.invertY === true,
    movement: saved.movement && Object.hasOwn(MOVEMENT_PRESETS, saved.movement) ? saved.movement : 'standard',
    quality: saved.quality && Object.hasOwn(QUALITY_PROFILES, saved.quality) ? saved.quality : DEFAULT_SETTINGS.quality,
    bindings: migrate(saved.bindings),
  };
}

/**
 * Bindings saved by 0.1.0 include its default keys for respawn (R, now reload)
 * and descend (C, now crouch). Those defaults are dropped; real choices are kept.
 */
function migrate(saved: unknown): Record<string, string[]> {
  if (typeof saved !== 'object' || saved === null) return {};
  const bindings = { ...(saved as Record<string, string[]>) };
  if ('weapon.reload' in bindings) return bindings;
  const isOnly = (action: string, code: string): boolean =>
    Array.isArray(bindings[action]) && bindings[action].length === 1 && bindings[action][0] === code;
  if (isOnly('developer.respawn', 'KeyR')) delete bindings['developer.respawn'];
  if (isOnly('move.descend', 'KeyC')) delete bindings['move.descend'];
  return bindings;
}

export function loadSettings(): Settings {
  try {
    return parseSettings(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null'));
  } catch {
    // Storage can be blocked, for example in sandboxed frames.
    return parseSettings(null);
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Settings still apply to this session.
  }
}
