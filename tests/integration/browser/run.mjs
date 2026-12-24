/**
 * Acceptance checks in a real browser: `npm run build && npm run test:browser`.
 *
 * Requires Chromium once per machine: `npx playwright install chromium`.
 * Set SCREENSHOTS=<folder> to save images, and ONLY=<pattern> to run matching checks. Rendering uses software WebGL, so
 * the timings seen here say nothing about performance on real hardware.
 */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { createServer, preview } from 'vite';

const root = path.resolve(import.meta.dirname, '../../..');
const screenshots = process.env.SCREENSHOTS;
if (screenshots) mkdirSync(screenshots, { recursive: true });
if (!existsSync(path.join(root, 'dist/index.html'))) {
  console.error('dist/index.html is missing. Run "npm run build" first.');
  process.exit(1);
}

const built = await preview({ root, logLevel: 'error', preview: { port: 0, host: '127.0.0.1' } });
const dev = await createServer({ root, logLevel: 'error', server: { port: 0, host: '127.0.0.1' } });
await dev.listen();
const builtUrl = built.resolvedUrls.local[0];
const devUrl = dev.resolvedUrls.local[0];

const webgl = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const browser = await chromium.launch({ args: webgl });
const results = [];

/** Runs one check in a fresh page and fails it on any uncaught page error. */
const only = process.env.ONLY && new RegExp(process.env.ONLY, 'i');

async function check(name, body, { url = builtUrl, setup, expectErrors = false, launcher = browser } = {}) {
  if (only && !only.test(name)) return;
  const context = await launcher.newContext({ viewport: { width: 800, height: 450 } });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  try {
    if (setup) await page.addInitScript(setup);
    await page.goto(url);
    await body(page);
    if (!expectErrors) assert.deepEqual(problems, [], 'the page reported errors');
    results.push(true);
    console.log(`  pass  ${name}`);
  } catch (error) {
    results.push(false);
    console.log(`  FAIL  ${name}\n        ${String(error.message).split('\n').join('\n        ')}`);
    if (problems.length > 0) console.log(`        page errors: ${problems.join(' | ')}`);
    if (screenshots) await page.screenshot({ path: path.join(screenshots, 'failure.png') });
  } finally {
    await context.close();
  }
}

const shot = async (page, name) => {
  if (screenshots) await page.screenshot({ path: path.join(screenshots, `${name}.png`) });
};
const player = (page) =>
  page.evaluate(() => {
    const { player } = window.ethics.engine;
    const { position, ground } = player.controller.motion;
    return { ...position, ...player.angles, grounded: ground !== null };
  });
const runtimeState = (page) => page.evaluate(() => window.ethics.engine.runtime.state);
const waitForState = (page, state) =>
  page.waitForFunction((wanted) => window.ethics?.engine.runtime.state === wanted, state);
const command = (page, line) =>
  page.evaluate((text) => window.ethics.engine.developer.commands.execute(text), line);

async function enter(page) {
  await page.getByRole('button', { name: 'Enter the facility' }).click();
  await waitForState(page, 'running');
}

/** Distinct colours in a sample of the page: a blank canvas has very few. */
async function colourCount(page) {
  const image = (await page.screenshot({ type: 'png' })).toString('base64');
  return page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d');
    context.drawImage(bitmap, 0, 0);
    const { data: pixels } = context.getImageData(bitmap.width / 2, 0, bitmap.width / 2, bitmap.height);
    const seen = new Set();
    for (let i = 0; i < pixels.length; i += 4) seen.add((pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2]);
    return seen.size;
  }, image);
}

async function centrePixel(page) {
  const { width, height } = page.viewportSize();
  const clip = { x: width / 2, y: height / 2, width: 1, height: 1 };
  const image = (await page.screenshot({ type: 'png', clip })).toString('base64');
  return page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const context = new OffscreenCanvas(1, 1).getContext('2d');
    context.drawImage(bitmap, 0, 0);
    return [...context.getImageData(0, 0, 1, 1).data];
  }, image);
}

console.log('Browser acceptance checks');

await check('launches, draws the level and waits in the menu', async (page) => {
  await waitForState(page, 'paused');
  await page.waitForTimeout(500);
  assert.ok((await colourCount(page)) > 200, 'the canvas looks blank');
  await shot(page, 'menu');
});

