/**
 * Creates a portable source archive: `npm run package`.
 *
 * Contains everything needed to install, build and continue development, and
 * leaves out anything that can be regenerated. Uses the system's `zip`, or
 * `tar` where that can write ZIP files (Windows 10+ and macOS).
 */
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const FOLDER = 'FPS_ENGINE';
const EXCLUDED = new Set(['node_modules', 'dist', 'release']);

const { version } = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const release = path.join(root, 'release');
const archive = path.join(release, `ethics-i-engine-${version}.zip`);
const staging = mkdtempSync(path.join(os.tmpdir(), 'ethics-package-'));

try {
  const target = path.join(staging, FOLDER);
  mkdirSync(target);
  for (const entry of readdirSync(root)) {
    // Hidden entries are local tooling, except the ignore file.
    if (EXCLUDED.has(entry) || (entry.startsWith('.') && entry !== '.gitignore')) continue;
    cpSync(path.join(root, entry), path.join(target, entry), { recursive: true });
  }

  mkdirSync(release, { recursive: true });
  rmSync(archive, { force: true });
  const attempts = [
    ['zip', ['-qr', archive, FOLDER]],
    ['tar', ['-a', '-cf', archive, FOLDER]],
  ];
  const created = attempts.some(([command, args]) => {
    const { status } = spawnSync(command, args, { cwd: staging });
    // GNU tar succeeds but writes a tar file whatever the name, so check the signature.
    return status === 0 && readFileSync(archive).subarray(0, 2).toString() === 'PK';
  });
  if (!created) {
    rmSync(archive, { force: true });
    console.error('No tool that can write ZIP files was found. Install "zip" and try again.');
    process.exitCode = 1;
  } else {
    console.log(`Created ${path.relative(root, archive)}`);
  }
} finally {
  rmSync(staging, { recursive: true, force: true });
}
