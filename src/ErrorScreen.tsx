import type { EngineError } from '../engine';

export function ErrorScreen({ error }: { error: EngineError }) {
  const noWebGL = error.code === 'webgl-unavailable';
  return (
    <div role="alert" className="absolute inset-0 flex items-center bg-ink p-8 sm:p-16">
      <div className="max-w-xl">
        <h1 className="text-4xl font-bold">
          {noWebGL ? 'This browser cannot draw 3D graphics' : 'The engine stopped'}
        </h1>
        <p className="mt-4 text-lg text-muted">
          {noWebGL
            ? 'Turn on hardware acceleration in your browser settings, or open this page in a current version of Chrome, Edge, Firefox or Safari.'
            : 'Reload to start again. If it keeps happening, include the message below in your report.'}
        </p>
        <pre className="mt-6 rounded bg-paper/10 p-4 text-sm whitespace-pre-wrap">
          {error.code}: {error.message}
        </pre>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-6 cursor-pointer rounded bg-signal px-6 py-3 text-lg font-bold text-ink hover:bg-signal-bright focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-paper"
        >
          Reload
        </button>
      </div>
    </div>
  );
}