await check('draws the outside of solids, not the inside', async (page) => {
  await enter(page);
  // Facing the west side of a vermilion crate from close by: its near face must fill the centre.
  await page.evaluate(() => {
    window.ethics.engine.hud.setVisible(false);
    window.ethics.engine.player.teleport({ x: 25, y: 0, z: 14.5 }, Math.PI / 2, 0.55);
  });
  await page.waitForTimeout(600);
  const depthOrder = await page.evaluate(() => {
    const { scene } = window.ethics.engine.renderer;
    const mesh = scene.meshes.find(({ name }) => name === 'crate 1');
    const positions = mesh.getVerticesData('position');
    const normals = mesh.getVerticesData('normal');
    const [a, b, c] = mesh.getIndices();
    const at = (data, i) => [data[i * 3], data[i * 3 + 1], data[i * 3 + 2]];
    const [p, q, r] = [a, b, c].map((i) => at(positions, i));
    const u = q.map((value, i) => value - p[i]);
    const v = r.map((value, i) => value - p[i]);
    const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    return cross.reduce((sum, value, i) => sum + value * at(normals, a)[i], 0);
  });
  assert.ok(depthOrder < 0, 'triangles are wound inside out for Babylon.js');
  const [red, green] = await centrePixel(page);
  assert.ok(red > 60 && red > green * 1.6, `expected the crate at the centre, saw red ${red}, green ${green}`);
});

await check('locks the pointer and aims with the mouse', async (page) => {
  await enter(page);
  assert.equal(await page.evaluate(() => window.ethics.engine.input.source.captureMode), 'locked');
  await page.mouse.move(400, 225);
  await page.waitForTimeout(200);
  const before = await player(page);
  await page.mouse.move(500, 265, { steps: 4 });
  await page.waitForFunction((yaw) => window.ethics.engine.player.angles.yaw > yaw + 0.1, before.yaw);
  const after = await player(page);
  assert.ok(Math.abs(after.yaw - before.yaw - (100 * 0.09 * Math.PI) / 180) < 0.01, `yaw changed by ${after.yaw - before.yaw}`);
  assert.ok(after.pitch > before.pitch, 'moving down should look down');
  await shot(page, 'playing');
});

await check('moves with WASD and stops when released', async (page) => {
  await enter(page);
  const start = await player(page);
  await page.keyboard.down('KeyW');
  await page.waitForFunction((z) => window.ethics.engine.player.position.z > z + 2, start.z);
  await page.keyboard.up('KeyW');
  await page.keyboard.down('KeyD');
  await page.waitForFunction((x) => window.ethics.engine.player.position.x > x + 1, start.x);
  await page.keyboard.up('KeyD');
  await page.waitForFunction(() => {
    const { x, z } = window.ethics.engine.player.controller.motion.velocity;
    return x === 0 && z === 0;
  });
});

await check('jumps and lands', async (page) => {
  await enter(page);
  await page.keyboard.press('Space');
  await page.waitForFunction(() => window.ethics.engine.player.position.y > 0.5);
  await page.waitForFunction(() => window.ethics.engine.player.controller.motion.ground !== null);
  assert.ok(Math.abs((await player(page)).y) < 0.01);
});

await check('collides with walls', async (page) => {
  await enter(page);
  await command(page, 'teleport -10 0 -27');
  await page.keyboard.down('KeyS');
  await page.waitForTimeout(1500);
  const { z } = await player(page);
  assert.ok(z > -29.7 && z < -29.5, `expected to rest against the south wall, z = ${z}`);
});

await check('pauses on Escape or lost capture, forgetting held keys, and resumes', async (page) => {
  await enter(page);
  await page.keyboard.down('KeyW');
  // Confirm the held key is driving the player before capture is lost.
  const start = await player(page);
  await page.waitForFunction((z) => window.ethics.engine.player.position.z > z + 0.5, start.z);
  assert.equal(await page.evaluate(() => window.ethics.engine.input.isDown('move.forward')), true);

  // Lose pointer lock without releasing KeyW: the engine must clear held input itself.
  await page.evaluate(() => document.exitPointerLock());
  await waitForState(page, 'paused');
  assert.equal(await page.evaluate(() => window.ethics.engine.input.isDown('move.forward')), false);
  const paused = await player(page);
  await page.waitForTimeout(300);
  assert.deepEqual(await player(page), paused);

  // Resume with KeyW still physically down; only cleared input can stop the player.
  await page.getByRole('button', { name: 'Resume' }).click();
  await waitForState(page, 'running');
  // Forgetting the held key means no new forward input: residual momentum alone
  // must decay to a complete stop within ~0.82 m at default speed and friction.
  await page.waitForFunction(() => {
    const { x, z } = window.ethics.engine.player.controller.motion.velocity;
    return x === 0 && z === 0;
  }, null, { timeout: 10000 });
  assert.ok(Math.abs((await player(page)).z - paused.z) < 1.2, 'the held key should be forgotten');
  await page.keyboard.up('KeyW');
});

