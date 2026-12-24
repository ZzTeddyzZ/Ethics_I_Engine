import { useEffect, useRef, useState } from 'react';
import { ENGINE_NAME, ENGINE_VERSION, MOVEMENT_PRESETS, QUALITY_PROFILES } from '../engine';
import type { Game } from '../game/game';
import { SETTING_LIMITS } from '../game/configuration/settings';
import { BindingList } from './BindingList';
import { LabPanel } from './LabPanel';
import { SliderField } from './SliderField';

interface MenuProps {
  game: Game;
  resuming: boolean;
}

const TABS = ['Settings', 'Laboratory', 'Keys'] as const;

/** Start and pause menu, shown beside the live view. */
export function Menu({ game, resuming }: MenuProps) {
  const [settings, setSettings] = useState(game.settings);
  const [starting, setStarting] = useState(false);
  const [tab, setTab] = useState<(typeof TABS)[number]>('Settings');
  const playButton = useRef<HTMLButtonElement>(null);

  useEffect(() => playButton.current?.focus(), []);

  const update = (changes: Parameters<Game['updateSettings']>[0]): void => {
    game.updateSettings(changes);
    setSettings(game.settings);
  };

  const play = async (): Promise<void> => {
    setStarting(true);
    try {
      await game.play();
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="absolute inset-y-0 left-0 flex w-full max-w-md flex-col gap-8 overflow-y-auto bg-ink/95 p-8 sm:p-10">
      <header>
        <h1 className="text-5xl leading-none font-bold text-balance">{ENGINE_NAME}</h1>
        <p className="mt-3 text-lg text-muted">Development facility, version {ENGINE_VERSION}</p>
      </header>

      <div>
        <button
          ref={playButton}
          type="button"
          onClick={play}
          disabled={starting}
          className="w-full cursor-pointer rounded bg-signal px-6 py-4 text-left text-2xl font-bold text-ink hover:bg-signal-bright focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-paper disabled:cursor-wait disabled:opacity-60"
        >
          {resuming ? 'Resume' : 'Enter the facility'}
        </button>
        <p className="mt-3 text-muted">
          <span className="pointer-coarse:hidden">
            WASD to move, Shift to sprint, C to crouch or slide, mouse to aim and fire. Walk north
            through the weapons, AI, physics and rendering laboratories. Press Esc to return here.
          </span>
          <span className="hidden pointer-coarse:inline">
            The facility needs a keyboard and mouse. Touch controls are not available yet.
          </span>
        </p>
      </div>

      <div role="tablist" aria-label="Menu sections" className="flex gap-6 border-b border-paper/20">
        {TABS.map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={name === tab}
            onClick={() => setTab(name)}
            className={`-mb-px cursor-pointer border-b-2 pb-2 text-lg focus-visible:outline-2 focus-visible:outline-paper ${
              name === tab ? 'border-signal text-paper' : 'border-transparent text-muted hover:text-paper'
            }`}
          >
            {name}
          </button>
        ))}
      </div>

      {tab === 'Settings' && (
        <>
      <label className="flex items-center justify-between gap-4">
        Movement style
        <select
          value={settings.movement}
          onChange={(event) => update({ movement: event.target.value as Game['settings']['movement'] })}
          className="cursor-pointer rounded border border-paper/35 bg-ink px-3 py-1 capitalize focus-visible:outline-2 focus-visible:outline-paper"
        >
          {Object.keys(MOVEMENT_PRESETS).map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </label>

      <label className="flex items-center justify-between gap-4">
        Graphics quality
        <select
          value={settings.quality}
          onChange={(event) => update({ quality: event.target.value as Game['settings']['quality'] })}
          className="cursor-pointer rounded border border-paper/35 bg-ink px-3 py-1 capitalize focus-visible:outline-2 focus-visible:outline-paper"
        >
          {Object.keys(QUALITY_PROFILES).map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </label>

      <section aria-labelledby="view-heading" className="flex flex-col gap-4">
        <h2 id="view-heading" className="text-xl font-bold">
          View
        </h2>
        <SliderField
          label="Mouse sensitivity"
          value={settings.sensitivity}
          {...SETTING_LIMITS.sensitivity}
          format={(value) => `${value.toFixed(3)}° per count`}
          onChange={(sensitivity) => update({ sensitivity })}
        />
        <SliderField
          label="Field of view"
          value={settings.fieldOfView}
          {...SETTING_LIMITS.fieldOfView}
          format={(value) => `${value}° vertical`}
          onChange={(fieldOfView) => update({ fieldOfView })}
        />
        <label className="flex cursor-pointer items-center justify-between py-1">
          Invert vertical look
          <input
            type="checkbox"
            checked={settings.invertY}
            onChange={(event) => update({ invertY: event.target.checked })}
            className="size-5 accent-signal"
          />
        </label>
      </section>

        </>
      )}
      {tab === 'Laboratory' && <LabPanel game={game} />}
      {tab === 'Keys' && <BindingList game={game} />}
    </div>
  );
}
