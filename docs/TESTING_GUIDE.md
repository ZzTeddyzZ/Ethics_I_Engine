# Testing guide

## Commands

```sh
npm ci
npm run typecheck
npm test
npm run build
npx playwright install chromium   # once per machine, if needed
npm run test:browser
npm run verify                    # typecheck + headless tests + build + browser tests
```

On Linux, Chromium may also need system libraries:

```sh
npx playwright install --with-deps chromium
```

## Complete verification sequence

On a clean checkout, with Chromium installed:

```sh
npm ci
npx playwright install --with-deps chromium   # once per machine
npm run verify
```

`npm run verify` runs `npm run typecheck && npm test && npm run build && npm run test:browser` in that order. A change is considered verified only when all four stages complete successfully, including the browser acceptance checks; a passing typecheck, headless suite, or build alone is not sufficient. For browser-only reproduction, run `npm run build` followed by `npm run test:browser`, since the harness requires `dist/index.html`.

## GitHub Actions CI

`.github/workflows/verify.yml` runs the same sequence automatically on pull requests targeting `main`, pushes to `main`, and manual `workflow_dispatch` requests. It uses Node.js 22 with npm caching, `npm ci` against the lockfile, `npx playwright install --with-deps chromium`, and a single `npm run verify` step so CI and local verification cannot drift. The job has a 30-minute timeout, read-only `contents` permission, and cancels superseded PR runs while letting every `main` push finish.

To investigate a CI failure, open the failing run from the pull request's Checks tab and read the step log: `npm run verify` prints the failing stage and the name of any failed browser check. For visual or browser failures, trigger **Run workflow** with *Capture browser screenshots* enabled (or set `SCREENSHOTS=.shots` locally) and download the `browser-screenshots` artifact. Confirm whether the failure reproduces locally on the same commit before changing code; do not weaken assertions to make CI pass.

The browser harness uses Chromium with software-WebGL flags. It is an acceptance harness, not a hardware performance benchmark. Set `SCREENSHOTS=.shots` to save views. `ONLY=<pattern>` can filter browser checks by name.

## Current test map

| Location | Coverage |
| --- | --- |
| `tests/core/` | Runtime/lifecycle, fixed step, input, brush collision, rotating brush colliders, developer commands/statistics/entities, architecture boundaries, manifest consistency |
| `tests/movement/` | Acceleration, friction, jumping, coyote time, buffering, slopes, stairs, corner contacts, sprint, crouch, slide, air control, modifiers and movement modes |
| `tests/physics/` | Havok backend, body shapes, queries, constraints, collision/trigger events, filters, physics world, dynamic box/player interaction, moving platforms, player/physics bridge, destruction and explosions |
| `tests/combat/` | Damage, modifiers and death behaviour |
| `tests/weapons/` | Hitscan, rate/ammo/reload, projectiles and melee |
| `tests/enemies/` | Perception, grid navigation, state machine, standard behaviour, combat and AI laboratory routes |
| `tests/integration/` | Level validation/serialization, laboratory and facility layout, settings, random movement, frame-rate independence |
| `tests/integration/browser/` | Startup/render output, pointer lock and drag fallback, keyboard/mouse movement, jump/collision, resize, rebinding, developer tools, disposal, weapons, AI, box pushing, moving platforms, WebGL-unavailable message and standalone example |

There is no dedicated automated rendering/shader test suite in this archive. The Rendering Laboratory exercises rendering features in the application, but shader compilation and visual output still need explicit release verification on supported browsers/devices.

## What the manifest test checks

`tests/core/manifest.test.ts` verifies that manifest name/version/API version and dependency lists agree with `engine/core/version.ts` and `package.json`, that evidence paths exist, and that capability IDs are unique. It does not execute each referenced test or prove that all prose is accurate.

## Browser tests and screenshots

```sh
npm run build
SCREENSHOTS=.shots npm run test:browser
```

The browser script checks the production build, then serves the dev version for the independent example. It captures screenshots when requested. Inspect the images after rendering, shader, geometry, or lighting changes: passing JavaScript assertions does not prove that a scene looks correct.

## Writing tests

- Prefer headless tests when the subsystem does not require a browser or graphics device.
- Test public interfaces where possible.
- Give tests names that state the behaviour under test.
- Use seeded randomness for repeatable failures.
- For collision and movement fixes, include the previously failing geometry and approach conditions.
- For physics changes, test multiple body masses, movement speeds, and collision arrangements.
- For shaders, validate registration/parameter validation separately from browser-side compilation and visual output.
- In browser tests, wait for state/conditions rather than fixed delays where possible; software rendering is slow and uneven.

## Evidence discipline

Report separately:

1. Source inspected.
2. Typecheck completed.
3. Unit/integration tests completed.
4. Production build completed.
5. Browser tests completed.
6. Human visual/gameplay review completed.

A test file existing is not evidence that it passed in the current session. A green GitHub Actions run is evidence that the full automated sequence passed on that commit and runner; it does not replace human visual/gameplay review. A software-rendering benchmark is not a real-GPU performance result.