await check('falls back to drag-to-look when pointer lock is refused', async (page) => {
  await enter(page);
  assert.equal(await page.evaluate(() => window.ethics.engine.input.source.captureMode), 'drag');
  await page.getByText('Drag to look, click or hold still to fire').waitFor();
  await page.mouse.move(400, 225);
  await page.mouse.move(450, 225);
  await page.waitForTimeout(200);
  assert.equal((await player(page)).yaw, 0, 'moving without a button should not look');
  await page.mouse.down();
  await page.mouse.move(550, 225, { steps: 4 });
  await page.waitForFunction(() => window.ethics.engine.player.angles.yaw > 0.1);
  await page.mouse.up();
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => window.ethics.combat.weapons.controller.ammo.magazine), 12, 'a drag fired');
  await page.mouse.down();
  await page.waitForTimeout(50);
  await page.mouse.up();
  await page.waitForFunction(() => window.ethics.combat.weapons.controller.ammo.magazine === 11);
  await page.keyboard.press('Escape');
  await waitForState(page, 'paused');
}, {
  setup: () => {
    Element.prototype.requestPointerLock = () => Promise.reject(new DOMException('Refused', 'SecurityError'));
  },
});

await check('follows window resizes', async (page) => {
  await enter(page);
  for (const size of [{ width: 500, height: 700 }, { width: 1000, height: 400 }]) {
    await page.setViewportSize(size);
    await page.waitForFunction(({ width, height }) => {
      const canvas = document.querySelector('canvas.ethics-canvas');
      return canvas.width === width && canvas.height === height;
    }, size);
    assert.ok((await colourCount(page)) > 200, 'the canvas looks blank after resizing');
  }
  assert.equal(await runtimeState(page), 'running');
});

await check('rebinds a control and remembers it', async (page) => {
  await page.getByRole('tab', { name: 'Keys' }).click();
  await page.getByRole('button', { name: /^Jump, or rise/ }).click();
  await page.keyboard.press('KeyJ');
  await page.getByRole('button', { name: /^Jump, or rise.*: J\./ }).waitFor();
  await page.reload();
  await page.getByRole('tab', { name: 'Keys' }).click();
  await page.getByRole('button', { name: /^Jump, or rise.*: J\./ }).waitFor();
  await enter(page);
  await page.keyboard.press('KeyJ');
  await page.waitForFunction(() => window.ethics.engine.player.position.y > 0.3);
});

await check('toggles developer tools from the keyboard', async (page) => {
  await enter(page);
  const overlay = page.getByLabel('Developer overlay');
  await overlay.getByText('frame mean').waitFor();
  await page.keyboard.press('F4');
  await page.waitForTimeout(400);
  await shot(page, 'collision');
  await page.keyboard.press('F3');
  await overlay.waitFor({ state: 'hidden' });
  await page.keyboard.press('KeyV');
  await page.waitForFunction(() => window.ethics.engine.player.controller.modeId === 'noclip');
});

await check('reports a frame failure and releases the pointer', async (page) => {
  await enter(page);
  await page.evaluate(() => {
    window.ethics.engine.player.controller.setModifier('fault', () => {
      throw new Error('deliberate test failure');
    });
  });
  await page.getByRole('alert').getByText('deliberate test failure').waitFor();
  assert.equal(await page.evaluate(() => document.pointerLockElement), null);
}, { expectErrors: true });

await check('releases its resources when disposed', async (page) => {
  await enter(page);
  await page.evaluate(() => window.ethics.dispose());
  assert.equal(await page.locator('canvas.ethics-canvas').count(), 0);
  assert.equal(await page.locator('.ethics-hud').count(), 0);
});

/** Puts the player somewhere and points the view, as a test fixture. */
const stand = (page, x, z, yaw = 0, pitch = 0) =>
  page.evaluate((args) => window.ethics.engine.player.teleport({ x: args[0], y: 0, z: args[1] }, args[2], args[3]), [x, z, yaw, pitch]);
