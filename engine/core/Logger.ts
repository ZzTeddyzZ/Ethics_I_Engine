export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogEntry {
  readonly level: LogLevel;
  readonly scope: string;
  readonly message: string;
  readonly detail?: unknown;
}

export type LogSink = (entry: LogEntry) => void;

const SEVERITY: Record<LogLevel, number> = { debug: 0, info: 1, warn: 2, error: 3 };

export const consoleSink: LogSink = ({ level, scope, message, detail }) => {
  const args = detail === undefined ? [`[${scope}] ${message}`] : [`[${scope}] ${message}`, detail];
  console[level](...args);
};

/** Scoped logger that also keeps recent entries for developer tooling. */
export class Logger {
  private static readonly HISTORY_LIMIT = 200;

  constructor(
    private readonly scope = 'engine',
    private readonly minimum: LogLevel = 'info',
    private readonly sink: LogSink = consoleSink,
    readonly history: LogEntry[] = [],
  ) {}

  child(scope: string): Logger {
    return new Logger(`${this.scope}:${scope}`, this.minimum, this.sink, this.history);
  }

  debug(message: string, detail?: unknown): void {
    this.write('debug', message, detail);
  }

  info(message: string, detail?: unknown): void {
    this.write('info', message, detail);
  }

  warn(message: string, detail?: unknown): void {
    this.write('warn', message, detail);
  }

  error(message: string, detail?: unknown): void {
    this.write('error', message, detail);
  }

  private write(level: LogLevel, message: string, detail?: unknown): void {
    if (SEVERITY[level] < SEVERITY[this.minimum]) return;
    const entry: LogEntry = { level, scope: this.scope, message, detail };
    this.history.push(entry);
    if (this.history.length > Logger.HISTORY_LIMIT) this.history.shift();
    this.sink(entry);
  }
}
