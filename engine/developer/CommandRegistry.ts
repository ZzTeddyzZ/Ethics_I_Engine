import { describeError } from '../core/errors';

export interface DeveloperCommand {
  readonly name: string;
  readonly description: string;
  /** Argument summary, e.g. "<x> <y> <z>". */
  readonly usage?: string;
  /** Returns text to show the developer. Throw to report a failure. */
  run(args: readonly string[]): string | void;
}

export interface CommandResult {
  readonly ok: boolean;
  readonly output: string;
}

/**
 * Named developer commands.
 *
 * This is the model behind a future in-game console. Key bindings, tests and
 * the browser's own console can already run the same commands.
 */
export class CommandRegistry {
  private readonly commands = new Map<string, DeveloperCommand>();

  constructor() {
    this.register({
      name: 'help',
      description: 'List available commands',
      run: () =>
        this.list()
          .map(({ name, usage, description }) => `${[name, usage].filter(Boolean).join(' ')}: ${description}`)
          .join('\n'),
    });
  }

  register(command: DeveloperCommand): () => void {
    if (this.commands.has(command.name)) {
      throw new Error(`Command "${command.name}" is already registered`);
    }
    this.commands.set(command.name, command);
    return () => this.commands.delete(command.name);
  }

  list(): DeveloperCommand[] {
    return [...this.commands.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Runs a command line such as "teleport 0 2 0". Never throws. */
  execute(line: string): CommandResult {
    const [name = '', ...args] = line.trim().split(/\s+/);
    const command = this.commands.get(name);
    if (!command) return { ok: false, output: `Unknown command "${name}". Try "help".` };
    try {
      return { ok: true, output: command.run(args) ?? '' };
    } catch (error) {
      return { ok: false, output: `${name}: ${describeError(error)}` };
    }
  }
}
