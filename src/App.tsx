import { useEffect, useRef, useState } from 'react';
import { EngineError, describeError } from '../engine';
import { startGame, type Game } from '../game/game';
import { ErrorScreen } from './ErrorScreen';
import { Menu } from './Menu';

type Phase = 'loading' | 'menu' | 'playing' | 'failed';

declare global {
  interface Window {
    /** Set while the laboratory runs, so it can be driven from the browser console. */
    ethics?: Game;
  }
}

/** Application shell: menus and error reporting around the game. */
export default function App() {
  const container = useRef<HTMLDivElement>(null);
  const [game, setGame] = useState<Game | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [hasPlayed, setHasPlayed] = useState(false);
  const [error, setError] = useState<EngineError | null>(null);

  useEffect(() => {
    let cancelled = false;
    let running: Game | null = null;

    const fail = (cause: unknown): void => {
      setError(cause instanceof EngineError ? cause : new EngineError('system-init-failed', describeError(cause)));
      setPhase('failed');
    };

    startGame(container.current!)
      .then((started) => {
        // React may unmount this component while the engine is still starting.
        if (cancelled) {
          started.dispose();
          return;
        }
        running = started;
        window.ethics = started;
        started.engine.runtime.onError.subscribe(fail);
        started.engine.runtime.onStateChanged.subscribe((state) => {
          if (state === 'running') {
            setPhase('playing');
            setHasPlayed(true);
          } else if (state === 'paused') {
            setPhase('menu');
          }
        });
        setGame(started);
        setPhase('menu');
      })
      .catch((cause: unknown) => {
        if (!cancelled) fail(cause);
      });

    return () => {
      cancelled = true;
      running?.dispose();
      delete window.ethics;
    };
  }, []);

  return (
    <main className="fixed inset-0 overflow-hidden bg-ink text-paper">
      <div ref={container} className="absolute inset-0" />
      {phase === 'loading' && (
        <p className="absolute bottom-8 left-8 text-lg" role="status">
          Starting engine…
        </p>
      )}
      {phase === 'menu' && game && <Menu game={game} resuming={hasPlayed} />}
      {phase === 'failed' && error && <ErrorScreen error={error} />}
    </main>
  );
}
