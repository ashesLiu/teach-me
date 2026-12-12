import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { profileDirectory } from '../src/host/profile.ts';
import { defaults } from '../src/shared/protocol.ts';
import { readSettings, saveSettings } from '../src/host/storage.ts';

test('CLI and app use the same profile for custom, Windows, XDG and macOS directories', () => {
  const root = path.resolve('profile');
  const folder = 'teach-me-agent-v2';
  assert.equal(profileDirectory({ TEACH_ME_AGENT_HOME: root }), root);
  assert.equal(profileDirectory({ TEACH_ME_AGENT_HOME: 'profile' }), root);
  assert.equal(profileDirectory({ APPDATA: root }, 'win32'), path.join(root, folder));
  assert.equal(profileDirectory({ XDG_CONFIG_HOME: root }, 'linux'), path.join(root, folder));
  assert.equal(
    profileDirectory({}, 'darwin', root),
    path.join(root, 'Library', 'Application Support', folder),
  );
});
test('fresh, malformed and legacy settings recover without carrying lesson consent into the next run', async (t) => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'teach-settings-'));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const file = path.join(home, 'settings.json');
  assert.deepEqual(await readSettings(home), defaults);
  for (const data of ['{', '{}', JSON.stringify({ ...defaults, captureTier: 'lesson' })]) {
    await fs.writeFile(file, data);
    assert.deepEqual(await readSettings(home), defaults);
  }
  await saveSettings(home, { ...defaults, captureTier: 'lesson', continueText: '继续' });
  assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).captureTier, 'ask');
  assert.equal((await readSettings(home)).continueText, '继续');
  assert.deepEqual(await fs.readdir(home), ['settings.json']);
  await saveSettings(home, { ...defaults, captureTier: 'always' });
  assert.equal((await readSettings(home)).captureTier, 'always');
});