const ammo = (page) => page.evaluate(() => ({ ...window.ethics.combat.weapons.controller.ammo }));
const entityNamed = (page, name) =>
  page.evaluate((wanted) => {
    const found = window.ethics.engine.entities.all.find((entity) => entity.name === wanted);
    return found ? { id: found.id } : null;
  }, name);

async function click(page, button = 'left') {
  await page.mouse.down({ button });
  await page.waitForTimeout(60);
  await page.mouse.up({ button });
}

await check('walks from the movement laboratory into the weapons laboratory', async (page) => {
  await enter(page);
  await stand(page, 0, 27);
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => window.ethics.engine.player.position.z > 43, null, { timeout: 60000 });
  await page.keyboard.up('KeyW');
  assert.ok(Math.abs((await player(page)).y) < 0.01);
});

await check('sprints, crouches and slides from the keyboard', async (page) => {
  await enter(page);
  const motion = () =>
    page.evaluate(() => {
      const { velocity, crouched, slideTime, sprinting, halfExtents } = window.ethics.engine.player.controller.motion;
      return { speed: Math.hypot(velocity.x, velocity.z), crouched, sliding: slideTime !== null, sprinting, height: halfExtents.y * 2 };
    });
  await stand(page, -34, -26, -Math.PI / 2);
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => Math.hypot(window.ethics.engine.player.controller.motion.velocity.x, 0) > 9.5);
  assert.equal((await motion()).sprinting, true);
  await page.keyboard.down('KeyC');
  await page.waitForFunction(() => window.ethics.engine.player.controller.motion.slideTime !== null);
  assert.equal((await motion()).crouched, true);
  await page.keyboard.up('ShiftLeft');
  await page.waitForFunction(() => window.ethics.engine.player.controller.motion.slideTime === null, null, { timeout: 60000 });
  await page.keyboard.up('KeyC');
  await page.keyboard.up('KeyW');
  await page.waitForFunction(() => !window.ethics.engine.player.controller.motion.crouched);
  assert.ok(Math.abs((await motion()).height - 1.8) < 1e-6);
});

await check('fires the pistol, destroys a target and reloads with R', async (page) => {
  await enter(page);
  await stand(page, 11, 44, 0, 0.078);
  const target = await entityNamed(page, 'target 5 m, 50 HP');
  assert.ok(target, 'the target should exist');
  for (let shot = 0; shot < 2; shot++) {
    await page.waitForTimeout(500);
    await click(page);
    await page.waitForFunction((rounds) => window.ethics.combat.weapons.controller.ammo.magazine === rounds, 11 - shot);
  }
  await page.waitForFunction((id) => !window.ethics.engine.entities.get(id), target.id);
  await page.getByText('10 / 120').waitFor();
  await page.keyboard.press('KeyR');
  await page.waitForFunction(() => window.ethics.combat.weapons.controller.ammo.magazine === 12, null, { timeout: 60000 });
  assert.deepEqual(await ammo(page), { magazine: 12, reserve: 118 });
});

await check('launches a projectile and swings the baton', async (page) => {
  await enter(page);
  await stand(page, -21.5, 66, 0, 0.05);
  await page.keyboard.press('Digit2');
  await page.getByText('4 / 40').waitFor();
  await page.waitForTimeout(800);
  await page.evaluate(() => {
    window.blasts = 0;
    window.ethics.combat.projectiles.onDetonate.subscribe(() => window.blasts++);
  });
  await click(page);
  await page.waitForFunction(() => window.blasts === 1, null, { timeout: 60000 });
  assert.deepEqual(await ammo(page), { magazine: 3, reserve: 40 });

  await stand(page, -24, 48.4, 0, 0.1);
  const dummy = await entityNamed(page, 'melee dummy, 60 HP');
  const hp = () => page.evaluate((id) => window.ethics.engine.entities.get(id)?.componentNames && window.ethics.combat.damage.isAlive(id), dummy.id);
  await page.keyboard.press('KeyF');
  await page.waitForTimeout(900);
  assert.equal(await hp(), true, 'one swing of 35 leaves a 60 HP dummy standing');
  await page.keyboard.press('KeyF');
  await page.waitForFunction((id) => !window.ethics.engine.entities.get(id), dummy.id, { timeout: 60000 });
});

