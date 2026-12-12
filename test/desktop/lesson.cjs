const { app, BrowserWindow, clipboard, globalShortcut } = require('electron');
const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const fs = require('node:fs/promises');

// Keep the real clipboard and OS shortcuts untouched while driving the application.
let copied = '';
clipboard.writeText = (value) => {
  copied = value;
};
globalShortcut.register = () => true;
require('../../dist/host/main.cjs');

const cli = async (...args) => {
  const { stdout } = await promisify(execFile)(
    process.env.TMA_NODE,
    [path.resolve('bin/teach-me.mjs'), ...args, '--client', 'e2e'],
    { timeout: 20000, windowsHide: true },
  );
  return JSON.parse(stdout);
};
async function until(name, read) {
  const end = Date.now() + 10000;
  while (Date.now() < end) {
    const value = await read();
    if (value) return value;
    await delay(35);
  }
  throw new Error('Timed out waiting for ' + name);
}
const find = (mode) =>
  BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('mode=' + mode));

async function run() {
  await app.whenReady();
  await until('endpoint', () =>
    fs.access(path.join(process.env.TEACH_ME_AGENT_HOME, 'endpoint.json')).then(
      () => true,
      () => false,
    ),
  );
  const panel = await until('panel', () => find('panel'));
  const js = (code) => panel.webContents.executeJavaScript(code);
  const snapshot = () => js('window.companion.snapshot()');
  const click = async (selector) => {
    const code = `document.querySelector(${JSON.stringify(selector)})`;
    await until(selector, () => js(`!!${code}?.getClientRects().length && !${code}.disabled`));
    await js(code + '.click()');
  };
  const settle = () => until('stable panel', async () => !(await snapshot()).panelAnimating);
  await click('.mini-write');
  await settle();
  await click('.connect-help');
  await until('connection instructions', () => copied.includes('tma start'));
  assert.doesNotMatch(copied, /token|secret/i);
  await click('.welcome-actions button:last-child');
  const studio = await until('studio', () => find('studio'));
  await until('studio render', () =>
    studio.webContents.executeJavaScript('!!document.querySelector(".studio-header")'),
  );
  assert.equal(await studio.webContents.executeJavaScript('typeof window.companion'), 'undefined');
  studio.close();
  console.log('PASS: local studio opens from the panel without desktop IPC');
  const status = await cli('status');
  assert.equal(status.connected, false);
  const topic = '保存文件';
  const starting = cli('start', '--topic', topic, '--display', String(status.displayId));
  starting.catch(() => {});
  await until('approval', async () => (await snapshot()).connection?.topic === topic);
  await settle();
  await click('.request .primary');
  const session = await starting;
  assert.deepEqual(session, { id: (await snapshot()).session.id });
  assert.equal((await cli('doctor')).connected, true);
  const scene = JSON.stringify({ say: '先按快捷键', pattern: 'keys', keys: ['Ctrl', 'S'] });
  assert.equal((await cli('show', scene)).drawn, 1);
  const overlay = find('overlay');
  await until('overlay keys', () =>
    overlay.webContents.executeJavaScript(
      'document.querySelector(".guides")?.textContent.includes("Ctrl")',
    ),
  );
  await cli('say', '，保存当前文件。', '--append');
  await until('append in place', () =>
    js('document.querySelector(".message p")?.textContent==="先按快捷键，保存当前文件。"'),
  );
  assert.equal(await js('document.querySelectorAll(".message").length'), 1);
  console.log('PASS: CLI approval, live overlay, and in-place reply');
  await settle();
  const point = await js(
    '(()=>{const r=document.querySelector("textarea").getBoundingClientRect();return {x:Math.floor(r.left+10),y:Math.floor(r.top+10)}})()',
  );
  for (const type of ['mouseDown', 'mouseUp']) {
    panel.webContents.sendInputEvent({ type, ...point, button: 'left', clickCount: 1 });
  }
  await until('editable composer', () =>
    js(
      'document.activeElement===document.querySelector("textarea")&&!document.activeElement.readOnly',
    ),
  );
  await panel.webContents.insertText('已经保存');
  await click('.send');
  await until('queued', () =>
    js(
      '!!document.querySelector(".message.user [data-received=false]")&&!document.querySelector("textarea").value',
    ),
  );
  const delivered = await cli('wait', '--timeout', '3');
  assert.equal(delivered.messages.length, 1);
  assert.equal(delivered.messages[0].text, '已经保存');
  assert.deepEqual(delivered.messages[0].shots, []);
  await until('acknowledged', () =>
    js('!!document.querySelector(".message.user [data-received=true]")'),
  );
  assert.equal((await cli('status')).pending, 0);
  await click('.lesson-title button');
  await until('notes', () => copied.startsWith('# ' + topic));
  assert.equal(copied, '# 保存文件\n\n## Agent\n\n先按快捷键，保存当前文件。\n\n## 我\n\n已经保存');
  await click('.message.user button');
  await until('single copy', () => copied === '已经保存');
  await cli('clear');
  await until('guide cleared', async () => !(await snapshot()).guides.length);
  await click('button[aria-label="结束教学"]');
  await until('lesson end', async () => (await snapshot()).session?.phase === 'ended');
  assert.equal((await cli('doctor')).connected, false);
  console.log('PASS: UI submit, unacknowledged to acknowledged, notes, clear and end');
  console.log('CHECKS_COMPLETE');
  await cli('stop');
}
run().catch((error) => {
  console.error(error);
  app.exit(1);
});
