# Distribution status

**Current position: release preparation has not been completed.** This archive is a source/development snapshot at package version 0.2.0, API version 2. It should not yet be presented as a public SDK release.

## Intended distribution artifacts

1. **Engine SDK** — reusable `engine/` code, public interfaces, dependencies, documentation and examples.
2. **Laboratory application** — the five-laboratory demonstration, developer tools, test levels and regression scenarios.
3. **FPS starter project** — a minimal independent project based on `examples/basic_fps/`, with a documented extension pattern.

The current `npm run package` command creates a source ZIP of the project tree. It is not yet a release pipeline that emits these three separately curated artifacts.

## Confirmed release questions / blockers

| Area | Archive finding | Required action before public release |
| --- | --- | --- |
| Version metadata | package/code are 0.2.0 / API 2; the old manifest was 0.1.0 | Keep package, lockfile, code constants and manifest synchronized; manifest was corrected in this audit |
| Documentation | Several guides still described 0.1.0 movement-only functionality | Documentation was reconciled in this audit; run the manifest test and review all links |
| Clean build/test | The current audit environment could not complete dependency restoration and typecheck | Run `npm ci`, typecheck, headless tests, build and browser tests in a network-enabled clean environment |
| Packaging contents | `tools/package.mjs` copies the top-level tree except `node_modules`, `dist`, `release` and most hidden items; it currently includes `tests/tmp/` if present | Exclude/remove scratch files and inspect archive contents before creating a public package |
| Artifact separation | The packager currently creates one source archive | Decide and test separate SDK, laboratory and starter-project outputs |
| License | No root `LICENSE` file exists and `package.json` is marked `private` | Choose a project license and distribution terms before public release; do not assume open-source permission |
| Third-party notices | No consolidated `THIRD_PARTY_NOTICES.md` exists | Review licenses for Babylon.js, Havok package, React, Vite, tooling and any bundled/generated dependencies; add notices as required |
| Assets | No full model/audio import pipeline is included; generated textures and URL textures are supported | Inventory all bundled assets and their source/terms; establish policy for future game assets |
| Platform support | WebGL 2 is the renderer; WebGPU is not implemented | Document and test supported browsers/platforms; do not advertise WebGPU support |
| Performance | No representative hardware GPU benchmark set is included | Record minimum/recommended test configurations and honest measurements; do not promise a universal FPS target |

## Recommended release sequence

1. Run a clean install and the complete verification suite in a network-enabled environment.
2. Fix any test/build/runtime failures; do not change tests just to suppress failures.
3. Audit public exports and API stability. Decide whether 0.2.0/API 2 is the intended pre-release baseline or whether a later version/API bump is required.
4. Review the package script, exclude temporary files, and test the generated ZIP after fresh extraction.
5. Separate the SDK, laboratory application and starter project.
6. Select and document the project license. Verify all third-party and asset terms, and add notices.
7. Test the prebuilt laboratory on representative hardware and supported browsers.
8. Tag a release candidate, archive its source and build artifacts, and complete the release checklist.

## What this document does not claim

The documentation audit did not independently establish that the whole application passes the current test suite or runs on multiple hardware configurations. During this audit, `npm run typecheck` stopped because local type definitions were missing, and `npm test` could not start because Vitest was absent from the partial `node_modules` tree. A clean `npm ci` could not complete without registry access. The exact validation limitations are recorded in `docs/MILESTONE_STATUS.md`.