await check('has enemies that notice the player, attack and can be inspected', async (page) => {
  await enter(page);
  await command(page, 'reset');
  await stand(page, -8, 104);
  await page.waitForFunction(
    () => window.ethics.combat.enemies.agents.some((agent) => ['pursue', 'engage'].includes(agent.machine.current)),
    null,
    { timeout: 60000 },
  );
  await page.keyboard.press('F6');
  await page.locator('.ethics-label', { hasText: 'Guard' }).waitFor();
  await page.waitForFunction(() => window.ethics.engine.player.entity.componentNames.includes('health'));
  await page.getByText(/Health [0-9]?[0-9]$/).waitFor({ timeout: 90000 });
  await shot(page, 'ai-debug');
  await page.keyboard.press('F7');
  await page.waitForTimeout(600);
  await shot(page, 'ai-navigation');
  await page.keyboard.press('F6');
  await page.keyboard.press('F7');
  assert.equal(await page.locator('.ethics-label').count(), 0);
});

await check('switches weapons with the wheel and keeps 0.1.0 key choices sensible', async (page) => {
  await enter(page);
  await page.mouse.move(400, 225);
  await page.mouse.wheel(0, 100);
  await page.waitForFunction(() => window.ethics.combat.weapons.controller.current.id === 'launcher');
  const codes = await page.evaluate(() => {
    const { bindings } = window.ethics.engine.input;
    return ['weapon.reload', 'developer.respawn', 'move.crouch', 'move.jump'].map((action) => bindings.codesFor(action)[0]);
  });
  // The saved jump key survives; the old default for respawn does not take R back from reload.
  assert.deepEqual(codes, ['KeyR', 'Backspace', 'KeyC', 'KeyJ']);
}, {
  setup: () => {
    localStorage.setItem('ethics-i-engine.laboratory.settings', JSON.stringify({
      bindings: { 'developer.respawn': ['KeyR'], 'move.descend': ['KeyC'], 'move.jump': ['KeyJ'] },
    }));
  },
});

/** Turns the view, as a fixture. Movement below still comes from the keyboard. */
const face = (page, yaw) => page.evaluate((angle) => window.ethics.engine.player.setAngles(angle, 0.1), yaw);
const travelled = (page, from) =>
  page.evaluate((at) => {
    const { x, z } = window.ethics.engine.player.position;
    return Math.hypot(x - at.x, z - at.z);
  }, from);
/** Simulation seconds, which advance slowly under software rendering. */
const simulate = (page, seconds) =>
  page.evaluate(
    (duration) =>
      new Promise((resolve) => {
        const { physics } = window.ethics.engine;
        let left = duration;
        const stop = physics.world.onBeforeStep.subscribe((dt) => {
          left -= dt;
          if (left > 0) return;
          stop();
          resolve();
        });
      }),
    seconds,
  );

await check('pushes boxes at bad angles in the physics laboratory without getting stuck', async (page) => {
  await enter(page);
  const angles = [0.4, 0.8, 2.3, -0.8];
  for (const [name, keys] of [['cube, 12 kg', ['KeyW']], ['tall box, 60 kg', ['ShiftLeft', 'KeyW']], ['row left, 12 kg', ['KeyW']], ['corner box, 18 kg', ['KeyC', 'KeyW']]]) {
    for (const yaw of name.startsWith('corner') ? [0.8, 2.3] : angles) {
      await command(page, 'physics reset boxes');
      const placed = await page.evaluate(({ wanted, angle }) => {
        const { entities, physics, player } = window.ethics.engine;
        const entity = entities.all.find((candidate) => candidate.name === wanted);
        const at = physics.world.poseOf(physics.world.bodyOfEntity(entity.id)).position;
        // Aim at a corner: 0.35 m to the side of the middle.
        const side = { x: Math.cos(angle) * 0.35, z: -Math.sin(angle) * 0.35 };
        const start = { x: at.x - Math.sin(angle) * 1.7 + side.x, y: 0, z: at.z - Math.cos(angle) * 1.7 + side.z };
        if (start.z < 160.5 || start.x > 84.5) return false;
        player.teleport(start, angle, 0.1);
        return true;
      }, { wanted: name, angle: yaw });
      if (!placed) continue;
      for (const key of keys) await page.keyboard.down(key);
      await simulate(page, 1.1);
      await page.keyboard.down('KeyD');
      await simulate(page, 0.3);
      await page.keyboard.up('KeyD');
      for (const key of keys) await page.keyboard.up(key);
      const from = await player(page);
      await page.keyboard.down('KeyS');
      await simulate(page, 0.5);
      await page.keyboard.up('KeyS');
      assert.ok((await travelled(page, from)) > 0.8, `could not walk away from "${name}" at yaw ${yaw}`);
    }
  }
  await shot(page, 'boxes');
});

