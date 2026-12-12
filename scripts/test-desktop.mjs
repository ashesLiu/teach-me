import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { defaults } from '../src/shared/protocol.ts';

const home = await mkdtemp(join(tmpdir(), 'teach-me-desktop-'));
try {
  await writeFile(
    join(home, 'settings.json'),
    JSON.stringify({ ...defaults, attachScreenshot: false, autoCollapseSec: 0 }),
  );
  const env = { ...process.env, TEACH_ME_AGENT_HOME: home, TMA_NODE: process.execPath };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.TMA_LAUNCH_SECRET;
  const executable = createRequire(import.meta.url)('electron');
  const { stdout } = await promisify(execFile)(executable, ['test/desktop/lesson.cjs'], {
    env,
    timeout: 60000,
    windowsHide: true,
  });
  assert.match(stdout, /CHECKS_COMPLETE/);
  console.log(stdout.trim());
} finally {
  await rm(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
