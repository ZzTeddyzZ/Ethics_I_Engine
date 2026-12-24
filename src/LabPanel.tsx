import { useEffect, useState } from 'react';
import type { Game } from '../game/game';
import type { LabControl, LabControlGroup } from '../game/systems/RenderingLab';
import { STATIONS, type StationId } from '../game/levels/facility/renderingLab';
import { SliderField } from './SliderField';

const FIELD = 'cursor-pointer rounded border border-paper/35 bg-ink px-3 py-1 focus-visible:outline-2 focus-visible:outline-paper';

/** Tuning controls for the rendering laboratory, beside the live view. */
export function LabPanel({ game }: { game: Game }) {
  const { rendering } = game.labs;
  const [open, setOpen] = useState<LabControlGroup['id']>('quality');
  const [, refresh] = useState(0);
  const update = (): void => refresh((count) => count + 1);

  // Readouts change by themselves, for example while a measurement runs.
  useEffect(() => {
    const timer = window.setInterval(update, 500);
    return () => window.clearInterval(timer);
  }, []);

  const group = rendering.groups.find(({ id }) => id === open)!;
  const readout = group.readout?.();
  return (
    <section aria-label="Laboratory controls" className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Chamber">
        {rendering.groups.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === open}
            onClick={() => {
              setOpen(id);
              // Each chamber has a fixed viewpoint, so that settings compare like with like.
              if (id in STATIONS) rendering.visit(id as StationId);
            }}
            className={`cursor-pointer rounded border px-3 py-1 focus-visible:outline-2 focus-visible:outline-paper ${
              id === open ? 'border-signal text-signal' : 'border-paper/35 hover:border-paper'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-3">
        {group.controls().map((control) => (
          <Control key={`${open}.${control.id}`} control={control} onChange={update} />
        ))}
      </div>
      {readout && <pre className="overflow-x-auto rounded bg-paper/10 p-3 text-xs whitespace-pre-wrap">{readout}</pre>}
    </section>
  );
}

function Control({ control, onChange }: { control: LabControl; onChange: () => void }) {
  const apply = (action: () => void): void => {
    action();
    onChange();
  };
  switch (control.kind) {
    case 'slider':
      return (
        <SliderField
          label={control.label}
          value={control.get()}
          min={control.min}
          max={control.max}
          step={control.step}
          format={(value) => (control.step >= 1 ? value.toFixed(0) : value.toFixed(control.step < 0.01 ? 4 : 2))}
          onChange={(value) => apply(() => control.set(value))}
        />
      );
    case 'toggle':
      return (
        <label className="flex cursor-pointer items-center justify-between">
          {control.label}
          <input type="checkbox" checked={control.get()} onChange={(event) => apply(() => control.set(event.target.checked))} className="size-5 accent-signal" />
        </label>
      );
    case 'choice':
      return (
        <label className="flex items-center justify-between gap-4">
          {control.label}
          <select value={control.get()} onChange={(event) => apply(() => control.set(event.target.value))} className={`${FIELD} max-w-56`}>
            {control.options.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        </label>
      );
    case 'color':
      return (
        <label className="flex cursor-pointer items-center justify-between">
          {control.label}
          <input type="color" value={control.get()} onChange={(event) => apply(() => control.set(event.target.value))} className="h-8 w-14 cursor-pointer rounded border border-paper/35 bg-ink" />
        </label>
      );
    case 'action':
      return (
        <button type="button" onClick={() => apply(() => control.run())} className={`${FIELD} text-left hover:border-signal`}>
          {control.label}
        </button>
      );
  }
}
