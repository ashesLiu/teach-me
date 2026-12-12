import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { startServer } from '../src/host/server.ts';
import { Lesson } from '../src/host/lesson.ts';
import { FrameIndex } from '../src/core/frames.ts';

test('real CLI, localhost API and Session complete approval, delivery, append and acknowledgment', async (t) => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'tma-lesson-'));
  const index = new FrameIndex();
  const lesson: Lesson = new Lesson(
    {
      version: '2.0.0',
      desktopCapture: false,
      frames: { index, capture: async () => assert.fail(), zoom: async () => assert.fail() },
      displays: () => [-1],
      currentDisplay: () => -1,
      start: (id) => assert.equal(id, -1),
      cancelInput: async () => {},
      quitting: () => false,
      recovering: () => false,
      tier: () => 'ask',
      board: () => ({ userElements: 0, agentStrokes: 0 }),
      clear: () => {},
      draw: async (scene) => scene.items.length,
      shutdown: async () => lesson.current?.end(),
      changed: () => {},
      attention: () => lesson.connection.decide(true),
      reply: () => {},
      event: () => {},
    },
    '',
  );
  const server = await startServer(path.join(home, 'endpoint.json'), (req) => lesson.handle(req));
  t.after(async () => {
    server.closeAllConnections();
    server.close();
    await fs.rm(home, { recursive: true, force: true });
  });
  const run = async (...args: string[]) => {
    const { stdout } = await promisify(execFile)(
      process.execPath,
      [path.resolve('bin/teach-me.mjs'), ...args, '--client', 'integration'],
      {
        cwd: home,
        env: { ...process.env, TEACH_ME_AGENT_HOME: home },
        timeout: 5000,
      },
    );
    return JSON.parse(stdout);
  };
  const result = await run('start', '--topic', 'lesson', '--display', '-1');
  const active = lesson.require();
  assert.deepEqual(result, { id: active.id });
  assert.deepEqual(await run('attach', '--session', result.id), { id: active.id });
  assert.equal((await run('status')).session.id, active.id);
  assert.equal((await run('doctor')).connected, true);
  assert.equal((await run('doctor')).desktopCapture, false);
  await run('say', 'Take');
  await run('say', ' a look', '--append');
  assert.equal(active.messages[0].text, 'Take a look');
  active.push('hello', [], 'turn');
  const received = await run(
    'show',
    JSON.stringify({ pattern: 'keys', keys: ['Alt', 'J'], say: 'Try this' }),
    '--wait',
    '--timeout',
    '2',
  );
  assert.equal(received.delivered.drawn, 1);
  assert.equal(received.messages[0].text, 'hello');
  assert.equal((await run('status')).pending, 0);
  await run('stop');
  assert.equal(active.phase, 'ended');
});
