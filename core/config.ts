import { EngineError } from './errors';

export type ConfigRule = readonly [min: number, max: number];
export type ConfigRules<T> = { readonly [K in keyof T]?: ConfigRule };

/**
 * Merges flat configuration over defaults and validates it.
 *
 * Unknown keys are rejected because a silently ignored typo in a tuning value
 * is much harder to find than an immediate error.
 */
export function resolveConfig<T extends object>(
  name: string,
  defaults: T,
  overrides: Partial<T> = {},
  rules: ConfigRules<T> = {},
): T {
  const result: T = { ...defaults };
  for (const key of Object.keys(overrides) as (keyof T)[]) {
    if (!(key in defaults)) {
      throw new EngineError('invalid-config', `${name}: unknown option "${String(key)}"`);
    }
    const value = overrides[key];
    if (value !== undefined) result[key] = value as T[keyof T];
  }

  for (const key of Object.keys(defaults) as (keyof T)[]) {
    const value = result[key];
    if (typeof value !== 'number') continue;
    const [min, max] = rules[key] ?? [-Infinity, Infinity];
    if (Number.isNaN(value) || value < min || value > max) {
      throw new EngineError(
        'invalid-config',
        `${name}.${String(key)} must be between ${min} and ${max}, received ${value}`,
      );
    }
  }
  return result;
}
