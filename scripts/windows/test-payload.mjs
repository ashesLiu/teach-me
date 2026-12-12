import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { _electron as electron } from 'playwright-core';

const payload = path.resolve('dist/windows/payload');
const scratch = await fs.mkdtemp(path.join(tmpdir(), 'teach-me trial-'));
const home = path.join(scratch, 'profile');
const env = { ...process.env, TEACH_ME_AGENT_HOME: home };
delete env.ELECTRON_RUN_AS_NODE;
delete env.TMA_LAUNCH_SECRET;

async function runtime() {
  if (process.platform === 'win32') return path.join(payload, 'TeachMeAgent.exe');
  if (process.platform !== 'linux') throw new Error('Run this check on Windows or Linux');
  // Exercise the same resources/app on a Linux display, without emulating native Windows features.
  const dir = path.join(scratch, 'runtime');
  await fs.cp('node_modules/electron/dist', dir, { recursive: true });
  await fs.unlink(path.join(dir, 'resources/default_app.asar'));
  await fs.cp(path.join(payload, 'resources/app'), path.join(dir, 'resources/app'), {
    recursive: true,
  });
  // Electron determines app.isPackaged from the executable name.
  const executable = path.join(dir, 'TeachMeAgent');
  await fs.rename(path.join(dir, 'electron'), executable);
  return executable;
}

async function checkWelcome(executablePath) {
  const app = await electron.launch({ executablePath, args: ['--welcome'], env, cwd: scratch });
  try {
    assert.equal(await app.evaluate(({ app }) => app.isPackaged), true);
    async function page(mode) {
      for (let i = 0; i < 100; i++) {
        const match = app.windows().find((win) => win.url().includes('mode=' + mode));
        if (match) return match;
        await delay(100);
      }
      throw new Error('Missing packaged window: ' + mode);
    }
    const panel = await page('panel');
    await panel.getByRole('button', { name: '指引工作台', exact: true }).click({ timeout: 6500 });
    const studio = await page('studio');
    await studio.getByText('指引工作台', { exact: true }).first().waitFor({ timeout: 5000 });
    console.log('PASS · packaged welcome opens Studio');
  } finally {
    await app.close();
  }
}

async function checkCli(executable) {
  const app = path.join(path.dirname(executable), 'resources/app');
  async function cli(...args) {
    const { stdout } = await promisify(execFile)(
      executable,
      [path.join(app, 'bin/teach-me.mjs'), ...args],
      { cwd: scratch, env: { ...env, ELECTRON_RUN_AS_NODE: '1' }, timeout: 75000 },
    );
    return JSON.parse(stdout);
  }
  const before = await cli('doctor');
  assert.equal(before.built, true);
  assert.equal(before.running, false);
  try {
    assert.deepEqual(Object.keys(await cli('start', '--topic', 'Trial')), ['id']);
    assert.equal((await cli('doctor')).connected, true);
    const result = await cli(
      'show',
      path.join(app, 'docs/examples/save.json'),
      '--wait',
      '--timeout',
      '1',
    );
    assert.equal(result.delivered.drawn, 1);
    assert.equal(result.timeout, true);
  } finally {
    await cli('stop');
  }
  for (let i = 0; i < 60; i++) {
    const events = await fs.readFile(path.join(home, 'runtime.log'), 'utf8');
    if (
      events
        .split('\n')
        .slice(0, -1)
        .filter((line) => JSON.parse(line).event === 'quit').length >= 2
    ) {
      console.log('PASS · bundled CLI cold start, connection, guide delivery and shutdown');
      return;
    }
    await delay(100);
  }
  throw new Error('Packaged App did not finish shutting down');
}

try {
  const executable = await runtime();
  console.log('Testing packaged resources on ' + process.platform);
  await checkWelcome(executable);
  await checkCli(executable);
} finally {
  await fs.rm(scratch, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 });
}
