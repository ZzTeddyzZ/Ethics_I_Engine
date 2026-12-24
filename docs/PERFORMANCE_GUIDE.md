# Performance guide

Performance data is meaningful only when accompanied by the machine, browser/runtime, scene, resolution and command. Do not turn software-rendering timings into hardware GPU promises.

## Historical simulation baseline

The archive carries the following historical measurements from the original 0.1.0 benchmark. They are retained as historical data, not asserted as current 0.2.0 performance:

`npm run bench` on Node.js 20.20.2, Linux, two virtual cores of an Intel Xeon at 2.60 GHz; median of nine rounds.

| Operation | Historical time |
| --- | ---: |
| Player tick in original movement laboratory, 92 colliders | 10 µs |
| Box trace, 100 colliders | 2.2 µs |
| Box trace, 1,000 colliders | 21 µs |
| Box trace, 5,000 colliders | 141 µs |
| Original laboratory load, without rendering | 7.7 ms |

These were measured before the later physics, weapon, AI and rendering additions. Re-run the benchmark before using them as a current baseline.

The previous milestone record also reports a physics-laboratory tick improvement from 727 µs to 211 µs after optimizing query collision-plane construction. That is a recorded milestone result; re-run the scenario on the target release machine before making an external performance claim.

## Rendering baseline

No representative hardware-GPU baseline is included in this archive. The original environment used Chromium SwiftShader/software rendering. Its slow frame times primarily describe the CPU software renderer and are not representative of a discrete or integrated GPU.

The current engine includes quality profiles (`low`, `medium`, `high`, `ultra`) that adjust resolution scale, draw distance, shadows and post-processing. These presets are configuration choices, not guaranteed FPS tiers.

## Benchmark procedure

1. Record CPU, GPU, RAM, OS, browser version and driver.
2. Run `npm ci`, `npm run build`, and `npm run preview`.
3. Use a fixed viewport and a named laboratory/station.
4. Allow shaders and textures to initialize before collecting timings.
5. Capture frame mean and p99, simulation time, JavaScript render-submission time, and any reliable GPU timing exposed by the browser.
6. Repeat with the same quality profile and camera pose.
7. Record the raw result and environment alongside any summary.

A display refresh cap can hide performance headroom. Compare frame time as well as FPS.

## Reading the overlay

The developer overlay reports frame and simulation metrics. `render (cpu)` is JavaScript submission time; it is not GPU execution time. GPU timing and memory data are not available in every browser, so unavailable values should be labelled unavailable rather than zero.

## Optimization guidance

- Measure before changing code, then keep before/after measurements.
- Reuse materials and textures.
- Prefer simple collision shapes over detailed visual-mesh collision.
- Use instancing and geometry reuse for repeated visual objects where they produce measurable benefit.
- Keep shadow-casting lights and expensive post-process effects deliberate.
- Avoid allocating per entity every update unless profiling justifies it.
- Re-test the same scenes after changing quality profiles, shadow settings, shader code or physics object counts.