await check('carries the player on turntables and shuttles without turning the view', async (page) => {
  await enter(page);
  for (const [name, x, z] of [['rotor', 31, 186], ['turntable -1.2 rad/s', 57, 205], ['turntable 2.5 rad/s', 65, 205]]) {
    await page.evaluate((at) => window.ethics.engine.player.teleport({ x: at[0], y: 0.31, z: at[1] }, 0.5, 0.2), [x, z]);
    await simulate(page, 0.3);
    const sample = () => page.evaluate((wanted) => {
      const { entities, physics, player } = window.ethics.engine;
      const body = physics.world.bodyOfEntity(entities.all.find((entity) => entity.name === wanted).id);
      const { position, rotation } = physics.world.poseOf(body);
      const turn = 2 * Math.atan2(rotation.y, rotation.w);
      const dx = player.position.x - position.x;
      const dz = player.position.z - position.z;
      return {
        radius: Math.hypot(dx, dz), bearing: Math.atan2(dx, dz) - turn, turn, yaw: player.angles.yaw,
        grounded: player.controller.motion.ground !== null, surface: Math.hypot(player.controller.surfaceVelocity.x, player.controller.surfaceVelocity.z),
      };
    }, name);
    const before = await sample();
    await simulate(page, 1.5);
    const after = await sample();
    const wrap = (angle) => Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)));
    assert.ok(wrap(after.turn - before.turn) > 0.3, `${name} did not turn`);
    assert.ok(wrap(after.bearing - before.bearing) < 0.02, `${name} left the player behind by ${after.bearing - before.bearing} rad`);
    assert.ok(Math.abs(after.radius - before.radius) < 0.02 && after.grounded, `${name} did not hold the player`);
    assert.equal(after.yaw, before.yaw, 'the view turned');
    assert.ok(after.surface > 0.3, `${name} reports no speed`);
  }
  await shot(page, 'turntable');
  await page.keyboard.down('Space');
  await page.waitForFunction(() => window.ethics.engine.player.controller.motion.ground === null);
  const speed = await page.evaluate(() => Math.hypot(window.ethics.engine.player.controller.motion.velocity.x, window.ethics.engine.player.controller.motion.velocity.z));
  await page.keyboard.up('Space');
  assert.ok(speed > 3.5, `the jump should keep the turntable's speed, got ${speed}`);
});

const noGpu = await chromium.launch({ args: ['--disable-gpu', '--disable-software-rasterizer', '--disable-3d-apis'] });
await check('explains itself when WebGL is unavailable', async (page) => {
  await page.getByRole('heading', { name: 'This browser cannot draw 3D graphics' }).waitFor();
}, { expectErrors: true, launcher: noGpu });
await noGpu.close();

await check('runs the independent example from the development server', async (page) => {
  await page.getByText('Click to play').waitFor({ timeout: 90000 });
  await page.waitForTimeout(500);
  assert.ok((await colourCount(page)) > 50, 'the canvas looks blank');
  await page.mouse.click(400, 225);
  await page.getByText('Click to play').waitFor({ state: 'hidden' });
  await shot(page, 'example');
}, { url: `${devUrl}examples/basic_fps/` });

if (screenshots) {
  await check('captures views', async (page) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await enter(page);
    const views = {
      spawn: [0, 0, -25, 0, 0],
      obstacles: [15, 0, -28.5, 0.05, 0.12],
      bridge: [-18, 3, 1, 1.9, 0.2],
      corridor: [-8, 0, 11.75, -1.57, 0.05],
      range: [17, 0, 8.5, 0, 0.05],
      stairs: [-11, 0, -11, -0.7, -0.1],
      annex: [-33, 0, -7, -1.35, 0.08],
      'annex-gates': [-44, 0, 15, -0.1, 0.05],
      'range-hall': [10, 0, 42, 0.25, 0.08],
      'projectile-hall': [-6, 0, 58, -0.65, 0.05],
      'ai-hall': [2, 0, 108.5, -0.15, 0.08],
    };
    for (const [name, [x, y, z, yaw, pitch]] of Object.entries(views)) {
      await page.evaluate(([px, py, pz, a, b]) => {
        window.ethics.engine.player.teleport({ x: px, y: py, z: pz }, a, b);
      }, [x, y, z, yaw, pitch]);
      await page.waitForTimeout(700);
      await shot(page, `view-${name}`);
    }
  });
}

await browser.close();
await dev.close();
await built.close();

const failed = results.filter((passed) => !passed).length;
console.log(`${results.length - failed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
