import { useEffect, useState } from 'react';
import { labelForCode, type ActionId } from '../engine';
import type { Game } from '../game/game';
import { bindableActions } from '../game/configuration/controls';

/** Rebinding menu. A key moved to a new action is removed from its old one. */
export function BindingList({ game }: { game: Game }) {
  const { input } = game.engine;
  const [bindings, setBindings] = useState(() => input.bindings.toJSON());
  const [waiting, setWaiting] = useState<ActionId | null>(null);

  useEffect(
    () => input.bindings.onChanged.subscribe(() => setBindings(input.bindings.toJSON())),
    [input],
  );
  useEffect(() => () => input.cancelCapture(), [input]);

  const rebind = async (action: ActionId): Promise<void> => {
    setWaiting(action);
    const code = await input.captureNextCode();
    if (code) input.bindings.rebind(action, code);
    // Leave the marker alone if another row started waiting in the meantime.
    setWaiting((current) => (current === action ? null : current));
  };

  return (
    <section aria-labelledby="controls-heading">
      <div className="flex items-baseline justify-between">
        <h2 id="controls-heading" className="text-xl font-bold">
          Controls
        </h2>
        <button
          type="button"
          onClick={() => game.resetBindings()}
          className="cursor-pointer rounded px-2 py-1 text-muted underline underline-offset-4 hover:text-paper focus-visible:outline-2 focus-visible:outline-paper"
        >
          Restore defaults
        </button>
      </div>
      <ul className="mt-3 divide-y divide-paper/15">
        {bindableActions.map(({ action, label }) => {
          const codes = bindings[action] ?? [];
          const current = codes.map(labelForCode).join(' or ') || 'Unbound';
          return (
            <li key={action} className="flex items-center justify-between gap-4 py-2">
              <span>{label}</span>
              <button
                type="button"
                onClick={() => rebind(action)}
                aria-label={`${label}: ${current}. Change key`}
                className="min-w-24 cursor-pointer rounded border border-paper/35 px-3 py-1 text-center hover:border-signal focus-visible:outline-2 focus-visible:outline-paper"
              >
                {waiting === action ? <span className="text-signal">Press a key</span> : current}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
