export type EngineErrorCode =
  | 'webgl-unavailable'
  | 'invalid-config'
  | 'invalid-level'
  | 'invalid-lifecycle'
  | 'missing-dependency'
  | 'system-init-failed'
  | 'system-frame-failed'
  | 'disposed';

/** Error with a stable code, so applications can react without parsing messages. */
export class EngineError extends Error {
  constructor(
    readonly code: EngineErrorCode,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message);
    this.name = 'EngineError';
    if (options?.cause !== undefined) (this as { cause?: unknown }).cause = options.cause;
  }
}

export const describeError = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
